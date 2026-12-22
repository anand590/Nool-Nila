import React,{useState} from 'react';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import {fetchApi} from '../../lib/api';
import {useAuth} from '../../context/AuthContext';
export function FirstLoginPage() {
  const token=(useLocation().state as any)?.changeToken;
  const navigate=useNavigate(),{refreshUser}=useAuth();
  const [password,setPassword]=useState(''),[confirm,setConfirm]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  if(!token)return <div className="p-8"><p>Please sign in again with your temporary password.</p><Link to="/login" className="underline">Sign in</Link></div>;
  return <div className="max-w-md mx-auto p-8 space-y-4"><h1 className="font-serif text-2xl">Set your password</h1>
    <p>Choose a private password to finish signing in.</p>
    <form className="space-y-3" onSubmit={async e=>{e.preventDefault();if(password!==confirm){setError('Passwords do not match.');return;}setBusy(true);
      try{const r=await fetchApi<any>('/auth/first-login',{method:'POST',body:JSON.stringify({token,password})});
        await refreshUser();const staff=r.data.user.permissions?.some((p:string)=>['catalog.read','orders.read','records.approve','users.read'].includes(p));
        navigate(staff?'/admin':'/account',{replace:true});
      }catch(err:any){setError(err.message);}finally{setBusy(false);}}}>
      <label className="block">New password <input className="border rounded p-2 w-full" type="password" required minLength={8} maxLength={128} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>
      <label className="block">Confirm password <input className="border rounded p-2 w-full" type="password" required autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>
      {error&&<p role="alert">{error}</p>}<button disabled={busy} className="bg-brand-maroon text-white rounded px-4 py-2">Set password</button>
    </form></div>;
}
