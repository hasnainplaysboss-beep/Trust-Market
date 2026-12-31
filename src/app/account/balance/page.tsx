"use server";
import {requireUser} from "@/lib/session";
import {redirect} from "next/navigation";
import {sql} from "@/lib/db";
import StripeConnectSettings from "@/components/stripe-connect-settings";
export default async function BalancePage(){
 const u=await requireUser();if(!u)redirect("/auth/sign-in");
 const [totals,payouts]=await Promise.all([
  sql`select coalesce(sum(case when seller_funds_status='pending' and status in('paid','in_transit','delivered','disputed') then item_price_pence else 0 end),0)::int as pending_items, coalesce(sum(case when shipping_funds_status='pending' and status in('paid','in_transit','delivered','disputed') then shipping_pence else 0 end),0)::int as pending_shipping, coalesce(sum(case when seller_funds_status='eligible' and status='completed' then item_price_pence else 0 end),0)::int as available_items, coalesce(sum(case when shipping_funds_status='eligible' and shipping_pence>0 then shipping_pence else 0 end),0)::int as available_shipping, coalesce(sum(case when seller_funds_status='paused' then item_price_pence else 0 end)+sum(case when shipping_funds_status='paused' then shipping_pence else 0 end),0)::int as paused from orders where seller_id=${u.id} and status not in('cancelled','refunded')`,
  sql`select id,amount_pence,status,payout_method,created_at from seller_payouts where seller_id=${u.id} order by created_at desc limit 20`
 ]);
 const x=totals[0],pending=Number(x.pending_items||0)+Number(x.pending_shipping||0),available=Number(x.available_items||0)+Number(x.available_shipping||0);
 const money=(v:any)=>(Number(v||0)/100).toFixed(2);
 return <div className="wrap section balance-page">
  <a className="balance-back" href="/account">← Back to my account</a><div className="eyebrow">SELLER PAYOUTS</div><h1>Your balance</h1><p className="muted balance-intro">A clear view of your Trust Market earnings and withdrawals.</p>
  <section className="balance-panel balance-pending"><div className="balance-panel-top"><span className="balance-dot pending-dot"></span><span>Pending balance</span></div><strong>£{money(pending)}</strong><p>Item proceeds are held until the buyer confirms receipt and no dispute is active. Shipping amounts can also be pending while payment settles.</p><div className="balance-breakdown"><span>Item proceeds pending</span><b>£{money(x.pending_items)}</b><span>Shipping pending</span><b>£{money(x.pending_shipping)}</b></div></section>
  <section className="balance-panel balance-available"><div className="balance-panel-top"><span className="balance-dot available-dot"></span><span>Withdrawable balance</span></div><strong>£{money(available)}</strong><p>Funds that have passed Trust Market's release checks. Stripe may still need time to make them available for bank payout.</p><div className="balance-breakdown"><span>Shipping available</span><b>£{money(x.available_shipping)}</b><span>Confirmed item proceeds</span><b>£{money(x.available_items)}</b>{Number(x.paused)>0&&<><span>Paused for review</span><b>£{money(x.paused)}</b></>}</div></section>
  <section className="balance-withdraw"><div className="eyebrow">GET PAID</div><h2>Withdraw your balance</h2><p className="muted">Connect your Stripe seller account and request a withdrawal. Instant payout is attempted when eligible; otherwise standard payout is used.</p><StripeConnectSettings/></section>
  <section className="balance-history"><div className="eyebrow">PAYOUT ACTIVITY</div><h2>Recent withdrawals</h2>{payouts.length?<div className="account-orders">{payouts.map(p=><div className="account-order" key={p.id}><div><b>{String(p.status).replaceAll("_"," ")}</b><span>{p.payout_method?String(p.payout_method)+" payout":"Seller payout"}</span><small>{new Date(p.created_at).toLocaleDateString("en-GB")}</small></div><strong>£{money(p.amount_pence)}</strong></div>)}</div>:<p className="muted">Your withdrawals will appear here once you request one.</p>}</section>
 </div>;
}