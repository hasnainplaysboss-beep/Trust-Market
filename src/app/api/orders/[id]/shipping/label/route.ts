import {NextResponse} from "next/server";
import {sql} from "@/lib/db";
import {requireUser} from "@/lib/session";

export const runtime = "nodejs";

export async function GET(_req:Request,{params}:{params:Promise<{id:string}>}) {
  const user=await requireUser();
  if(!user)return NextResponse.json({error:"Sign in required"},{status:401});
  const {id}=await params;
  const rows=await sql`select buyer_id,seller_id,carrier_label_base64,carrier_label_mime from orders where id=${id} limit 1`;
  if(!rows.length)return NextResponse.json({error:"Order not found."},{status:404});
  const order=rows[0];
  if(order.buyer_id!==user.id&&order.seller_id!==user.id)return NextResponse.json({error:"You are not a participant in this order."},{status:403});
  if(!order.carrier_label_base64)return NextResponse.json({error:"The carrier label is not ready yet."},{status:404});
  const bytes=Buffer.from(order.carrier_label_base64,"base64");
  return new NextResponse(bytes,{
    status:200,
    headers:{
      "Content-Type":order.carrier_label_mime||"application/pdf",
      "Content-Disposition":'inline; filename="trust-market-postage-label.pdf"',
      "Cache-Control":"private, no-store"
    }
  });
}
