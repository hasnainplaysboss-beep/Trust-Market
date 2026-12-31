"use client";
import {useState} from "react";

export default function StripeConnectSettings() {
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [kind,setKind]=useState<"connect"|"withdraw"|null>(null);

  async function connect() {
    setBusy(true);setKind("connect");setMessage("");
    try {
      const r=await fetch("/api/stripe/connect/onboard",{method:"POST"});
      const d=await r.json();
      if(!r.ok)throw new Error(d.error||"Could not start seller onboarding.");
      if(!d.url)throw new Error("Stripe did not return an onboarding link.");
      window.location.assign(d.url);
    } catch(e) {setMessage(e instanceof Error?e.message:"Could not start seller onboarding.");setBusy(false);}
  }

  async function withdraw() {
    setBusy(true);setKind("withdraw");setMessage("");
    try {
      const r=await fetch("/api/stripe/connect/withdraw",{method:"POST"});
      const d=await r.json();
      if(!r.ok)throw new Error(d.error||"Withdrawal could not be started.");
      setMessage("Withdrawal "+(d.method==="instant"?"(instant)":"(standard)")+" created for £"+(d.amountPence/100).toFixed(2)+". Stripe status: "+d.status+".");
    } catch(e) {setMessage(e instanceof Error?e.message:"Withdrawal could not be started.");}
    finally {setBusy(false);}
  }

  return <section className="card">
    <h3>Stripe seller payouts</h3>
    <p className="muted">Complete secure Stripe Express onboarding before withdrawing. Shipping becomes eligible after buyer payment; item proceeds become eligible after buyer receipt confirmation and a dispute check. Instant payouts are attempted when Stripe says your account is eligible; otherwise a standard payout is used. Stripe balance availability still applies.</p>
    <div className="row" style={{gap:10,flexWrap:"wrap"}}>
      <button type="button" className="secondary" disabled={busy} onClick={connect}>{busy&&kind==="connect"?"Opening Stripe…":"Set up seller payouts"}</button>
      <button type="button" className="primary" disabled={busy} onClick={withdraw}>{busy&&kind==="withdraw"?"Processing…":"Withdraw available balance"}</button>
    </div>
    {message&&<p role="status" className="notice">{message}</p>}
  </section>;
}
