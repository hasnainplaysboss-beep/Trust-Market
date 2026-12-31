import {NextResponse} from "next/server";
import {createHash} from "node:crypto";
import Stripe from "stripe";
import {sql} from "@/lib/db";
import {requireUser} from "@/lib/session";
import {stripeClient} from "@/lib/stripe";

export const runtime="nodejs";
function stripeCode(error:unknown) {
  if(error&&typeof error==="object"&&"code" in error)return String((error as {code?:unknown}).code||"");
  return "";
}

export async function POST() {
  const user=await requireUser();
  if(!user)return NextResponse.json({error:"Sign in required"},{status:401});
  let stripe;
  try {stripe=stripeClient();}
  catch(error){return NextResponse.json({error:error instanceof Error?error.message:"Stripe test mode is not configured."},{status:503});}

  try {
    const users=await sql`select stripe_account_id from users where id=${user.id} limit 1`;
    const accountId=users[0]?.stripe_account_id as string|undefined;
    if(!accountId)return NextResponse.json({error:"Set up your Stripe seller account first."},{status:409});
    const account=await stripe.accounts.retrieve(accountId);
    if(account.capabilities?.transfers!=="active"||!account.payouts_enabled) {
      return NextResponse.json({error:"Finish Stripe identity and bank verification before withdrawing. Your seller account is not payout-ready yet."},{status:409});
    }

    await sql`
      update orders o set seller_funds_status='transferred',manual_payout_reference=p.stripe_payout_id
      from seller_payouts p
      where p.seller_id=${user.id} and p.status='paid' and p.stripe_payout_id is not null
        and p.order_ids @> jsonb_build_array(o.id::text)
        and o.seller_id=${user.id} and o.seller_funds_status='eligible'
    `;

    const pending=await sql`
      select id,idempotency_key,stripe_payout_id,status,payout_method,amount_pence,jsonb_array_length(order_ids) as order_count
      from seller_payouts where seller_id=${user.id} and status='pending'
      order by created_at asc limit 1
    `;
    let ledger=pending[0];
    let orderIds:string[]=[];
    let amountPence=0;

    if(ledger?.stripe_payout_id) {
      await sql`
        update orders o set seller_funds_status='transferred',manual_payout_reference=${ledger.stripe_payout_id}
        where o.seller_id=${user.id} and o.seller_funds_status='eligible'
          and o.id::text in(select jsonb_array_elements_text(order_ids) from seller_payouts where id=${ledger.id})
      `;
      return NextResponse.json({payoutId:ledger.stripe_payout_id,amountPence:Number(ledger.amount_pence),method:ledger.payout_method||"standard",status:ledger.status});
    }

    let batchOrders;
    if(ledger) {
      batchOrders=await sql`
        select o.id,o.item_price_pence,o.stripe_payment_intent_id,o.stripe_transfer_id
        from orders o
        where o.seller_id=${user.id}
          and o.id::text in(select jsonb_array_elements_text(order_ids) from seller_payouts where id=${ledger.id})
          and o.status='completed' and o.seller_funds_status='eligible'
          and not exists(select 1 from disputes d where d.order_id=o.id and d.status in('open','under_review','resolved_buyer','refunded'))
      `;
      orderIds=batchOrders.map(o=>String(o.id)).sort();
      amountPence=Number(ledger.amount_pence);
      if(batchOrders.length!==Number(ledger.order_count))return NextResponse.json({error:"The existing withdrawal batch is paused because an order is disputed or no longer eligible."},{status:409});
    } else {
      batchOrders=await sql`
        select o.id,o.item_price_pence,o.stripe_payment_intent_id,o.stripe_transfer_id
        from orders o
        where o.seller_id=${user.id} and o.status='completed' and o.seller_funds_status='eligible'
          and o.stripe_payment_intent_id is not null
          and not exists(select 1 from disputes d where d.order_id=o.id and d.status in('open','under_review','resolved_buyer','refunded'))
        order by o.created_at asc
      `;
      if(!batchOrders.length)return NextResponse.json({error:"There is no confirmed, undisputed seller balance ready to withdraw."},{status:409});
      orderIds=batchOrders.map(o=>String(o.id)).sort();

      for(const order of batchOrders) {
        if(order.stripe_transfer_id)continue;
        const intent=await stripe.paymentIntents.retrieve(order.stripe_payment_intent_id);
        const chargeId=typeof intent.latest_charge==="string"?intent.latest_charge:intent.latest_charge?.id;
        if(!chargeId)throw new Error("The paid order has no settled Stripe charge to transfer against.");
        const transfer=await stripe.transfers.create({
          amount:Number(order.item_price_pence),currency:"gbp",destination:accountId,source_transaction:chargeId,
          transfer_group:"TRUST_MARKET_ORDER_"+order.id,metadata:{orderId:order.id,sellerId:user.id}
        },{idempotencyKey:"trust-market-transfer-"+order.id});
        await sql`update orders set stripe_transfer_id=${transfer.id} where id=${order.id} and seller_id=${user.id} and stripe_transfer_id is null`;
      }
      amountPence=batchOrders.reduce<number>((sum,o)=>sum+Number(o.item_price_pence),0);
    }

    const safeBatch=await sql`
      select count(*)::int as count from orders o
      where o.seller_id=${user.id}
        and o.id::text in(select jsonb_array_elements_text(${JSON.stringify(orderIds)}::jsonb))
        and o.status='completed' and o.seller_funds_status='eligible'
        and not exists(select 1 from disputes d where d.order_id=o.id and d.status in('open','under_review','resolved_buyer','refunded'))
    `;
    if(Number(safeBatch[0]?.count||0)!==orderIds.length)return NextResponse.json({error:"A dispute or order change paused this withdrawal. No bank payout was sent."},{status:409});

    const balance=await stripe.balance.retrieve({}, {stripeAccount:accountId});
    const availablePence=balance.available.filter(b=>b.currency==="gbp").reduce((sum,b)=>sum+b.amount,0);
    if(availablePence<amountPence)return NextResponse.json({error:"Your sale proceeds have reached Stripe, but the connected balance is not available for bank payout yet. Try again when Stripe releases the funds."},{status:409});

    if(!ledger) {
      const digest=createHash("sha256").update(user.id+":"+orderIds.join(",")).digest("hex");
      const attempts=await sql`select count(*)::int as count from seller_payouts where seller_id=${user.id} and order_ids=${JSON.stringify(orderIds)}::jsonb`;
      const idempotencyKey="trust-market-payout-"+digest+"-"+Number(attempts[0]?.count||0);
      const inserted=await sql`
        insert into seller_payouts(seller_id,amount_pence,payout_method,status,order_ids,idempotency_key)
        values(${user.id},${amountPence},'standard','pending',${JSON.stringify(orderIds)}::jsonb,${idempotencyKey})
        on conflict(idempotency_key) do nothing
        returning id,idempotency_key,stripe_payout_id,status,payout_method,amount_pence
      `;
      ledger=inserted[0]||(await sql`select id,idempotency_key,stripe_payout_id,status,payout_method,amount_pence from seller_payouts where idempotency_key=${idempotencyKey} limit 1`)[0];
    }
    if(!ledger)return NextResponse.json({error:"Could not create a withdrawal record. No payout was sent."},{status:500});

    let payout:Stripe.Payout;
    let method:"instant"|"standard"="instant";
    try {
      payout=await stripe.payouts.create({amount:amountPence,currency:"gbp",method:"instant"},{stripeAccount:accountId,idempotencyKey:ledger.idempotency_key+"-instant"});
    } catch(error) {
      const code=stripeCode(error).toLowerCase();
      const message=error instanceof Error?error.message.toLowerCase():"";
      if(!code.includes("instant")&&!message.includes("instant payout"))throw error;
      method="standard";
      payout=await stripe.payouts.create({amount:amountPence,currency:"gbp",method:"standard"},{stripeAccount:accountId,idempotencyKey:ledger.idempotency_key+"-standard"});
    }

    const payoutStatus=payout.status==="paid"?"paid":payout.status==="failed"?"failed":payout.status==="canceled"?"cancelled":"pending";
    await sql`
      update seller_payouts set stripe_payout_id=${payout.id},amount_pence=${amountPence},
        payout_method=${method},status=${payoutStatus},
        paid_at=case when ${payoutStatus}='paid' then now() else paid_at end
      where id=${ledger.id}
    `;
    if(payoutStatus==="failed"||payoutStatus==="cancelled")return NextResponse.json({error:"Stripe could not complete this payout. Your balance remains available to retry.",payoutId:payout.id,status:payout.status},{status:502});
    for(const orderId of orderIds)await sql`update orders set seller_funds_status='transferred',manual_payout_reference=${payout.id} where id=${orderId} and seller_id=${user.id} and seller_funds_status='eligible'`;
    return NextResponse.json({payoutId:payout.id,amountPence,method,status:payout.status});
  } catch(error) {
    console.error("Stripe Connect withdrawal failed",error);
    return NextResponse.json({error:error instanceof Error?error.message:"Stripe could not start this withdrawal. No success has been assumed."},{status:502});
  }
}
