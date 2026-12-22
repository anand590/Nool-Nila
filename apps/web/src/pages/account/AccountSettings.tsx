import {Member} from '../../Member';
import React,{useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {Navigate,Link} from 'react-router-dom';
import {useAuth} from '../../context/AuthContext';
import {fetchApi} from '../../lib/api';
const field='border rounded px-3 py-2 text-sm';
const button='bg-brand-maroon text-white px-4 py-2 rounded text-sm';
export function AccountSettings() {
  const {user,isLoading,refreshUser,logout}=useAuth(),qc=useQueryClient();
  const [name,setName]=useState(''),[phone,setPhone]=useState(''),[msg,setMsg]=useState('');
  const [currentPassword,setCurrentPassword]=useState(''),[newPassword,setNewPassword]=useState('');
  const {data:prefs}=useQuery({queryKey:['preferences',user?.id],enabled:!!user,queryFn:async()=>(await fetchApi<any>('/account/preferences')).data});
  const {data:sessions,refetch}=useQuery({queryKey:['sessions',user?.id],enabled:!!user,queryFn:async()=>(await fetchApi<any[]>('/auth/sessions')).data});
  const {data:notes,refetch:refreshNotes}=useQuery({queryKey:['notifications',user?.id],enabled:!!user,queryFn:async()=>(await fetchApi<any[]>('/notifications')).data});
  React.useEffect(()=>{if(user){setName(user.name);setPhone(user.phone||'');}},[user]);
  const run=async(fn:()=>Promise<void>)=>{try{await fn();setMsg('Changes saved.');}catch(e:any){setMsg(e.message);}};
  if(isLoading)return <p>Loading account…</p>;
  if(!user)return <Navigate to="/login" replace/>;
  return <div className="max-w-3xl mx-auto p-4 sm:p-8 space-y-6"><Link to="/account" className="underline">Back to account</Link><h1 className="font-serif text-3xl font-bold">Account settings</h1><Member/>
    {msg&&<p role="status">{msg}</p>}
    <form className="space-y-3" onSubmit={e=>{e.preventDefault();void run(async()=>{await fetchApi('/account/profile',{method:'PATCH',body:JSON.stringify({name,phone})});await refreshUser();});}}>
      <h2 className="font-bold">Profile</h2><label className="block">Name <input required className={field} value={name} onChange={e=>setName(e.target.value)}/></label>
      <label className="block">Mobile <input className={field} value={phone} onChange={e=>setPhone(e.target.value)}/></label><button className={button}>Save profile</button></form>
    <section className="space-y-3"><h2 className="font-bold">Preferences</h2>
      <label className="block">Workspace theme <select className={field} value={prefs?.theme||'light'} onChange={e=>void run(async()=>{await fetchApi('/account/preferences',{method:'PATCH',body:JSON.stringify({...prefs,theme:e.target.value,widgets:prefs?.widgets||[]})});await qc.invalidateQueries({queryKey:['preferences']});})}><option value="light">Light</option><option value="dark">Dark</option></select></label>
      <label className="flex gap-2"><input type="checkbox" checked={prefs?.notificationsEnabled!==false} onChange={e=>void run(async()=>{await fetchApi('/account/preferences',{method:'PATCH',body:JSON.stringify({...prefs,notificationsEnabled:e.target.checked,widgets:prefs?.widgets||[]})});await qc.invalidateQueries({queryKey:['preferences']});})}/> Receive announcements</label></section>
    <form className="space-y-3" onSubmit={e=>{e.preventDefault();void run(async()=>{await fetchApi('/auth/change-password',{method:'POST',body:JSON.stringify({currentPassword,password:newPassword})});setCurrentPassword('');setNewPassword('');await refetch();});}}>
      <h2 className="font-bold">Change password</h2>
      <label className="block">Current password <input required type="password" autoComplete="current-password" className={field} value={currentPassword} onChange={e=>setCurrentPassword(e.target.value)}/></label>
      <label className="block">New password <input required minLength={8} maxLength={128} type="password" autoComplete="new-password" className={field} value={newPassword} onChange={e=>setNewPassword(e.target.value)}/></label>
      <button className={button}>Change password</button>
    </form>
    <section><h2 className="font-bold">Active sessions</h2>{sessions?.map(s=><div className="flex justify-between py-2 border-b" key={s.session_id}><span>{s.created_at}</span><button className="underline" onClick={()=>void run(async()=>{await fetchApi('/auth/sessions/revoke',{method:'POST',body:JSON.stringify({id:s.session_id})});await refetch();})}>Revoke</button></div>)}
      <button className={button+' mt-3'} onClick={()=>{if(confirm('Sign out on all devices?'))void run(async()=>{await fetchApi('/auth/sessions/revoke-all',{method:'POST'});await logout();});}}>Sign out all devices</button></section>
    <section><h2 className="font-bold">Notification history</h2><button className="underline" onClick={()=>void run(async()=>{await fetchApi('/notifications/read',{method:'POST',body:'{}'});await refreshNotes();})}>Mark all read</button>
      {notes?.length?notes.map(n=><button key={n.id} className="block text-left w-full border-b py-2" onClick={()=>void run(async()=>{await fetchApi('/notifications/read',{method:'POST',body:JSON.stringify({id:n.id})});await refreshNotes();})}><small>{n.category} · {n.priority} · {n.read_at?'Read':'Unread'}</small><br/>{n.message}</button>):<p>No notifications yet.</p>}</section>
  </div>;
}
export function AccessDenied(){return <div className="p-12 text-center"><h1 className="font-serif text-3xl">Access denied</h1><p>Your account does not have permission to open this page.</p><Link className="underline" to="/account">Return to account</Link></div>;}

