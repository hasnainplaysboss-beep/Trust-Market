import {NextResponse} from "next/server";
import {createHash} from "node:crypto";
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

    const eligible=await sql`
      select o.id,o.item_price_pence,o.stripe_payment_intent_id,o.stripe_transfer_id
      from orders o
      where o.seller_id=${user.id}
        and o.status='completed'
        and o.seller_funds_status='eligible'
        and o.stripe_payment_intent_id is not null
        and not exists(
          select 1 from disputes d
          where d.order_id=o.id and d.status in('open','under_review','resolved_buyer','refunded')
        )
        and not exists(
          select 1 from seller_payouts p
          where p.seller_id=o.seller_id and p.order_ids @> jsonb_build_array(o.id::text) and p.status in('pending','paid')
        )
      order by o.created_at asc
    `;
    if(!eligible.length)return NextResponse.json({error:"There is no confirmed, undisputed seller balance ready to withdraw."},{status:409});

    for(const order of eligible) {
      if(order.stripe_transfer_id)continue;
      const intent=await stripe.paymentIntents.retrieve(order.stripe_payment_intent_id);
      const chargeId=typeof intent.latest_charge==="string"?intent.latest_charge:intent.latest_charge?.id;
      if(!chargeId)throw new Error("The paid order has no settled Stripe charge to transfer against.");
      const transfer=await stripe.transfers.create({
        amount:Number(order.item_price_pence),
        currency:"gbp",
        destination:accountId,
        source_transaction:chargeId,
        transfer_group:"TRUST_MARKET_ORDER_"+order.id,
        metadata:{orderId:order.id,sellerId:user.id}
      },{idempotencyKey:"trust-market-transfer-"+order.id});
      await sql`update orders set stripe_transfer_id=${transfer.id} where id=${order.id} and seller_id=${user.id} and stripe_transfer_id is null`;
    }

    const ready=await sql`
      select o.id,o.item_price_pence
      from orders o
      where o.seller_id=${user.id} and o.status='completed' and o.seller_funds_status='eligible'
        and o.stripe_transfer_id is not null
        and not exists(
          select 1 from disputes d where d.order_id=o.id and d.status in('open','under_review','resolved_buyer','refunded')
        )
        and not exists(
          select 1 from seller_payouts p where p.seller_id=o.seller_id and o.id=any(p.order_ids) and p.status in('pending','paid')
        )
      order by o.created_at asc
    `;
    if(!ready.length)return NextResponse.json({error:"Seller funds have been transferred to Stripe, but no new withdrawal batch is available."},{status:409});
    const orderIds=ready.map((o:{id:string})=>o.id).sort();
    const amountPence=ready.reduce((sum:number,o:{item_price_pence:number})=>sum+Number(o.item_price_pence),0);
    const balance=await stripe.balance.retrieve({}, {stripeAccount:accountId});
    const availablePence=balance.available.filter(b=>b.currency==="gbp").reduce((sum,b)=>sum+b.amount,0);
    if(availablePence<amountPence) {
      return NextResponse.json({error:"Your sale proceeds have reached Stripe, but the connected balance is not available for bank payout yet. Try again when Stripe releases the funds."},{status:409});
    }

    const pending=await sql`
      select id,idempotency_key,stripe_payout_id,status
      from seller_payouts
      where seller_id=${user.id} and order_ids=${JSON.stringify(orderIds)}::jsonb and status='pending'
      order by created_at desc limit 1
    `;
    let ledger=pending[0];
    if(!ledger) {
      const digest=createHash("sha256").update(user.id+":"+orderIds.join(",")).digest("hex");
      const attempts=await sql`select count(*)::int as count from seller_payouts where seller_id=${user.id} and order_ids=${JSON.stringify(orderIds)}::jsonb`;
      const idempotencyKey="trust-market-payout-"+digest+"-"+Number(attempts[0]?.count||0);
      const inserted=await sql`
        insert into seller_payouts(seller_id,amount_pence,payout_method,status,order_ids,idempotency_key)
        values(${user.id},${amountPence},'standard','pending',${orderIds}::uuid[],${idempotencyKey})
        on conflict(idempotency_key) do nothing
        returning id,idempotency_key,stripe_payout_id,status
      `;
      ledger=inserted[0]|| (await sql`select id,idempotency_key,stripe_payout_id,status from seller_payouts where idempotency_key=${idempotencyKey} limit 1`)[0];
    }
    if(!ledger)return NextResponse.json({error:"Could not create a withdrawal record. No payout was sent."},{status:500});
    if(ledger.stripe_payout_id)return NextResponse.json({payoutId:ledger.stripe_payout_id,amountPence,method:"standard",status:ledger.status});

    let payout;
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

    const payoutStatus=payout.status==="paid"?"paid":payout.status==="failed"?"failed":"pending";
    await sql`
      update seller_payouts
      set stripe_payout_id=${payout.id},amount_pence=${amountPence},payout_method=${method},
          status=${payoutStatus},paid_at=case when ${payoutStatus}='paid' then now() else paid_at end
      where id=${ledger.id}
    `;
    if(payoutStatus==="failed") {
      return NextResponse.json({error:"Stripe could not complete this payout. Your balance remains available to retry.",payoutId:payout.id,status:payout.status},{status:502});
    }
    for(const orderId of orderIds) {
      await sql`update orders set seller_funds_status='transferred',manual_payout_reference=${payout.id} where id=${orderId} and seller_id=${user.id} and seller_funds_status='eligible'`;
    }
    return NextResponse.json({payoutId:payout.id,amountPence,method,status:payout.status});
  } catch(error) {
    console.error("Stripe Connect withdrawal failed",error);
    return NextResponse.json({error:error instanceof Error?error.message:"Stripe could not start this withdrawal. No success has been assumed."},{status:502});
  }
}
