import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {sql} from "@/lib/db";
import {requireUser} from "@/lib/session";
const schema=z.object({listingId:z.string().uuid(),carrier:z.enum(["inpost","royal_mail","evri","dpd"]),deliveryAddressId:z.string().uuid(),offerId:z.string().uuid().optional()});
const postage={small:499,medium:699,large:999} as const;
const BUYER_PROTECTION_BPS=479;
export async function POST(req:NextRequest){
 const user=await requireUser();if(!user)return NextResponse.json({error:"Sign in required"},{status:401});
 const p=schema.safeParse(await req.json());if(!p.success)return NextResponse.json({error:p.error.flatten()},{status:400});
 const addr=await sql`select id from addresses where id=${p.data.deliveryAddressId} and user_id=${user.id} limit 1`;
 if(!addr.length)return NextResponse.json({error:"Choose a saved delivery address"},{status:400});
 const rows=await sql`with reserved as (update listings set status='reserved' where id=${p.data.listingId} and status='active' and seller_id<>${user.id} and (not exists(select 1 from seller_carriers sc where sc.seller_id=listings.seller_id) or exists(select 1 from seller_carriers sc where sc.seller_id=listings.seller_id and sc.carrier=${p.data.carrier} and sc.enabled=true)) and (${p.data.offerId??null}::uuid is null or exists(select 1 from offers ofr where ofr.id=${p.data.offerId??null} and ofr.listing_id=listings.id and ofr.buyer_id=${user.id} and ofr.status='accepted')) returning id,seller_id,price_pence,coalesce((select amount_pence from offers ofr where ofr.id=${p.data.offerId??null} and ofr.buyer_id=${user.id} and ofr.status='accepted'),price_pence) as agreed_price_pence,parcel_size), created as (insert into orders(listing_id,buyer_id,seller_id,delivery_address_id,item_price_pence,shipping_pence,protection_pence,carrier,parcel_size,status,seller_funds_status) select id,${user.id},seller_id,${p.data.deliveryAddressId},agreed_price_pence,case parcel_size when 'small' then 499 when 'medium' then 699 else 999 end,round(price_pence*${BUYER_PROTECTION_BPS}/10000.0)::integer,${p.data.carrier},parcel_size,'awaiting_payment','pending' from reserved returning id,item_price_pence,shipping_pence,protection_pence) select * from created`;
 if(!rows.length)return NextResponse.json({error:"Listing is no longer available or you cannot buy your own listing"},{status:409});
 const o=rows[0];return NextResponse.json({orderId:o.id,item:o.item_price_pence,shipping:o.shipping_pence,protection:o.protection_pence,protectionRate:"4.79%",total:o.item_price_pence+o.shipping_pence+o.protection_pence,status:"awaiting_payment",message:"Order reserved. Payment is handled manually by Trust Market; your order will move to paid once an administrator confirms receipt."},{status:201});
}