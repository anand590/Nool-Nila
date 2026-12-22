import React,{useState} from 'react';
import {Link} from 'react-router-dom';
import {fetchApi} from '../../lib/api';
export function TokenPage({mode}:{mode:'verify'|'reset'}) {
  const [token]=useState(()=>new URLSearchParams(window.location.hash.slice(1)).get('token') || '');
  const [password,setPassword]=useState(''),[visible,setVisible]=useState(false),[message,setMessage]=useState('');
  React.useEffect(()=>{if(location.hash)history.replaceState(null,'',location.pathname);},[]);
  return <div className="max-w-md mx-auto p-8 space-y-4"><h1 className="font-serif text-2xl">{mode==='verify'?'Verify email':'Reset password'}</h1>
    {!token?<p>This link is missing or invalid.</p>:<form className="space-y-3" onSubmit={async e=>{e.preventDefault();try{const r=await fetchApi('/auth/'+(mode==='verify'?'verify-email':'reset-password'),{method:'POST',body:JSON.stringify({token,password})});setMessage(r.data.message);}catch(e:any){setMessage(e.message);}}}>
      {mode==='reset'&&<><label>New password <input required minLength={8} maxLength={128} type={visible?'text':'password'} className="border rounded p-2" value={password} onChange={e=>setPassword(e.target.value)}/></label><button type="button" onClick={()=>setVisible(!visible)}>{visible?'Hide':'Show'} password</button><p>Use a long, unique password. {password.length>=12?'Length is good.':'Aim for 12 or more characters.'}</p></>}
      <button className="bg-brand-maroon text-white rounded px-4 py-2">{mode==='verify'?'Verify email':'Reset password'}</button></form>}
    {message&&<p role="status">{message}</p>}<Link className="underline" to="/login">Sign in</Link></div>;
}
