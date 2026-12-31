import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {sql} from "@/lib/db";
import {requireUser} from "@/lib/session";
const schema=z.discriminatedUnion("action",[
 z.object({action:z.literal("confirm_payment")}),
 z.object({action:z.literal("record_manual_payout"),reference:z.string().min(2).max(160)}),
 z.object({action:z.literal("cancel_order")}),
 z.object({action:z.literal("record_manual_refund"),reference:z.string().min(2).max(160)})
]);
export async function PATCH(req:NextRequest,{params}:{params:Promise<{id:string}>}) {
 const u=await requireUser(); if(!u)return NextResponse.json({error:"Sign in required"},{status:401}); if(u.role!=="admin")return NextResponse.json({error:"Admin access required"},{status:403});
 const {id}=await params; const p=schema.safeParse(await req.json()); if(!p.success)return NextResponse.json({error:p.error.flatten()},{status:400});
 if(p.data.action==="record_manual_refund"){
  const rows=await sql`update orders set status='refunded',seller_funds_status='refunded',manual_refund_reference=${p.data.reference} where id=${id} and status='disputed' and seller_funds_status='paused' returning id`;
  if(!rows.length)return NextResponse.json({error:"Order is not awaiting a manual dispute refund"},{status:409});
  await sql`update disputes set status='refunded',resolved_at=now() where order_id=${id} and status='resolved_buyer'`;
  return NextResponse.json({updated:true,status:"refunded"});
 }
 if(p.data.action==="cancel_order"){
  const rows=await sql`update orders set status='cancelled' where id=${id} and status='awaiting_payment' returning listing_id`;
  if(!rows.length)return NextResponse.json({error:"Only unpaid reserved orders can be cancelled"},{status:409});
  await sql`update listings set status='active' where id=${rows[0].listing_id} and status='reserved'`;
  return NextResponse.json({updated:true,status:"cancelled"});
 }
 if(p.data.action==="confirm_payment"){
  const rows=await sql`update orders set status='paid' where id=${id} and status='awaiting_payment' returning listing_id`;
  if(!rows.length)return NextResponse.json({error:"Order is not awaiting manual payment confirmation"},{status:409});
  await sql`update listings set status='sold' where id=${rows[0].listing_id} and status='reserved'`;
  return NextResponse.json({updated:true,status:"paid"});
 }
 const rows=await sql`update orders set seller_funds_status='transferred',manual_payout_reference=${p.data.reference} where id=${id} and status='completed' and seller_funds_status='eligible' returning id`;
 if(!rows.length)return NextResponse.json({error:"Only completed orders awaiting manual payout can be recorded"},{status:409});
 return NextResponse.json({updated:true,status:"transferred"});
}