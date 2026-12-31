"use client";
import {useState} from "react";
export default function OrderActions({orderId,isSeller,isBuyer,status,tracking,shippingCarrier}:{orderId:string;isSeller:boolean;isBuyer:boolean;status:string;tracking:string|null;shippingCarrier:string|null}) {
  const [msg,setMsg]=useState("");
  const [busy,setBusy]=useState(false);
  const [carrier,setCarrier]=useState(shippingCarrier||"");
  const [trackingNumber,setTrackingNumber]=useState(tracking||"");
  async function call(url:string,method:string,body?:unknown) {
    setBusy(true);setMsg("");
    try {
      const r=await fetch(url,{method,headers:{"content-type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});
      const d=await r.json();if(!r.ok)throw new Error(d.error||"Request failed");
      setMsg(d.message||"Updated.");location.reload();
    } catch(e) {setMsg(e instanceof Error?e.message:"Request failed");}
    finally {setBusy(false);}
  }
  return <div className="card">
    <h3>Delivery updates</h3>
    {shippingCarrier&&<p>Carrier: <b>{shippingCarrier}</b></p>}
    {tracking&&<p>Tracking number: <b>{tracking}</b></p>}
    {isSeller&&["paid","in_transit"].includes(status)&&<div className="field">
      <p className="muted">Arrange and pay for postage directly with your chosen carrier. Add the carrier and tracking number here so the buyer can follow the delivery.</p>
      <label>Carrier (optional)</label><input maxLength={80} placeholder="e.g. Royal Mail, Evri, InPost" value={carrier} onChange={e=>setCarrier(e.target.value)}/>
      <label>Tracking number (optional)</label><input maxLength={120} placeholder="Tracking reference" value={trackingNumber} onChange={e=>setTrackingNumber(e.target.value)}/>
      <button className="secondary" disabled={busy||(!carrier.trim()&&!trackingNumber.trim())} onClick={()=>call("/api/orders/"+orderId+"/shipping","PATCH",{carrierName:carrier.trim()||undefined,trackingNumber:trackingNumber.trim()||undefined})}>Share tracking details</button>
      {status==="paid"&&<button className="primary" disabled={busy} onClick={()=>call("/api/orders/"+orderId+"/shipping","PATCH",{dispatched:true,carrierName:carrier.trim()||undefined,trackingNumber:trackingNumber.trim()||undefined})}>Mark parcel as dispatched</button>}
    </div>}
    {isBuyer&&["in_transit","delivered"].includes(status)&&<button className="primary" disabled={busy} onClick={()=>call("/api/orders/"+orderId+"/confirm","POST")}>Confirm item received</button>}
    {msg&&<p role="status" className="notice">{msg}</p>}
  </div>;
}