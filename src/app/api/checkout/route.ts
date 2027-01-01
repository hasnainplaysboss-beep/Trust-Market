import {NextRequest, NextResponse} from 'next/server';
import Stripe from 'stripe';
import {z} from 'zod';
import {sql} from '@/lib/db';
import {requireUser} from '@/lib/session';
import {stripeClient, stripePublishableKey, STRIPE_V2_API_VERSION} from '@/lib/stripe';

export const runtime = 'nodejs';
const schema = z.object({
  listingId: z.string().uuid(),
  deliveryAddressId: z.string().uuid(),
  offerId: z.string().uuid().optional(),
});
const BUYER_PROTECTION_BPS = 479;
const MINIMUM_ITEM_SUBTOTAL_PENCE = 650;

export async function POST(req: NextRequest) {
  let order: {id: string; listing_id: string; seller_id: string} | null = null;
  let createdPaymentIntentId: string | null = null;
  let stripe: Stripe | null = null;

  try {
    const user = await requireUser();
    if (!user) return NextResponse.json({error: 'Sign in required'}, {status: 401});
    let body: unknown;
    try { body = await req.json(); }
    catch { return NextResponse.json({error: 'Invalid checkout request body.'}, {status: 400}); }
    const parsed = schema.safeParse(body);
    if (!parsed.success) return NextResponse.json({error: parsed.error.flatten()}, {status: 400});
    const input = parsed.data;

    const addresses = await sql`
      select id from addresses where id = ${input.deliveryAddressId} and user_id = ${user.id} limit 1
    `;
    if (!addresses.length) return NextResponse.json({error: 'Choose a saved UK delivery address.'}, {status: 400});

    const orders = await sql`
      with reserved as (
        update listings
        set status = 'reserved'
        where id = ${input.listingId}
          and status = 'active'
          and shipping_price_pence is not null
          and seller_id <> ${user.id}
          and coalesce((
            select amount_pence from offers ofr
            where ofr.id = ${input.offerId ?? null}
              and ofr.listing_id = listings.id
              and ofr.buyer_id = ${user.id}
              and ofr.status = 'accepted'
          ), price_pence) >= ${MINIMUM_ITEM_SUBTOTAL_PENCE}
          and (
            ${input.offerId ?? null}::uuid is null
            or exists (
              select 1 from offers ofr
              where ofr.id = ${input.offerId ?? null}
                and ofr.listing_id = listings.id
                and ofr.buyer_id = ${user.id}
                and ofr.status = 'accepted'
            )
          )
        returning id, seller_id, price_pence, shipping_price_pence, parcel_size,
          coalesce((
            select amount_pence from offers ofr
            where ofr.id = ${input.offerId ?? null}
              and ofr.listing_id = listings.id
              and ofr.buyer_id = ${user.id}
              and ofr.status = 'accepted'
          ), price_pence) as agreed_price_pence
      ),
      created as (
        insert into orders(
          listing_id, buyer_id, seller_id, delivery_address_id,
          item_price_pence, shipping_pence, protection_pence,
          carrier, parcel_size, status, seller_funds_status, shipping_funds_status
        )
        select id, ${user.id}, seller_id, ${input.deliveryAddressId},
          agreed_price_pence, shipping_price_pence,
          round(agreed_price_pence * ${BUYER_PROTECTION_BPS} / 10000.0)::integer,
          'manual', parcel_size, 'awaiting_payment', 'pending', 'pending'
        from reserved
        returning id, listing_id, seller_id, item_price_pence, shipping_pence, protection_pence
      )
      select * from created
    `;

    if (!orders.length) {
      return NextResponse.json({error: 'Checkout could not start. The item subtotal must be at least £6.50, excluding shipping and buyer protection, and the listing or accepted offer must still be valid.'}, {status: 409});
    }

    order = {id: orders[0].id, listing_id: orders[0].listing_id, seller_id: orders[0].seller_id};
    const itemPence = Number(orders[0].item_price_pence);
    const shippingPence = Number(orders[0].shipping_pence);
    const protectionPence = Number(orders[0].protection_pence);
    const total = itemPence + shippingPence + protectionPence;
    // Conservative UK domestic-card fee floor: 1.5% of the full charge + 20p.
    // Reject checkout if buyer protection would not cover this estimated processing fee.
    const estimatedStripeFeePence = Math.ceil(total * 0.015 + 20);
    if (protectionPence < estimatedStripeFeePence) {
      throw new Error('This order is below our minimum for secure checkout. The buyer-protection fee must cover the estimated card-processing fee.');
    }
    if (!Number.isSafeInteger(itemPence) || itemPence <= 0 ||
        !Number.isSafeInteger(shippingPence) || shippingPence < 0 ||
        !Number.isSafeInteger(protectionPence) || protectionPence < 0 ||
        !Number.isSafeInteger(total) || total <= 0 || protectionPence > total) {
      throw new Error('Order contains invalid or unsafe payment amounts.');
    }

    const sellers = await sql`select stripe_account_id from users where id = ${order.seller_id} limit 1`;
    const accountId = sellers[0]?.stripe_account_id as string | null;
    if (!accountId) throw new Error('This seller has not connected a Stripe account yet. Please try another listing later.');

    stripe = stripeClient();
    const account = await stripe.v2.core.accounts.retrieve(accountId, {
      include: ['configuration.merchant'],
    }, {apiVersion: STRIPE_V2_API_VERSION});
    const capabilityStatus = account.configuration?.merchant?.capabilities?.card_payments?.status;
    if (capabilityStatus !== 'active') {
      throw new Error('This seller is still completing Stripe verification and cannot accept card payments yet.');
    }

    const publishableKey = stripePublishableKey();
    // Persist the seller context before creating the PaymentIntent so a webhook
    // can still reconcile the order if the following database write is interrupted.
    await sql`update orders set stripe_connected_account_id = ${accountId} where id = ${order.id} and status = 'awaiting_payment'`;
    const intent = await stripe.paymentIntents.create({
      amount: total,
      currency: 'gbp',
      automatic_payment_methods: {enabled: true},
      ...(protectionPence > 0 ? {application_fee_amount: protectionPence} : {}),
      receipt_email: user.email,
      description: 'Trust Market order ' + order.id,
      metadata: {
        orderId: order.id,
        listingId: order.listing_id,
        sellerId: order.seller_id,
        buyerId: user.id,
        platform: 'trust-market',
      },
    }, {
      stripeAccount: accountId,
      idempotencyKey: 'trust-market-direct-payment-' + order.id,
    });
    createdPaymentIntentId = intent.id;

    if (!intent.client_secret) throw new Error('Stripe did not return a PaymentIntent client secret.');
    await sql`
      update orders set
        stripe_payment_intent_id = ${intent.id},
        stripe_connected_account_id = ${accountId},
        stripe_payment_status = ${intent.status},
        stripe_refunded_amount_pence = 0
      where id = ${order.id} and status = 'awaiting_payment'
    `;

    return NextResponse.json({
      orderId: order.id,
      clientSecret: intent.client_secret,
      publishableKey,
      connectedAccountId: accountId,
      amounts: {item: itemPence, shipping: shippingPence, protection: protectionPence, total},
      currency: 'gbp',
      status: intent.status,
    }, {status: 201});
  } catch (error) {
    console.error('Direct-charge checkout creation failed', error);
    if (order && !createdPaymentIntentId) {
      const cleanup = await Promise.allSettled([
        sql`update orders set status = 'cancelled' where id = ${order.id} and status = 'awaiting_payment'`,
        sql`update listings set status = 'active' where id = ${order.listing_id} and status = 'reserved'`,
      ]);
      for (const result of cleanup) if (result.status === 'rejected') console.error('Checkout reservation cleanup failed', result.reason);
    }
    const isCardError = Boolean(error && typeof error === 'object' && 'type' in error && (error as {type?: string}).type === 'StripeCardError');
    const message = isCardError && error instanceof Error ? error.message :
      error instanceof Error ? error.message : 'We could not start secure checkout. Please try again shortly.';
    return NextResponse.json({error: message}, {status: isCardError ? 402 : 502});
  }
}