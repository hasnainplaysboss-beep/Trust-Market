"use client";
import {useState} from "react";

const MINIMUM_ITEM_SUBTOTAL_PENCE = 650;

export function ListingActions({listingId,pricePence,shippingSet=true,acceptedOfferId,acceptedPricePence}:{listingId:string;pricePence:number;shippingSet?:boolean;acceptedOfferId?:string;acceptedPricePence?:number}){
 const [offer,setOffer]=useState((Number(pricePence)/100*.9).toFixed(2));
 const [note,setNote]=useState("");
 const [msg,setMsg]=useState("Hi, is this item still available?");
 const [status,setStatus]=useState("");
 const [busy,setBusy]=useState(false);
 const itemPrice=Number(pricePence);
 const acceptedPrice=Number(acceptedPricePence||0);
 const acceptedPriceMeetsMinimum=acceptedPrice>=MINIMUM_ITEM_SUBTOTAL_PENCE;
 const listingMeetsMinimum=itemPrice>=MINIMUM_ITEM_SUBTOTAL_PENCE;
 async function send(path:string,body:unknown){
  setBusy(true);setStatus("");
  try{
   const r=await fetch(path,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});
   const d=await r.json();
   if(!r.ok)throw new Error(typeof d.error==="string"?d.error:"Please sign in and try again.");
   if(d.conversationId)location.href="/inbox/"+d.conversationId;
   else setStatus("Request sent.");
  }catch(e){setStatus(e instanceof Error?e.message:"Request failed")}
  finally{setBusy(false)}
 }
 return <div className="card" style={{marginTop:22}}>
  <h3>Interested?</h3>
  {acceptedOfferId?<>
   <p className="notice">Your offer was accepted. Your personal price is £{(acceptedPrice/100).toFixed(2)}.</p>
   {!acceptedPriceMeetsMinimum
    ? <p className="notice">This accepted offer is below Trust Market’s £6.50 minimum item subtotal. Shipping and buyer protection do not count towards the minimum, so this order cannot be placed.</p>
    : shippingSet
      ? <a className="primary" href={"/checkout/"+listingId+"?offerId="+acceptedOfferId}>Buy at your accepted price</a>
      : <p className="notice">The seller needs to set a shipping price before this item can be purchased.</p>}
  </>:<>
   {!listingMeetsMinimum
    ? <p className="notice">This item is below Trust Market’s £6.50 minimum item subtotal, excluding shipping and buyer protection, so it cannot be purchased or offered on.</p>
    : <>
      {shippingSet?<a className="primary" href={"/checkout/"+listingId}>Buy this item</a>:<p className="notice">The seller needs to set a shipping price before this item can be purchased.</p>}
      <p className="muted">Payment is processed securely through Stripe. Postage is arranged by the seller. The minimum item subtotal is £6.50, excluding shipping and buyer protection.</p>
      <div className="field"><label>Make an offer (£)</label><input type="number" min="6.50" max={(itemPrice/100-.01).toFixed(2)} step="0.01" value={offer} onChange={e=>setOffer(e.target.value)}/></div>
      <div className="field"><label>Add a note with your offer (optional)</label><textarea value={note} onChange={e=>setNote(e.target.value)} maxLength={500}/></div>
      <button className="secondary" disabled={busy||!Number.isFinite(Number(offer))||Math.round(Number(offer)*100)<MINIMUM_ITEM_SUBTOTAL_PENCE||Math.round(Number(offer)*100)>=itemPrice} onClick={()=>send("/api/offers",{listingId,amountPence:Math.round(Number(offer)*100),message:note.trim()||undefined})}>Send offer</button>
    </>}
  </>}
  <div className="field"><label>Message the seller</label><textarea value={msg} onChange={e=>setMsg(e.target.value)}/></div>
  <button className="primary" disabled={busy||!msg.trim()} onClick={()=>send("/api/conversations",{listingId,message:msg})}>Message seller</button>
  {status&&<p role="status" className="notice">{status}</p>}
 </div>
}
