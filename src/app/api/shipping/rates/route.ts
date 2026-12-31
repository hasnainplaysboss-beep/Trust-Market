import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {sql} from "@/lib/db";
import {requireUser} from "@/lib/session";
import {getLiveCarrierRates} from "@/lib/shiptheory";

export const runtime = "nodejs";
const schema = z.object({
  listingId:z.string().uuid(),
  deliveryAddressId:z.string().uuid(),
  carrier:z.enum(["inpost","royal_mail","evri","dpd"]),offerId:z.string().uuid().optional()
});

export async function POST(req:NextRequest) {
  const user=await requireUser();
  if(!user)return NextResponse.json({error:"Sign in required"},{status:401});
  const parsed=schema.safeParse(await req.json());
  if(!parsed.success)return NextResponse.json({error:parsed.error.flatten()},{status:400});

  const rows=await sql`
    select l.id,l.title,l.price_pence,l.weight_grams,l.parcel_size,l.length_cm,l.width_cm,l.height_cm,
      coalesce((select amount_pence from offers ofr where ofr.id=${parsed.data.offerId??null} and ofr.buyer_id=${user.id} and ofr.status='accepted' and ofr.listing_id=l.id),l.price_pence) as agreed_price_pence,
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
    const rates=await getLiveCarrierRates({
      carrier:parsed.data.carrier,
      reference:item.id,
      itemTitle:item.title,
      itemValuePence:Number(item.agreed_price_pence),
      weightGrams:Number(item.weight_grams),parcelSize:item.parcel_size,lengthCm:Number(item.length_cm),widthCm:Number(item.width_cm),heightCm:Number(item.height_cm),
      sender:{name:item.seller_name,email:item.seller_email,line1:item.sender_line1,line2:item.sender_line2,city:item.sender_city,postcode:item.sender_postcode},
      recipient:{name:user.displayName||user.name||"Buyer",email:user.email,line1:item.recipient_line1,line2:item.recipient_line2,city:item.recipient_city,postcode:item.recipient_postcode}
    });
    if(!rates.length)return NextResponse.json({error:"No live services are available for this carrier and parcel. Try another carrier."},{status:422});
    return NextResponse.json({rates});
  } catch(error) {
    console.error("Shiptheory live rating failed",error);
    return NextResponse.json({error:error instanceof Error?error.message:"Could not retrieve live carrier prices."},{status:502});
  }
}
