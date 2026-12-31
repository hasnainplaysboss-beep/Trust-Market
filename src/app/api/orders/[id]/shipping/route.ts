import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {sql} from "@/lib/db";
import {requireUser} from "@/lib/session";

const schema=z.object({dispatched:z.boolean().optional(),trackingNumber:z.string().max(120).optional()});
export async function PATCH(req:NextRequest,{params}:{params:Promise<{id:string}>}) {
  const user=await requireUser();
  if(!user)return NextResponse.json({error:"Sign in required"},{status:401});
  const {id}=await params;
  const parsed=schema.safeParse(await req.json());
  if(!parsed.success)return NextResponse.json({error:parsed.error.flatten()},{status:400});
  if(!parsed.data.dispatched&&!parsed.data.trackingNumber)return NextResponse.json({error:"Confirm that the parcel has been handed to the carrier."},{status:400});
  const rows=await sql`
    update orders
    set tracking_number=coalesce(${parsed.data.trackingNumber??null},tracking_number),
        status=case when ${parsed.data.dispatched??false} then 'in_transit' else status end
    where id=${id} and seller_id=${user.id} and status='label_created'
    returning id,carrier,tracking_number,status
  `;
  if(!rows.length)return NextResponse.json({error:"Order not found or a carrier label has not been booked yet."},{status:404});
  return NextResponse.json({order:rows[0],message:parsed.data.dispatched?"Parcel marked as dispatched.": "Tracking updated."});
}
