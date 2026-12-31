"use client";
import {useEffect, useState} from "react";

type Address = {id:string; line1:string; line2?:string|null; city:string; postcode:string};

export default function ShippingOriginSettings() {
  const [addresses,setAddresses] = useState<Address[]>([]);
  const [selected,setSelected] = useState("");
  const [form,setForm] = useState({line1:"",line2:"",city:"",postcode:""});
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);

  async function load() {
    const [a,o] = await Promise.all([fetch("/api/addresses"),fetch("/api/account/shipping-origin")]);
    const ad = await a.json();
    const origin = await o.json();
    if (a.ok) setAddresses(ad.addresses || []);
    if (o.ok) setSelected(origin.shippingAddressId || "");
  }
  useEffect(()=>{void load()},[]);

  async function saveOrigin(addressId:string) {
    setBusy(true);setMessage("");
    try {
      const r=await fetch("/api/account/shipping-origin",{method:"PUT",headers:{"content-type":"application/json"},body:JSON.stringify({addressId})});
      const d=await r.json();
      if(!r.ok) throw new Error(d.error || "Could not save dispatch address.");
      setSelected(addressId);setMessage("Dispatch address saved.");
    } catch(e) {setMessage(e instanceof Error?e.message:"Could not save dispatch address.");}
    finally {setBusy(false);}
  }

  async function addAddress(e:React.FormEvent) {
    e.preventDefault();setBusy(true);setMessage("");
    try {
      const r=await fetch("/api/addresses",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({...form,country:"GB"})});
      const d=await r.json();
      if(!r.ok) throw new Error(d.error || "Could not add address.");
      setAddresses(old=>[d.address,...old]);
      setForm({line1:"",line2:"",city:"",postcode:""});
      await saveOrigin(d.address.id);
    } catch(e) {setMessage(e instanceof Error?e.message:"Could not add address.");}
    finally {setBusy(false);}
  }

  return <section className="card">
    <h3>Dispatch address</h3>
    <p className="muted">Carriers need the address each seller sends parcels from. This address is shared with the shipping provider only when a label is booked.</p>
    {addresses.length>0 && <div className="field">
      <label>Default sender address</label>
      <select value={selected} onChange={e=>setSelected(e.target.value)}>
        <option value="">Choose dispatch address</option>
        {addresses.map(a=><option key={a.id} value={a.id}>{a.line1}, {a.city}, {a.postcode}</option>)}
      </select>
      <button type="button" className="secondary" disabled={busy||!selected} onClick={()=>saveOrigin(selected)}>Save dispatch address</button>
    </div>}
    <details open={addresses.length===0}>
      <summary>Add a dispatch address</summary>
      <form className="field" onSubmit={addAddress}>
        <input required placeholder="Address line 1" value={form.line1} onChange={e=>setForm({...form,line1:e.target.value})}/>
        <input placeholder="Address line 2 (optional)" value={form.line2} onChange={e=>setForm({...form,line2:e.target.value})}/>
        <input required placeholder="Town / city" value={form.city} onChange={e=>setForm({...form,city:e.target.value})}/>
        <input required placeholder="Postcode" value={form.postcode} onChange={e=>setForm({...form,postcode:e.target.value})}/>
        <button className="secondary" disabled={busy}>Add and use this address</button>
      </form>
    </details>
    {message && <p role="status" className="muted">{message}</p>}
  </section>;
}
