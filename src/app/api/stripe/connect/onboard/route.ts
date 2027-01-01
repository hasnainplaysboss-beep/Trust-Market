import {NextRequest, NextResponse} from 'next/server';
import Stripe from 'stripe';
import {sql} from '@/lib/db';
import {requireUser} from '@/lib/session';
import {stripeClient, stripeAppBaseUrl, STRIPE_V2_API_VERSION, STRIPE_V2_LINK_API_VERSION} from '@/lib/stripe';
import {randomUUID} from 'node:crypto';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const user = await requireUser();
  if (!user) return NextResponse.json({error: 'Sign in required'}, {status: 401});

  let stripe: Stripe;
  let baseUrl: string;
  try {
    stripe = stripeClient();
    baseUrl = stripeAppBaseUrl(req.nextUrl.origin);
  } catch (error) {
    return NextResponse.json({error: error instanceof Error ? error.message : 'Stripe sandbox is not configured.'}, {status: 503});
  }

  try {
    const rows = await sql`select stripe_account_id from users where id = ${user.id} limit 1`;
    let accountId = rows[0]?.stripe_account_id as string | null;

    if (!accountId) {
      const account = await stripe.v2.core.accounts.create({
        contact_email: user.email,
        display_name: user.displayName || user.name || 'Trust Market seller',
        dashboard: 'full',
        identity: {country: 'gb'},
        defaults: {
          currency: 'gbp',
          profile: {business_url: 'https://dripdistrict.co.uk'},
          // Application collects Stripe processing fees so the seller receives
          // the full item price and shipping amount from each direct charge.
          responsibilities: {fees_collector: 'application', losses_collector: 'stripe'},
        },
        configuration: {
          merchant: {capabilities: {card_payments: {requested: true}}},
          customer: {},
        },
        include: ['configuration.merchant', 'configuration.customer', 'identity', 'requirements'],
        metadata: {trust_market_user_id: user.id, platform: 'trust-market'},
      } as Stripe.V2.Core.AccountCreateParams, {
        apiVersion: STRIPE_V2_API_VERSION,
        idempotencyKey: 'trust-market-v2-account-' + user.id,
      });
      accountId = account.id;
    } else {
      // Preserve existing account IDs. Attempt to update the fee responsibility in place;
      // never silently create a duplicate seller account.
      const existing = await stripe.v2.core.accounts.retrieve(accountId, {
        include: ['configuration.merchant', 'configuration.customer', 'requirements'],
      }, {apiVersion: STRIPE_V2_API_VERSION});
      const hasMerchant = Boolean(existing.configuration?.merchant);
      const hasCustomer = Boolean(existing.configuration?.customer);
      const matchesDefaults =
        existing.dashboard === 'full' &&
        existing.defaults?.responsibilities?.fees_collector === 'application' &&
        existing.defaults?.responsibilities?.losses_collector === 'stripe';
      if (!hasMerchant || !hasCustomer || !matchesDefaults) {
        await stripe.v2.core.accounts.update(accountId, {
          dashboard: 'full',
          defaults: {
            currency: 'gbp',
            profile: {business_url: 'https://dripdistrict.co.uk'},
            responsibilities: {fees_collector: 'application', losses_collector: 'stripe'},
          },
          configuration: {
            merchant: {capabilities: {card_payments: {requested: true}}},
            customer: {},
          },
          include: ['configuration.merchant', 'configuration.customer', 'identity', 'requirements'],
        } as Stripe.V2.Core.AccountUpdateParams, {
          apiVersion: STRIPE_V2_API_VERSION,
          idempotencyKey: 'trust-market-v2-fee-model-' + user.id,
        });
      }
    }

    await sql`
      update users set stripe_account_id = ${accountId},
        stripe_account_version = 'v2',
        stripe_account_updated_at = now()
      where id = ${user.id}
    `;

    const link = await stripe.v2.core.accountLinks.create({
      account: accountId,
      use_case: {
        type: 'account_onboarding',
        account_onboarding: {
          refresh_url: baseUrl + '/api/stripe/connect/refresh',
          return_url: baseUrl + '/account/balance?connect=return',
          collection_options: {fields: 'eventually_due', future_requirements: 'include'},
        },
      },
    }, {
      apiVersion: STRIPE_V2_LINK_API_VERSION,
      idempotencyKey: 'trust-market-onboarding-link-' + user.id + '-' + randomUUID(),
    });

    return NextResponse.json({url: link.url, accountId});
  } catch (error) {
    console.error('Stripe Connect v2 onboarding failed', error);
    const message = error instanceof Error ? error.message : 'Could not start Stripe-hosted seller onboarding.';
    return NextResponse.json({error: message}, {status: 502});
  }
}