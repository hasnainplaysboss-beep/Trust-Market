import {notFound, redirect} from 'next/navigation';
import {requireUser} from '@/lib/session';
import {sql} from '@/lib/db';
import OrderActions from '@/components/order-actions';
import ReviewForm from '@/components/review-form';
import DisputeForm from '@/components/dispute-form';

export default async function OrderPage({params}: {params: Promise<{id: string}>}) {
  const user = await requireUser();
  if (!user) redirect('/auth/sign-in');
  const {id} = await params;
  const rows = await sql`
    select o.*, l.title, l.description, b.display_name as buyer_name, s.display_name as seller_name,
      a.line1 as address_line1, a.line2 as address_line2, a.city as address_city, a.postcode as address_postcode
    from orders o
    join listings l on l.id = o.listing_id
    join users b on b.id = o.buyer_id
    join users s on s.id = o.seller_id
    left join addresses a on a.id = o.delivery_address_id
    where o.id = ${id} and (o.buyer_id = ${user.id} or o.seller_id = ${user.id})
  `;
  if (!rows.length) notFound();
  const order = rows[0];
  return <div className="wrap section">
    <div className="eyebrow">Order details</div>
    <h1>{order.title}</h1>
    <div className="card">
      <p><b>Order status:</b> {order.status.replaceAll('_', ' ')}</p>
      <p><b>Postage:</b> {order.carrier === 'manual' ? (order.manual_shipping_carrier || 'Seller-arranged') : order.carrier.replaceAll('_', ' ')}</p>
      <p><b>Parcel size:</b> {order.parcel_size}</p>
      <p><b>Item:</b> £{(order.item_price_pence / 100).toFixed(2)}</p>
      <p><b>Shipping:</b> £{(order.shipping_pence / 100).toFixed(2)}</p>
      <p><b>Buyer protection:</b> £{(order.protection_pence / 100).toFixed(2)}</p>
      <p><b>Buyer:</b> {order.buyer_name} · <b>Seller:</b> {order.seller_name}</p>
      <p className="muted">This order uses Stripe Connect direct charges. The seller is the merchant for the payment, and sale proceeds are credited to the seller's connected Stripe balance. Buyer receipt confirmation completes the order but does not release or transfer funds. Stripe manages seller bank payouts, refunds and payment disputes.</p>
    </div>
    <section className="card">
      <h3>Delivery address</h3>
      <p>{order.address_line1}{order.address_line2 ? ', ' + order.address_line2 : ''}<br/>{order.address_city} {order.address_postcode}</p>
    </section>
    <OrderActions orderId={order.id} isSeller={order.seller_id === user.id} isBuyer={order.buyer_id === user.id} status={order.status} tracking={order.tracking_number} shippingCarrier={order.manual_shipping_carrier}/>
    {order.status === 'completed' && <ReviewForm orderId={order.id}/>}
    {['paid', 'in_transit', 'delivered', 'disputed'].includes(order.status) && <DisputeForm orderId={order.id}/>}
    <p><a href="/account">Back to my account</a></p>
  </div>;
}