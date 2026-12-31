"use client";
import {useState} from "react";
export default function ShippingPriceEditor({listingId,initialPricePence}:{listingId:string;initialPricePence:number|null}) {
 const [price,setPrice]=useState(initialPricePence===null?"":(initialPricePence/100).toFixed(2));
 const [busy,setBusy]=useState(false);const [message,setMessage]=useState("");
 async function save(){setBusy(true);setMessage("");try{
  if(price.trim()===""||!Number.isFinite(Number(price))||Number(price)<0)throw new Error("Enter a shipping price, or 0 for free shipping.");
  const r=await fetch("/api/listings/"+listingId+"/shipping",{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({shippingPricePence:Math.round(Number(price)*100)})});
  const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not save shipping price.");
  setMessage("Shipping price saved.");location.reload();
 }catch(e){setMessage(e instanceof Error?e.message:"Could not save shipping price.");}finally{setBusy(false);}}
 return <div className="field"><label>Shipping price (£)</label><input type="number" min="0" max="1000" step=".01" placeholder="0.00 for free shipping" value={price} onChange={e=>setPrice(e.target.value)}/><button type="button" className="secondary" disabled={busy} onClick={save}>{busy?"Saving…":"Save shipping price"}</button>{message&&<p role="status">{message}</p>}</div>;
}