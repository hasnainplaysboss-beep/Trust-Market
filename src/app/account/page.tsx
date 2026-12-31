import {requireUser} from "@/lib/session";
import {redirect} from "next/navigation";
import {sql} from "@/lib/db";
import AccountSettings from "@/components/account-settings";
import OfferManagement from "@/components/offer-management";
import ShippingPriceEditor from "@/components/shipping-price-editor";
export default async function Account(){
 const u=await requireUser();if(!u)redirect("/auth/sign-in");
 const [listings,orders,sales]=await Promise.all([
  sql`select id,title,status,price_pence,shipping_price_pence,photo_keys from listings where seller_id=${u.id} order by created_at desc limit 50`,
  sql`select id,status,item_price_pence,shipping_pence,carrier,manual_shipping_carrier,created_at from orders where buyer_id=${u.id} or seller_id=${u.id} order by created_at desc limit 50`,
  sql`select
   coalesce(sum(case when seller_funds_status='pending' and status in('paid','in_transit','delivered','disputed') then item_price_pence else 0 end),0)::int as pending_item,
   coalesce(sum(case when shipping_funds_status='eligible' and shipping_pence>0 then shipping_pence else 0 end),0)::int as available_shipping,
   coalesce(sum(case when seller_funds_status='eligible' and status='completed' then item_price_pence else 0 end),0)::int as available_item,
   coalesce(sum(case when seller_funds_status='paused' then item_price_pence else 0 end)+sum(case when shipping_funds_status='paused' then shipping_pence else 0 end),0)::int as paused,
   coalesce(sum(case when seller_funds_status='transferred' then item_price_pence else 0 end)+sum(case when shipping_funds_status='transferred' then shipping_pence else 0 end),0)::int as paid_out,
   count(*) filter(where status='completed')::int as completed_sales
   from orders where seller_id=${u.id} and status not in('cancelled','refunded')`
 ]);
 const active=listings.filter(x=>x.status==="active");
 const profilePath=u.username?"/seller/"+encodeURIComponent(u.username):"/account";
 const pounds=(v:any)=>(Number(v||0)/100).toFixed(2);
 return <div className="wrap section account-page">
  <header className="account-heading"><div className="account-avatar">{u.avatarUrl?<img src={u.avatarUrl} alt=""/>:<span>{(u.displayName||u.name||"U").slice(0,1).toUpperCase()}</span>}</div><div className="account-heading-copy"><div className="eyebrow">YOUR TRUST MARKET</div><h1>{u.displayName||u.name||"Your account"}</h1><p className="muted">{u.email}</p>{u.username&&<a className="account-public-link" href={profilePath}>View your public seller profile ↗</a>}</div></header>
  <section className="account-section account-listings"><div className="account-section-head"><div><div className="eyebrow">YOUR SHOP</div><h2>My listings</h2><p className="muted">{active.length} active listing{active.length===1?"":"s"} · {listings.length} total</p></div><a href="/sell" className="primary">＋ List an item</a></div>
   {listings.length?<div className="account-listing-grid">{listings.map(x=><article className="account-listing" key={x.id}><a href={"/listing/"+x.id} className="account-listing-photo">{x.photo_keys?.[0]?<img src={x.photo_keys[0]} alt=""/>:<span>✳</span>}</a><div className="account-listing-copy"><a className="account-listing-title" href={"/listing/"+x.id}>{x.title}</a><b>£{pounds(x.price_pence)}</b><span className={"account-status "+(x.status==="active"?"is-active":"")}>{String(x.status).replaceAll("_"," ")}</span>{x.status==="active"&&<ShippingPriceEditor listingId={x.id} initialPricePence={x.shipping_price_pence===null?null:Number(x.shipping_price_pence)}/>}</div></article>)}</div>:<div className="account-empty"><p>You haven't listed anything yet.</p><a href="/sell" className="secondary">Create your first listing</a></div>}
  </section>
  <section className="account-balance-link"><div><div className="eyebrow">SELLER PAYOUTS</div><h2>Your balance</h2><p className="muted">See what's pending, what you can withdraw, and your payout history.</p></div><div className="account-balance-amount"><span>Available to withdraw</span><strong>£{pounds(Number(sales[0].available_shipping)+Number(sales[0].available_item))}</strong></div><a className="primary" href="/account/balance">View balance <span aria-hidden="true">→</span></a></section>
  <section className="account-section"><div className="account-section-head"><div><div className="eyebrow">ACTIVITY</div><h2>My orders</h2></div><a href="/browse" className="text-link">Browse items →</a></div>
   {orders.length?<div className="account-orders">{orders.map(x=><a className="account-order" href={"/orders/"+x.id} key={x.id}><div><b>{String(x.status).replaceAll("_"," ")}</b><span>{x.manual_shipping_carrier||(x.carrier==="manual"?"Seller-arranged postage":String(x.carrier).replaceAll("_"," "))}</span><small>{new Date(x.created_at).toLocaleDateString("en-GB")}</small></div><strong>£{pounds(x.item_price_pence)} <small>+ £{pounds(x.shipping_pence)} postage</small></strong><span className="order-arrow">→</span></a>)}</div>:<div className="account-empty"><p>Your purchases and sales will appear here.</p><a href="/browse" className="secondary">Explore the marketplace</a></div>}
  </section>
  <OfferManagement/>
  <section className="account-section account-settings-section"><div className="account-section-head"><div><div className="eyebrow">PERSONAL DETAILS</div><h2>Profile and settings</h2></div></div><AccountSettings name={u.displayName||u.name||""} username={u.username||""} avatarUrl={u.avatarUrl||null} listings={active.map(x=>({id:x.id,title:x.title}))}/></section>
  <p className="account-footnote">Buyer payments are confirmed by Stripe webhooks. Seller withdrawals are test-mode only until the live platform is approved and configured.</p>
 </div>;
}