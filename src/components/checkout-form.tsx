'use client';
import {useEffect, useMemo, useState} from 'react';
import {Elements, PaymentElement, useElements, useStripe} from '@stripe/react-stripe-js';
import {loadStripe} from '@stripe/stripe-js';

type Address = {id: string; line1: string; line2?: string; city: string; postcode: string};
type PaymentSetup = {
  orderId: string;
  clientSecret: string;
  publishableKey: string;
  connectedAccountId: string;
  amounts: {item: number; shipping: number; protection: number; total: number};
};

async function readJson(response: Response): Promise<any> {
  return response.json().catch(() => ({error: 'The server returned an unreadable response (HTTP ' + response.status + '). Please try again.'}));
}
function errorText(value: unknown, fallback: string): string {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && 'formErrors' in value) {
    const details = value as {formErrors?: string[]; fieldErrors?: Record<string, string[]>};
    const messages = [...(details.formErrors || []), ...Object.values(details.fieldErrors || {}).flat()];
    if (messages.length) return messages.join(' ');
  }
  return fallback;
}

function DirectPayment({orderId, onError}: {orderId: string; onError: (message: string) => void}) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  async function pay(e: React.FormEvent) {
    e.preventDefault();
    if (!stripe || !elements || busy) return;
    setBusy(true);
    onError('');
    try {
      const result = await stripe.confirmPayment({
        elements,
        confirmParams: {return_url: window.location.origin + '/orders/' + orderId + '?payment=processing'},
        redirect: 'if_required',
      });
      if (result.error) {
        onError(result.error.message || 'Your payment could not be completed. Check your card details and try again.');
        return;
      }
      window.location.assign('/orders/' + orderId + '?payment=processing');
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Your payment could not be completed. Please try again.');
    } finally {
      setBusy(false);
    }
  }
  return <form className="field" onSubmit={pay}>
    <PaymentElement options={{layout: 'tabs'}} />
    <button className="primary" type="submit" disabled={!stripe || !elements || busy}>{busy ? 'Processing payment…' : 'Pay securely'}</button>
    <p className="muted">Your payment is processed directly by the seller's Stripe account. Stripe securely handles your card details.</p>
  </form>;
}

function PaymentSection({setup, onError}: {setup: PaymentSetup; onError: (message: string) => void}) {
  const stripePromise = useMemo(
    () => loadStripe(setup.publishableKey, {stripeAccount: setup.connectedAccountId}),
    [setup.publishableKey, setup.connectedAccountId],
  );
  const money = (pence: number) => '£' + (pence / 100).toFixed(2);
  return <section className="checkout-payment">
    <h3>Secure payment</h3>
    <div className="balance-breakdown">
      <span>Item</span><b>{money(setup.amounts.item)}</b>
      <span>Shipping</span><b>{money(setup.amounts.shipping)}</b>
      <span>Buyer protection (4.75%)</span><b>{money(setup.amounts.protection)}</b>
      <strong>Total</strong><strong>{money(setup.amounts.total)}</strong>
    </div>
    <Elements stripe={stripePromise} options={{clientSecret: setup.clientSecret}}>
      <DirectPayment orderId={setup.orderId} onError={onError}/>
    </Elements>
  </section>;
}

export default function CheckoutForm({listingId, offerId}: {listingId: string; offerId?: string}) {
  const [rows, setRows] = useState<Address[]>([]);
  const [selected, setSelected] = useState('');
  const [form, setForm] = useState({line1: '', line2: '', city: '', postcode: ''});
  const [busy, setBusy] = useState(false);
  const [savingAddress, setSavingAddress] = useState(false);
  const [error, setError] = useState('');
  const [payment, setPayment] = useState<PaymentSetup | null>(null);

  async function loadAddresses() {
    try {
      const response = await fetch('/api/addresses');
      const data = await readJson(response);
      if (!response.ok) throw new Error(errorText(data.error, 'Could not load your saved addresses.'));
      const addresses = Array.isArray(data.addresses) ? data.addresses : [];
      setRows(addresses);
      if (addresses.length) setSelected(addresses[0].id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your saved addresses.');
    }
  }
  useEffect(() => { void loadAddresses(); }, []);

  async function addAddress(e: React.FormEvent) {
    e.preventDefault();
    if (savingAddress || payment) return;
    setSavingAddress(true);
    setError('');
    try {
      const response = await fetch('/api/addresses', {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({...form, country: 'GB'}),
      });
      const data = await readJson(response);
      if (!response.ok) throw new Error(errorText(data.error, 'Could not save address.'));
      if (!data.address?.id) throw new Error('The address was saved but the server did not return it. Reload your addresses.');
      setRows(old => [data.address, ...old]);
      setSelected(data.address.id);
      setForm({line1: '', line2: '', city: '', postcode: ''});
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save address.');
    } finally {
      setSavingAddress(false);
    }
  }

  async function submit() {
    if (busy || payment) return;
    if (!selected) { setError('Choose or add a delivery address.'); return; }
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/checkout', {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({listingId, deliveryAddressId: selected, offerId}),
      });
      const data = await readJson(response);
      if (!response.ok) throw new Error(errorText(data.error, 'Could not create order.'));
      if (!data.clientSecret || !data.publishableKey || !data.connectedAccountId || !data.orderId) {
        throw new Error('Secure payment details were not returned. Please contact support before trying again.');
      }
      setPayment(data as PaymentSetup);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Checkout failed. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return <div>
    {!payment ? <>
      <h3>Delivery address</h3>
      {rows.length > 0
        ? <div className="field"><select value={selected} onChange={e => setSelected(e.target.value)}>{rows.map(a => <option key={a.id} value={a.id}>{a.line1}, {a.city}, {a.postcode}</option>)}</select></div>
        : <p className="muted">Add your UK delivery address below.</p>}
      <details open={!rows.length}>
        <summary>Add a delivery address</summary>
        <form className="field" onSubmit={addAddress}>
          <input required placeholder="Address line 1" value={form.line1} onChange={e => setForm({...form, line1: e.target.value})}/>
          <input placeholder="Address line 2 (optional)" value={form.line2} onChange={e => setForm({...form, line2: e.target.value})}/>
          <input required placeholder="Town / city" value={form.city} onChange={e => setForm({...form, city: e.target.value})}/>
          <input required placeholder="Postcode" value={form.postcode} onChange={e => setForm({...form, postcode: e.target.value})}/>
          <button className="secondary" type="submit" disabled={savingAddress}>{savingAddress ? 'Saving address…' : 'Save address'}</button>
        </form>
      </details>
      <p className="notice">The seller sets the shipping price and arranges postage after payment. They will add the carrier and tracking details to your order. You will pay securely through Stripe; item, shipping and the 4.75% buyer protection fee are shown separately.</p>
      <button type="button" className="primary" disabled={busy || !selected} onClick={submit}>{busy ? 'Preparing secure payment…' : 'Continue to secure payment'}</button>
    </> : <PaymentSection setup={payment} onError={setError}/>}
    {error && <p role="alert">{error}</p>}
  </div>;
}