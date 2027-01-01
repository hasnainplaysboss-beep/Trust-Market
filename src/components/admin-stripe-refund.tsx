'use client';
import {useState} from 'react';

export default function AdminStripeRefund({orderId}: {orderId: string}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function refund() {
    if (busy || !window.confirm('Issue a full Stripe refund for this order? This refunds the seller charge and reverses the platform application fee.')) return;
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/admin/orders/' + orderId + '/refund', {method: 'POST'});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Stripe refund failed.');
      setMessage(data.message || 'Refund accepted by Stripe.');
      location.reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Stripe refund failed.');
    } finally {
      setBusy(false);
    }
  }
  return <div className="field">
    <button className="secondary" type="button" disabled={busy} onClick={refund}>{busy ? 'Contacting Stripe…' : 'Issue full Stripe refund'}</button>
    {message && <p role="status">{message}</p>}
  </div>;
}