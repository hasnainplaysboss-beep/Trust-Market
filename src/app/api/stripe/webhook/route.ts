import {NextRequest, NextResponse} from 'next/server';
import Stripe from 'stripe';
import {sql} from '@/lib/db';
import {stripeClient, stripeWebhookSecret, stripeThinWebhookSecret, STRIPE_V2_API_VERSION} from '@/lib/stripe';

export const runtime = 'nodejs';

async function claimEvent(eventId: string, eventType: string, accountId: string | null, payload: unknown) {
  const inserted = await sql`
    insert into stripe_connect_events(event_id, event_type, account_id, payload)
    values(${eventId}, ${eventType}, ${accountId}, ${JSON.stringify(payload)}::jsonb)
    on conflict(event_id) do nothing returning event_id
  `;
  if (inserted.length) return true;
  const existing = await sql`select processed_at from stripe_connect_events where event_id = ${eventId} limit 1`;
  if (existing[0]?.processed_at) return false;
  throw new Error('This Stripe event is already being processed; retry it.');
}
async function finishEvent(eventId: string) {
  await sql`update stripe_connect_events set processed_at = now() where event_id = ${eventId}`;
}
async function releaseFailedEvent(eventId: string) {
  await sql`delete from stripe_connect_events where event_id = ${eventId} and processed_at is null`;
}
function objectId(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && 'id' in value && typeof (value as {id?: unknown}).id === 'string') return (value as {id: string}).id;
  return null;
}
async function refreshV2Account(accountId: string) {
  const account = await stripeClient().v2.core.accounts.retrieve(accountId, {
    include: ['configuration.merchant', 'configuration.customer', 'requirements'],
  }, {apiVersion: STRIPE_V2_API_VERSION});
  const status = account.configuration?.merchant?.capabilities?.card_payments?.status || 'pending';
  await sql`
    update users set stripe_account_version = 'v2',
      stripe_account_capability_status = ${status},
      stripe_account_requirements = ${JSON.stringify(account.requirements || {})}::jsonb,
      stripe_account_updated_at = now()
    where stripe_account_id = ${accountId}
  `;
}
async function processThinNotification(notification: any, body: string) {
  const eventId = String(notification.id || '');
  const eventType = String(notification.type || '');
  if (!eventId || !eventType) throw new Error('Thin event is missing its ID or type.');
  let accountId: string | null = notification.related_object?.id || null;
  if (eventType.startsWith('v2.core.account') && !accountId && typeof notification.fetchRelatedObject === 'function') {
    const related = await notification.fetchRelatedObject() as {id?: string} | null;
    accountId = related?.id || null;
  }
  const claimed = await claimEvent(eventId, eventType, accountId, {id: eventId, type: eventType, accountId});
  if (!claimed) return NextResponse.json({received: true, duplicate: true});
  try {
    if (eventType === 'v2.core.account.updated' ||
        eventType === 'v2.core.account[requirements].updated' ||
        (eventType.startsWith('v2.core.account') && eventType.includes('capability_status_updated'))) {
      if (!accountId) throw new Error('Stripe account thin event did not include its related account ID.');
      await refreshV2Account(accountId);
    }
    await finishEvent(eventId);
    return NextResponse.json({received: true});
  } catch (error) {
    await releaseFailedEvent(eventId);
    throw error;
  }
}
async function processSnapshotEvent(event: Stripe.Event) {
  const accountId = event.account || null;
  const claimed = await claimEvent(event.id, event.type, accountId, {id: event.id, type: event.type, accountId});
  if (!claimed) return NextResponse.json({received: true, duplicate: true});
  try {
    if (event.type === 'payment_intent.succeeded') {
      const intent = event.data.object as Stripe.PaymentIntent;
      const orderId = intent.metadata?.orderId;
      if (orderId) {
        if (!accountId) throw new Error('Direct-charge payment event is missing connected account context.');
        const chargeId = objectId(intent.latest_charge);
        const orders = await sql`
          update orders set status = 'paid', stripe_payment_intent_id = ${intent.id},
            stripe_charge_id = ${chargeId}, stripe_payment_status = 'succeeded',
            seller_funds_status = 'eligible',
            shipping_funds_status = case when shipping_pence > 0 then 'eligible' else shipping_funds_status end
          where id = ${orderId} and stripe_connected_account_id = ${accountId}
          returning id, listing_id, buyer_id, seller_id
        `;
        if (!orders.length) throw new Error('Paid PaymentIntent did not match a Trust Market order and connected seller.');
        const order = orders[0];
        await sql`update listings set status = 'sold' where id = ${order.listing_id} and status = 'reserved'`;
        const conversations = await sql`
          insert into conversations(order_id, listing_id, buyer_id, seller_id)
          values(${order.id}, ${order.listing_id}, ${order.buyer_id}, ${order.seller_id})
          on conflict(listing_id, buyer_id) do update
            set order_id = coalesce(conversations.order_id, excluded.order_id)
          returning id
        `;
        await sql`
          insert into messages(conversation_id, sender_id, body, message_type)
          select ${conversations[0].id}, null,
            'Payment received. The seller has been credited through their connected Stripe account. The seller will arrange postage and add tracking details here. Buyer receipt confirmation updates the order status; Stripe controls seller settlement and bank payouts.',
            'system'
          where not exists(select 1 from messages where conversation_id = ${conversations[0].id} and body like 'Payment received.%')
        `;
      }
    } else if (event.type === 'payment_intent.payment_failed') {
      const intent = event.data.object as Stripe.PaymentIntent;
      const orderId = intent.metadata?.orderId;
      if (orderId && accountId) {
        await sql`update orders set stripe_payment_status = ${intent.status} where id = ${orderId} and stripe_connected_account_id = ${accountId}`;
      }
    } else if (event.type === 'charge.refunded') {
      const charge = event.data.object as Stripe.Charge;
      const intentId = objectId(charge.payment_intent);
      if (intentId) {
        const fullyRefunded = charge.refunded || charge.amount_refunded >= charge.amount;
        await sql`
          update orders set stripe_refunded_amount_pence = ${charge.amount_refunded},
            stripe_refund_id = ${charge.refunds?.data?.[0]?.id || null},
            status = case when ${fullyRefunded} then 'refunded' else status end,
            seller_funds_status = case when ${fullyRefunded} then 'refunded' else seller_funds_status end,
            shipping_funds_status = case when ${fullyRefunded} then 'refunded' else shipping_funds_status end
          where stripe_payment_intent_id = ${intentId}
            and (${accountId}::text is null or stripe_connected_account_id = ${accountId})
        `;
        if (fullyRefunded) {
          await sql`update disputes set status = 'refunded', resolved_at = now() where order_id in (select id from orders where stripe_payment_intent_id = ${intentId}) and status = 'resolved_buyer'`;
        }
      }
    } else if (event.type === 'charge.dispute.created') {
      const dispute = event.data.object as Stripe.Dispute;
      const intentId = objectId(dispute.payment_intent);
      if (intentId) {
        const matched = await sql`
          update orders set status = 'disputed', stripe_dispute_id = ${dispute.id},
            seller_funds_status = 'paused',
            shipping_funds_status = case when shipping_pence > 0 then 'paused' else shipping_funds_status end
          where stripe_payment_intent_id = ${intentId}
            and (${accountId}::text is null or stripe_connected_account_id = ${accountId})
          returning id, buyer_id
        `;
        if (matched.length) {
          await sql`
            insert into disputes(order_id, opened_by, reason)
            select ${matched[0].id}, ${matched[0].buyer_id}, ${'Stripe card dispute created: ' + (dispute.reason || 'reason not supplied')}
            where not exists(select 1 from disputes where order_id = ${matched[0].id} and status in('open', 'under_review'))
          `;
        }
      }
    } else if (event.type === 'payout.failed') {
      const payout = event.data.object as Stripe.Payout;
      if (accountId) {
        await sql`
          update users set stripe_last_payout_failure_at = now(),
            stripe_last_payout_failure_code = ${payout.failure_code || 'unknown'}
          where stripe_account_id = ${accountId}
        `;
      }
    }
    await finishEvent(event.id);
    return NextResponse.json({received: true});
  } catch (error) {
    await releaseFailedEvent(event.id);
    throw error;
  }
}

