'use client';
import {useEffect, useState} from 'react';

type Status = {connected: boolean; ready: boolean; capabilityStatus: string; error?: string};
export default function StripeConnectSettings({mode = 'balance'}: {mode?: 'balance' | 'payout-settings'}) {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState<'connect' | 'dashboard' | null>(null);
  const [message, setMessage] = useState('');

  async function refresh() {
    try {
      const response = await fetch('/api/stripe/connect/status', {cache: 'no-store'});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not check Stripe account status.');
      setStatus(data);
      if (data.error) setMessage(data.error);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not check Stripe account status.');
    }
  }

  useEffect(() => { void refresh(); }, []);

  async function connect() {
    setBusy('connect');
    setMessage('');
    try {
      const response = await fetch('/api/stripe/connect/onboard', {method: 'POST'});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not open Stripe onboarding.');
      if (!data.url) throw new Error('Stripe did not return an onboarding link.');
      window.location.assign(data.url);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not open Stripe onboarding.');
      setBusy(null);
    }
  }

  async function dashboard() {
    setBusy('dashboard');
    setMessage('');
    try {
      const response = await fetch('/api/stripe/connect/dashboard', {method: 'POST'});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not open Stripe Dashboard.');
      if (!data.url) throw new Error('Stripe did not return a Dashboard link.');
      window.location.assign(data.url);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not open Stripe Dashboard.');
      setBusy(null);
    }
  }

  const label = !status?.connected ? 'Set up Stripe seller account' :
    status.ready ? 'Update Stripe verification details' : 'Continue Stripe verification';

  return <div className="stripe-payout-actions">
    {status && <p className="muted" role="status">
      {!status.connected ? 'Stripe seller account not connected.' :
        status.ready ? 'Stripe card payments are active for your seller account.' :
          'Stripe verification is not complete yet (' + status.capabilityStatus + ').'}
    </p>}
    <button type="button" className={mode === 'payout-settings' ? 'primary' : 'secondary'} disabled={busy !== null} onClick={connect}>
      {busy === 'connect' ? 'Opening Stripe…' : label}
    </button>
    {status?.connected && <button type="button" className="primary" disabled={busy !== null} onClick={dashboard}>
      {busy === 'dashboard' ? 'Opening Dashboard…' : 'Open full Stripe Dashboard'}
    </button>}
    {message && <p role="alert" className="notice">{message}</p>}
  </div>;
}