import Link from "next/link";
import {notFound,redirect} from "next/navigation";
import {requireUser} from "@/lib/session";
import {sql} from "@/lib/db";
import CheckoutForm from "@/components/checkout-form";

export default async function Checkout({params,searchParams}:{params:Promise<{listingId:string}>;searchParams:Promise<{offerId?:string}>}){
 const u=await requireUser();
 if(!u)redirect("/auth/sign-in");
 const {listingId}=await params;
 const {offerId}=await searchParams;
 const rows=await sql`select id,title,photo_keys[1] as image_url,shipping_price_pence,coalesce((select amount_pence from offers ofr where ofr.id=${offerId??null} and ofr.buyer_id=${u.id} and ofr.listing_id=listings.id and ofr.status='accepted'),price_pence) as price_pence,parcel_size,seller_id from listings where id=${listingId} and status='active' and shipping_price_pence is not null`;
 if(!rows.length||rows[0].seller_id===u.id)notFound();
 const item=rows[0];
 const price=Number(item.price_pence);
 const shipping=Number(item.shipping_price_pence);
 const protection=Math.round(price*475/10000);
 const total=price+shipping+protection;
 return <main className="wrap section checkout-page">
  <Link href={"/listing/"+item.id} className="checkout-back">← Back to item</Link>
  <div className="checkout-layout">
   <section className="checkout-form-panel">
    <div className="eyebrow">TRUST MARKET · SECURE CHECKOUT</div>
    <h1>Complete your purchase</h1>
    {price < 650 ? <div className="notice" role="alert">This item cannot be purchased because Trust Market has a £6.50 minimum item subtotal. Shipping and buyer protection are excluded from the minimum.</div> : <><p className="checkout-intro">One last step. Add your delivery address and continue to secure payment.</p><CheckoutForm listingId={listingId} offerId={offerId}/></>}
   </section>
   <aside className="checkout-summary">
    <h2>Order summary</h2>
    <div className="checkout-item">
     {item.image_url?<img src={item.image_url} alt={item.title}/>:<div className="checkout-item-placeholder">TM</div>}
     <div><b>{item.title}</b><small>{item.parcel_size} parcel</small></div>
    </div>
    <div className="checkout-cost-row"><span>Item price</span><b>£{(price/100).toFixed(2)}</b></div>
    <div className="checkout-cost-row"><span>Shipping</span><b>£{(shipping/100).toFixed(2)}</b></div>
    <div className="checkout-cost-row"><span>Buyer protection <small>4.75%</small></span><b>£{(protection/100).toFixed(2)}</b></div>
    <div className="checkout-total"><span>Total</span><strong>£{(total/100).toFixed(2)}</strong></div>
    <p className="checkout-summary-note">£6.50 minimum item subtotal applies before shipping and buyer protection. Pay securely through Stripe. The seller arranges postage after payment and adds tracking details to your order.</p>
    <div className="checkout-safe-note"><span>✓</span><div><b>Protected checkout</b><small>Your payment is processed securely by Stripe.</small></div></div>
   </aside>
  </div>
 </main>;
}