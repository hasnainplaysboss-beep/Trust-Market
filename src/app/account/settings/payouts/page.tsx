import {requireUser} from '@/lib/session';
import {redirect} from 'next/navigation';
import StripeConnectSettings from '@/components/stripe-connect-settings';

export default async function PayoutSettings() {
  const user = await requireUser();
  if (!user) redirect('/auth/sign-in');
  return <main className="wrap section account-subpage">
    <a className="back-link" href="/account/settings">← Settings</a>
    <div className="eyebrow">PAYOUT SETTINGS</div>
    <h1>Your Stripe seller account</h1>
    <p className="muted">Stripe securely collects your identity and bank details. Your full Stripe Dashboard provides access to payouts, balances, payment activity and account settings.</p>
    <section className="account-panel payout-card">
      <div className="account-action-icon">▣</div>
      <h2>Connect with Stripe</h2>
      <p className="muted">Trust Market never stores your full bank details. Stripe manages your seller account and bank payouts directly.</p>
      <StripeConnectSettings mode="payout-settings"/>
    </section>
  </main>;
}