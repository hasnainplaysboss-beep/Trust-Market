"use client";
import {useState} from "react";
import {authClient} from "@/lib/auth/client";
export default function SignOutButton(){
 const[busy,setBusy]=useState(false);
 const[error,setError]=useState("");
 async function signOut(){
  setBusy(true);setError("");
  try{
   const result=await authClient.signOut();
   if(result.error)throw new Error(result.error.message||"Could not sign out. Please try again.");
   window.location.assign("/");
  }catch(e){setError(e instanceof Error?e.message:"Could not sign out. Please try again.");setBusy(false);}
 }
 return <div>
  <button type="button" className="account-action signout-action" onClick={signOut} disabled={busy}>
   <span className="account-action-icon" aria-hidden="true">↪</span>
   <span><b>{busy?"Signing out…":"Sign out"}</b><small>Sign out of your Trust Market account</small></span>
   <strong>→</strong>
  </button>
  {error&&<p className="auth-error" role="alert">{error}</p>}
 </div>;
}
