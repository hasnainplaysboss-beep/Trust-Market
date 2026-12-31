"use client";
import {useEffect,useState} from "react";
type Address={id:string;line1:string;line2?:string;city:string;postcode:string};
type Rate={carrier:string;serviceId:number;name:string;pricePence:number;currency:string};

export default function CheckoutForm({listingId,offerId}:{listingId:string;offerId?:string}) {
  const [rows,setRows]=useState<Address[]>([]);
  const [selected,setSelected]=useState("");
  const [carrier,setCarrier]=useState("inpost");
  const [carriers,setCarriers]=useState<string[]>(["inpost","royal_mail","evri","dpd"]);
  const [rates,setRates]=useState<Rate[]>([]);
  const [serviceId,setServiceId]=useState("");
  const [rateBusy,setRateBusy]=useState(false);
  const [rateError,setRateError]=useState("");
  const [form,setForm]=useState({line1:"",line2:"",city:"",postcode:""});
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");

  async function loadAddresses() {
    const r=await fetch("/api/addresses");
    const d=await r.json();
    if(r.ok) {
      setRows(d.addresses||[]);
      if(d.addresses?.length)setSelected(d.addresses[0].id);
    }
  }

  useEffect(()=>{
    loadAddresses();
    fetch("/api/seller-carriers?listingId="+listingId).then(r=>r.json()).then(d=>{
      if(Array.isArray(d.carriers)) {
        setCarriers(d.carriers);
        if(d.carriers.length)setCarrier(d.carriers[0]);
      }
    });
  },[listingId]);

  useEffect(()=>{
    if(!selected || !carrier) {setRates([]);setServiceId("");return;}
    let active=true;
    setRateBusy(true);setRateError("");setRates([]);setServiceId("");
    fetch("/api/shipping/rates",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({listingId,deliveryAddressId:selected,carrier,offerId})})
      .then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not retrieve live carrier prices.");return d as {rates:Rate[]};})
      .then(d=>{if(active){setRates(d.rates||[]);setServiceId(d.rates?.[0]?String(d.rates[0].serviceId):"");}})
      .catch(e=>{if(active)setRateError(e instanceof Error?e.message:"Could not retrieve live carrier prices.");})
      .finally(()=>{if(active)setRateBusy(false);});
    return ()=>{active=false;};
  },[listingId,selected,carrier]);

  async function addAddress(e:React.FormEvent) {
    e.preventDefault();setError("");
    const r=await fetch("/api/addresses",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({...form,country:"GB"})});
    const d=await r.json();
    if(!r.ok){setError(d.error?.toString()||"Could not save address");return;}
    setRows(old=>[d.address,...old]);setSelected(d.address.id);setForm({line1:"",line2:"",city:"",postcode:""});
  }

  async function submit() {
    const chosen=rates.find(rate=>String(rate.serviceId)===serviceId);
    if(!chosen)return;
    setBusy(true);setError("");
    try {
      const r=await fetch("/api/checkout",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({
        listingId,carrier,carrierServiceId:chosen.serviceId,quotedShippingPence:chosen.pricePence,deliveryAddressId:selected,offerId
      })});
      const d=await r.json();
      if(!r.ok)throw new Error(typeof d.error==="string"?d.error:"Could not create order");
      if(!d.checkoutUrl)throw new Error("Secure checkout link was not returned.");
      window.location.assign(d.checkoutUrl);
    } catch(e) {setError(e instanceof Error?e.message:"Checkout failed");}
    finally {setBusy(false);}
  }

  const chosenRate=rates.find(rate=>String(rate.serviceId)===serviceId);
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
    <h3>Delivery carrier</h3>
    {carriers.length===0?<p className="notice">This seller has not enabled a delivery carrier. Contact the seller or choose another listing.</p>:<div className="field">
      <select value={carrier} onChange={e=>setCarrier(e.target.value)}>{carriers.map(c=><option key={c} value={c}>{c==="royal_mail"?"Royal Mail":c==="inpost"?"InPost":c==="evri"?"Evri":"DPD"}</option>)}</select>
    </div>}
    <h3>Live delivery services</h3>
    {rateBusy&&<p className="muted">Checking live carrier prices…</p>}
    {rateError&&<p role="alert" className="notice">{rateError}</p>}
    {!rateBusy&&rates.length>0&&<div className="field">
      <label>Choose a service</label>
      <select value={serviceId} onChange={e=>setServiceId(e.target.value)}>{rates.map(rate=><option key={rate.serviceId} value={rate.serviceId}>{rate.name} · £{(rate.pricePence/100).toFixed(2)}</option>)}</select>
      {chosenRate&&<p className="muted">Live carrier quote: £{(chosenRate.pricePence/100).toFixed(2)}</p>}
    </div>}
    <p className="notice">Shipping is priced from the selected carrier’s live quote. You will be redirected to Stripe’s secure card checkout; the item, postage and 4.79% buyer protection fee are shown separately.</p>
    {error&&<p role="alert">{error}</p>}
    <button type="button" className="primary" disabled={busy||rateBusy||!selected||!chosenRate} onClick={submit}>{busy?"Creating order…":"Continue to secure payment"}</button>
  </div>;
}
