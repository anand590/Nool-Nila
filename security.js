import {TOTP} from 'otpauth';
import bcrypt from 'bcryptjs';
import { PERMISSIONS, hasPermission, canManageTarget } from './access-policy.js';

const enc = new TextEncoder();
const hex = b => Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const hash = async s => hex(await crypto.subtle.digest('SHA-256',enc.encode(s)));
const now = () => new Date().toISOString();
const id = () => crypto.randomUUID();
const bytes = s => Uint8Array.from(s.match(/../g) || [], x=>parseInt(x,16));
const equal = (a,b) => a.length===b.length && [...a].reduce((v,c,i)=>v | c.charCodeAt(0)^b.charCodeAt(i),0)===0;
export class HttpError extends Error {
  constructor(status,message) { super(message); this.status=status; }
}
const fail = (status,message) => { throw new HttpError(status,message); };
const json = (data,status=200,cookies=[]) => {
  const headers=new Headers({'Content-Type':'application/json','Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'strict-origin-when-cross-origin',
    'Permissions-Policy':'camera=(), microphone=(), geolocation=()'});
  for (const cookie of cookies) headers.append('Set-Cookie',cookie);
  return new Response(JSON.stringify(data),{status,headers});
};
const ok = (data,cookies=[]) => json({success:true,data},200,cookies);
const statement = db => (sql,...args) => db.prepare(sql).bind(...args);
const cookieMap = req => Object.fromEntries((req.headers.get('Cookie') || '').split(';').map(x=>x.trim().split('=')).filter(x=>x.length===2));
const secure = req => new URL(req.url).protocol==='https:' ? '; Secure' : '';
function cookies(req,access,refresh,seconds) {
  return [
    `nn_access=${access}; Path=/; HttpOnly; SameSite=Lax; Max-Age=900${secure(req)}`,
    `nn_refresh=${refresh}; Path=/api/v1/auth; HttpOnly; SameSite=Strict${seconds ? '; Max-Age='+seconds : ''}${secure(req)}`
  ];
}
const clearCookies = req => [
  `nn_access=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure(req)}`,
  `nn_refresh=; Path=/api/v1/auth; HttpOnly; SameSite=Strict; Max-Age=0${secure(req)}`
];
export function checkOrigin(req) {
  if (['GET','HEAD','OPTIONS'].includes(req.method)) return;
  const origin=req.headers.get('Origin');
  const bearer=/^Bearer [a-f0-9]{64}$/.test(req.headers.get('Authorization') || '');
  if (origin ? origin!==new URL(req.url).origin : !bearer) fail(403,'Invalid request origin.');
}
export function requirePermission(user,permission) {
  if (!user) fail(401,'Please sign in.');
  if (!hasPermission(user,permission)) fail(403,'Access denied.');
}
export async function principal(req,db) {
  const s=statement(db), c=cookieMap(req);
  // Legacy bearer sessions remain valid until their original expiry.
  const bearer=(req.headers.get('Authorization') || '').match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  const token=c.nn_access || bearer;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const row=await s('SELECT u.*,s.session_id,s.expires,s.revoked_at FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token_hash=? AND s.expires>? AND s.revoked_at IS NULL AND u.status=\'ACTIVE\' AND u.must_change_password=0',await hash(token),Date.now()).first();
  if (!row) return null;
  const roles=(await s('SELECT role_id FROM user_roles WHERE user_id=?',row.id).all()).results.map(r=>r.role_id);
  const permissions=(await s('SELECT DISTINCT rp.permission_id FROM role_permissions rp JOIN user_roles ur ON ur.role_id=rp.role_id WHERE ur.user_id=?',row.id).all()).results.map(r=>r.permission_id);
  return {...row,roles,permissions};
}
const publicUser = u => ({id:u.id,email:u.email,name:u.name,phone:u.phone,role:u.roles?.includes('SUPER_ADMIN')?'SUPER_ADMIN':u.roles?.includes('ADMIN')?'ADMIN':u.roles?.includes('STAFF')?'STAFF':'CUSTOMER',
  roles:u.roles || [],permissions:u.permissions || [],createdAt:u.created_at,status:u.status,
  emailVerified:!!u.email_verified_at,lastLoginAt:u.last_login_at});
async function loadUser(db,userId) {
  const s=statement(db), u=await s('SELECT * FROM users WHERE id=?',userId).first();
  if (!u) return null;
  const roles=(await s('SELECT role_id FROM user_roles WHERE user_id=?',userId).all()).results.map(r=>r.role_id);
  const permissions=(await s('SELECT DISTINCT rp.permission_id FROM role_permissions rp JOIN user_roles ur ON ur.role_id=rp.role_id WHERE ur.user_id=?',userId).all()).results.map(r=>r.permission_id);
  return {...u,roles,permissions};
}
async function audit(db,actor,action,targetType,targetId,outcome,requestId,metadata={}) {
  const s=statement(db);
  await s('INSERT INTO audit_logs VALUES(?,?,?,?,?,?,?,?,?)',id(),actor?.id || null,action,targetType,targetId || null,outcome,JSON.stringify(metadata),requestId,now()).run();
}
export const recordAudit = (db,actor,action,type,target,metadata={}) =>
  audit(db,actor,action,type,target,'success',id(),metadata);
