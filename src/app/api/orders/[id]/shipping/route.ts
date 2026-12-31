import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {sql} from "@/lib/db";
import {requireUser} from "@/lib/session";

const schema=z.object({
  dispatched:z.boolean().optional(),
  carrierName:z.string().trim().min(2).max(80).optional(),
  trackingNumber:z.string().trim().max(120).optional()
});
export async function PATCH(req:NextRequest,{params}:{params:Promise<{id:string}>}) {
  const user=await requireUser();
  if(!user)return NextResponse.json({error:"Sign in required"},{status:401});
  const {id}=await params;
  const parsed=schema.safeParse(await req.json());
  if(!parsed.success)return NextResponse.json({error:parsed.error.flatten()},{status:400});
  const {dispatched,carrierName,trackingNumber}=parsed.data;
  if(!dispatched&&!carrierName&&!trackingNumber)return NextResponse.json({error:"Add tracking details or mark the parcel as dispatched."},{status:400});
  const rows=await sql`
    update orders
    set manual_shipping_carrier=coalesce(${carrierName??null},manual_shipping_carrier),
        tracking_number=coalesce(${trackingNumber||null},tracking_number),
        status=case when ${dispatched??false} then 'in_transit' else status end
    where id=${id} and seller_id=${user.id} and status in('paid','in_transit','label_created')
    returning id,manual_shipping_carrier,tracking_number,status,dispatched_at
  `;
  if(!rows.length)return NextResponse.json({error:"Order not found or not ready for seller dispatch updates."},{status:404});
  const conversations=await sql`select id from conversations where order_id=${id} limit 1`;
  if(conversations.length) {
    const body=dispatched
      ? "Seller marked the parcel as dispatched."+ (carrierName?" Carrier: "+carrierName+".":"") + (trackingNumber?" Tracking: "+trackingNumber+".":"")
      : "Seller updated shipping details."+ (carrierName?" Carrier: "+carrierName+".":"") + (trackingNumber?" Tracking: "+trackingNumber+".":"");
    await sql`insert into messages(conversation_id,sender_id,body,message_type) values(${conversations[0].id},${user.id},${body},'text')`;
  }
  return NextResponse.json({order:rows[0],message:dispatched?"Parcel marked as dispatched and the buyer has been notified.":"Tracking details shared with the buyer."});
}