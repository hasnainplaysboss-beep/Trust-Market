'use client';
import {useState} from 'react';
export default function AdminDisputeControls({id}: {id: string}) {
  const [status, setStatus] = useState('under_review');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    try {
      const response = await fetch('/api/admin/disputes/' + id, {
        method: 'PATCH', headers: {'content-type': 'application/json'},
        body: JSON.stringify({status, note}),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not resolve dispute.');
      setMsg(data.stripeRefundRequired ? 'Decision saved. If refunding the buyer, issue the Stripe refund from the refund queue after checking the dispute in Stripe.' : 'Decision saved.');
      location.reload();
    } catch (error) {
      setMsg(error instanceof Error ? error.message : 'Request failed.');
    } finally {
      setBusy(false);
    }
  }
  return <form className="field" onSubmit={save}>
    <select value={status} onChange={e => setStatus(e.target.value)}>
      <option value="under_review">Under review</option>
      <option value="resolved_buyer">Resolve for buyer (review Stripe dispute and refund)</option>
      <option value="resolved_seller">Resolve in seller's favour</option>
      <option value="refunded">Mark refunded (Stripe full refund confirmed)</option>
    </select>
    <textarea required minLength={5} placeholder="Admin decision and reason" value={note} onChange={e => setNote(e.target.value)}/>
    <button className="secondary" disabled={busy}>{busy ? 'Saving…' : 'Save dispute decision'}</button>
    {msg && <p role="status">{msg}</p>}
  </form>;
}