import {NextResponse} from 'next/server';
import {sql} from '@/lib/db';
import {requireUser} from '@/lib/session';
import {stripeClient} from '@/lib/stripe';

export const runtime = 'nodejs';

export async function POST(_req: Request, {params}: {params: Promise<{id: string}>}) {
  const user = await requireUser();
  if (!user) return NextResponse.json({error: 'Sign in required'}, {status: 401});
  if (user.role !== 'admin') return NextResponse.json({error: 'Admin access required'}, {status: 403});
  const {id} = await params;
  try {
    const rows = await sql`
      select id, stripe_payment_intent_id, stripe_connected_account_id,
        item_price_pence, shipping_pence, protection_pence, stripe_refunded_amount_pence
      from orders where id = ${id} limit 1
    `;
    if (!rows.length) return NextResponse.json({error: 'Order not found.'}, {status: 404});
    const order = rows[0];
    if (!order.stripe_payment_intent_id || !order.stripe_connected_account_id) {
      return NextResponse.json({error: 'This is not a Stripe direct-charge order and cannot be refunded through this action.'}, {status: 409});
    }
    if (Number(order.stripe_refunded_amount_pence || 0) > 0) {
      return NextResponse.json({error: 'A refund has already been recorded for this order. Check Stripe before attempting another refund.'}, {status: 409});
    }
    const stripe = stripeClient();
    const intent = await stripe.paymentIntents.retrieve(order.stripe_payment_intent_id, {}, {stripeAccount: order.stripe_connected_account_id});
    if (intent.status !== 'succeeded') return NextResponse.json({error: 'Only a succeeded direct charge can be refunded.'}, {status: 409});
    const refund = await stripe.refunds.create({
      payment_intent: order.stripe_payment_intent_id,
      reason: 'requested_by_customer',
      refund_application_fee: true,
      metadata: {orderId: order.id, reviewedBy: user.id, platform: 'trust-market'},
    }, {
      stripeAccount: order.stripe_connected_account_id,
      idempotencyKey: 'trust-market-full-refund-' + order.id,
    });
    const total = Number(order.item_price_pence) + Number(order.shipping_pence) + Number(order.protection_pence);
    const succeeded = refund.status === 'succeeded' && refund.amount >= total;
    await sql`
      update orders set stripe_refund_id = ${refund.id},
        stripe_refunded_amount_pence = case when ${refund.status === 'succeeded'} then ${refund.amount} else stripe_refunded_amount_pence end,
        status = case when ${succeeded} then 'refunded' else status end,
        seller_funds_status = case when ${succeeded} then 'refunded' else seller_funds_status end,
        shipping_funds_status = case when ${succeeded} then 'refunded' else shipping_funds_status end
      where id = ${order.id}
    `;
    if (refund.status === 'failed' || refund.status === 'canceled') {
      return NextResponse.json({error: 'Stripe did not complete the refund. Check the connected account in Stripe Dashboard.', refundId: refund.id}, {status: 502});
    }
    return NextResponse.json({refundId: refund.id, amount: refund.amount, status: refund.status, message: refund.status === 'succeeded' ? 'Stripe refund submitted successfully.' : 'Stripe accepted the refund and is processing it.'});
  } catch (error) {
    console.error('Stripe direct-charge refund failed', error);
    return NextResponse.json({error: error instanceof Error ? error.message : 'Stripe could not issue this refund. Check the payment and any active dispute in Stripe Dashboard.'}, {status: 502});
  }
}