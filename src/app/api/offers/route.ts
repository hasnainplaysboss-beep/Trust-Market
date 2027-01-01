import {NextRequest,NextResponse} from "next/server";import {z} from "zod";import {sql} from "@/lib/db";import {requireUser} from "@/lib/session";
const MINIMUM_ITEM_SUBTOTAL_PENCE=650;
export async function GET(){const u=await requireUser();if(!u)return NextResponse.json({error:"Sign in required"},{status:401});const rows=await sql`select o.id,o.amount_pence,o.status,o.message,o.created_at,o.buyer_id,l.title,l.seller_id,b.display_name as buyer_name,s.display_name as seller_name from offers o join listings l on l.id=o.listing_id join users b on b.id=o.buyer_id join users s on s.id=l.seller_id where o.buyer_id=${u.id} or l.seller_id=${u.id} order by o.created_at desc limit 100`;return NextResponse.json({offers:rows.map(r=>({...r,isSeller:r.seller_id===u.id}))});}
export async function POST(req:NextRequest){
 const u=await requireUser();if(!u)return NextResponse.json({error:"Sign in required"},{status:401});
 const p=z.object({listingId:z.string().uuid(),conversationId:z.string().uuid().optional(),amountPence:z.number().int().positive(),message:z.string().max(500).optional()}).safeParse(await req.json());
 if(!p.success)return NextResponse.json({error:p.error.flatten()},{status:400});
 if(p.data.amountPence<MINIMUM_ITEM_SUBTOTAL_PENCE)return NextResponse.json({error:"Offers must be at least £6.50. Shipping and buyer protection do not count towards the minimum."},{status:400});
 const l=await sql`select id,seller_id,price_pence,title from listings where id=${p.data.listingId} and status='active'`;
 if(!l.length)return NextResponse.json({error:"Listing is no longer available"},{status:400});
 const listing=l[0];
 if(listing.seller_id===u.id){
  if(!p.data.conversationId||p.data.amountPence>Number(listing.price_pence))return NextResponse.json({error:"Seller proposals must be sent in the listing conversation and cannot exceed the asking price."},{status:400});
  const conversations=await sql`select id,buyer_id from conversations where id=${p.data.conversationId} and listing_id=${listing.id} and seller_id=${u.id} limit 1`;
  if(!conversations.length)return NextResponse.json({error:"Conversation not found"},{status:404});
  const buyerId=conversations[0].buyer_id;
  const r=await sql`insert into offers(listing_id,buyer_id,amount_pence,message,status) values(${listing.id},${buyerId},${p.data.amountPence},${p.data.message??"Seller price proposal"},'accepted') returning id`;
  const body=JSON.stringify({kind:"offer",offerId:r[0].id,amountPence:p.data.amountPence,message:p.data.message??"Seller proposal · automatically accepted"});
  await sql`insert into messages(conversation_id,sender_id,body,message_type) values(${conversations[0].id},${u.id},${body},'system')`;
  return NextResponse.json({offerId:r[0].id,conversationId:conversations[0].id,status:"accepted"},{status:201});
 }
 if(p.data.amountPence>=Number(listing.price_pence))return NextResponse.json({error:"Offer must be below asking price."},{status:400});
 const c=await sql`insert into conversations(listing_id,buyer_id,seller_id) values(${listing.id},${u.id},${listing.seller_id}) on conflict(listing_id,buyer_id) do update set listing_id=excluded.listing_id returning id`;
 const r=await sql`insert into offers(listing_id,buyer_id,amount_pence,message,status) values(${listing.id},${u.id},${p.data.amountPence},${p.data.message??null},'pending') returning id`;
 const body=JSON.stringify({kind:"offer",offerId:r[0].id,amountPence:p.data.amountPence,message:p.data.message??null});
 await sql`insert into messages(conversation_id,sender_id,body,message_type) values(${c[0].id},${u.id},${body},'system')`;
 return NextResponse.json({offerId:r[0].id,conversationId:c[0].id},{status:201});
}