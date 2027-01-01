import {NextResponse} from 'next/server';
import {sql} from '@/lib/db';
import {requireUser} from '@/lib/session';
import {stripeClient, STRIPE_V2_API_VERSION} from '@/lib/stripe';

export const runtime = 'nodejs';

export async function GET() {
  const user = await requireUser();
  if (!user) return NextResponse.json({error: 'Sign in required'}, {status: 401});
  const rows = await sql`select stripe_account_id from users where id = ${user.id} limit 1`;
  const accountId = rows[0]?.stripe_account_id as string | null;
  if (!accountId) return NextResponse.json({connected: false, ready: false, capabilityStatus: 'not_requested'});

  try {
    const account = await stripeClient().v2.core.accounts.retrieve(accountId, {
      include: ['configuration.merchant', 'configuration.customer', 'requirements'],
    }, {apiVersion: STRIPE_V2_API_VERSION});
    const capabilityStatus = account.configuration?.merchant?.capabilities?.card_payments?.status || 'pending';
    const ready = capabilityStatus === 'active';
    await sql`
      update users set stripe_account_version = 'v2',
        stripe_account_capability_status = ${capabilityStatus},
        stripe_account_requirements = ${JSON.stringify(account.requirements || {})}::jsonb,
        stripe_account_updated_at = now()
      where id = ${user.id} and stripe_account_id = ${accountId}
    `;
    return NextResponse.json({
      connected: true,
      ready,
      capabilityStatus,
      dashboard: account.dashboard || null,
      requirements: account.requirements || null,
    });
  } catch (error) {
    console.error('Stripe Connect status retrieval failed', error);
    return NextResponse.json({connected: true, ready: false, capabilityStatus: 'unknown', error: 'We could not verify your Stripe account. Please try again shortly.'}, {status: 503});
  }
}