export async function notify(db,userId,category,message,priority='normal') {
  await statement(db)('INSERT INTO notifications(id,user_id,category,priority,message,created_at) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM users WHERE id=?) AND (? != ? OR COALESCE((SELECT notifications_enabled FROM user_preferences WHERE user_id=?),1)=1)',
    id(),userId,category,priority,message,now(),userId,category,'announcement',userId).run();
}
async function passwordHash(password) { return 'bcrypt-sha256:'+await bcrypt.hash(await hash(password),10); }
async function passwordMatches(password,stored) {
  if (stored?.startsWith('bcrypt-sha256:')) return bcrypt.compare(await hash(password),stored.slice(14));
  if (stored?.startsWith('$2')) return bcrypt.compare(password,stored);
  if (/^[a-f0-9]{32}:[a-f0-9]{64}$/.test(stored || '')) {
    const [salt,expected]=stored.split(':');
    const key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);
    const actual=hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:bytes(salt),iterations:100000},key,256));
    return equal(actual,expected);
  }
  return false;
}
function validPassword(p) { return typeof p==='string' && p.length>=8 && p.length<=128; }
function emailAddress(value) {
  const email=typeof value==='string' ? value.trim().toLowerCase() : '';
  if (email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400,'Enter a valid email address.');
  return email;
}
async function readBody(req) {
  if (Number(req.headers.get('Content-Length') || 0)>16384) fail(413,'Request too large.');
  const reader=req.body?.getReader();
  if (!reader) return {};
  let size=0; const chunks=[];
  while (true) {
    const {done,value}=await reader.read(); if (done) break;
    size+=value.byteLength; if (size>16384) { await reader.cancel(); fail(413,'Request too large.'); }
    chunks.push(value);
  }
  const data=new Uint8Array(size); let pos=0;
  for (const c of chunks) { data.set(c,pos); pos+=c.length; }
  try { const b=JSON.parse(new TextDecoder().decode(data) || '{}'); if (!b || typeof b!=='object' || Array.isArray(b)) throw Error(); return b; }
  catch { fail(400,'Invalid JSON.'); }
}
async function rateLimit(req,db,key,max=20) {
  const bucket=Math.floor(Date.now()/900000), ip=req.headers.get('CF-Connecting-IP') || 'local';
  const rate=await statement(db)('INSERT INTO rate_limits(key,count,expires) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count',
    key+':'+await hash(ip)+':'+bucket,(bucket+1)*900000).first();
  if (rate.count>max) fail(429,'Too many attempts. Try again later.');
}
async function issueSession(req,db,userId,remember=false) {
  const access=random(), refresh=random(), t=Date.now(), duration=(remember ? 30 : 1)*86400000;
  // A non-remembered session lasts 12 hours.
  const lifetime=remember ? duration : 12*3600000;
  await statement(db)('INSERT INTO sessions(token_hash,user_id,expires,session_id,refresh_hash,refresh_expires,created_at,last_seen) VALUES(?,?,?,?,?,?,?,?)',
    await hash(access),userId,t+900000,id(),await hash(refresh),t+lifetime,t,t).run();
  return cookies(req,access,refresh,remember ? Math.floor(lifetime/1000) : 0);
}
async function sendToken(req,env,user,purpose) {
  if (!env.RESEND_API_KEY || !env.MAIL_FROM) fail(503,'Email delivery is not configured. Contact the administrator.');
  const token=random(), expires=Date.now()+(purpose==='verify' || purpose==='invite' ? 86400000 : 3600000);
  const s=statement(env.DB);
  await s('INSERT INTO auth_tokens(hash,user_id,purpose,expires) VALUES(?,?,?,?)',await hash(token),user.id,purpose,expires).run();
  const origin=env.PUBLIC_ORIGIN;
  let parsed;
  try { parsed=new URL(origin); } catch { fail(503,'Public email origin is not configured.'); }
  if(parsed.origin!==origin || (parsed.protocol!=='https:' && !(parsed.protocol==='http:' && ['localhost','127.0.0.1'].includes(parsed.hostname)))) fail(503,'Public email origin is not configured.');
  const link=origin+(purpose==='verify' ? '/verify-email' : '/reset-password')+'#token='+token;
  const response=await fetch('https://api.resend.com/emails',{method:'POST',
    headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'},
    body:JSON.stringify({from:env.MAIL_FROM,to:[user.email],subject:purpose==='verify'?'Verify your Nool & Nila email':purpose==='invite'?'Set up your Nool & Nila account':'Reset your Nool & Nila password',
      text:(purpose==='verify'?'Verify your email: ':purpose==='invite'?'Set your password and verify your email: ':'Reset your password: ')+link})});
  if (!response.ok) fail(503,'Email delivery is unavailable. Please try again later.');
}

