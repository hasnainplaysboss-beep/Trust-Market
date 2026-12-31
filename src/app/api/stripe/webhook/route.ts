import {NextRequest, NextResponse} from "next/server";
import Stripe from "stripe";
import {sql} from "@/lib/db";
import {stripeClient, stripeWebhookSecret} from "@/lib/stripe";

export const runtime = "nodejs";
export async function POST(req:NextRequest) {
  const signature=req.headers.get("stripe-signature");
  if(!signature)return NextResponse.json({error:"Missing Stripe signature"},{status:400});
  let event:Stripe.Event;
  try {event=stripeClient().webhooks.constructEvent(await req.text(),signature,stripeWebhookSecret());}
  catch(error){console.error("Stripe webhook signature verification failed",error);return NextResponse.json({error:"Invalid webhook signature or test webhook configuration"},{status:400});}
  const inserted=await sql`insert into payment_events(stripe_event_id,event_type,payload) values(${event.id},${event.type},${JSON.stringify(event)}::jsonb) on conflict(stripe_event_id) do nothing returning id`;
  if(!inserted.length)return NextResponse.json({received:true,duplicate:true});
  try {
    if(event.type==="checkout.session.completed"||event.type==="checkout.session.async_payment_succeeded") {
      const session=event.data.object as Stripe.Checkout.Session;
      if(session.payment_status!=="paid")return NextResponse.json({received:true,paymentPending:true});
      const orderId=session.metadata?.orderId||session.client_reference_id;
      if(!orderId)throw new Error("Paid Checkout Session is missing its Trust Market order reference.");
      const paymentIntentId=typeof session.payment_intent==="string"?session.payment_intent:session.payment_intent?.id??null;
      const orders=await sql`
        update orders set status='paid',stripe_payment_intent_id=coalesce(${paymentIntentId},stripe_payment_intent_id),
          shipping_funds_status=case when shipping_pence>0 then 'eligible' else 'pending' end
        where id=${orderId} and status in('awaiting_payment','paid')
        returning id,listing_id,buyer_id,seller_id
      `;
      if(!orders.length)throw new Error("Paid Stripe session references an unknown or non-payable order.");
      const order=orders[0];
      await sql`update listings set status='sold' where id=${order.listing_id} and status='reserved'`;
      const conversations=await sql`
        insert into conversations(order_id,listing_id,buyer_id,seller_id) values(${order.id},${order.listing_id},${order.buyer_id},${order.seller_id})
        on conflict(listing_id,buyer_id) do update set order_id=coalesce(conversations.order_id,excluded.order_id) returning id
      `;
      await sql`
        insert into messages(conversation_id,sender_id,body,message_type)
        select ${conversations[0].id},null,'Payment received. The shipping amount is now in the seller’s withdrawable Trust Market balance. The seller will arrange postage and add tracking details here. Item proceeds remain pending until you confirm receipt and no dispute is active.','system'
        where not exists(select 1 from messages where conversation_id=${conversations[0].id} and body like 'Payment received.%')
      `;
    } else if(event.type==="checkout.session.expired"||event.type==="checkout.session.async_payment_failed") {
      const session=event.data.object as Stripe.Checkout.Session;const orderId=session.metadata?.orderId||session.client_reference_id;
      if(orderId){const orders=await sql`update orders set status='cancelled' where id=${orderId} and status='awaiting_payment' returning listing_id`;if(orders.length)await sql`update listings set status='active' where id=${orders[0].listing_id} and status='reserved'`;}
    } else if(event.type==="payout.paid"||event.type==="payout.failed"||event.type==="payout.canceled") {
      const payout=event.data.object as Stripe.Payout;
      const payoutStatus=event.type==="payout.paid"?"paid":event.type==="payout.canceled"?"cancelled":"failed";
      await sql`update seller_payouts set status=${payoutStatus},paid_at=case when ${payoutStatus}='paid' then now() else paid_at end where stripe_payout_id=${payout.id}`;
      if(payoutStatus!=="paid") {
        await sql`
          update orders o set
            seller_funds_status=case when c.component='item' then case when exists(select 1 from disputes d where d.order_id=o.id and d.status in('open','under_review','resolved_buyer','refunded')) then 'paused' else 'eligible' end else o.seller_funds_status end,
            shipping_funds_status=case when c.component='shipping' then case when exists(select 1 from disputes d where d.order_id=o.id and d.status in('open','under_review','resolved_buyer','refunded')) then 'paused' else 'eligible' end else o.shipping_funds_status end,
            manual_payout_reference=case when c.component='item' then null else o.manual_payout_reference end,
            shipping_payout_reference=case when c.component='shipping' then null else o.shipping_payout_reference end
          from seller_payouts p cross join lateral jsonb_to_recordset(coalesce(p.components,'[]'::jsonb)) as c(order_id text,component text,amount_pence integer)
          where p.stripe_payout_id=${payout.id} and o.id::text=c.order_id and o.seller_id=p.seller_id
        `;
        await sql`
          update orders o set seller_funds_status=case when exists(select 1 from disputes d where d.order_id=o.id and d.status in('open','under_review','resolved_buyer','refunded')) then 'paused' else 'eligible' end,manual_payout_reference=null
          from seller_payouts p where p.stripe_payout_id=${payout.id} and p.components is null
            and o.id::text in(select jsonb_array_elements_text(p.order_ids))
        `;
      }
    }
    return NextResponse.json({received:true});
  } catch(error) {
    await sql`delete from payment_events where stripe_event_id=${event.id}`;
    console.error("Stripe webhook processing failed",error);
    return NextResponse.json({error:"Webhook processing failed; Stripe can retry this event."},{status:500});
  }
}