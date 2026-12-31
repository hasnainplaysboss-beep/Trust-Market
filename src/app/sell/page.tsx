"use client";
import {useState} from "react";
import CloudinaryUploader from "@/components/cloudinary-uploader";
type FormState={title:string;description:string;price:string;shippingPrice:string;condition:string;parcelSize:string;weightGrams:string;lengthCm:string;widthCm:string;heightCm:string};
function errorMessage(value:any):string{if(typeof value==="string")return value;if(value&&typeof value==="object"){const fields=value.fieldErrors;if(fields&&typeof fields==="object"){for(const [field,errors] of Object.entries(fields)){if(Array.isArray(errors)&&errors.length)return field.replace(/([A-Z])/g," $1").replace(/^./,s=>s.toUpperCase())+": "+String(errors[0]);}}if(Array.isArray(value.issues)&&value.issues[0]?.message)return String(value.issues[0].message);}return "We couldn't publish your listing. Check the details and try again.";}
export default function Sell(){
 const[form,setForm]=useState<FormState>({title:"",description:"",price:"",shippingPrice:"",condition:"good",parcelSize:"small",weightGrams:"",lengthCm:"",widthCm:"",heightCm:""});
 const[photos,setPhotos]=useState<string[]>([]);const[msg,setMsg]=useState("");const[busy,setBusy]=useState(false);
 function change(k:keyof FormState,v:string){setForm(p=>({...p,[k]:v}));}
 async function submit(e:React.FormEvent){
  e.preventDefault();setBusy(true);setMsg("");
  try{
   if(form.title.trim().length<3)throw new Error("Enter an item title with at least 3 characters.");
   if(form.description.trim().length<10)throw new Error("Add a description of at least 10 characters.");
   const values=[["Item price",form.price,0.01,100000],["Shipping price",form.shippingPrice,0,1000],["Weight",form.weightGrams,1,30000],["Length",form.lengthCm,1,200],["Width",form.widthCm,1,200],["Height",form.heightCm,1,200]] as const;
   for(const [label,raw,min,max] of values){const n=Number(raw);if(raw.trim()===""||!Number.isFinite(n))throw new Error(label+" must be a valid number.");if(n<min||n>max)throw new Error(label+" must be between "+min+" and "+max+".");}
   if(!Number.isInteger(Number(form.weightGrams)))throw new Error("Weight must be entered in whole grams.");
   for(const [label,raw] of [["Length",form.lengthCm],["Width",form.widthCm],["Height",form.heightCm]] as const)if(!Number.isInteger(Number(raw)))throw new Error(label+" must be a whole number of centimetres.");
   if(photos.length>8)throw new Error("You can upload up to 8 listing photos.");
   for(const url of photos){let parsed:URL;try{parsed=new URL(url)}catch{throw new Error("A photo address is invalid. Remove that photo and upload it again.");}if(parsed.protocol!=="https:"||parsed.hostname!=="res.cloudinary.com")throw new Error("A photo was not uploaded securely. Remove it and upload it again.");}
   const r=await fetch("/api/listings",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({title:form.title.trim(),description:form.description.trim(),condition:form.condition,parcelSize:form.parcelSize,pricePence:Math.round(Number(form.price)*100),shippingPricePence:Math.round(Number(form.shippingPrice)*100),weightGrams:Number(form.weightGrams),lengthCm:Number(form.lengthCm),widthCm:Number(form.widthCm),heightCm:Number(form.heightCm),imageUrls:photos})});
   const d=await r.json().catch(()=>({error:"The server returned an unreadable response. Please try again."}));
   if(!r.ok)throw new Error(errorMessage(d.error));
   if(typeof d.id!=="string"||!d.id)throw new Error("The listing was saved, but its page could not be opened. Check My account before trying again.");
   window.location.assign("/listing/"+encodeURIComponent(d.id));
  }catch(e){setMsg(e instanceof Error?e.message:"Could not publish listing. Please try again.");}finally{setBusy(false);}
 }
 return <div className="wrap section sell-page"><form className="formcard sell-form" onSubmit={submit}>
  <div className="eyebrow">SELL ON TRUST MARKET</div><h1>List an item</h1><p className="muted">Add clear details and photos so buyers know exactly what they are getting.</p>
  <div className="field"><label htmlFor="listing-title">Item title</label><input id="listing-title" required minLength={3} maxLength={100} value={form.title} onChange={e=>change("title",e.target.value)} placeholder="e.g. Vintage Nike hoodie"/></div>
  <div className="field"><label htmlFor="listing-description">Description</label><textarea id="listing-description" required minLength={10} maxLength={3000} rows={5} value={form.description} onChange={e=>change("description",e.target.value)} placeholder="Describe the item, fit, details and any flaws."/></div>
  <div className="sell-two"><div className="field"><label htmlFor="listing-price">Item price (£)</label><input id="listing-price" required type="number" min="0.01" max="100000" step="0.01" value={form.price} onChange={e=>change("price",e.target.value)} placeholder="0.00"/></div><div className="field"><label htmlFor="listing-shipping">Shipping (£)</label><input id="listing-shipping" required type="number" min="0" max="1000" step="0.01" value={form.shippingPrice} onChange={e=>change("shippingPrice",e.target.value)} placeholder="0.00"/><small className="muted">Enter 0 for free shipping.</small></div></div>
  <div className="sell-section"><h2>Photos</h2><p className="muted">Upload up to 8 clear photos. JPG, PNG or WebP, up to 8 MB each.</p><CloudinaryUploader folder="listing" multiple onUploaded={url=>setPhotos(p=>p.includes(url)?p:[...p,url].slice(0,8))}/><div className="upload-previews">{photos.map((url,i)=><div key={url}><img src={url} alt={"Listing photo "+(i+1)}/><button type="button" className="secondary" onClick={()=>setPhotos(p=>p.filter(x=>x!==url))}>Remove</button></div>)}</div><small className="muted">{photos.length}/8 photos added</small></div>
  <div className="sell-section"><h2>Item details</h2><div className="sell-two"><div className="field"><label htmlFor="listing-condition">Condition</label><select id="listing-condition" value={form.condition} onChange={e=>change("condition",e.target.value)}><option value="new_with_tags">New with tags</option><option value="new_without_tags">New without tags</option><option value="like_new">Like new</option><option value="very_good">Very good</option><option value="good">Good</option><option value="fair">Fair</option></select></div><div className="field"><label htmlFor="listing-parcel">Parcel size</label><select id="listing-parcel" value={form.parcelSize} onChange={e=>change("parcelSize",e.target.value)}><option value="small">Small</option><option value="medium">Medium</option><option value="large">Large</option></select></div></div>
  <div className="field"><label htmlFor="listing-weight">Packed weight (grams)</label><input id="listing-weight" required type="number" min="1" max="30000" step="1" value={form.weightGrams} onChange={e=>change("weightGrams",e.target.value)} placeholder="e.g. 850"/></div>
  <label className="field-label">Packed parcel dimensions (cm)</label><div className="sell-three"><input aria-label="Length in centimetres" required type="number" min="1" max="200" step="1" placeholder="Length" value={form.lengthCm} onChange={e=>change("lengthCm",e.target.value)}/><input aria-label="Width in centimetres" required type="number" min="1" max="200" step="1" placeholder="Width" value={form.widthCm} onChange={e=>change("widthCm",e.target.value)}/><input aria-label="Height in centimetres" required type="number" min="1" max="200" step="1" placeholder="Height" value={form.heightCm} onChange={e=>change("heightCm",e.target.value)}/></div><small className="muted">Use the parcel measurements after packing, not the item's dimensions.</small></div>
  <div className="notice">You arrange and pay for postage yourself after the sale, then add the carrier and tracking details to the order.</div>
  {msg&&<p role="alert" className="auth-error sell-error">{msg}</p>}
  <button className="primary sell-submit" disabled={busy}>{busy?"Publishing listing…":"Publish listing"}</button>
 </form></div>;
}