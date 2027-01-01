import {redirect} from 'next/navigation';
import {requireUser} from '@/lib/session';
import {sql} from '@/lib/db';
import AdminControls from '@/components/admin-controls';
import AdminOrderControls from '@/components/admin-order-controls';
import AdminDisputeControls from '@/components/admin-dispute-controls';
import AdminPromotionControls from '@/components/admin-promotion-controls';
import AdminStripeRefund from '@/components/admin-stripe-refund';

export const dynamic = 'force-dynamic';
export default async function Admin() {
  const user = await requireUser();
  if (!user) redirect('/auth/sign-in');
  if (user.role !== 'admin') redirect('/');
  const [listings, orders, disputes, promotions, refunds] = await Promise.all([
    sql`select l.id, l.title, l.status, l.price_pence, u.display_name as seller_name, u.email as seller_email
      from listings l join users u on u.id = l.seller_id
      where l.status in('draft', 'active', 'reserved') order by l.created_at desc limit 100`,
    sql`select o.id, o.created_at, o.item_price_pence, o.status, o.seller_funds_status,
        l.title, s.display_name as seller_name, s.email as seller_email, s.stripe_account_id
      from orders o join users s on s.id = o.seller_id join listings l on l.id = o.listing_id
      where o.status = 'completed' and o.seller_funds_status = 'eligible'
      order by o.created_at asc limit 200`,
    sql`select d.id, d.order_id, d.reason, d.status, d.created_at, o.item_price_pence,
        l.title, b.display_name as buyer_name, s.display_name as seller_name
      from disputes d join orders o on o.id = d.order_id join listings l on l.id = o.listing_id
      join users b on b.id = o.buyer_id join users s on s.id = o.seller_id
      where d.status in('open', 'under_review') order by d.created_at asc limit 100`,
    sql`select p.id, p.amount_pence, p.status, p.created_at, l.title,
        u.display_name as seller_name, u.email as seller_email
      from promotions p join listings l on l.id = p.listing_id join users u on u.id = p.seller_id
      where p.status = 'awaiting_manual_payment' order by p.created_at asc limit 100`,
    sql`select o.id, o.item_price_pence, l.title, b.display_name as buyer_name,
        s.display_name as seller_name, d.reason
      from disputes d join orders o on o.id = d.order_id join listings l on l.id = o.listing_id
      join users b on b.id = o.buyer_id join users s on s.id = o.seller_id
      where d.status = 'resolved_buyer' and o.status = 'disputed'
        and o.stripe_payment_intent_id is not null
      order by d.created_at asc limit 100`,
  ]);
  return <div className="wrap section">
    <div className="eyebrow">Trust Market operations</div>
    <h1>Admin centre</h1>
    <p className="muted">New orders use Stripe Connect direct charges. Sellers receive sale proceeds in their connected Stripe balance and manage bank payouts in their full Stripe Dashboard. Trust Market receives the configured application fee.</p>
    <h2>Listing moderation</h2>
    <div className="card">{listings.length ? listings.map(x => <div className="listrow" key={x.id}><div><b>{x.title}</b><p className="muted">{x.seller_name} · {x.seller_email} · £{(x.price_pence / 100).toFixed(2)} · {x.status}</p></div><AdminControls listingId={x.id}/></div>) : <p>No listings need moderation.</p>}</div>
    <h2 style={{marginTop: 32}}>Completed seller orders</h2>
    <p className="notice">Direct-charge proceeds are already credited to the connected seller account. Bank payouts are managed by the seller in Stripe Dashboard. Manual payout records are retained only for historical orders.</p>
    <div className="card">{orders.length ? orders.map(x => <div className="listrow" key={x.id}><div><b>{x.title} · £{(x.item_price_pence / 100).toFixed(2)}</b><p>{x.seller_name} · {x.seller_email}</p><p className="muted">Order {x.id}</p></div>{x.stripe_account_id ? <span className="muted">Seller payout managed in Stripe</span> : <AdminOrderControls orderId={x.id} action="record_manual_payout"/>}</div>) : <p>No completed seller orders.</p>}</div>
    <h2 style={{marginTop: 32}}>Stripe refunds to issue</h2>
    <p className="notice">Review the related Stripe dispute first. Full refunds are created on the connected seller account and reverse the application fee. Stripe may reject a refund while a card dispute is active.</p>
    <div className="card">{refunds.length ? refunds.map(x => <div className="listrow" key={x.id}><div><b>{x.title} · £{(x.item_price_pence / 100).toFixed(2)}</b><p>{x.buyer_name} · seller {x.seller_name}</p><p className="muted">{x.reason}</p></div><AdminStripeRefund orderId={x.id}/></div>) : <p>No approved refunds waiting to be issued.</p>}</div>
    <h2 style={{marginTop: 32}}>Promotion requests</h2>
    <p className="notice">Confirm only after you have personally received the promotion payment. Activation lasts seven days.</p>
    <div className="card">{promotions.length ? promotions.map(x => <div className="listrow" key={x.id}><div><b>{x.title} · £{(x.amount_pence / 100).toFixed(2)}</b><p>{x.seller_name} · {x.seller_email}</p><p className="muted">Request {x.id}</p></div><AdminPromotionControls id={x.id}/></div>) : <p>No promotion requests awaiting review.</p>}</div>
    <h2 style={{marginTop: 32}}>Open disputes</h2>
    <div className="card">{disputes.length ? disputes.map(x => <div className="listrow" key={x.id}><div style={{width: '100%'}}><b>{x.title} · £{(x.item_price_pence / 100).toFixed(2)}</b><p>{x.buyer_name} vs {x.seller_name} · Order {x.order_id}</p><p className="muted">{x.reason}</p><AdminDisputeControls id={x.id}/></div></div>) : <p>No open disputes.</p>}</div>
  </div>;
}