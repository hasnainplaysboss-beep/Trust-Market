import {NextRequest, NextResponse} from 'next/server';
import {sql} from '@/lib/db';
import {requireUser} from '@/lib/session';
import {stripeClient, STRIPE_V2_API_VERSION, STRIPE_V2_LINK_API_VERSION} from '@/lib/stripe';
import {randomUUID} from 'node:crypto';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const user = await requireUser();
  if (!user) return NextResponse.json({error: 'Sign in required'}, {status: 401});
  try {
    const base = new URL(process.env.NEXT_PUBLIC_APP_URL?.trim() || req.nextUrl.origin);
    if (base.protocol !== 'https:' || ['localhost', '127.0.0.1', '::1'].includes(base.hostname)) {
      return NextResponse.json({error: 'Opening Stripe Dashboard requires an HTTPS preview or production URL.'}, {status: 400});
    }
    const rows = await sql`select stripe_account_id from users where id = ${user.id} limit 1`;
    const accountId = rows[0]?.stripe_account_id as string | null;
    if (!accountId) return NextResponse.json({error: 'Connect your Stripe seller account first.'}, {status: 409});
    const stripe = stripeClient();
    const account = await stripe.v2.core.accounts.retrieve(accountId, {
      include: ['configuration.merchant'],
    }, {apiVersion: STRIPE_V2_API_VERSION});
    if (account.dashboard !== 'full') return NextResponse.json({error: 'This connected account does not have the configured full Stripe Dashboard.'}, {status: 409});
    const link = await stripe.v2.core.accountLinks.create({
      account: accountId,
      use_case: {type: 'account_dashboard', account_dashboard: {refresh_url: base.origin + '/account/balance'}},
    }, {
      apiVersion: STRIPE_V2_LINK_API_VERSION,
      idempotencyKey: 'trust-market-dashboard-link-' + user.id + '-' + randomUUID(),
    });
    return NextResponse.json({url: link.url});
  } catch (error) {
    console.error('Stripe Dashboard link creation failed', error);
    return NextResponse.json({error: error instanceof Error ? error.message : 'Could not open Stripe Dashboard.'}, {status: 502});
  }
}