"use client";
import {useEffect,useState} from "react";

type Address = {id:string;line1:string;line2?:string;city:string;postcode:string};
type ApiError = {error?:unknown};

async function readJson(response: Response): Promise<any> {
  return response.json().catch(() => ({
    error: `The server returned an unreadable response (HTTP ${response.status}). Please try again.`,
  }));
}

function errorText(value: unknown, fallback: string): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "formErrors" in value) {
    const details = value as {formErrors?:string[];fieldErrors?:Record<string,string[]>};
    const messages = [
      ...(details.formErrors || []),
      ...Object.values(details.fieldErrors || {}).flat(),
    ];
    if (messages.length) return messages.join(" ");
  }
  return fallback;
}

export default function CheckoutForm({listingId,offerId}:{listingId:string;offerId?:string}) {
  const [rows,setRows] = useState<Address[]>([]);
  const [selected,setSelected] = useState("");
  const [form,setForm] = useState({line1:"",line2:"",city:"",postcode:""});
  const [busy,setBusy] = useState(false);
  const [savingAddress,setSavingAddress] = useState(false);
  const [error,setError] = useState("");

  async function loadAddresses() {
    try {
      const response = await fetch("/api/addresses");
      const data = await readJson(response);
      if (!response.ok) throw new Error(errorText(data.error, "Could not load your saved addresses."));
      const addresses = Array.isArray(data.addresses) ? data.addresses : [];
      setRows(addresses);
      if (addresses.length) setSelected(addresses[0].id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load your saved addresses.");
    }
  }

  useEffect(() => { void loadAddresses(); }, []);

  async function addAddress(e:React.FormEvent) {
    e.preventDefault();
    if (savingAddress) return;
    setSavingAddress(true);
    setError("");
    try {
      const response = await fetch("/api/addresses", {
        method:"POST",
        headers:{"content-type":"application/json"},
        body:JSON.stringify({...form,country:"GB"}),
      });
      const data = await readJson(response);
      if (!response.ok) throw new Error(errorText(data.error, "Could not save address."));
      if (!data.address?.id) throw new Error("The address was saved but the server did not return it. Reload your addresses.");
      setRows(old => [data.address,...old]);
      setSelected(data.address.id);
      setForm({line1:"",line2:"",city:"",postcode:""});
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save address.");
    } finally {
      setSavingAddress(false);
    }
  }

  async function submit() {
    if (busy) return;
    if (!selected) {
      setError("Choose or add a delivery address.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/checkout", {
        method:"POST",
        headers:{"content-type":"application/json"},
        body:JSON.stringify({listingId,deliveryAddressId:selected,offerId}),
      });
      const data = await readJson(response);
      if (!response.ok) throw new Error(errorText(data.error, "Could not create order."));
      if (typeof data.checkoutUrl !== "string" || !data.checkoutUrl.trim()) {
        throw new Error("Secure checkout link was not returned. No payment has been taken.");
      }

      let checkoutUrl: URL;
      try {
        checkoutUrl = new URL(data.checkoutUrl);
      } catch {
        throw new Error("Stripe returned an invalid checkout link. No payment has been taken.");
      }
      if (checkoutUrl.protocol !== "https:" || checkoutUrl.hostname !== "checkout.stripe.com") {
        throw new Error("The secure payment link is not a valid Stripe Checkout address. No payment has been taken.");
      }
      window.location.assign(checkoutUrl.toString());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Checkout failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return <div>
    <h3>Delivery address</h3>
    {rows.length > 0
      ? <div className="field"><select value={selected} onChange={e=>setSelected(e.target.value)}>{rows.map(a=><option key={a.id} value={a.id}>{a.line1}, {a.city}, {a.postcode}</option>)}</select></div>
      : <p className="muted">Add your UK delivery address below.</p>}
    <details open={!rows.length}>
      <summary>Add a delivery address</summary>
      <form className="field" onSubmit={addAddress}>
        <input required placeholder="Address line 1" value={form.line1} onChange={e=>setForm({...form,line1:e.target.value})}/>
        <input placeholder="Address line 2 (optional)" value={form.line2} onChange={e=>setForm({...form,line2:e.target.value})}/>
        <input required placeholder="Town / city" value={form.city} onChange={e=>setForm({...form,city:e.target.value})}/>
        <input required placeholder="Postcode" value={form.postcode} onChange={e=>setForm({...form,postcode:e.target.value})}/>
        <button className="secondary" type="submit" disabled={savingAddress}>{savingAddress ? "Saving address…" : "Save address"}</button>
      </form>
    </details>
    <p className="notice">The seller sets the shipping price and arranges postage after payment. They will add the carrier and tracking details to your order. You will pay securely through Stripe; item, shipping and the 4.79% buyer protection fee are shown separately.</p>
    {error && <p role="alert">{error}</p>}
    <button type="button" className="primary" disabled={busy || !selected} onClick={submit}>{busy ? "Creating order…" : "Continue to secure payment"}</button>
  </div>;
}
