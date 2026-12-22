import React,{useState} from 'react';
import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {Link,useSearchParams} from 'react-router-dom';
import {fetchApi} from '../../lib/api';
import {useAuth} from '../../context/AuthContext';

const field='border border-stone-300 rounded px-3 py-2 text-sm bg-white text-stone-900';
const btn='bg-brand-maroon text-white rounded px-3 py-2 text-sm disabled:opacity-50';
const box='rounded-xl border border-stone-300 bg-white text-stone-900 p-4 sm:p-6';
function useApi(path:string) {
  return useQuery({queryKey:['workspace',path],queryFn:async()=>(await fetchApi<any>(path)).data});
}
function Feedback({error,loading}:{error:any;loading:boolean}) {
  return <>{loading&&<p role="status" className="animate-pulse">Loading…</p>}{error&&<p role="alert" className="text-red-700">{error.message}</p>}</>;
}
function download(path:string) {
  const a=document.createElement('a');a.href='/api/v1'+path;a.download='boutique-report.csv';a.click();
}
export function Overview() {
  const {user,can}=useAuth();
  const {data,error,isLoading}=useApi('/admin/dashboard');
  const {data:prefs}=useApi('/account/preferences');
  const [widgets,setWidgets]=useState<string[]>([]);
  React.useEffect(()=>{if(prefs) setWidgets(prefs.widgets);},[prefs]);
  const cards=[
    ...(can('orders.read')||can('records.approve')?[['orders','Total requests','totalOrders','/admin/orders'],['tasks','Pending requests','pendingConfirmations','/admin/orders?status=PENDING_CONFIRMATION']]:[]),
    ...(can('catalog.read')?[['stock','Low stock','lowStockCount',can('inventory.manage')?'/admin/inventory':'/admin/products']]:[])
  ];
  if(can('users.read') && data?.users) cards.push(['users','Total users','users.total','/admin/users']);
  if(can('users.read') && data?.users) cards.push(
    ['active-users','Active users','users.active','/admin/users?status=ACTIVE'],
    ['pending-users','Pending approval','users.pending','/admin/users?status=PENDING']
  );
  const shown=cards.filter(c=>!prefs?.widgets?.length||prefs.widgets.includes(c[0]));
  return <div className="space-y-6"><div><h1 className="font-serif text-3xl font-bold">Welcome, {user?.name}</h1><p>Live boutique workspace overview.</p></div>
    <Feedback error={error} loading={isLoading}/>
    {data && <section className={box+' space-y-2 text-sm'}>
      <h2 className="font-bold text-base">Store checks</h2>
      {!data.factorEnabled && <p><Link className="underline" to="/account/settings">Set up two-step login</Link> with your authenticator app.</p>}
      {data.contactConfigured===false && <p><Link className="underline" to="/admin/settings">Add a business contact</Link> to enable customer enquiries.</p>}
      {data.emailDelivery===false && <p>Automated password reset emails are unavailable. Configure the mail sender and API key in Cloudflare.</p>}
      {data.units!=null && <>
        <p><Link className="underline" to="/admin/products">{data.totalProducts} published sarees</Link> · {data.units} units · {data.soldOut} sold out · {data.archived} archived</p>
        <p>{data.singlePhoto} listings have fewer than two photos · {data.noVideo} have no video. Open Sarees to review cover photos and prices.</p>
      </>}
      {data.mediaBytes!=null && <p>Uploaded photos and videos in D1 · {(data.mediaBytes/1048576).toFixed(2)} MiB</p>}
    </section>}
    <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">{shown.map(([key,label,metric,href])=><Link key={key} to={href} className={box}><p className="text-sm text-stone-600">{label}</p><strong className="text-3xl">{(metric.startsWith('users.')?data?.users?.[metric.slice(6)]:data?.[metric]) ?? '—'}</strong></Link>)}</div>
    <div className={box}><h2 className="font-bold">Recent requests</h2>{data?.recentOrders?.length?data.recentOrders.map((o:any)=><Link key={o.id} to="/admin/orders" className="block border-b py-2">{o.orderNumber} · {o.status}</Link>):<p>No requests available.</p>}</div>
    <div className="flex flex-wrap gap-3">{can('analytics.view')&&<Link className={btn} to="/admin/analytics">Explore analytics</Link>}{can('users.read')&&<Link className={btn} to="/admin/users">Manage users</Link>}</div>
    {can('notifications.manage')&&<form className={box} onSubmit={async e=>{e.preventDefault();const form=e.currentTarget;try{await fetchApi('/admin/notifications',{method:'POST',body:JSON.stringify({message:new FormData(form).get('message')})});form.reset();alert('Announcement sent.');}catch(err:any){alert(err.message);}}}><label>Store announcement <input required maxLength={500} name="message" className={field}/></label> <button className={btn}>Send</button></form>}
    <details className={box}><summary className="cursor-pointer font-semibold">Dashboard preferences</summary>
      {cards.map(([key,label])=><label key={key} className="flex gap-2 py-1"><input type="checkbox" checked={widgets.length===0||widgets.includes(key)} onChange={e=>{const current=widgets.length?widgets:cards.map(c=>c[0]);setWidgets(e.target.checked?[...current,key]:current.filter(x=>x!==key));}}/>{label}</label>)}
      <button className={btn} onClick={()=>void fetchApi('/account/preferences',{method:'PATCH',body:JSON.stringify({...prefs,widgets})})}>Save preferences</button>
    </details></div>;
}export function UsersPage() {
  const qc=useQueryClient(),{can,user}=useAuth();
  const [initialFilters]=useSearchParams();
  const [attested,setAttested]=useState(false);
  const [checked,setChecked]=useState<string[]>([]);
  const [search,setSearch]=useState(''),[debounced,setDebounced]=useState(''),[role,setRole]=useState(''),[status,setStatus]=useState(initialFilters.get('status')||''),[page,setPage]=useState(1),[sort,setSort]=useState('created');
  const [selected,setSelected]=useState<any>(null),[message,setMessage]=useState(''),[invite,setInvite]=useState(false),[name,setName]=useState(''),[email,setEmail]=useState(''),[roles,setRoles]=useState<string[]>([]);
  const [workerRole,setWorkerRole]=useState('USER'),[credentials,setCredentials]=useState<{email:string;temporaryPassword:string}|null>(null);
  const [from,setFrom]=useState(''),[to,setTo]=useState('');
  React.useEffect(()=>{const timer=setTimeout(()=>setDebounced(search),300);return ()=>clearTimeout(timer);},[search]);
  const params=new URLSearchParams({search:debounced,role,status,page:String(page),sort,from,to});
  const {data,error,isLoading}=useApi('/admin/users?'+params);
  const {data:roleList}=useApi('/admin/roles');
  const rolesChanged=selected && (roles.length!==selected.roles.length || roles.some(r=>!selected.roles.includes(r)));
  const [saving,setSaving]=useState(false);
  const mutate=async(path:string,method:string,body:any)=>{
    setSaving(true);
    try {
      const result=await fetchApi<any>(path,{method,body:JSON.stringify(body)});
      if(body.roles){
        const saved:string[]=result.data.roles;
        if(saved.length!==roles.length||roles.some(r=>!saved.includes(r))) throw new Error('Saved roles differ. Refresh and inspect the account.');
        setSelected((current:any)=>current?.id===selected.id?{...current,roles:saved}:current);
        setMessage('Saved '+saved.join(', ')+' for '+selected.email+'.');
        await qc.invalidateQueries({queryKey:['workspace']});
        return;
      }
      setMessage('Account updated.');setSelected(null);setInvite(false);await qc.invalidateQueries({queryKey:['workspace']});}
    catch(e:any){setMessage(e.message);}
    finally {setSaving(false);}
  };
  const edit=(u:any)=>{setSelected(u);setName(u.name);setRoles(u.roles || []);setMessage('');setAttested(false);};
  const issue=async(path:string,body:any)=>{
    try{
      const r=await fetchApi<{email:string;temporaryPassword:string}>(path,{method:'POST',body:JSON.stringify(body)});
      setCredentials(r.data);setInvite(false);setSelected(null);setMessage('Temporary login created.');
      await qc.invalidateQueries({queryKey:['workspace']});
    }catch(e:any){setMessage(e.message);}
  };
  const mailto=credentials?'mailto:'+encodeURIComponent(credentials.email)+'?subject='+encodeURIComponent('Nool & Nila worker login')+'&body='+encodeURIComponent(
    'Your Nool & Nila login\nEmail: '+credentials.email+'\nTemporary password: '+credentials.temporaryPassword+'\nSign in at '+window.location.origin+'/login and set a new private password.'): '';
  return <div className="space-y-4"><h1 className="font-serif text-3xl font-bold">User management</h1>
    <div className="flex flex-wrap gap-2">
      <input className={field} placeholder="Search name or email" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/>
      <select className={field} value={role} onChange={e=>{setRole(e.target.value);setPage(1);}}><option value="">All roles</option>{roleList?.map((r:any)=><option key={r.id} value={r.id}>{r.name}</option>)}</select>
      <select className={field} value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}}><option value="">All statuses</option>{['ACTIVE','PENDING','SUSPENDED','DEACTIVATED'].map(s=><option key={s}>{s}</option>)}</select>
      <select className={field} value={sort} onChange={e=>setSort(e.target.value)}><option value="created">Registration date</option><option value="name">Name</option><option value="email">Email</option></select>
      <input aria-label="Registered from" className={field} type="date" value={from} onChange={e=>setFrom(e.target.value)}/><input aria-label="Registered through" className={field} type="date" value={to} onChange={e=>setTo(e.target.value)}/>
      {can('users.create')&&<button className={btn} onClick={()=>{setInvite(true);setName('');setEmail('');setWorkerRole('USER');}}>Create worker login</button>}
      {can('reports.export')&&<button className={btn} onClick={()=>download('/admin/users/export?'+params)}>Export CSV</button>}
    </div>
    {message&&!selected&&<p role="status">{message}</p>}<Feedback error={error} loading={isLoading}/>
    {can('users.update')&&checked.length>0&&<div className="flex gap-3 items-center"><span>{checked.length} selected</span>{['SUSPENDED','ACTIVE'].map(s=><button key={s} className={btn} onClick={async()=>{if(!confirm('Apply '+s+' to '+checked.length+' accounts?'))return;let failed=0;for(const id of checked){try{await fetchApi('/admin/users/'+id,{method:'PATCH',body:JSON.stringify({status:s})});}catch{failed++;}}setChecked([]);setMessage(failed?failed+' updates were denied or failed.':'Accounts updated.');await qc.invalidateQueries({queryKey:['workspace']});}}>{s==='ACTIVE'?'Reactivate':'Suspend'}</button>)}</div>}
    <div className="overflow-x-auto"><table className="w-full text-sm text-left"><thead><tr>{['Select','Name','Email','Roles','Status',''].map((h,i)=><th className="p-3 border-b" key={i}>{h}</th>)}</tr></thead><tbody>
      {data?.items.map((u:any)=><tr key={u.id} className="border-b"><td><input aria-label={"Select "+u.name} type="checkbox" checked={checked.includes(u.id)} onChange={e=>setChecked(e.target.checked?[...checked,u.id]:checked.filter(id=>id!==u.id))}/></td><td className="p-3">{u.name}</td><td className="p-3">{u.email}</td><td className="p-3">{u.roles?.join(', ')}</td><td className="p-3">{u.status}</td><td><button className="underline" onClick={()=>edit(u)}>Inspect</button></td></tr>)}
    </tbody></table></div>
    <div className="flex gap-4 items-center"><button disabled={page<=1} onClick={()=>setPage(page-1)}>Previous</button><span>Page {page} · {data?.total || 0} users</span><button disabled={page*25>=(data?.total||0)} onClick={()=>setPage(page+1)}>Next</button></div>
    {invite&&<form className={box+' space-y-3'} onSubmit={e=>{e.preventDefault();void issue('/admin/users/worker',{name,email,role:workerRole});}}><h2>Create worker login</h2>
      <label className="block">Name <input required className={field} value={name} onChange={e=>setName(e.target.value)}/></label>
      <label className="block">Email <input required type="email" className={field} value={email} onChange={e=>setEmail(e.target.value)}/></label>
      <label className="block">Role <select className={field} value={workerRole} onChange={e=>setWorkerRole(e.target.value)}><option value="USER">User</option>{can('roles.manage')&&<option value="STAFF">Staff</option>}</select></label>
      <button className={btn}>Create temporary login</button> <button type="button" className="underline" onClick={()=>{if(confirm('Email a '+workerRole+' activation link to '+email+'?'))void mutate('/admin/users','POST',{name,email,role:workerRole})}}>Email invitation</button> <button type="button" onClick={()=>setInvite(false)}>Cancel</button></form>}
    {credentials&&<section className={box+' space-y-3'}><h2 className="font-bold">Temporary login</h2>
      <p>Email · {credentials.email}</p><p>Temporary password · <code>{credentials.temporaryPassword}</code></p>
      <p className="text-sm">This password is shown once. Email exposes the temporary password to the mail provider. The worker must change it on first sign-in.</p>
      <a className={btn+' inline-block'} href={mailto}>Open email draft</a> <button className="underline" onClick={()=>setCredentials(null)}>Done</button></section>}
    {selected&&<section className={box+' space-y-3'}><h2 className="font-bold">Account · {selected.email}</h2><input className={field} value={name} onChange={e=>setName(e.target.value)}/>
      <select className={field} value={selected.status} onChange={e=>setSelected({...selected,status:e.target.value})}>{['ACTIVE','PENDING','SUSPENDED','DEACTIVATED'].map(s=><option key={s}>{s}</option>)}</select>
      {can('roles.manage')&&<fieldset disabled={saving} onChange={()=>setMessage('')}><legend>Roles</legend>{roleList?.map((r:any)=><label key={r.id} className="flex gap-2"><input type="checkbox" checked={roles.includes(r.id)} onChange={e=>setRoles(e.target.checked?[...roles,r.id]:roles.filter(x=>x!==r.id))}/>{r.name}</label>)}</fieldset>}
      {user?.roles?.includes('SUPER_ADMIN')&&selected.status==='ACTIVE'&&!selected.emailVerified&&<label className="flex gap-2"><input type="checkbox" checked={attested} onChange={e=>setAttested(e.target.checked)}/> I independently verified this person’s email ownership.</label>}
      {message&&<p role="status" className="font-semibold">{message}</p>}
      {rolesChanged?<div className="rounded border p-3 space-y-2">
        <p role="status">{roles.length?'Unsaved roles for '+selected.email+' → '+roles.join(', '):'Select at least one role.'}</p>
        <button className={btn} disabled={!roles.length||saving} onClick={()=>{if(confirm('Set roles for '+selected.email+' to '+roles.join(', ')+'?')) void mutate('/admin/users/'+selected.id+'/roles','PUT',{roles});}}>{saving?'Saving…':'Save roles'}</button>
        <button className="ml-3 underline" disabled={saving} onClick={()=>{setRoles(selected.roles);setMessage('');}}>Discard role changes</button>
        <p className="text-sm">Save or discard role changes before saving account details.</p>
      </div>:<>
      {can('users.update')&&selected.status==='PENDING'&&<button className={btn} onClick={()=>{if(confirm('Approve this account for sign-in? Email ownership will remain unverified.'))void mutate('/admin/users/'+selected.id,'PATCH',{name,status:'ACTIVE',approveAccount:true});}}>Approve account</button>}
      {can('users.update')&&<button className={btn} onClick={()=>{if(confirm('Save changes to this account?')) void mutate('/admin/users/'+selected.id,'PATCH',{name,status:selected.status,identityVerified:attested});}}>Save account details</button>}

      {can('users.update')&&<button className="underline" onClick={()=>{if(confirm('Revoke all sessions for this account?'))void mutate('/admin/users/'+selected.id+'/sessions/revoke','POST',{});}}>Revoke sessions</button>}
      {can('users.update')&&selected.status==='ACTIVE'&&selected.roles?.every((r:string)=>['USER','STAFF'].includes(r))&&<button className="underline" onClick={()=>{if(confirm('Issue a new temporary password? Existing sessions will be signed out.'))void issue('/admin/users/'+selected.id+'/credentials',{});}}>Issue new login credentials</button>}
      </>}{can('audit.read')&&<Link className="underline" to={'/admin/audit?user='+selected.id}>Activity history</Link>} <button disabled={saving} onClick={()=>{if(!rolesChanged||confirm('Discard unsaved roles?'))setSelected(null);}}>Close</button></section>}
  </div>;
}
export function RolesPage() {
  const qc=useQueryClient(),{data:roles,error,isLoading}=useApi('/admin/roles'),{data:permissions}=useApi('/admin/permissions');
  const [edit,setEdit]=useState<any>(null),[msg,setMsg]=useState('');
  const save=async()=>{if(!confirm('Save this permission configuration?'))return;try{
    await fetchApi('/admin/roles'+(edit.id?'/'+edit.id:''),{method:edit.id?'PATCH':'POST',body:JSON.stringify(edit)});
    setEdit(null);setMsg('Role saved.');await qc.invalidateQueries({queryKey:['workspace']});
  }catch(e:any){setMsg(e.message);}};
  return <div className="space-y-4"><h1 className="font-serif text-3xl font-bold">Roles & permissions</h1><button className={btn} onClick={()=>setEdit({name:'',description:'',permissions:[]})}>Create role</button>
    <Feedback error={error} loading={isLoading}/>{msg&&<p role="status">{msg}</p>}
    {roles?.map((r:any)=><div className={box} key={r.id}><strong>{r.name}</strong><p>{r.description}</p><details><summary>Effective permissions</summary>{r.permissions.join(', ')}</details>{!r.protected&&<button className="underline" onClick={()=>setEdit(r)}>Edit role</button>}</div>)}
    {edit&&<section className={box+' space-y-3'}><input className={field} placeholder="Role name" value={edit.name} onChange={e=>setEdit({...edit,name:e.target.value})}/><input className={field} placeholder="Description" value={edit.description} onChange={e=>setEdit({...edit,description:e.target.value})}/>
      <div className="grid sm:grid-cols-2 gap-2">{permissions?.map((p:any)=><label className="flex gap-2" key={p.id}><input type="checkbox" checked={edit.permissions.includes(p.id)} onChange={e=>setEdit({...edit,permissions:e.target.checked?[...edit.permissions,p.id]:edit.permissions.filter((x:string)=>x!==p.id)})}/><span>{p.id}<small className="block">{p.description}</small></span></label>)}</div>
      <button className={btn} onClick={()=>void save()}>Save role</button> <button onClick={()=>setEdit(null)}>Cancel</button></section>}
  </div>;
}
export function AnalyticsPage() {
  const today=new Date().toISOString().slice(0,10),initial=new Date(Date.now()-29*86400000).toISOString().slice(0,10);
  const [from,setFrom]=useState(initial),[to,setTo]=useState(today);
  const [role,setRole]=useState(''),[category,setCategory]=useState(''),[status,setStatus]=useState('');
  const {data:categories}=useApi('/categories');
  const params=new URLSearchParams({from,to,role,category,status}),{data,error,isLoading}=useApi('/admin/analytics?'+params);
  const max=Math.max(1,...(data?.orders || []).map((r:any)=>r.count),...(data?.registrations || []).map((r:any)=>r.count));
  const days=[...new Set<string>([...(data?.orders || []),...(data?.registrations || [])].map((r:any)=>r.day))].sort();
  const {can}=useAuth();
  return <div className="space-y-4"><h1 className="font-serif text-3xl font-bold">Boutique analytics</h1><div className="flex flex-wrap gap-3"><label>From <input className={field} type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>To <input className={field} type="date" value={to} onChange={e=>setTo(e.target.value)}/></label>{can('reports.export')&&<button className={btn} onClick={()=>download('/admin/reports/export?'+params)}>Export CSV</button>}</div>
    <div className="flex flex-wrap gap-3">
      <label>Registration role <select className={field} value={role} onChange={e=>setRole(e.target.value)}><option value="">All roles</option>{data?.roles.map((r:any)=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
      <label>Order category <select className={field} value={category} onChange={e=>setCategory(e.target.value)}><option value="">All categories</option>{categories?.map((c:any)=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label>Order status <select className={field} value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>{['PENDING_CONFIRMATION','CONFIRMED','PROCESSING','SHIPPED','DELIVERED','CANCELLED','REJECTED'].map(s=><option key={s}>{s}</option>)}</select></label>
    </div>
    <Feedback error={error} loading={isLoading}/><div className={box}><h2 className="font-bold">Daily orders and registrations</h2><p className="text-sm">Maroon · orders &nbsp; Gold · registrations</p>
      <div className="flex items-end gap-2 overflow-x-auto h-48">{days.map(d=>{const o=data.orders.find((r:any)=>r.day===d)?.count||0,u=data.registrations.find((r:any)=>r.day===d)?.count||0;return <div key={d} className="flex flex-col justify-end items-center h-full min-w-8"><div className="flex items-end gap-1 h-36"><div title={d+': '+o+' orders'} className="w-3 bg-brand-maroon" style={{height:(o/max*100)+'%'}}/><div title={d+': '+u+' registrations'} className="w-3 bg-yellow-600" style={{height:(u/max*100)+'%'}}/></div><small>{d.slice(5)}</small></div>;})}</div>{!days.length&&<p>No activity in this range.</p>}</div>
    <div className={box}><h2 className="font-bold">Role distribution</h2>{data?.roles.map((r:any)=><p key={r.name}>{r.name} · {r.count}</p>)}</div>
    <div className={box}><h2 className="font-bold">Order status distribution</h2>{data?.statuses.map((r:any)=><p key={r.status}>{r.status} · {r.count}</p>)}</div></div>;
}
export function AuditPage() {
  const [params]=useSearchParams();
  const [page,setPage]=useState(1),{data,error,isLoading}=useApi('/admin/audit?page='+page+'&user='+encodeURIComponent(params.get('user')||''));
  return <div className="space-y-4"><h1 className="font-serif text-3xl font-bold">Audit log</h1><Feedback error={error} loading={isLoading}/>
    <div className="overflow-x-auto"><table className="w-full text-sm text-left"><thead><tr>{['Time','Action','Actor','Target','Outcome'].map(h=><th className="p-2 border-b" key={h}>{h}</th>)}</tr></thead><tbody>{data?.items.map((r:any)=><tr className="border-b" key={r.id}><td className="p-2">{r.created_at}</td><td>{r.action}</td><td>{r.actor_id||'Guest'}</td><td>{r.target_type} {r.target_id}</td><td>{r.outcome}</td></tr>)}</tbody></table></div>
    <button disabled={page===1} onClick={()=>setPage(page-1)}>Previous</button> · {page} · <button disabled={!data||data.items.length<25} onClick={()=>setPage(page+1)}>Next</button></div>;
}

