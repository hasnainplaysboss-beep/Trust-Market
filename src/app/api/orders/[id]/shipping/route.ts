import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {sql} from "@/lib/db";
import {requireUser} from "@/lib/session";
const schema=z.object({trackingNumber:z.string().max(120).optional(),labelUrl:z.string().url().optional(),labelReference:z.string().max(160).optional()});
export async function PATCH(req:NextRequest,{params}:{params:Promise<{id:string}>}) {
 const u=await requireUser(); if(!u)return NextResponse.json({error:"Sign in required"},{status:401});
 const {id}=await params; const p=schema.safeParse(await req.json()); if(!p.success)return NextResponse.json({error:p.error.flatten()},{status:400});
 const rows=await sql`update orders set tracking_number=coalesce(${p.data.trackingNumber??null},tracking_number),carrier_qr_url=coalesce(${p.data.labelUrl??null},carrier_qr_url),carrier_label_id=coalesce(${p.data.labelReference??null},carrier_label_id),status=case when ${p.data.trackingNumber??null} is not null then 'in_transit' else 'label_created' end where id=${id} and seller_id=${u.id} and status in('paid','label_created') returning id,carrier,tracking_number,carrier_qr_url,status`;
 if(!rows.length)return NextResponse.json({error:"Order not found or not yet marked as paid"},{status:404});
 return NextResponse.json({order:rows[0]});
}