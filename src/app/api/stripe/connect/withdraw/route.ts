import {NextResponse} from 'next/server';
import {requireUser} from '@/lib/session';

export async function POST() {
  const user = await requireUser();
  if (!user) return NextResponse.json({error: 'Sign in required'}, {status: 401});
  return NextResponse.json({
    error: 'Trust Market now uses direct charges. Your sale proceeds are credited to your connected Stripe balance; manage bank payouts securely in your full Stripe Dashboard.',
    dashboardUrl: '/account/balance',
  }, {status: 410});
}