"use client";
import {useEffect,useState} from "react";
type Address={id:string;line1:string;line2?:string;city:string;postcode:string};
export default function CheckoutForm({listingId,offerId}:{listingId:string;offerId?:string}) {
  const [rows,setRows]=useState<Address[]>([]);
  const [selected,setSelected]=useState("");
  const [form,setForm]=useState({line1:"",line2:"",city:"",postcode:""});
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  async function loadAddresses() {
    const r=await fetch("/api/addresses");const d=await r.json();
    if(r.ok){setRows(d.addresses||[]);if(d.addresses?.length)setSelected(d.addresses[0].id);}
  }
  useEffect(()=>{loadAddresses();},[]);
  async function addAddress(e:React.FormEvent) {
    e.preventDefault();setError("");
    const r=await fetch("/api/addresses",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({...form,country:"GB"})});
    const d=await r.json();if(!r.ok){setError(d.error?.toString()||"Could not save address");return;}
    setRows(old=>[d.address,...old]);setSelected(d.address.id);setForm({line1:"",line2:"",city:"",postcode:""});
  }
  async function submit() {
    if(!selected){setError("Choose or add a delivery address.");return;}
    setBusy(true);setError("");
    try {
      const r=await fetch("/api/checkout",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({listingId,deliveryAddressId:selected,offerId})});
      const d=await r.json();
      if(!r.ok) {
        const detail=typeof d.error==="string"?d.error:
          Array.isArray(d.error?.formErrors)&&d.error.formErrors.length?d.error.formErrors.join(" "):
          Object.values(d.error?.fieldErrors||{}).flat().join(" ")||"Could not create order.";
        throw new Error(detail);
      }
      if(typeof d.checkoutUrl!=="string"||!d.checkoutUrl.trim())throw new Error("Secure checkout link was not returned. Your order has not been sent to Stripe.");
      let checkoutUrl:URL;
      try {checkoutUrl=new URL(d.checkoutUrl);}
      catch {throw new Error("Stripe returned an invalid checkout link. Please try again; if this continues, contact support.");}
      if(checkoutUrl.protocol!=="https:"||checkoutUrl.hostname!=="checkout.stripe.com") {
        throw new Error("The secure payment link is not a valid Stripe checkout address. Please contact support.");
      }
      window.location.assign(checkoutUrl.href);
    } catch(e) {setError(e instanceof Error?e.message:"Checkout failed");}
    finally {setBusy(false);}
  }
  return <div>
    <h3>Delivery address</h3>
    {rows.length>0?<div className="field"><select value={selected} onChange={e=>setSelected(e.target.value)}>{rows.map(a=><option key={a.id} value={a.id}>{a.line1}, {a.city}, {a.postcode}</option>)}</select></div>:<p className="muted">Add your UK delivery address below.</p>}
    <details open={!rows.length}><summary>Add a delivery address</summary><form className="field" onSubmit={addAddress}>
      <input required placeholder="Address line 1" value={form.line1} onChange={e=>setForm({...form,line1:e.target.value})}/>
      <input placeholder="Address line 2 (optional)" value={form.line2} onChange={e=>setForm({...form,line2:e.target.value})}/>
      <input required placeholder="Town / city" value={form.city} onChange={e=>setForm({...form,city:e.target.value})}/>
      <input required placeholder="Postcode" value={form.postcode} onChange={e=>setForm({...form,postcode:e.target.value})}/>
      <button className="secondary" type="submit">Save address</button>
    </form></details>
    <p className="notice">The seller sets the shipping price and arranges postage after payment. They will add the carrier and tracking details to your order. You will pay securely through Stripe; item, shipping and the 4.79% buyer protection fee are shown separately.</p>
    {error&&<p role="alert">{error}</p>}
    <button type="button" className="primary" disabled={busy||!selected} onClick={submit}>{busy?"Creating order…":"Continue to secure payment"}</button>
  </div>;
}