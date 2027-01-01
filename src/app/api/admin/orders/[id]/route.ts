import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {sql} from "@/lib/db";
import {requireUser} from "@/lib/session";
const schema=z.discriminatedUnion("action",[z.object({action:z.literal("record_manual_payout"),reference:z.string().min(2).max(160)}),z.object({action:z.literal("record_manual_refund"),reference:z.string().min(2).max(160)})]);
export async function PATCH(req:NextRequest,{params}:{params:Promise<{id:string}>}) {
 const u=await requireUser();if(!u)return NextResponse.json({error:"Sign in required"},{status:401});if(u.role!=="admin")return NextResponse.json({error:"Admin access required"},{status:403});
 const {id}=await params;const p=schema.safeParse(await req.json());if(!p.success)return NextResponse.json({error:p.error.flatten()},{status:400});
 if(p.data.action==="record_manual_refund") {
  const connected=await sql`select stripe_payment_intent_id from orders where id=${id} limit 1`;
  if(connected[0]?.stripe_payment_intent_id)return NextResponse.json({error:"This order uses Stripe Connect direct charges. Issue the refund through the Stripe refund action so Stripe records it against the seller's connected balance."},{status:409});
  const rows=await sql`update orders set status='refunded',seller_funds_status='refunded',shipping_funds_status='refunded',manual_refund_reference=${p.data.reference} where id=${id} and status='disputed' and seller_funds_status='paused' returning id`;
  if(!rows.length)return NextResponse.json({error:"Order is not awaiting a manual dispute refund."},{status:409});
  await sql`update disputes set status='refunded',resolved_at=now() where order_id=${id} and status='resolved_buyer'`;
  return NextResponse.json({updated:true,status:"refunded"});
 }
 const order=await sql`select o.seller_id,o.stripe_transfer_id,u.stripe_account_id from orders o join users u on u.id=o.seller_id where o.id=${id} and o.status='completed' and o.seller_funds_status='eligible' limit 1`;
 if(!order.length)return NextResponse.json({error:"Only completed orders awaiting payout can be recorded."},{status:409});
 if(order[0].stripe_account_id||order[0].stripe_transfer_id)return NextResponse.json({error:"This seller is connected to Stripe. Use the seller's Stripe Connect withdrawal flow; manual payout recording is blocked to prevent double payment."},{status:409});
 const rows=await sql`update orders set seller_funds_status='transferred',manual_payout_reference=${p.data.reference} where id=${id} and status='completed' and seller_funds_status='eligible' and stripe_transfer_id is null returning id`;
 if(!rows.length)return NextResponse.json({error:"Order payout status changed. Refresh and try again."},{status:409});
 return NextResponse.json({updated:true,status:"transferred"});
}