export async function POST(req: NextRequest) {
  const signature = req.headers.get('stripe-signature');
  if (!signature) return NextResponse.json({error: 'Missing Stripe signature'}, {status: 400});
  const body = await req.text();
  let parsed: {object?: string};
  try { parsed = JSON.parse(body) as {object?: string}; }
  catch { return NextResponse.json({error: 'Invalid webhook payload'}, {status: 400}); }

  if (parsed.object === 'v2.core.event') {
    let notification: any;
    try {
      notification = stripeClient().parseEventNotification(body, signature, stripeThinWebhookSecret());
    } catch (error) {
      console.error('Stripe thin-event signature verification failed', error);
      return NextResponse.json({error: 'Invalid Stripe thin-event signature'}, {status: 400});
    }
    try { return await processThinNotification(notification, body); }
    catch (error) {
      console.error('Stripe thin-event processing failed', error);
      return NextResponse.json({error: 'Thin event processing failed; Stripe can retry this event.'}, {status: 500});
    }
  }

  let event: Stripe.Event;
  try { event = stripeClient().webhooks.constructEvent(body, signature, stripeWebhookSecret()); }
  catch (error) {
    console.error('Stripe snapshot signature verification failed', error);
    return NextResponse.json({error: 'Invalid Stripe snapshot signature'}, {status: 400});
  }
  try { return await processSnapshotEvent(event); }
  catch (error) {
    console.error('Stripe snapshot event processing failed', error);
    return NextResponse.json({error: 'Webhook processing failed; Stripe can retry this event.'}, {status: 500});
  }
}