async function protect(env,user,value,decrypt=false){
  if(!env.FACTOR_KEY)fail(503,'Authenticator setup is unavailable.');
  const enc=new TextEncoder(), key=await crypto.subtle.importKey('raw',Uint8Array.from(atob(env.FACTOR_KEY),c=>c.charCodeAt(0)),'AES-GCM',false,['encrypt','decrypt']);
  const bytes=decrypt?Uint8Array.from(atob(value),c=>c.charCodeAt(0)):crypto.getRandomValues(new Uint8Array(12));
  const opts={name:'AES-GCM',iv:bytes.slice(0,12),additionalData:enc.encode(user)};
  if(decrypt)return new TextDecoder().decode(await crypto.subtle.decrypt(opts,key,bytes.slice(12)));
  return btoa(String.fromCharCode(...bytes,...new Uint8Array(await crypto.subtle.encrypt(opts,key,enc.encode(value)))));
}
function step(secret,code){
  if(typeof code!=='string'||!/^\d{6}$/.test(code))fail(401,'Enter your authenticator code.');
  const timestamp=Date.now(),delta=new TOTP({secret}).validate({token:code,timestamp,window:1});
  if(delta===null)fail(401,'Invalid authenticator code.');
  return Math.floor(timestamp/30000)+delta;
}
export async function securityRoute(req,env,path,baseProducts=[]) {
  const db=env.DB, s=statement(db), requestId=id(), method=req.method;
  const log=(actor,action,type,target,outcome='success',meta={})=>audit(db,actor,action,type,target,outcome,requestId,meta);
  let actor=null;
  try {
    checkOrigin(req);
    actor=await principal(req,db);
    const body=['POST','PATCH','PUT'].includes(method) ? await readBody(req) : {};
    if (path==='auth/register' && method==='POST') {
      await rateLimit(req,db,'register',10);
      const emailReady=!!(env.RESEND_API_KEY && env.MAIL_FROM && env.PUBLIC_ORIGIN);
      const email=emailAddress(body.email), name=typeof body.name==='string' ? body.name.trim() : '';
      if (name.length<2 || name.length>100 || !validPassword(body.password)) fail(400,'Check your name and password.');
      const existing=await s('SELECT id FROM users WHERE email=?',email).first();
      if (existing) fail(409,'An account with this email already exists.');
      const user={id:id(),email,name};
      const ph=await passwordHash(body.password);
      await db.batch([
        s("INSERT INTO users(id,email,name,phone,password_hash,role,created_at,status) VALUES(?,?,?,?,?,'CUSTOMER',?,'PENDING')",
          user.id,email,name,typeof body.phone==='string' ? body.phone.slice(0,20) : null,ph,now()),
        s("INSERT INTO user_roles(user_id,role_id) VALUES(?,'USER')",user.id)
      ]);
      if(typeof body.referral==='string' && body.referral.length===36)await s("INSERT OR IGNORE INTO shop_referrals SELECT ?,id FROM users WHERE id=? AND id<>? AND status='ACTIVE'",user.id,body.referral,user.id).run();
      await log(user,'user.register','user',user.id);
      if(emailReady) await sendToken(req,env,user,'verify');
      return ok({verificationRequired:true,verificationMode:emailReady?'email':'manual'});
    }
    if (path==='auth/login' && method==='POST') {
      await rateLimit(req,db,'login',20);
      const email=emailAddress(body.email);
      if (typeof body.password!=='string' || body.password.length>128 || !body.password) fail(400,'Invalid email or password.');
      const user=await s('SELECT * FROM users WHERE email=?',email).first();
      // Use a valid dummy bcrypt hash for unknown accounts.
      const match=await passwordMatches(body.password,user?.password_hash || '$2b$10$go4AWb1Vf.ZOcXmv1khDYu/R8qB0ZYkmSIj6FWKdKjrCyQr4avnD2');
      if (user && match && user.status==='PENDING') fail(403,'Your account is awaiting boutique approval or email verification.');
      if (!user || !match || user.status!=='ACTIVE') {
        await log(user,'login.failed','user',user?.id,'denied');
        fail(401,'Invalid credentials or inactive account.');
      }
      const factor=await s('SELECT * FROM shop_factors WHERE actor=?',user.id).first();
      if(factor){
        if(typeof body.otp==='string' && body.otp.length===64 && await hash(body.otp)===factor.recovery){
          const deleted=await s('DELETE FROM shop_factors WHERE actor=? AND recovery=?',user.id,factor.recovery).run();
          if(!deleted.meta.changes)fail(401,'Recovery code already used.');
          await log(user,'factor.recovery','user',user.id);
          await notify(db,user.id,'account','Recovery code used. Re-enable two-step login in Account settings.','high');
        }else{
          const n=step(await protect(env,user.id,factor.secret,true),body.otp);
          const result=await s('UPDATE shop_factors SET last_step=? WHERE actor=? AND last_step<?',n,user.id,n).run();
          if(!result.meta.changes)fail(401,'Wait for the next authenticator code.');
        }
      }
      if(user.must_change_password) {
        const token=random();
        await s("INSERT INTO auth_tokens(hash,user_id,purpose,expires) VALUES(?,?,'first-login',?)",await hash(token),user.id,Date.now()+900000).run();
        return ok({passwordChangeRequired:true,changeToken:token});
      }
      if (!user.password_hash.startsWith('bcrypt-sha256:'))
        await s('UPDATE users SET password_hash=? WHERE id=?',await passwordHash(body.password),user.id).run();
      await s('UPDATE users SET last_login_at=? WHERE id=?',now(),user.id).run();
      const result=await loadUser(db,user.id);
      const jar=await issueSession(req,db,user.id,body.remember===true);
      await log(user,'login.success','user',user.id);
      return ok({user:publicUser(result)},jar);
    }
    if(path==='auth/first-login' && method==='POST') {
      await rateLimit(req,db,'first-login',20);
      if(typeof body.token!=='string' || !/^[a-f0-9]{64}$/.test(body.token) || !validPassword(body.password)) fail(400,'Invalid link or password.');
      const tokenHash=await hash(body.token),t=Date.now();
      const token=await s("SELECT t.user_id,u.password_hash FROM auth_tokens t JOIN users u ON u.id=t.user_id WHERE t.hash=? AND t.purpose='first-login' AND t.used_at IS NULL AND t.expires>? AND u.status='ACTIVE' AND u.must_change_password=1",tokenHash,t).first();
      if(!token) fail(400,'Sign in again with your temporary password.');
      if(await passwordMatches(body.password,token.password_hash)) fail(400,'Choose a different password.');
      const ph=await passwordHash(body.password);
      const claim=await s('UPDATE auth_tokens SET used_at=? WHERE hash=? AND used_at IS NULL AND expires>?',t,tokenHash,t).run();
      if(!claim.meta.changes) fail(400,'Sign in again.');
      const updated=await s("UPDATE users SET password_hash=?,must_change_password=0,last_login_at=? WHERE id=? AND status='ACTIVE' AND must_change_password=1",ph,now(),token.user_id).run();
      if(!updated.meta.changes) fail(400,'Sign in again.');
      const user=await loadUser(db,token.user_id);
      await log(user,'password.first_change','user',user.id);
      return ok({user:publicUser(user)},await issueSession(req,db,user.id,false));
    }
    if (path==='auth/refresh' && method==='POST') {
      const refresh=cookieMap(req).nn_refresh;
      if (!refresh || !/^[a-f0-9]{64}$/.test(refresh)) fail(401,'Please sign in.');
      const rh=await hash(refresh), t=Date.now();
      const row=await s("SELECT s.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.refresh_hash=? AND s.refresh_expires>? AND s.revoked_at IS NULL AND u.status='ACTIVE'",rh,t).first();
      if (!row) {
        const reused=await s('SELECT user_id FROM refresh_reuse WHERE hash=? AND expires>?',rh,t).first();
        if (reused) {
          await s('UPDATE sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL',t,reused.user_id).run();
          await log({id:reused.user_id},'session.reuse','user',reused.user_id,'denied');
        }
        fail(401,'Please sign in again.');
      }
      const access=random(), next=random();
      const results=await db.batch([
        s('UPDATE sessions SET token_hash=?,refresh_hash=?,expires=?,last_seen=? WHERE refresh_hash=? AND revoked_at IS NULL',
          await hash(access),await hash(next),t+900000,t,rh),
        s('INSERT OR IGNORE INTO refresh_reuse(hash,user_id,expires) VALUES(?,?,?)',rh,row.user_id,row.refresh_expires)
      ]);
      if (!results[0].meta.changes) fail(401,'Session already renewed.');
      const remaining=Math.max(1,Math.floor((row.refresh_expires-t)/1000));
      return ok(null,cookies(req,access,next,row.refresh_expires-row.created_at>86400000 ? remaining : 0));
    }
    if (path==='auth/exchange' && method==='POST') {
      if (!actor) fail(401,'Please sign in.');
      const jar=await issueSession(req,db,actor.id,false);
      if (actor.session_id) await s('UPDATE sessions SET revoked_at=? WHERE session_id=?',Date.now(),actor.session_id).run();
      return ok({user:publicUser(actor)},jar);
    }
    if (path==='auth/me' && method==='GET') {
      if (!actor) fail(401,'Please sign in.');
      return ok(publicUser(actor));
    }
    if (path==='auth/logout' && method==='POST') {
      const refresh=cookieMap(req).nn_refresh;
      if (actor?.session_id) await s('UPDATE sessions SET revoked_at=? WHERE session_id=?',Date.now(),actor.session_id).run();
      if (refresh) await s('UPDATE sessions SET revoked_at=? WHERE refresh_hash=?',Date.now(),await hash(refresh)).run();
      await log(actor,'logout','session',actor?.session_id);
      return ok(null,clearCookies(req));
    }
    if (path==='auth/forgot-password' && method==='POST' || path==='auth/resend-verification' && method==='POST') {
      await rateLimit(req,db,'email',10);
      const email=emailAddress(body.email);
      if (!env.RESEND_API_KEY || !env.MAIL_FROM) fail(503,'Email delivery is unavailable.');
      const user=await s('SELECT * FROM users WHERE email=?',email).first();
      const verify=path==='auth/resend-verification';
      if (user && (verify ? (user.status==='PENDING' || user.status==='ACTIVE' && !user.email_verified_at) : user.status==='ACTIVE' && !!user.email_verified_at)) {
        const invite=verify && await s("SELECT hash FROM auth_tokens WHERE user_id=? AND purpose='invite' LIMIT 1",user.id).first();
        await sendToken(req,env,user,invite?'invite':verify?'verify':'reset');
      }
      return ok({message:'If the account is eligible, an email has been sent.'});
    }
    if ((path==='auth/verify-email' || path==='auth/reset-password') && method==='POST') {
      await rateLimit(req,db,'token',20);
      if (typeof body.token!=='string' || !/^[a-f0-9]{64}$/.test(body.token)) fail(400,'Invalid or expired link.');
      const purpose=path==='auth/verify-email'?'verify':'reset', tokenHash=await hash(body.token), t=Date.now();
      const token=await s("SELECT * FROM auth_tokens WHERE hash=? AND (purpose=? OR (?='reset' AND purpose='invite')) AND expires>? AND used_at IS NULL",tokenHash,purpose,purpose,t).first();
      if (!token) fail(400,'Invalid or expired link.');
      if (purpose==='reset' && !validPassword(body.password)) fail(400,'Password must be 8–128 characters.');
      const ph=purpose==='reset' ? await passwordHash(body.password) : null;
      const claim=await s('UPDATE auth_tokens SET used_at=? WHERE hash=? AND used_at IS NULL AND expires>?',t,tokenHash,t).run();
      if (!claim.meta.changes) fail(400,'Invalid or expired link.');
      if (purpose==='verify') await s("UPDATE users SET email_verified_at=? WHERE id=? AND status IN ('PENDING','ACTIVE')",now(),token.user_id).run();
      else await db.batch([
        token.purpose==='invite' ? s("UPDATE users SET password_hash=?,status='ACTIVE',email_verified_at=? WHERE id=? AND status='PENDING'",ph,now(),token.user_id) : s("UPDATE users SET password_hash=? WHERE id=? AND status='ACTIVE'",ph,token.user_id),
        s('UPDATE sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL',t,token.user_id)
      ]);
      await log({id:token.user_id},'auth.'+purpose,'user',token.user_id);
      await notify(db,token.user_id,'account',purpose==='verify'?'Email verified.':'Password changed.','high');
      return ok({message:purpose==='verify'?'Email verified. Pending accounts still require admin approval.':'Password reset. Please sign in.'});
    }
    if (!actor) fail(401,'Please sign in.');
    if(path==='account/factor'){
      const factor=await s('SELECT * FROM shop_factors WHERE actor=?',actor.id).first();
      if(method==='GET')return ok({active:!!factor});
      if(method!=='POST')fail(405,'Unsupported request.');
      await rateLimit(req,db,'factor:'+actor.id,8);
      if(typeof body.password!=='string'||body.password.length>128||!await passwordMatches(body.password,actor.password_hash))fail(403,'Check your password.');
      if(factor){
        if(body.action!=='disable')fail(409,'Already enabled.');
        const n=step(await protect(env,actor.id,factor.secret,true),body.code);
        if(n<=factor.last_step)fail(400,'Wait for the next code.');
        await s('DELETE FROM shop_factors WHERE actor=?',actor.id).run();
        await log(actor,'factor.disabled','user',actor.id);
        return ok({});
      }
      if(body.action!=='enable'||typeof body.secret!=='string'||!/^[A-Z2-7]{32}$/.test(body.secret))fail(400,'Invalid setup.');
      const n=step(body.secret,body.code),recovery=random();
      await db.batch([s('INSERT INTO shop_factors VALUES(?,?,?,?)',actor.id,await protect(env,actor.id,body.secret),n,await hash(recovery)),s('UPDATE sessions SET revoked_at=? WHERE user_id=? AND session_id IS NOT ?',Date.now(),actor.id,actor.session_id)]);
      await log(actor,'factor.enabled','user',actor.id);
      return ok({recovery});
    }
    if (path==='auth/change-password' && method==='POST') {
      await rateLimit(req,db,'change-password:'+actor.id,10);
      if(!validPassword(body.password) || typeof body.currentPassword!=='string' || body.currentPassword.length>128 ||
        !await passwordMatches(body.currentPassword,actor.password_hash)) fail(400,'Check your current and new passwords.');
      const ph=await passwordHash(body.password), t=Date.now();
      await db.batch([
        s('UPDATE users SET password_hash=? WHERE id=?',ph,actor.id),
        s('UPDATE sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL',t,actor.id)
      ]);
      await log(actor,'password.change','user',actor.id);
      return ok(null,await issueSession(req,db,actor.id,false));
    }
    if (path==='auth/sessions' && method==='GET') {
      return ok((await s('SELECT session_id,created_at,last_seen,refresh_expires FROM sessions WHERE user_id=? AND revoked_at IS NULL AND COALESCE(refresh_expires,expires)>? ORDER BY last_seen DESC',actor.id,Date.now()).all()).results);
    }
    if (path==='auth/sessions/revoke-all' && method==='POST') {
      await s('UPDATE sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL',Date.now(),actor.id).run();
      await log(actor,'session.revoke_all','user',actor.id);
      return ok(null,clearCookies(req));
    }
    if (path==='account/profile' && method==='PATCH') {
      const name=typeof body.name==='string' ? body.name.trim() : '';
      if (name.length<2 || name.length>100 || (body.phone && !/^[6-9]\d{9}$/.test(body.phone))) fail(400,'Invalid profile details.');
      await s('UPDATE users SET name=?,phone=? WHERE id=?',name,body.phone || null,actor.id).run();
      await log(actor,'profile.update','user',actor.id);
      return ok(publicUser(await loadUser(db,actor.id)));
    }
    if (path==='account/preferences') {
      if (method==='GET') {
        const p=await s('SELECT * FROM user_preferences WHERE user_id=?',actor.id).first();
        return ok({theme:p?.theme || 'light',notificationsEnabled:p?.notifications_enabled!==0,widgets:JSON.parse(p?.widgets || '[]')});
      }
      if (method==='PATCH') {
        if (!['light','dark'].includes(body.theme) || !Array.isArray(body.widgets) || body.widgets.length>12 ||
          body.widgets.some(w=>typeof w!=='string' || !['orders','users','activity','notifications','stock','tasks'].includes(w))) fail(400,'Invalid preferences.');
        await s('INSERT INTO user_preferences(user_id,theme,notifications_enabled,widgets) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET theme=excluded.theme,notifications_enabled=excluded.notifications_enabled,widgets=excluded.widgets',
          actor.id,body.theme,body.notificationsEnabled===false?0:1,JSON.stringify(body.widgets)).run();
        return ok(null);
      }
    }
    if (path==='notifications' && method==='GET')
      return ok((await s('SELECT id,category,priority,message,created_at,read_at FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 100',actor.id).all()).results);
    if (path==='notifications/read' && method==='POST') {
      await s('UPDATE notifications SET read_at=? WHERE user_id=? AND read_at IS NULL AND (? IS NULL OR id=?)',
        now(),actor.id,body.id || null,body.id || null).run();
      return ok(null);
    }
    if (path==='access/me' && method==='GET') return ok(publicUser(actor));
    return await management(req,env,path,method,body,actor,log,baseProducts);
  } catch (e) {
    return json({success:false,message:e instanceof HttpError ? e.message : 'Unable to complete request.',requestId},e.status || 500);
  }
}

