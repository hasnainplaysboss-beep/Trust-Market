import Link from "next/link";
import {sql} from "@/lib/db";
import {notFound} from "next/navigation";
import {requireUser} from "@/lib/session";
import {ListingActions} from "@/components/listing-actions";
import ListingManageMenu from "@/components/listing-manage-menu";

export default async function Listing({params}:{params:Promise<{id:string}>}){
 const{id}=await params;
 const user=await requireUser();
 const rows=await sql`select l.id,l.seller_id,l.title,l.description,l.price_pence,l.shipping_price_pence,l.condition,l.parcel_size,l.photo_keys,l.status,u.username,u.display_name as seller_name,u.avatar_url as seller_avatar from listings l join users u on u.id=l.seller_id where l.id=${id} and (l.status='active' or (l.status='sold' and l.seller_id=${user?.id??""})) limit 1`;
 if(!rows.length)notFound();
 const x=rows[0];
 const photos=(x.photo_keys||[]) as string[];
 const isOwner=Boolean(user&&user.id===x.seller_id);
 const isSold=x.status==="sold";
 if(isSold&&!isOwner)notFound();
 if(isSold)return <main className="item-page sold-item-page">
  <div className="sold-item-gallery" aria-label="Sold item photos">
   {photos.length?photos.map((url,i)=><div className={i===0?"sold-item-photo sold-item-photo-main":"sold-item-photo"} key={url}><img src={url} alt={x.title+" photo "+(i+1)}/>{i===0&&<span className="sold-ribbon">SOLD</span>}</div>):<div className="sold-item-photo sold-item-photo-main"><span className="sold-ribbon">SOLD</span></div>}
  </div>
  <section className="sold-item-copy">
   <h1>{x.title}</h1>
   <p className="sold-item-description">{x.description}</p>
   <div className="sold-item-price">£{(Number(x.price_pence)/100).toFixed(2)}</div>
  </section>
 </main>;
 const accepted=user?await sql`select id,amount_pence from offers where listing_id=${x.id} and buyer_id=${user.id} and status='accepted' order by created_at desc limit 1`:[];
 const acceptedOfferId=accepted[0]?.id as string|undefined;
 const displayPricePence=accepted.length?Number(accepted[0].amount_pence):Number(x.price_pence);
 return <main className="item-page">
  <div className="item-breadcrumb"><Link href="/browse">Browse</Link><span>›</span><span>{x.condition.replaceAll("_"," ")}</span><span>›</span><span>{x.title}</span></div>
  <div className="item-detail-layout">
   <section className="item-gallery" aria-label="Item photos">{isOwner&&<ListingManageMenu listingId={x.id} status="active"/>}
    {photos.length?photos.map((url,i)=><div className={i===0?"item-photo item-photo-main":"item-photo"} key={url}><img src={url} alt={x.title+" photo "+(i+1)}/></div>):<div className="item-photo item-photo-empty">✳</div>}
   </section>
   <aside className="item-summary">
    <div className="item-condition">{x.condition.replaceAll("_"," ")} <span>·</span> {x.parcel_size} parcel</div>
    <h1>{x.title}</h1>
    <div className="item-price">£{(displayPricePence/100).toFixed(2)}</div>
    {acceptedOfferId&&<p className="notice">The seller accepted your offer. This price is visible only to your account.</p>}
    <div className="item-summary-rule"/>
    <p className="item-description">{x.description}</p>
    <Link className="item-seller" href={x.username?"/seller/"+encodeURIComponent(x.username):"/browse"}>
     <span className="item-seller-avatar">{x.seller_avatar?<img src={x.seller_avatar} alt=""/>:(x.seller_name||x.username||"S").slice(0,1).toUpperCase()}</span>
     <span className="item-seller-copy"><b>{x.seller_name||x.username||"Trust Market seller"}</b><small>@{x.username||"seller"} · View profile and reviews</small></span><strong>›</strong>
    </Link>
    <div className="item-delivery"><b>Delivery</b>{x.shipping_price_pence===null?<p className="notice">The seller needs to add a shipping price before this item can be purchased.</p>:<p>{x.shipping_price_pence===0?"Free shipping":"£"+(x.shipping_price_pence/100).toFixed(2)+" shipping"} <span>· Arranged by the seller</span></p>}</div>
    <div className="item-protection"><b>Buyer protection</b><p>Buyer protection is 4.79% of the item price. The seller arranges postage after payment and shares tracking details with you. Shipping funds become eligible for seller withdrawal after payment; item proceeds stay pending until receipt is confirmed and no dispute is active.</p></div>
    <ListingActions listingId={x.id} pricePence={x.price_pence} shippingSet={x.shipping_price_pence!==null} acceptedOfferId={acceptedOfferId} acceptedPricePence={acceptedOfferId?displayPricePence:undefined}/>
    <p className="item-payment-note">Pay securely at checkout. Your final total, including shipping and buyer protection, is shown before you pay.</p>
   </aside>
  </div>
 </main>;
}
