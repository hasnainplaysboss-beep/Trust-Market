import {NextRequest, NextResponse} from 'next/server';
import {randomUUID} from 'node:crypto';
import {sql} from '@/lib/db';
import {requireUser} from '@/lib/session';
import {stripeClient, STRIPE_V2_LINK_API_VERSION} from '@/lib/stripe';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const user = await requireUser();
  if (!user) return NextResponse.redirect(new URL('/auth/sign-in', req.url));
  try {
    const base = new URL(process.env.NEXT_PUBLIC_APP_URL?.trim() || req.nextUrl.origin);
    if (base.protocol !== 'https:' || ['localhost', '127.0.0.1', '::1'].includes(base.hostname)) {
      return NextResponse.redirect(new URL('/account/balance?connect=refresh-error', req.url));
    }
    const rows = await sql`select stripe_account_id from users where id = ${user.id} limit 1`;
    const accountId = rows[0]?.stripe_account_id as string | null;
    if (!accountId) return NextResponse.redirect(new URL('/account/balance?connect=missing', base));
    const link = await stripeClient().v2.core.accountLinks.create({
      account: accountId,
      use_case: {
        type: 'account_onboarding',
        account_onboarding: {
          refresh_url: base.origin + '/api/stripe/connect/refresh',
          return_url: base.origin + '/account/balance?connect=return',
          collection_options: {fields: 'eventually_due', future_requirements: 'include'},
        },
      },
    }, {
      apiVersion: STRIPE_V2_LINK_API_VERSION,
      idempotencyKey: 'trust-market-onboarding-refresh-' + user.id + '-' + randomUUID(),
    });
    return NextResponse.redirect(link.url);
  } catch (error) {
    console.error('Stripe onboarding link refresh failed', error);
    return NextResponse.redirect(new URL('/account/balance?connect=refresh-error', req.url));
  }
}