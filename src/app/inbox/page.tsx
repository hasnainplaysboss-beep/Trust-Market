import {requireUser} from "@/lib/session";
import {redirect} from "next/navigation";
import {sql} from "@/lib/db";

export default async function Inbox() {
  const u=await requireUser();
  if(!u)redirect("/auth/sign-in");
  const rows=await sql`select c.id,c.created_at,c.buyer_id,c.seller_id,l.title,l.photo_keys[1] as listing_image,other.username,other.display_name,other.avatar_url,last.body as last_body,last.message_type as last_type,last.attachment_url,last.created_at as last_at
    from conversations c
    join listings l on l.id=c.listing_id
    join users other on other.id=case when c.buyer_id=${u.id} then c.seller_id else c.buyer_id end
    left join lateral(select m.body,m.message_type,m.attachment_url,m.created_at from messages m where m.conversation_id=c.id order by m.created_at desc limit 1) last on true
    where c.buyer_id=${u.id} or c.seller_id=${u.id}
    order by coalesce(last.created_at,c.created_at) desc`;
  return <main className="wrap section inbox-page">
    <div className="inbox-heading">
      <div><div className="eyebrow">YOUR MARKETPLACE</div><h1>Inbox</h1><p className="muted">Keep your buying and selling conversations in one place.</p></div>
      <a className="inbox-browse-link" href="/browse">Browse items <span aria-hidden="true">→</span></a>
    </div>
    <div className="inbox-toolbar"><span className="inbox-count">{rows.length} {rows.length===1?"conversation":"conversations"}</span><span className="inbox-sort-label">Most recent first</span></div>
    <div className="inbox-list">
      {rows.length?rows.map(r=>{
        let preview=r.last_body||"Conversation started";
        if(r.last_type==="image"||r.attachment_url)preview="📷 Photo";
        if(r.last_type==="system"&&preview.startsWith('{"kind":"offer"')){try{const offer=JSON.parse(preview);preview="Offer received · £"+(Number(offer.amountPence)/100).toFixed(2)}catch{preview="Offer received"}}
        else if(r.last_type==="system"&&preview.startsWith('{"kind":"offer_update"')){try{const update=JSON.parse(preview);preview=update.status==="accepted"?"Offer accepted":"Offer declined"}catch{preview="Offer updated"}}
        const person=r.username||r.display_name||"Member";
        const initials=person.slice(0,1).toUpperCase();
        const date=r.last_at?new Date(r.last_at):new Date(r.created_at);
        const dateLabel=date.toLocaleDateString("en-GB",{day:"2-digit",month:"short"});
        return <a href={"/inbox/"+r.id} className="inbox-row" key={r.id}>
          <div className="inbox-product-wrap">
            {r.listing_image?<img className="inbox-listing" src={r.listing_image} alt=""/>:<div className="inbox-listing inbox-listing-empty">TM</div>}
            <span className="inbox-avatar-mini">{r.avatar_url?<img src={r.avatar_url} alt=""/>:initials}</span>
          </div>
          <div className="inbox-copy">
            <div className="inbox-top"><b>{person}</b><time>{dateLabel}</time></div>
            <p className="inbox-preview">{preview}</p>
            <div className="inbox-bottom"><span className="inbox-context">{r.buyer_id===u.id?"Buying":"Selling"}</span><span className="inbox-listing-title">{r.title}</span></div>
          </div>
          <span className="inbox-chevron" aria-hidden="true">›</span>
        </a>;
      }):<div className="inbox-empty"><div className="inbox-empty-icon">✉</div><h2>No messages yet</h2><p>When you contact a seller or someone messages you, your conversations will show up here.</p><a className="primary" href="/browse">Explore listings</a></div>}
    </div>
  </main>;
}