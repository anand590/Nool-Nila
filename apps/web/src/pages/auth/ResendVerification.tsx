import React,{useState} from 'react';
import {Link} from 'react-router-dom';
import {fetchApi} from '../../lib/api';
export function ResendVerification(){
 const [email,setEmail]=useState(''),[message,setMessage]=useState('');
 return <div className="max-w-md mx-auto p-8 space-y-4"><h1 className="font-serif text-2xl">Resend verification</h1>
 <form className="space-y-3" onSubmit={async e=>{e.preventDefault();try{const r=await fetchApi('/auth/resend-verification',{method:'POST',body:JSON.stringify({email})});setMessage(r.data.message);}catch(err:any){setMessage(err.message);}}}>
 <label className="block">Email <input className="border rounded p-2" type="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label><button className="bg-brand-maroon text-white px-4 py-2 rounded">Send instructions</button></form>
 {message&&<p role="status">{message}</p>}<Link className="underline" to="/login">Back to sign in</Link></div>;
}
