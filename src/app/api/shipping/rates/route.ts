import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {sql} from "@/lib/db";
import {requireUser} from "@/lib/session";
import {carrierDisplayName,shiptheoryRequest,ShiptheoryCourierRates,ShiptheoryRatesResponse} from "@/lib/shiptheory";

export const runtime = "nodejs";
const schema = z.object({
  listingId:z.string().uuid(),
  deliveryAddressId:z.string().uuid(),
  carrier:z.enum(["inpost","royal_mail","evri","dpd"])
});

function splitName(value:string) {
  const parts=value.trim().split(/\s+/).filter(Boolean);
  return {firstname:parts[0] || "Trust",lastname:parts.slice(1).join(" ") || "Market"};
}

export async function POST(req:NextRequest) {
  const user=await requireUser();
  if(!user)return NextResponse.json({error:"Sign in required"},{status:401});
  const parsed=schema.safeParse(await req.json());
  if(!parsed.success)return NextResponse.json({error:parsed.error.flatten()},{status:400});

  const rows=await sql`
    select l.id,l.title,l.price_pence,l.weight_grams,l.length_cm,l.width_cm,l.height_cm,
      s.display_name as seller_name,s.email as seller_email,
      sa.line1 as sender_line1,sa.line2 as sender_line2,sa.city as sender_city,sa.postcode as sender_postcode,
      a.line1 as recipient_line1,a.line2 as recipient_line2,a.city as recipient_city,a.postcode as recipient_postcode
    from listings l
    join users s on s.id=l.seller_id
    left join addresses sa on sa.id=s.shipping_address_id and sa.user_id=s.id
    join addresses a on a.id=${parsed.data.deliveryAddressId} and a.user_id=${user.id}
    where l.id=${parsed.data.listingId} and l.status='active' and l.seller_id<>${user.id}
    limit 1
  `;
  if(!rows.length)return NextResponse.json({error:"Listing or delivery address is unavailable."},{status:404});
  const item=rows[0];
  if(!item.sender_line1)return NextResponse.json({error:"The seller must save a dispatch address before live shipping prices can be calculated."},{status:409});
  if(!item.weight_grams || item.weight_grams<1)return NextResponse.json({error:"This listing is missing its parcel weight. Ask the seller to update it."},{status:409});

  try {
    const courierData=await shiptheoryRequest<ShiptheoryCourierRates[]>("/rating/couriers");
    const target=carrierDisplayName(parsed.data.carrier).toLowerCase();
    const available=(Array.isArray(courierData)?courierData:[]).filter(c=>
      c.display_name?.toLowerCase().includes(target) || c.alias?.toLowerCase().includes(target)
    );
    if(!available.length)return NextResponse.json({error:carrierDisplayName(parsed.data.carrier)+" is not connected for live rating on the shipping account."},{status:422});

    const senderName=splitName(item.seller_name || "Trust Market seller");
    const recipientName=splitName(user.displayName || user.name || "Buyer");
    const weightKg=Number(item.weight_grams)/1000;
    const rated=await shiptheoryRequest<ShiptheoryRatesResponse>("/rating",{
      method:"POST",
      body:JSON.stringify({
        reference:"TM"+item.id.replaceAll("-","").slice(0,20),
        reference2:item.id,
        rating_couriers:available.map(c=>({alias:c.alias,increment:c.increment})),
        shipment_detail:{weight:weightKg,parcels:1,value:Number(item.price_pence)/100,currency_code:"GBP"},
        recipient:{
          firstname:recipientName.firstname,lastname:recipientName.lastname,
          address_line_1:item.recipient_line1,address_line_2:item.recipient_line2 || undefined,
          city:item.recipient_city,postcode:item.recipient_postcode,country:"GB",email:user.email
        },
        sender:{
          firstname:senderName.firstname,lastname:senderName.lastname,
          address_line_1:item.sender_line1,address_line_2:item.sender_line2 || undefined,
          city:item.sender_city,postcode:item.sender_postcode,country:"GB",email:item.seller_email
        },
        products:[{name:item.title,sku:item.id,qty:1,value:Number(item.price_pence)/100,weight:weightKg}]
      })
    });
    const rates=(rated.live_rates || [])
      .filter(rate=>!rate.error && available.some(c=>c.alias===rate.alias))
      .flatMap(rate=>(rate.rates || []).map(option=>({
        carrier:parsed.data.carrier,
        serviceId:option.service_id,
        name:option.name,
        pricePence:Math.round(Number(option.cost)*100),
        currency:option.currency || "GBP"
      })))
      .filter(option=>Number.isInteger(option.serviceId) && option.pricePence>0);
    if(!rates.length)return NextResponse.json({error:"No live services are available for this carrier and parcel. Try another carrier."},{status:422});
    return NextResponse.json({rates});
  } catch(error) {
    console.error("Shiptheory live rating failed",error);
    return NextResponse.json({error:error instanceof Error?error.message:"Could not retrieve live carrier prices."},{status:502});
  }
}
