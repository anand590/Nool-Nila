import React, { createContext, useContext, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { UserDto, LoginInput, RegisterInput } from '@nool-and-nila/shared';
import { fetchApi, getAuthToken, clearLegacyToken } from '../lib/api';

export type LoginResult=UserDto|{passwordChangeRequired:true;changeToken:string};
interface AuthContextType {
  user: UserDto | null;
  isLoading: boolean;
  isAdmin: boolean;
  can: (permission:string)=>boolean;
  login: (input:LoginInput & {remember?:boolean;otp?:string})=>Promise<LoginResult>;
  register: (input:RegisterInput)=>Promise<'email'|'manual'>;
  logout: ()=>Promise<void>;
  refreshUser: ()=>Promise<void>;
}
const AuthContext=createContext<AuthContextType | undefined>(undefined);
export function AuthProvider({children}:{children:React.ReactNode}) {
  const [user,setUser]=useState<UserDto|null>(null);
  const [isLoading,setLoading]=useState(true);
  const queryClient=useQueryClient();
  const can=(p:string)=>!!user?.permissions?.includes(p);
  const refreshUser=async()=>{
    try {
      if (getAuthToken()) {
        try { await fetchApi('/auth/exchange',{method:'POST'}); }
        finally { clearLegacyToken(); }
      }
      const result=await fetchApi<UserDto>('/auth/me');
      setUser(result.data);
    } catch { setUser(null); }
    finally { setLoading(false); }
  };
  useEffect(()=>{ void refreshUser(); },[]);
  useEffect(()=>{
    if(!user) return;
    let active=true;
    const sync=async()=>{
      if(document.hidden) return;
      try {
        const {data}=await fetchApi<UserDto>('/auth/me');
        if(active && JSON.stringify([data.id,data.roles,data.permissions])!==JSON.stringify([user.id,user.roles,user.permissions])){
          queryClient.clear();
          setUser(data);
        }
      } catch(e:any){if(active && e.status===401){queryClient.clear();setUser(null);}}
    };
    window.addEventListener('focus',sync);
    const timer=window.setInterval(sync,60000);
    return ()=>{active=false;window.clearInterval(timer);window.removeEventListener('focus',sync);};
  },[user,queryClient]);
  const login=async(input:LoginInput & {remember?:boolean})=>{
    const result=await fetchApi<{user:UserDto}|{passwordChangeRequired:true;changeToken:string}>('/auth/login',{method:'POST',body:JSON.stringify(input)});
    if('passwordChangeRequired' in result.data) return result.data;
    queryClient.clear();
    setUser(result.data.user);
    try { await fetchApi('/cart/merge',{method:'POST',body:'{}'}); } catch { /* guest cart remains available */ }
    return result.data.user;
  };
  const register=async(input:RegisterInput)=>{
    const result=await fetchApi<{verificationMode:'email'|'manual'}>('/auth/register',{method:'POST',body:JSON.stringify({...input,referral:new URLSearchParams(window.location.search).get('ref')})});
    return result.data.verificationMode;
  };
  const logout=async()=>{
    try { await fetchApi('/auth/logout',{method:'POST'}); }
    finally { clearLegacyToken(); setUser(null); queryClient.clear(); }
  };
  const isAdmin=!!user?.permissions?.some(p=>['catalog.read','orders.read','records.approve','users.read','audit.read','settings.manage'].includes(p));
  return <AuthContext.Provider value={{user,isLoading,isAdmin,can,login,register,logout,refreshUser}}>{children}</AuthContext.Provider>;
}
export function useAuth() {
  const context=useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
