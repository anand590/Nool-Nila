import React, {useState} from 'react';
import {Outlet,Link,useLocation,Navigate,useNavigate} from 'react-router-dom';
import {useQuery} from '@tanstack/react-query';
import {useAuth} from '../../context/AuthContext';
import {fetchApi} from '../../lib/api';
import {LayoutDashboard,Package,ShoppingBag,Boxes,Layers,Users,Settings,ShieldCheck,Menu,Bell,Search,LogOut,FileText,BarChart3,KeyRound,PanelLeftClose,ExternalLink} from 'lucide-react';

const links=[
  ['Overview','/admin','dashboard.view',LayoutDashboard],
  ['Order requests','/admin/orders','orders.read|records.approve',ShoppingBag],
  ['Sarees','/admin/products','catalog.read',Package],
  ['Inventory','/admin/inventory','inventory.manage',Boxes],
  ['Categories','/admin/categories','categories.manage',Layers],
  ['Users','/admin/users','users.read',Users],
  ['Roles & permissions','/admin/roles','roles.manage|permissions.manage',KeyRound],
  ['Analytics','/admin/analytics','analytics.view',BarChart3],
  ['Audit log','/admin/audit','audit.read',FileText],
  ['Business desk','/admin/business','dashboard.view',BarChart3],
  ['Store settings','/admin/settings','settings.manage',Settings]
] as const;
export function AdminLayout() {
  const {user,can,isLoading,logout}=useAuth();
  const location=useLocation(), navigate=useNavigate();
  const [open,setOpen]=useState(false),[collapsed,setCollapsed]=useState(false);
  const [search,setSearch]=useState(''),[panel,setPanel]=useState<'notifications'|'profile'|null>(null);
  const [dark,setDark]=useState(false);
  const allowed=links.filter(l=>l[2].split('|').some(can));
  const permitted=allowed.some(l=>l[1]===location.pathname);
  const {data:notes,refetch}=useQuery({queryKey:['notifications',user?.id],enabled:!!user,queryFn:async()=>(await fetchApi<any[]>('/notifications')).data,refetchInterval:60000});
  const {data:prefs}=useQuery({queryKey:['preferences',user?.id],enabled:!!user,queryFn:async()=>(await fetchApi<any>('/account/preferences')).data});
  React.useEffect(()=>{if(prefs) setDark(prefs.theme==='dark');},[prefs]);
  if(isLoading) return <div className="p-12 text-center" role="status">Loading workspace…</div>;
  if(!user) return <Navigate to="/login" state={{from:location.pathname}} replace/>;
  if(!permitted) return <Navigate to="/access-denied" replace/>;
  const unread=notes?.filter(n=>!n.read_at).length || 0;
  const changeTheme=async()=>{const next=!dark; setDark(next); await fetchApi('/account/preferences',{method:'PATCH',body:JSON.stringify({...prefs,theme:next?'dark':'light',widgets:prefs?.widgets || []})});};
  return <div className={`min-h-screen flex ${dark?'bg-slate-900 text-slate-100':'bg-stone-100 text-stone-900'}`}>
    {open && <button aria-label="Close navigation" className="fixed inset-0 bg-black/40 z-20 md:hidden" onClick={()=>setOpen(false)}/>}
    <aside className={`fixed md:sticky top-0 h-screen z-30 bg-brand-charcoal text-white flex flex-col shrink-0 transition-all ${collapsed?'md:w-16':'md:w-60'} w-60 ${open?'left-0':'-left-64 md:left-0'}`}>
      <div className="p-4 border-b border-white/10 flex items-center justify-between">
        <Link to="/" className="font-serif text-xl text-brand-gold-light font-bold">{collapsed?'N&N':'Nool & Nila'}</Link>
        <button aria-label="Toggle sidebar" className="hidden md:block" onClick={()=>setCollapsed(!collapsed)}><PanelLeftClose size={18}/></button>
      </div>
      <nav aria-label="Workspace" className="p-2 space-y-1 flex-1 overflow-y-auto">{allowed.map(([label,path,,Icon])=>
        <Link title={label} key={path} to={path} onClick={()=>setOpen(false)} aria-current={location.pathname===path?'page':undefined}
          className={`flex gap-3 items-center px-3 py-3 rounded-lg text-sm ${location.pathname===path?'bg-brand-maroon text-white':'text-stone-300 hover:bg-white/10'}`}><Icon size={18}/>{!collapsed&&<span>{label}</span>}</Link>)}</nav>
      <Link to="/" className="p-4 flex gap-2 text-sm text-stone-300"><ExternalLink size={17}/>{!collapsed&&'Storefront'}</Link>
    </aside>
    <div className="flex-1 min-w-0">
      <header className={`sticky top-0 z-10 border-b p-3 sm:p-4 flex flex-wrap items-center gap-3 ${dark?'bg-slate-800 border-slate-700':'bg-white border-stone-200'}`}>
        <button className="md:hidden" aria-label="Open navigation" onClick={()=>setOpen(true)}><Menu/></button>
        <div className="text-sm flex-1">Workspace / <strong>{allowed.find(l=>l[1]===location.pathname)?.[0]}</strong></div>
        <div className="relative"><label className="flex items-center gap-1 border rounded px-2 py-1"><Search size={16}/><input aria-label="Search workspace pages" placeholder="Search pages" value={search} onChange={e=>setSearch(e.target.value)} className="w-24 sm:w-36 bg-transparent text-sm outline-none"/></label>
          {search && <div className="absolute right-0 bg-white text-stone-900 shadow-lg rounded z-20 min-w-40">{allowed.filter(l=>l[0].toLowerCase().includes(search.toLowerCase())).map(l=><Link className="block p-2 text-sm" key={l[1]} to={l[1]} onClick={()=>setSearch('')}>{l[0]}</Link>)}</div>}
        </div>
        <button aria-label={`Notifications, ${unread} unread`} onClick={()=>setPanel(panel==='notifications'?null:'notifications')} className="relative"><Bell size={20}/>{unread>0&&<span className="absolute -top-2 -right-2 text-[10px] bg-brand-maroon text-white rounded-full px-1">{unread}</span>}</button>
        <button className="text-sm font-semibold" onClick={()=>setPanel(panel==='profile'?null:'profile')}>{user.name}</button>
        {panel && <div className={`absolute right-3 top-full w-72 max-h-96 overflow-auto shadow-lg border rounded-lg p-4 ${dark?'bg-slate-800':'bg-white'}`}>
          {panel==='notifications'?<><strong>Notifications</strong><button className="block text-xs underline my-2" onClick={async()=>{await fetchApi('/notifications/read',{method:'POST',body:'{}'});void refetch();}}>Mark all read</button>{notes?.length?notes.map(n=><button key={n.id} className="block text-left text-sm py-2 border-t w-full" onClick={async()=>{await fetchApi('/notifications/read',{method:'POST',body:JSON.stringify({id:n.id})});void refetch();}}><small>{n.category} · {n.read_at?'Read':'Unread'}</small><br/>{n.message}</button>):<p className="text-sm">No notifications yet.</p>}</>:<>
            <Link className="block py-2" to="/account/settings" onClick={()=>setPanel(null)}>Account settings</Link>
            <button className="block py-2" onClick={()=>void changeTheme()}>Switch to {dark?'light':'dark'} mode</button>
            <button className="flex gap-2 py-2" onClick={async()=>{await logout();navigate('/login');}}><LogOut size={16}/> Sign out</button></>}
        </div>}
      </header>
      <main className="p-3 sm:p-6 lg:p-8"><Outlet/></main>
    </div>
  </div>;
}
