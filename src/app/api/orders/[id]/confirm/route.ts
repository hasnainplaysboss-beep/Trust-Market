import {NextResponse} from "next/server";
import {sql} from "@/lib/db";
import {requireUser} from "@/lib/session";
export async function POST(_req:Request,{params}:{params:Promise<{id:string}>}) {
 const u=await requireUser(); if(!u)return NextResponse.json({error:"Sign in required"},{status:401});
 const {id}=await params;
 const rows=await sql`update orders set status='completed',buyer_confirmed_at=now(),seller_funds_status='eligible' where id=${id} and buyer_id=${u.id} and status in('in_transit','delivered') returning id`;
 if(!rows.length)return NextResponse.json({error:"Only the buyer can confirm receipt after dispatch"},{status:409});
 return NextResponse.json({confirmed:true,message:"Receipt confirmed. The seller is now listed for your manual payout review."});
}