"use client";
import {useState} from "react";
export default function AdminOrderControls({orderId,action}:{orderId:string;action:"record_manual_payout"|"record_manual_refund"}) {
 const [value,setValue]=useState("");const [msg,setMsg]=useState("");const [busy,setBusy]=useState(false);
 async function run() {
  setBusy(true);setMsg("");
  try {
   const r=await fetch("/api/admin/orders/"+orderId,{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({action,reference:value})});
   const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not update order");
   setMsg("Saved");location.reload();
  } catch(e) {setMsg(e instanceof Error?e.message:"Request failed");}
  finally {setBusy(false);}
 }
 return <div className="actions">
  <input placeholder={action==="record_manual_refund"?"Refund payment reference":"Bank transfer reference"} value={value} onChange={e=>setValue(e.target.value)}/>
  <button className="secondary" disabled={busy||!value.trim()} onClick={run}>{busy?"Saving…":action==="record_manual_refund"?"Record manual refund sent":"Record manual payout sent"}</button>
  {msg&&<small>{msg}</small>}
 </div>;
}
