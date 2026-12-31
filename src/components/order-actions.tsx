"use client";
import {useState} from "react";

export default function OrderActions({orderId,isSeller,isBuyer,status,tracking,qrUrl,labelReady}:{orderId:string;isSeller:boolean;isBuyer:boolean;status:string;tracking:string|null;qrUrl:string|null;labelReady:boolean}) {
  const [msg,setMsg]=useState("");
  const [busy,setBusy]=useState(false);
  async function call(url:string,method:string,body?:unknown) {
    setBusy(true);setMsg("");
    try {
      const r=await fetch(url,{method,headers:{"content-type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});
      const d=await r.json();
      if(!r.ok)throw new Error(d.error||"Request failed");
      setMsg(d.message||"Updated.");
      location.reload();
    } catch(e) {setMsg(e instanceof Error?e.message:"Request failed");}
    finally {setBusy(false);}
  }
  return <div className="card">
    <h3>Delivery updates</h3>
    {tracking&&<p>Tracking number: <b>{tracking}</b></p>}
    {labelReady&&<p><a href={"/api/orders/"+orderId+"/shipping/label"} target="_blank" rel="noreferrer">Open / print carrier postage label (PDF)</a></p>}
    {!labelReady&&qrUrl&&<p><a href={qrUrl} target="_blank" rel="noreferrer">Open carrier label</a></p>}
    {isSeller&&["paid","label_created"].includes(status)&&<div className="field">
      <p className="muted">Book the selected service through the connected carrier account. The genuine carrier label is added to the private chat after the provider confirms the booking.</p>
      <button className="primary" disabled={busy} onClick={()=>call("/api/orders/"+orderId+"/shipping/book","POST")}>{busy?"Working…":labelReady?"Label booked":"Book postage and create label"}</button>
    </div>}
    {isSeller&&status==="label_created"&&labelReady&&<button className="secondary" disabled={busy} onClick={()=>call("/api/orders/"+orderId+"/shipping","PATCH",{dispatched:true})}>Mark parcel as dispatched</button>}
    {isBuyer&&["in_transit","delivered"].includes(status)&&<button className="primary" disabled={busy} onClick={()=>call("/api/orders/"+orderId+"/confirm","POST")}>Confirm item received</button>}
    {msg&&<p role="status" className="notice">{msg}</p>}
  </div>;
}
