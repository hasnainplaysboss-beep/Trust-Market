import {NextRequest, NextResponse} from "next/server";
import {z} from "zod";
import {sql} from "@/lib/db";
import {requireUser} from "@/lib/session";
import {stripeClient} from "@/lib/stripe";

export const runtime = "nodejs";
const schema = z.object({listingId:z.string().uuid(),deliveryAddressId:z.string().uuid(),offerId:z.string().uuid().optional()});
const BUYER_PROTECTION_BPS = 479;

export async function POST(req:NextRequest) {
  const user=await requireUser();
  if(!user)return NextResponse.json({error:"Sign in required"},{status:401});
  let stripe:ReturnType<typeof stripeClient>;
  try {stripe=stripeClient();}
  catch(error){return NextResponse.json({error:error instanceof Error?error.message:"Stripe test mode is not configured."},{status:503});}
  const parsed=schema.safeParse(await req.json());
  if(!parsed.success)return NextResponse.json({error:parsed.error.flatten()},{status:400});
  const input=parsed.data;
  const addresses=await sql`select id from addresses where id=${input.deliveryAddressId} and user_id=${user.id} limit 1`;
  if(!addresses.length)return NextResponse.json({error:"Choose a saved UK delivery address."},{status:400});

  const orders=await sql`
    with reserved as (
      update listings
      set status='reserved'
      where id=${input.listingId} and status='active' and shipping_price_pence is not null and seller_id<>${user.id}
        and (
          ${input.offerId??null}::uuid is null
          or exists(select 1 from offers ofr where ofr.id=${input.offerId??null} and ofr.listing_id=listings.id and ofr.buyer_id=${user.id} and ofr.status='accepted')
        )
      returning id,seller_id,price_pence,shipping_price_pence,parcel_size,
        coalesce((select amount_pence from offers ofr where ofr.id=${input.offerId??null} and ofr.buyer_id=${user.id} and ofr.status='accepted'),price_pence) as agreed_price_pence
    ),
    created as (
      insert into orders(listing_id,buyer_id,seller_id,delivery_address_id,item_price_pence,shipping_pence,protection_pence,carrier,carrier_service_id,parcel_size,status,seller_funds_status,shipping_funds_status)
      select id,${user.id},seller_id,${input.deliveryAddressId},agreed_price_pence,shipping_price_pence,
        round(agreed_price_pence * ${BUYER_PROTECTION_BPS} / 10000.0)::integer,
        'manual',null,parcel_size,'awaiting_payment','pending','pending'
      from reserved
      returning id,listing_id,item_price_pence,shipping_pence,protection_pence
    )
    select * from created
  `;
  if(!orders.length)return NextResponse.json({error:"Listing is no longer available or the accepted offer is no longer valid."},{status:409});
  const order=orders[0];
  const baseUrl=process.env.NEXT_PUBLIC_APP_URL||req.nextUrl.origin;
  const itemPence=Number(order.item_price_pence),shippingPence=Number(order.shipping_pence),protectionPence=Number(order.protection_pence);
  const total=itemPence+shippingPence+protectionPence;
  try {
    const session=await stripe.checkout.sessions.create({
      mode:"payment",customer_email:user.email,client_reference_id:order.id,
      metadata:{orderId:order.id,listingId:order.listing_id},
      payment_intent_data:{metadata:{orderId:order.id,listingId:order.listing_id}},
      line_items:[
        {quantity:1,price_data:{currency:"gbp",unit_amount:itemPence,product_data:{name:"Marketplace item"}}},
        ...(shippingPence>0?[{quantity:1,price_data:{currency:"gbp" as const,unit_amount:shippingPence,product_data:{name:"Seller-arranged shipping"}}}]:[]),
        ...(protectionPence>0?[{quantity:1,price_data:{currency:"gbp" as const,unit_amount:protectionPence,product_data:{name:"Trust Market buyer protection (4.79%)"}}}]:[])
      ],
      success_url:`${baseUrl}/orders/${order.id}?payment=success`,
      cancel_url:`${baseUrl}/checkout/${input.listingId}?cancelled=1`,
      expires_at:Math.floor(Date.now()/1000)+30*60
    },{idempotencyKey:`trust-market-checkout-${order.id}`});
    if(!session.url)throw new Error("Stripe did not return a checkout URL.");
    return NextResponse.json({orderId:order.id,checkoutUrl:session.url,amounts:{item:itemPence,shipping:shippingPence,protection:protectionPence,total},currency:"gbp",status:"awaiting_payment"},{status:201});
  } catch(error) {
    await sql`update orders set status='cancelled' where id=${order.id} and status='awaiting_payment'`;
    await sql`update listings set status='active' where id=${order.listing_id} and status='reserved'`;
    console.error("Stripe Checkout session creation failed",error);
    const detail=error instanceof Error?error.message:"Unknown Stripe error"; return NextResponse.json({error:"Stripe checkout failed: "+detail+" Your item reservation has been released."},{status:502});
  }
}