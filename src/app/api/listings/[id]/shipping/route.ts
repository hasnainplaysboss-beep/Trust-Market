import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {sql} from "@/lib/db";
import {requireUser} from "@/lib/session";
const schema=z.object({shippingPricePence:z.number().int().min(0).max(100000)});
export async function PATCH(req:NextRequest,{params}:{params:Promise<{id:string}>}) {
 const user=await requireUser();if(!user)return NextResponse.json({error:"Sign in required"},{status:401});
 const {id}=await params;const parsed=schema.safeParse(await req.json());if(!parsed.success)return NextResponse.json({error:parsed.error.flatten()},{status:400});
 const rows=await sql`update listings set shipping_price_pence=${parsed.data.shippingPricePence} where id=${id} and seller_id=${user.id} and status='active' returning id,shipping_price_pence`;
 if(!rows.length)return NextResponse.json({error:"Active listing not found or you are not the seller."},{status:404});
 return NextResponse.json({listing:rows[0],message:"Shipping price saved."});
}