import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {sql} from "@/lib/db";
import {requireUser} from "@/lib/session";
const schema=z.object({status:z.enum(["under_review","resolved_buyer","resolved_seller","refunded"]),note:z.string().min(5).max(2000)});
export async function PATCH(req:NextRequest,{params}:{params:Promise<{id:string}>}) {
 const u=await requireUser();if(!u)return NextResponse.json({error:"Sign in required"},{status:401});if(u.role!=="admin")return NextResponse.json({error:"Admin access required"},{status:403});
 const {id}=await params;const p=schema.safeParse(await req.json());if(!p.success)return NextResponse.json({error:p.error.flatten()},{status:400});
 const rows=await sql`update disputes set status=${p.data.status},reviewed_by=${u.id},resolution_note=${p.data.note},resolved_at=case when ${p.data.status}='under_review' then null else now() end where id=${id} and status in('open','under_review') returning order_id,status`;
 if(!rows.length)return NextResponse.json({error:"Dispute not found or already resolved"},{status:404});
 if(p.data.status==="under_review")await sql`update orders set seller_funds_status='paused',shipping_funds_status=case when shipping_pence>0 then 'paused' else shipping_funds_status end,status='disputed' where id=${rows[0].order_id}`;
 if(p.data.status==="refunded")await sql`update orders set status='refunded',seller_funds_status='refunded',shipping_funds_status='refunded' where id=${rows[0].order_id}`;
 if(p.data.status==="resolved_buyer")await sql`update orders set status='disputed',seller_funds_status='paused',shipping_funds_status=case when shipping_pence>0 then 'paused' else shipping_funds_status end where id=${rows[0].order_id}`;
 if(p.data.status==="resolved_seller")await sql`update orders set status='completed',seller_funds_status=case when manual_payout_reference is not null then 'transferred' else 'eligible' end,shipping_funds_status=case when shipping_payout_reference is not null then 'transferred' when shipping_pence>0 then 'eligible' else 'pending' end where id=${rows[0].order_id}`;
 return NextResponse.json({updated:true,status:p.data.status,manualRefundRequired:p.data.status==="resolved_buyer"});
}