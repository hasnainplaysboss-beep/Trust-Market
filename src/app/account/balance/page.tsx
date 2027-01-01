import {requireUser} from '@/lib/session';
import {redirect} from 'next/navigation';
import StripeConnectSettings from '@/components/stripe-connect-settings';

export default async function BalancePage() {
  const user = await requireUser();
  if (!user) redirect('/auth/sign-in');
  return <div className="wrap section balance-page">
    <a className="balance-back" href="/account">← Back to my account</a>
    <div className="eyebrow">SELLER PAYOUTS</div>
    <h1>Your Stripe account</h1>
    <p className="muted balance-intro">Trust Market uses direct Stripe Connect payments. When a buyer pays, the charge is created on your connected Stripe account. Stripe manages your available balance, settlement schedule, bank details and payouts.</p>
    <section className="balance-panel balance-available">
      <div className="balance-panel-top"><span className="balance-dot available-dot"></span><span>Seller payment account</span></div>
      <h2>Manage earnings and payouts in Stripe</h2>
      <p>Complete identity and bank verification to accept card payments. Once active, use your full Stripe Dashboard to see transactions, balances, refunds, disputes and bank payouts. Trust Market does not hold your sale proceeds or initiate bank payouts.</p>
    </section>
    <section className="balance-withdraw">
      <div className="eyebrow">STRIPE CONNECT</div>
      <h2>Seller account setup</h2>
      <p className="muted">Stripe-hosted onboarding securely collects your details. Trust Market stores only your connected account reference and readiness status.</p>
      <StripeConnectSettings/>
    </section>
  </div>;
}