import {NextResponse} from "next/server";
import {createHash} from "node:crypto";
import Stripe from "stripe";
import {sql} from "@/lib/db";
import {requireUser} from "@/lib/session";
import {stripeClient} from "@/lib/stripe";

export const runtime="nodejs";
type Component={order_id:string;component:"item"|"shipping";amount_pence:number};
function stripeCode(error:unknown){if(error&&typeof error==="object"&&"code" in error)return String((error as {code?:unknown}).code||"");return "";}
function parseComponents(value:unknown):Component[] {
  if(Array.isArray(value))return value as Component[];
  if(typeof value==="string"){try{const parsed=JSON.parse(value);return Array.isArray(parsed)?parsed as Component[]:[];}catch{return [];}}
  return [];
}

export async function POST() {
  const user=await requireUser();
  if(!user)return NextResponse.json({error:"Sign in required"},{status:401});
  let stripe:Stripe;
  try{stripe=stripeClient();}catch(error){return NextResponse.json({error:error instanceof Error?error.message:"Stripe test mode is not configured."},{status:503});}
  try {
    const users=await sql`select stripe_account_id from users where id=${user.id} limit 1`;
    const accountId=users[0]?.stripe_account_id as string|undefined;
    if(!accountId)return NextResponse.json({error:"Set up your Stripe seller account first."},{status:409});
    const account=await stripe.accounts.retrieve(accountId);
    if(account.capabilities?.transfers!=="active"||!account.payouts_enabled)return NextResponse.json({error:"Finish Stripe identity and bank verification before withdrawing. Your seller account is not payout-ready yet."},{status:409});

    const legacyPending=await sql`select id from seller_payouts where seller_id=${user.id} and status='pending' and components is null and stripe_payout_id is null order by created_at asc limit 1`;
    if(legacyPending.length)return NextResponse.json({error:"A previous withdrawal is still being reconciled. Please contact support before starting another withdrawal."},{status:409});

    const pending=await sql`
      select id,idempotency_key,stripe_payout_id,status,payout_method,amount_pence,components
      from seller_payouts where seller_id=${user.id} and status='pending' and components is not null
      order by created_at asc limit 1
    `;
    let ledger=pending[0];
    if(ledger?.stripe_payout_id)return NextResponse.json({payoutId:ledger.stripe_payout_id,amountPence:Number(ledger.amount_pence),method:ledger.payout_method||"standard",status:ledger.status});

    let components:Component[];
    if(ledger)components=parseComponents(ledger.components);
    else {
      const eligible=await sql`
        select * from (
          select o.id::text as order_id,'item'::text as component,o.item_price_pence::int as amount_pence,
            o.stripe_payment_intent_id,o.stripe_transfer_id as existing_transfer_id
          from orders o
          where o.seller_id=${user.id} and o.status='completed' and o.seller_funds_status='eligible'
            and o.item_price_pence>0 and o.stripe_payment_intent_id is not null
            and not exists(select 1 from disputes d where d.order_id=o.id and d.status in('open','under_review','resolved_buyer','refunded'))
          union all
          select o.id::text as order_id,'shipping'::text as component,o.shipping_pence::int as amount_pence,
            o.stripe_payment_intent_id,o.shipping_stripe_transfer_id as existing_transfer_id
          from orders o
          where o.seller_id=${user.id} and o.shipping_funds_status='eligible'
            and o.status in('paid','in_transit','delivered','completed') and o.shipping_pence>0
            and o.stripe_payment_intent_id is not null
            and not exists(select 1 from disputes d where d.order_id=o.id and d.status in('open','under_review','resolved_buyer','refunded'))
        ) eligible order by order_id,component
      `;
      components=eligible.map((row:any)=>({order_id:String(row.order_id),component:row.component as "item"|"shipping",amount_pence:Number(row.amount_pence)}));
      if(!components.length)return NextResponse.json({error:"There is no shipping balance or confirmed item balance ready to withdraw."},{status:409});
    }
    if(!components.length)return NextResponse.json({error:"The saved withdrawal batch has no valid balance components. Contact support."},{status:409});
    const amountPence=components.reduce((sum,c)=>sum+Number(c.amount_pence),0);
    if(!Number.isSafeInteger(amountPence)||amountPence<=0)return NextResponse.json({error:"The withdrawal amount is invalid."},{status:409});
    const orderIds=[...new Set(components.map(c=>c.order_id))].sort();

    const safeBatch=await sql`
      select count(*)::int as count
      from jsonb_to_recordset(${JSON.stringify(components)}::jsonb) as c(order_id text,component text,amount_pence integer)
      join orders o on o.id::text=c.order_id and o.seller_id=${user.id}
      where (
        (c.component='shipping' and o.shipping_funds_status='eligible' and o.shipping_pence=c.amount_pence and o.status in('paid','in_transit','delivered','completed'))
        or
        (c.component='item' and o.seller_funds_status='eligible' and o.item_price_pence=c.amount_pence and o.status='completed')
      )
      and not exists(select 1 from disputes d where d.order_id=o.id and d.status in('open','under_review','resolved_buyer','refunded'))
    `;
    if(Number(safeBatch[0]?.count||0)!==components.length)return NextResponse.json({error:"A dispute or order change paused part of this withdrawal. No bank payout was sent."},{status:409});

    for(const component of components) {
      const rows=await sql`
        select stripe_payment_intent_id,stripe_transfer_id,shipping_stripe_transfer_id
        from orders where id=${component.order_id} and seller_id=${user.id} limit 1
      `;
      if(!rows.length||!rows[0].stripe_payment_intent_id)throw new Error("A paid order is missing its Stripe payment reference.");
      const existing=component.component==="item"?rows[0].stripe_transfer_id:rows[0].shipping_stripe_transfer_id;
      if(existing)continue;
      const intent=await stripe.paymentIntents.retrieve(rows[0].stripe_payment_intent_id);
      const chargeId=typeof intent.latest_charge==="string"?intent.latest_charge:intent.latest_charge?.id;
      if(!chargeId)throw new Error("The paid order has no Stripe charge to transfer against.");
      const transfer=await stripe.transfers.create({
        amount:Number(component.amount_pence),currency:"gbp",destination:accountId,source_transaction:chargeId,
        transfer_group:"TRUST_MARKET_ORDER_"+component.order_id,
        metadata:{orderId:component.order_id,sellerId:user.id,component:component.component}
      },{idempotencyKey:"trust-market-"+component.component+"-transfer-"+component.order_id});
      if(component.component==="item")await sql`update orders set stripe_transfer_id=${transfer.id} where id=${component.order_id} and seller_id=${user.id} and stripe_transfer_id is null`;
      else await sql`update orders set shipping_stripe_transfer_id=${transfer.id} where id=${component.order_id} and seller_id=${user.id} and shipping_stripe_transfer_id is null`;
    }

    const safeAfterTransfer=await sql`
      select count(*)::int as count
      from jsonb_to_recordset(${JSON.stringify(components)}::jsonb) as c(order_id text,component text,amount_pence integer)
      join orders o on o.id::text=c.order_id and o.seller_id=${user.id}
      where (
        (c.component='shipping' and o.shipping_funds_status='eligible' and o.shipping_pence=c.amount_pence and o.status in('paid','in_transit','delivered','completed'))
        or
        (c.component='item' and o.seller_funds_status='eligible' and o.item_price_pence=c.amount_pence and o.status='completed')
      )
      and not exists(select 1 from disputes d where d.order_id=o.id and d.status in('open','under_review','resolved_buyer','refunded'))
    `;
    if(Number(safeAfterTransfer[0]?.count||0)!==components.length)return NextResponse.json({error:"A dispute or order change paused this withdrawal. The transfer remains in your connected Stripe balance; no bank payout was sent."},{status:409});

    if(!ledger) {
      const componentJson=JSON.stringify(components);
      const digest=createHash("sha256").update(user.id+":"+componentJson).digest("hex");
      const attempts=await sql`select count(*)::int as count from seller_payouts where seller_id=${user.id} and components=${componentJson}::jsonb`;
      const idempotencyKey="trust-market-components-payout-"+digest+"-"+Number(attempts[0]?.count||0);
      const inserted=await sql`
        insert into seller_payouts(seller_id,amount_pence,payout_method,status,order_ids,components,idempotency_key)
        values(${user.id},${amountPence},'standard','pending',${JSON.stringify(orderIds)}::jsonb,${componentJson}::jsonb,${idempotencyKey})
        on conflict(idempotency_key) do nothing
        returning id,idempotency_key,stripe_payout_id,status,payout_method,amount_pence,components
      `;
      ledger=inserted[0]||(await sql`select id,idempotency_key,stripe_payout_id,status,payout_method,amount_pence,components from seller_payouts where idempotency_key=${idempotencyKey} limit 1`)[0];
    }
    if(!ledger)return NextResponse.json({error:"Could not create a withdrawal record. No bank payout was sent."},{status:500});

    const balance=await stripe.balance.retrieve({}, {stripeAccount:accountId});
    const availablePence=balance.available.filter(b=>b.currency==="gbp").reduce((sum,b)=>sum+b.amount,0);
    if(availablePence<amountPence)return NextResponse.json({error:"The sale funds have reached Stripe, but your connected Stripe balance is not yet available for bank payout. Your balance remains recorded; try again when Stripe releases the funds."},{status:409});

    let payout:Stripe.Payout;let method:"instant"|"standard"="instant";
    try {payout=await stripe.payouts.create({amount:amountPence,currency:"gbp",method:"instant"},{stripeAccount:accountId,idempotencyKey:ledger.idempotency_key+"-instant"});}
    catch(error) {
      const code=stripeCode(error).toLowerCase();const message=error instanceof Error?error.message.toLowerCase():"";
      if(!code.includes("instant")&&!message.includes("instant payout"))throw error;
      method="standard";
      payout=await stripe.payouts.create({amount:amountPence,currency:"gbp",method:"standard"},{stripeAccount:accountId,idempotencyKey:ledger.idempotency_key+"-standard"});
    }
    const payoutStatus=payout.status==="paid"?"paid":payout.status==="failed"?"failed":payout.status==="canceled"?"cancelled":"pending";
    await sql`update seller_payouts set stripe_payout_id=${payout.id},amount_pence=${amountPence},payout_method=${method},status=${payoutStatus},paid_at=case when ${payoutStatus}='paid' then now() else paid_at end where id=${ledger.id}`;
    if(payoutStatus==="failed"||payoutStatus==="cancelled") {
      for(const c of components) {
        if(c.component==="item")await sql`update orders set seller_funds_status=case when exists(select 1 from disputes d where d.order_id=orders.id and d.status in('open','under_review','resolved_buyer','refunded')) then 'paused' else 'eligible' end,manual_payout_reference=null where id=${c.order_id} and seller_id=${user.id}`;
        else await sql`update orders set shipping_funds_status=case when exists(select 1 from disputes d where d.order_id=orders.id and d.status in('open','under_review','resolved_buyer','refunded')) then 'paused' else 'eligible' end,shipping_payout_reference=null where id=${c.order_id} and seller_id=${user.id}`;
      }
      return NextResponse.json({error:"Stripe could not complete this payout. Your funds remain in your connected Stripe balance and can be retried.",payoutId:payout.id,status:payout.status},{status:502});
    }
    for(const c of components) {
      if(c.component==="item")await sql`update orders set seller_funds_status='transferred',manual_payout_reference=${payout.id} where id=${c.order_id} and seller_id=${user.id} and seller_funds_status='eligible'`;
      else await sql`update orders set shipping_funds_status='transferred',shipping_payout_reference=${payout.id} where id=${c.order_id} and seller_id=${user.id} and shipping_funds_status='eligible'`;
    }
    return NextResponse.json({payoutId:payout.id,amountPence,method,status:payout.status,components});
  } catch(error) {
    console.error("Stripe Connect withdrawal failed",error);
    return NextResponse.json({error:error instanceof Error?error.message:"Stripe could not start this withdrawal. No success has been assumed."},{status:502});
  }
}