async function management(req,env,path,method,body,actor,log,baseProducts) {
  const db=env.DB,s=statement(db), q=new URL(req.url).searchParams;
  const permit=p=>requirePermission(actor,p);
  const page=Math.max(1,Math.min(100000,Number(q.get('page')) || 1));
  const limit=Math.max(1,Math.min(100,Number(q.get('limit')) || 25));
  if (path==='auth/sessions/revoke' && method==='POST') {
    await s('UPDATE sessions SET revoked_at=? WHERE user_id=? AND session_id=?',Date.now(),actor.id,body.id).run();
    await log(actor,'session.revoke','session',String(body.id || '').slice(0,80));
    return ok(null);
  }
  if (path==='admin/users' && method==='GET') {
    permit('users.read');
    const search='%'+String(q.get('search') || '').slice(0,100)+'%';
    const role=q.get('role') || '', status=q.get('status') || '';
    const from=q.get('from') || '', to=q.get('to') || '';
    const where="WHERE (u.name LIKE ? OR u.email LIKE ?) AND (?='' OR EXISTS(SELECT 1 FROM user_roles r WHERE r.user_id=u.id AND r.role_id=?)) AND (?='' OR u.status=?) AND (?='' OR substr(u.created_at,1,10)>=?) AND (?='' OR substr(u.created_at,1,10)<=?)";
    const args=[search,search,role,role,status,status,from,from,to,to];
    const sort={name:'u.name',email:'u.email',created:'u.created_at'}[q.get('sort')] || 'u.created_at';
    const direction=q.get('direction')==='asc'?'ASC':'DESC';
    const count=await s('SELECT COUNT(*) AS n FROM users u '+where,...args).first();
    const rows=(await s('SELECT u.id FROM users u '+where+' ORDER BY '+sort+' '+direction+' LIMIT ? OFFSET ?',...args,limit,(page-1)*limit).all()).results;
    const items=await Promise.all(rows.map(async r=>publicUser(await loadUser(db,r.id))));
    return ok({items,total:count.n,page,limit});
  }
  if (path==='admin/users/export' && method==='GET') {
    permit('users.read'); permit('reports.export');
    const search='%'+String(q.get('search')||'').slice(0,100)+'%',role=q.get('role')||'',status=q.get('status')||'',from=q.get('from')||'',to=q.get('to')||'';
    const rows=(await s("SELECT u.id,u.name,u.email,u.status,u.created_at FROM users u WHERE (u.name LIKE ? OR u.email LIKE ?) AND (?='' OR EXISTS(SELECT 1 FROM user_roles r WHERE r.user_id=u.id AND r.role_id=?)) AND (?='' OR u.status=?) AND (?='' OR substr(u.created_at,1,10)>=?) AND (?='' OR substr(u.created_at,1,10)<=?) ORDER BY u.created_at DESC",search,search,role,role,status,status,from,from,to,to).all()).results;
    const csv=v=>{let x=String(v ?? '');if(/^[=+@\-\t\r]/.test(x)) x="'"+x;return '"'+x.replaceAll('"','""')+'"';};
    await log(actor,'report.export','users',null);
    return new Response(['name,email,status,created_at',...rows.map(r=>[r.name,r.email,r.status,r.created_at].map(csv).join(','))].join('\n'),
      {headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="users.csv"','Cache-Control':'no-store'}});
  }
  if(path==='admin/users/worker' && method==='POST') {
    permit('users.create');
    const email=emailAddress(body.email),name=typeof body.name==='string'?body.name.trim():'',role=body.role || 'USER';
    if(name.length<2 || name.length>100 || !['USER','STAFF'].includes(role)) fail(400,'Invalid worker details.');
    if(role==='STAFF') {
      permit('roles.manage');
      const perms=(await s('SELECT permission_id FROM role_permissions WHERE role_id=?',role).all()).results;
      if(perms.some(p=>!actor.permissions.includes(p.permission_id))) fail(403,'Cannot grant this role.');
    }
    if(await s('SELECT id FROM users WHERE email=?',email).first()) fail(409,'Email already exists. Use the account’s credential option.');
    const userId=id(),password=hex(crypto.getRandomValues(new Uint8Array(18)));
    const ph=await passwordHash(password);
    await db.batch([
      s("INSERT INTO users(id,email,name,password_hash,role,created_at,status,must_change_password) VALUES(?,?,?,?,'CUSTOMER',?,'ACTIVE',1)",userId,email,name,ph,now()),
      s('INSERT INTO user_roles(user_id,role_id) VALUES(?,?)',userId,role)
    ]);
    await log(actor,'worker.create','user',userId,'success',{role});
    return ok({email,temporaryPassword:password});
  }
  const credentials=path.match(/^admin\/users\/([a-zA-Z0-9_-]+)\/credentials$/);
  if(credentials && method==='POST') {
    permit('users.update');
    const target=await loadUser(db,credentials[1]);
    if(!target) fail(404,'User not found.');
    if(target.id===actor.id || target.status!=='ACTIVE' || !canManageTarget(actor,target) ||
      !target.roles.every(r=>['USER','STAFF'].includes(r))) fail(403,'This account cannot be provisioned.');
    if(target.roles.includes('STAFF')) permit('roles.manage');
    const password=hex(crypto.getRandomValues(new Uint8Array(18))),ph=await passwordHash(password);
    await db.batch([
      s('UPDATE users SET password_hash=?,must_change_password=1 WHERE id=?',ph,target.id),
      s('UPDATE sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL',Date.now(),target.id),
      s("UPDATE auth_tokens SET used_at=? WHERE user_id=? AND purpose='first-login' AND used_at IS NULL",Date.now(),target.id)
    ]);
    await log(actor,'worker.credentials','user',target.id);
    return ok({email:target.email,temporaryPassword:password});
  }
  const revokeUser=path.match(/^admin\/users\/([a-zA-Z0-9_-]+)\/sessions\/revoke$/);
  if(revokeUser && method==='POST') {
    permit('users.update');
    const target=await loadUser(db,revokeUser[1]);
    if(!target) fail(404,'User not found.');
    if(!canManageTarget(actor,target)) fail(403,'This account cannot be modified.');
    await s('UPDATE sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL',Date.now(),target.id).run();
    await log(actor,'session.revoke_all','user',target.id);
    return ok(null);
  }
  const um=path.match(/^admin\/users\/([a-zA-Z0-9_-]+)$/);
  if (um && ['GET','PATCH','DELETE'].includes(method)) {
    permit(method==='GET'?'users.read':method==='DELETE'?'users.delete':'users.update');
    const target=await loadUser(db,um[1]);
    if (!target) fail(404,'User not found.');
    if (method==='GET') return ok(publicUser(target));
    if (!canManageTarget(actor,target) || actor.id===target.id) fail(403,'This account cannot be modified.');
    const status=method==='DELETE'?'DEACTIVATED':body.status || target.status;
    if (!['ACTIVE','PENDING','SUSPENDED','DEACTIVATED'].includes(status)) fail(400,'Invalid account status.');
    const attest=status==='ACTIVE' && target.status==='PENDING' && !target.email_verified_at && body.identityVerified===true;
    const approve=status==='ACTIVE' && target.status==='PENDING' && !target.email_verified_at;
    if (attest && !actor.roles.includes('SUPER_ADMIN')) fail(403,'Only a Super Admin can attest email ownership.');
    if (approve && !attest && !(body.approveAccount===true && !env.RESEND_API_KEY && target.roles.length===1 && target.roles[0]==='USER')) fail(400,'Email verification or explicit approval of an ordinary user is required.');
    const name=typeof body.name==='string' ? body.name.trim() : target.name;
    if (name.length<2 || name.length>100) fail(400,'Invalid name.');
    await db.batch([
      s('UPDATE users SET name=?,status=?,email_verified_at=CASE WHEN ?=1 THEN ? ELSE email_verified_at END WHERE id=?',name,status,attest?1:0,now(),target.id),
      ...(status!=='ACTIVE' ? [s('UPDATE sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL',Date.now(),target.id)] : [])
    ]);
    await log(actor,'user.update','user',target.id,'success',{status,identityAttested:attest,manualApproval:approve&&!attest});
    await notify(db,target.id,'account','Your account details or status were updated.','high');
    return ok(publicUser(await loadUser(db,target.id)));
  }
  if (path==='admin/users' && method==='POST') {
    permit('users.create');
    if (!env.RESEND_API_KEY || !env.MAIL_FROM) fail(503,'Email delivery is unavailable.');
    const email=emailAddress(body.email), name=typeof body.name==='string'?body.name.trim():'';
    if (name.length<2 || name.length>100) fail(400,'Invalid name.');
    if (await s('SELECT id FROM users WHERE email=?',email).first()) fail(409,'Email already exists.');
    const inviteRole=body.role==='STAFF'?'STAFF':'USER';
    if(inviteRole==='STAFF')permit('roles.manage');
    const u={id:id(),email,name};
    await db.batch([
      s("INSERT INTO users(id,email,name,password_hash,role,created_at,status) VALUES(?,?,?,?,'CUSTOMER',?,'PENDING')",
        u.id,email,name,await passwordHash(random()),now()),
      s("INSERT INTO user_roles VALUES(?,?)",u.id,inviteRole)
    ]);
    await log(actor,'user.create','user',u.id);
    await sendToken(req,env,u,'invite');
    return ok(publicUser(await loadUser(db,u.id)));
  }
  const assign=path.match(/^admin\/users\/([a-zA-Z0-9_-]+)\/roles$/);
  if (assign && method==='PUT') {
    permit('roles.manage');
    const target=await loadUser(db,assign[1]);
    if (!target) fail(404,'User not found.');
    if (!canManageTarget(actor,target)) fail(403,'This account cannot be modified.');
    const roles=Array.isArray(body.roles)?[...new Set(body.roles)]:[];
    if (!roles.length || roles.length>10 || roles.some(r=>typeof r!=='string' || !/^[A-Za-z0-9_-]{1,80}$/.test(r))) fail(400,'Select valid roles.');
    for (const role of roles) {
      if (!await s('SELECT id FROM roles WHERE id=?',role).first()) fail(400,'Unknown role.');
      const perms=(await s('SELECT permission_id FROM role_permissions WHERE role_id=?',role).all()).results;
      if (perms.some(p=>!actor.permissions.includes(p.permission_id))) fail(403,'Cannot grant permissions outside your scope.');
      if (role==='SUPER_ADMIN' && !actor.roles.includes('SUPER_ADMIN')) fail(403,'Cannot grant Super Admin.');
    }
    try {
      await db.batch([
        ...roles.map(r=>s('INSERT OR IGNORE INTO user_roles(user_id,role_id) VALUES(?,?)',target.id,r)),
        s('DELETE FROM user_roles WHERE user_id=? AND role_id NOT IN ('+roles.map(()=>'?').join(',')+')',target.id,...roles)
      ]);
    } catch { fail(409,'The final active Super Admin must be retained.'); }
    await log(actor,'roles.assign','user',target.id,'success',{roles});
    await notify(db,target.id,'role','Your access permissions changed.','high');
    return ok(publicUser(await loadUser(db,target.id)));
  }
  if (path==='admin/permissions' && method==='GET') {
    if (!hasPermission(actor,'roles.manage') && !hasPermission(actor,'permissions.manage')) fail(403,'Access denied.');
    return ok((await s('SELECT * FROM permissions ORDER BY id').all()).results);
  }
  if (path==='admin/roles' && method==='GET') {
    if (!hasPermission(actor,'roles.manage') && !hasPermission(actor,'permissions.manage') && !hasPermission(actor,'users.read')) fail(403,'Access denied.');
    const roles=(await s('SELECT * FROM roles ORDER BY protected DESC,name').all()).results;
    const perms=(await s('SELECT * FROM role_permissions').all()).results;
    return ok(roles.map(r=>({...r,permissions:perms.filter(p=>p.role_id===r.id).map(p=>p.permission_id)})));
  }
  const rm=path.match(/^admin\/roles\/([a-zA-Z0-9_-]+)$/);
  if ((path==='admin/roles' && method==='POST') || (rm && method==='PATCH')) {
    permit('roles.manage'); permit('permissions.manage');
    const existing=rm ? await s('SELECT * FROM roles WHERE id=?',rm[1]).first() : null;
    if (rm && !existing) fail(404,'Role not found.');
    if (existing?.protected) fail(403,'System roles are protected.');
    const name=typeof body.name==='string'?body.name.trim():'';
    const description=typeof body.description==='string'?body.description.trim():'';
    const perms=Array.isArray(body.permissions)?[...new Set(body.permissions)]:[];
    if (name.length<2 || name.length>60 || description.length>300 || !perms.length ||
      perms.some(p=>!Object.hasOwn(PERMISSIONS,p) || !actor.permissions.includes(p))) fail(400,'Invalid role or permissions.');
    const rid=existing?.id || 'custom_'+id();
    try {
      await db.batch([
        existing ? s('UPDATE roles SET name=?,description=? WHERE id=?',name,description,rid) :
          s('INSERT INTO roles(id,name,description,protected) VALUES(?,?,?,0)',rid,name,description),
        s('DELETE FROM role_permissions WHERE role_id=?',rid),
        ...perms.map(p=>s('INSERT INTO role_permissions(role_id,permission_id) VALUES(?,?)',rid,p))
      ]);
    } catch { fail(409,'Role name already exists.'); }
    await log(actor,'role.'+(existing?'update':'create'),'role',rid,'success',{permissions:perms});
    return ok({id:rid,name,description,permissions:perms});
  }
  if (path==='admin/audit' && method==='GET') {
    permit('audit.read');
    const target=q.get('user') || '';
    const rows=(await s("SELECT * FROM audit_logs WHERE ?='' OR actor_id=? OR (target_type='user' AND target_id=?) ORDER BY created_at DESC LIMIT ? OFFSET ?",target,target,target,limit,(page-1)*limit).all()).results;
    return ok({items:rows.map(r=>({...r,metadata:JSON.parse(r.metadata)})),page,limit});
  }
  if ((path==='admin/analytics' || path==='admin/reports/export') && method==='GET') {
    permit('analytics.view');
    if (path.endsWith('export')) permit('reports.export');
    const end=q.get('to') || now().slice(0,10);
    const start=q.get('from') || new Date(Date.now()-29*86400000).toISOString().slice(0,10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || start>end) fail(400,'Invalid date range.');
    const role=q.get('role') || '', category=q.get('category') || '', status=q.get('status') || '';
    let productIds=[];
    if(category) {
      const products=new Map(baseProducts.map(p=>[p.id,p]));
      for(const r of (await s('SELECT id,payload FROM product_overrides').all()).results) products.set(r.id,JSON.parse(r.payload));
      productIds=[...products.values()].filter(p=>p.categoryId===category).map(p=>p.id);
    }
    const orderWhere=" FROM orders o WHERE substr(o.created_at,1,10) BETWEEN ? AND ? AND (?='' OR json_extract(o.payload,'$.status')=?) AND (?='' OR EXISTS(SELECT 1 FROM order_items i WHERE i.order_id=o.id AND i.product_id IN (SELECT value FROM json_each(?))))";
    const orderArgs=[start,end,status,status,category,JSON.stringify(productIds)];
    const orders=(await s("SELECT substr(o.created_at,1,10) AS day,COUNT(*) AS count"+orderWhere+" GROUP BY day ORDER BY day",...orderArgs).all()).results;
    const registrations=(await s("SELECT substr(u.created_at,1,10) AS day,COUNT(*) AS count FROM users u WHERE substr(u.created_at,1,10) BETWEEN ? AND ? AND (?='' OR EXISTS(SELECT 1 FROM user_roles r WHERE r.user_id=u.id AND r.role_id=?)) GROUP BY day ORDER BY day",start,end,role,role).all()).results;
    const statuses=(await s("SELECT json_extract(o.payload,'$.status') AS status,COUNT(*) AS count"+orderWhere+" GROUP BY status",...orderArgs).all()).results;
    const roles=(await s("SELECT r.id,r.name,COUNT(ur.user_id) AS count FROM roles r LEFT JOIN user_roles ur ON ur.role_id=r.id GROUP BY r.id,r.name").all()).results;
    if (path.endsWith('export')) {
      await log(actor,'report.export','analytics',null,'success',{from:start,to:end});
      return new Response('date,orders,registrations\n'+[...new Set([...orders,...registrations].map(r=>r.day))].sort().map(d=>
        [d,orders.find(r=>r.day===d)?.count || 0,registrations.find(r=>r.day===d)?.count || 0].join(',')).join('\n'),
        {headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="boutique-analytics.csv"','Cache-Control':'no-store'}});
    }
    return ok({from:start,to:end,orders,registrations,statuses,roles});
  }
  if (path==='admin/notifications' && method==='POST') {
    permit('notifications.manage');
    const message=typeof body.message==='string'?body.message.trim():'';
    if (!message || message.length>500) fail(400,'Enter a message of up to 500 characters.');
    await s("INSERT INTO notifications(id,user_id,category,priority,message,created_at) SELECT lower(hex(randomblob(16))),u.id,'announcement','normal',?,? FROM users u LEFT JOIN user_preferences p ON p.user_id=u.id WHERE u.status='ACTIVE' AND COALESCE(p.notifications_enabled,1)=1",message,now()).run();
    await log(actor,'notification.announce','notification',null);
    return ok(null);
  }

  if(path==='account/reports' && method==='POST') {
    permit('records.approve');
    if(typeof body.orderId!=='string' || typeof body.message!=='string' || body.message.trim().length<3 || body.message.length>2000) fail(400,'Invalid report.');
    const assigned=await s('SELECT order_id FROM order_assignments WHERE order_id=? AND user_id=?',body.orderId,actor.id).first();
    if(!assigned && !hasPermission(actor,'tasks.manage')) fail(403,'Assigned request required.');
    if(!await s('SELECT id FROM orders WHERE id=?',body.orderId).first()) fail(404,'Order not found.');
    const rid=id();
    await s('INSERT INTO operational_reports VALUES(?,?,?,?,?)',rid,body.orderId,actor.id,body.message.trim(),now()).run();
    await log(actor,'report.submit','order',body.orderId);
    return ok({id:rid});
  }
  if(path==='account/reports' && method==='GET') {
    permit('records.approve');
    const all=hasPermission(actor,'tasks.manage');
    return ok((await s('SELECT * FROM operational_reports WHERE ?=1 OR author_id=? ORDER BY created_at DESC LIMIT 100',all?1:0,actor.id).all()).results);
  }
  if (path==='admin/tasks' && method==='GET') {
    permit('tasks.manage');
    const rows=(await s("SELECT DISTINCT u.id,u.name FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN role_permissions rp ON rp.role_id=ur.role_id WHERE u.status='ACTIVE' AND rp.permission_id='records.approve' ORDER BY u.name").all()).results;
    return ok(rows);
  }
  if (path==='admin/tasks' && method==='POST') {
    permit('tasks.manage');
    const target=await loadUser(db,body.userId);
    if (!target || target.status!=='ACTIVE' || !hasPermission(target,'records.approve')) fail(400,'Choose an active reviewer.');
    if (!await s('SELECT id FROM orders WHERE id=?',body.orderId).first()) fail(404,'Order not found.');
    await s('INSERT INTO order_assignments(order_id,user_id,assigned_at) VALUES(?,?,?) ON CONFLICT(order_id) DO UPDATE SET user_id=excluded.user_id,assigned_at=excluded.assigned_at',
      body.orderId,target.id,now()).run();
    await notify(db,target.id,'task','An order request was assigned to you.');
    await log(actor,'task.assign','order',body.orderId,'success',{assignee:target.id});
    return ok(null);
  }
  if (path==='account/dashboard' && method==='GET') {
    const orders=await s("SELECT COUNT(*) AS n FROM orders WHERE owner=?", 'u:'+actor.id).first();
    const saved=await s('SELECT COUNT(*) AS n FROM wishlist WHERE owner=?','u:'+actor.id).first();
    const unread=await s('SELECT COUNT(*) AS n FROM notifications WHERE user_id=? AND read_at IS NULL',actor.id).first();
    const assigned=await s('SELECT COUNT(*) AS n FROM order_assignments WHERE user_id=?',actor.id).first();
    const result={orders:orders.n,saved:saved.n,unread:unread.n};
    if (hasPermission(actor,'records.approve')) result.assigned=assigned.n;
    return ok(result);
  }
  fail(404,'Endpoint not found.');
}



