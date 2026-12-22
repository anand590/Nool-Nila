const API_BASE = ((import.meta.env.VITE_API_URL as string) || '/api/v1').replace(/\/+$/, '');
let renewing: Promise<boolean> | null = null;
export function getSessionId(): string {
  let id = localStorage.getItem('nn_session_id');
  if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    id = crypto.randomUUID();
    localStorage.setItem('nn_session_id', id);
  }
  return id;
}
// Only used to exchange an existing pre-upgrade session.
export const getAuthToken = () => localStorage.getItem('nn_auth_token');
export const clearLegacyToken = () => localStorage.removeItem('nn_auth_token');
async function renew() {
  if (!renewing) renewing = fetch(API_BASE+'/auth/refresh', {method:'POST',credentials:'include'})
    .then(r=>r.ok).catch(()=>false).finally(()=>{renewing=null;});
  return renewing;
}
export async function fetchApi<T = any>(endpoint: string, options: RequestInit = {}):
  Promise<{success:boolean;data:T;message?:string;errors?:any[]}> {
  const url=API_BASE+(endpoint.startsWith('/')?endpoint:'/'+endpoint);
  const headers: Record<string,string> = {'Content-Type':'application/json','x-session-id':getSessionId(),
    ...(options.headers as Record<string,string>)};
  const legacy=getAuthToken();
  if (legacy && endpoint==='/auth/exchange') headers.Authorization='Bearer '+legacy;
  const send=()=>fetch(url,{...options,headers,credentials:'include'});
  let response=await send();
  if (response.status===401 && !endpoint.startsWith('/auth/') && await renew()) response=await send();
  if (response.status===401 && endpoint==='/auth/me' && await renew()) response=await send();
  const data=await response.json().catch(()=>({success:false,message:'Unexpected server response.'}));
  if (!response.ok) {
    const error=Object.assign(new Error(data.message || 'Request failed.'),{status:response.status,errors:data.errors});
    throw error;
  }
  return data;
}
