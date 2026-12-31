"use client";
import {useState} from "react";
type Props={folder:"listing"|"profile"|"message";onUploaded:(url:string)=>void;multiple?:boolean};
export default function CloudinaryUploader({folder,onUploaded,multiple=false}:Props){
 const[busy,setBusy]=useState(false);const[msg,setMsg]=useState("");
 async function upload(files:FileList|null){
  if(!files?.length)return;setBusy(true);setMsg("");
  try{
   for(const file of Array.from(files)){
    if(!file.type.startsWith("image/"))throw new Error("Please choose an image file.");
    if(file.size>8*1024*1024)throw new Error("Each image must be 8 MB or smaller.");
    const sr=await fetch("/api/uploads/sign",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({folder})});
    const sig=await sr.json().catch(()=>({error:"The upload service returned an unreadable response."}));
    if(!sr.ok)throw new Error(sig.error||"Could not prepare upload.");
    if(typeof sig.cloudName!=="string"||!/^[a-zA-Z0-9_-]+$/.test(sig.cloudName))throw new Error("Cloudinary is not configured correctly. Check the Cloudinary cloud name in the deployment settings.");
    if(!sig.apiKey||!sig.signature||!sig.folder||!Number.isFinite(Number(sig.timestamp)))throw new Error("Cloudinary returned incomplete upload details. Please contact support.");
    const endpoint="https://api.cloudinary.com/v1_1/"+sig.cloudName+"/image/upload";
    const data=new FormData();data.append("file",file);data.append("api_key",String(sig.apiKey));data.append("timestamp",String(sig.timestamp));data.append("folder",String(sig.folder));data.append("signature",String(sig.signature));
    const response=await fetch(endpoint,{method:"POST",body:data});
    const result=await response.json().catch(()=>({error:{message:"Cloudinary returned an unreadable upload response."}}));
    if(!response.ok||typeof result.secure_url!=="string")throw new Error(result.error?.message||"Image upload failed. Please try again.");
    let imageUrl:URL;try{imageUrl=new URL(result.secure_url);}catch{throw new Error("Cloudinary returned an invalid image address. Please check the Cloudinary configuration.");}
    if(imageUrl.protocol!=="https:"||imageUrl.hostname!=="res.cloudinary.com")throw new Error("Cloudinary returned an unexpected image address.");
    onUploaded(imageUrl.toString());
   }
   setMsg("Photo uploaded.");
  }catch(e){setMsg(e instanceof Error?e.message:"Upload failed. Please try again.");}
  finally{setBusy(false);}
 }
 return <div className="field"><label>{folder==="listing"?"Listing photos":folder==="profile"?"Profile photo":"Add a photo to chat"}</label><input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple={multiple} disabled={busy} onChange={e=>{const files=e.target.files;void upload(files);e.currentTarget.value="";}}/><small className="muted">Secure Cloudinary upload · images up to 8 MB</small>{busy&&<small>Uploading…</small>}{msg&&<small role="status">{msg}</small>}</div>;
}