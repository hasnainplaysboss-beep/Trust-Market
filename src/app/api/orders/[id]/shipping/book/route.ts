import {NextResponse} from "next/server";
import {sql} from "@/lib/db";
import {requireUser} from "@/lib/session";
import {shiptheoryRequest} from "@/lib/shiptheory";

export const runtime = "nodejs";
type ShipmentDetails = {shipment?:{status?:string;tracking_number?:string;carrier?:string;shipment_cost?:number};label?:string};
type BookingResponse = {success?:boolean;message?:string};

export async function POST(_req:Request,{params}:{params:Promise<{id:string}>}) {
  const user=await requireUser();
  if(!user)return NextResponse.json({error:"Sign in required"},{status:401});
  const {id}=await params;
  const rows=await sql`
    select o.id,o.status,o.carrier,o.carrier_service_id,o.shipping_pence,o.item_price_pence,
      o.shipping_provider_reference,o.carrier_label_base64,o.tracking_number,
      l.title,l.weight_grams,l.parcel_size,l.length_cm,l.width_cm,l.height_cm,
      s.display_name as seller_name,s.email as seller_email,
      sa.line1 as sender_line1,sa.line2 as sender_line2,sa.city as sender_city,sa.postcode as sender_postcode,
      b.display_name as buyer_name,b.email as buyer_email,
      a.line1 as recipient_line1,a.line2 as recipient_line2,a.city as recipient_city,a.postcode as recipient_postcode
    from orders o
    join listings l on l.id=o.listing_id
    join users s on s.id=o.seller_id
    left join addresses sa on sa.id=s.shipping_address_id and sa.user_id=s.id
    join users b on b.id=o.buyer_id
    join addresses a on a.id=o.delivery_address_id and a.user_id=o.buyer_id
    where o.id=${id} and o.seller_id=${user.id}
    limit 1
  `;
  if(!rows.length)return NextResponse.json({error:"Order not found."},{status:404});
  const order=rows[0];
  if(!["paid","label_created"].includes(order.status))return NextResponse.json({error:"The order must be paid before a carrier label can be booked."},{status:409});
  if(!order.carrier_service_id)return NextResponse.json({error:"No carrier service is attached to this order."},{status:409});
  if(!order.sender_line1||!order.weight_grams)return NextResponse.json({error:"Save a dispatch address and parcel weight before booking shipping."},{status:409});
  if(order.carrier_label_base64)return NextResponse.json({booked:true,trackingNumber:order.tracking_number,labelUrl:"/api/orders/"+id+"/shipping/label",alreadyBooked:true});

  const reference=order.shipping_provider_reference||("TM"+String(order.id).replaceAll("-","").slice(0,20));
  if(!order.shipping_provider_reference)await sql`update orders set shipping_provider_reference=${reference} where id=${id} and seller_id=${user.id} and shipping_provider_reference is null`;

  try {
    let details:ShipmentDetails|null=null;
    try {
      details=await shiptheoryRequest<ShipmentDetails>("/shipments/"+encodeURIComponent(reference));
    } catch(error) {
      if(!(error instanceof Error)||!error.message.includes("HTTP 404"))throw error;
    }
    if(!details) {
      const split=(value:string)=>{const parts=value.trim().split(/\s+/).filter(Boolean);return {firstname:parts[0]||"Trust",lastname:parts.slice(1).join(" ")||"Market"};};
      const senderName=split(order.seller_name||"Trust Market seller");
      const recipientName=split(order.buyer_name||"Buyer");
      const weightKg=Number(order.weight_grams)/1000;
      const packageEnv=process.env["SHIPTHEORY_PACKAGE_"+String(order.parcel_size).toUpperCase()+"_ID"];
      const packages=packageEnv&&Number.isInteger(Number(packageEnv))?[{id:Number(packageEnv),weight:Math.round(weightKg*100)/100}]:undefined;
      const booked=await shiptheoryRequest<BookingResponse>("/shipments",{
        method:"POST",
        body:JSON.stringify({
          reference,reference2:order.id,delivery_service:Number(order.carrier_service_id),
          shipment_detail:{weight:weightKg,parcels:1,value:Number(order.item_price_pence)/100,shipping_price:Number(order.shipping_pence)/100,currency_code:"GBP"},
          sender:{firstname:senderName.firstname,lastname:senderName.lastname,address_line_1:order.sender_line1,address_line_2:order.sender_line2||undefined,city:order.sender_city,postcode:order.sender_postcode,country:"GB",email:order.seller_email},
          recipient:{firstname:recipientName.firstname,lastname:recipientName.lastname,address_line_1:order.recipient_line1,address_line_2:order.recipient_line2||undefined,city:order.recipient_city,postcode:order.recipient_postcode,country:"GB",email:order.buyer_email},
          products:[{name:order.title,sku:order.id,qty:1,value:Number(order.item_price_pence)/100,weight:weightKg,length:order.length_cm,width:order.width_cm,height:order.height_cm}],
          ...(packages?{packages}:{})
        })
      });
      if(!booked.success)throw new Error(booked.message||"The carrier did not confirm the shipment booking.");
      details=await shiptheoryRequest<ShipmentDetails>("/shipments/"+encodeURIComponent(reference));
    }

    if(details.shipment?.status && details.shipment.status!=="Complete") {
      return NextResponse.json({booked:false,carrierStatus:details.shipment.status,message:"The carrier has not completed this booking. No label was marked as ready."},{status:502});
    }
    const label=details.label;
    const tracking=details.shipment?.tracking_number||order.tracking_number;
    if(!label)return NextResponse.json({booked:true,labelPending:true,trackingNumber:tracking||null,message:"The carrier booking exists, but its PDF label is not available yet. Retry label retrieval shortly."},{status:202});

    const costPence=typeof details.shipment?.shipment_cost==="number"?Math.round(details.shipment.shipment_cost*100):null;
    await sql`
      update orders set carrier_label_base64=${label},carrier_label_mime='application/pdf',
        carrier_label_id=${reference},tracking_number=${tracking||null},carrier_cost_pence=${costPence},
        carrier_label_booked_at=coalesce(carrier_label_booked_at,now()),status='label_created'
      where id=${id} and seller_id=${user.id} and status in('paid','label_created')
    `;
    const conversations=await sql`select id from conversations where order_id=${id} limit 1`;
    if(conversations.length) {
      const labelUrl="/api/orders/"+id+"/shipping/label";
      const body="Carrier label ready. Download the "+(details.shipment?.carrier||order.carrier)+" postage label. Tracking: "+(tracking||"pending");
      await sql`
        insert into messages(conversation_id,sender_id,body,attachment_url,message_type)
        select ${conversations[0].id},null,${body},${labelUrl},'system'
        where not exists(select 1 from messages where conversation_id=${conversations[0].id} and attachment_url=${labelUrl})
      `;
    }
    return NextResponse.json({booked:true,trackingNumber:tracking||null,labelUrl:"/api/orders/"+id+"/shipping/label",carrier:details.shipment?.carrier||order.carrier,costPence});
  } catch(error) {
    console.error("Carrier booking failed",error);
    return NextResponse.json({error:error instanceof Error?error.message:"Carrier booking failed. No label was marked as created."},{status:502});
  }
}
