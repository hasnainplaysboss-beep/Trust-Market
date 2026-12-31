import {NextRequest,NextResponse} from "next/server";
import {sql} from "@/lib/db";
import {requireUser} from "@/lib/session";
import {stripeClient} from "@/lib/stripe";

export const runtime="nodejs";

export async function POST(req:NextRequest) {
  const user=await requireUser();
  if(!user)return NextResponse.json({error:"Sign in required"},{status:401});
  let stripe;
  try {stripe=stripeClient();}
  catch(error){return NextResponse.json({error:error instanceof Error?error.message:"Stripe test mode is not configured."},{status:503});}

  try {
    const rows=await sql`select stripe_account_id from users where id=${user.id} limit 1`;
    let accountId=rows[0]?.stripe_account_id as string|null;
    if(!accountId) {
      const account=await stripe.accounts.create({
        type:"express",
        country:"GB",
        email:user.email,
        capabilities:{transfers:{requested:true}},
        metadata:{trust_market_user_id:user.id}
      },{idempotencyKey:"trust-market-connect-"+user.id});
      accountId=account.id;
      await sql`update users set stripe_account_id=${accountId} where id=${user.id}`;
    }
    const baseUrl=process.env.NEXT_PUBLIC_APP_URL||req.nextUrl.origin;
    const link=await stripe.accountLinks.create({
      account:accountId,
      refresh_url:baseUrl+"/account?connect=refresh",
      return_url:baseUrl+"/account?connect=return",
      type:"account_onboarding"
    });
    return NextResponse.json({url:link.url});
  } catch(error) {
    console.error("Stripe Connect onboarding failed",error);
    return NextResponse.json({error:error instanceof Error?error.message:"Could not start Stripe seller onboarding. Check that Connect is enabled on the Stripe platform."},{status:502});
  }
}
