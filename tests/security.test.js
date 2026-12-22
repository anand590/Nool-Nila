import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import worker from '../worker.js';
import {database} from './d1.js';
import {SYSTEM_ROLES,PERMISSIONS,canManageTarget} from '../access-policy.js';
const origin='https://test.example';
const hash=await bcrypt.hash('Correct horse 123',10);
function setup(){
  const DB=database(),env={DB,RESEND_API_KEY:'test-only',MAIL_FROM:'test@example.com',PUBLIC_ORIGIN:origin};
  for(const [id,role] of [['super','SUPER_ADMIN'],['admin','ADMIN'],['staff','STAFF'],['user','USER'],['other','USER']]){
    DB.sqlite.prepare("INSERT INTO users(id,email,name,password_hash,role,created_at,status,email_verified_at) VALUES(?,?,?,?,?,?,?,?)")
      .run(id,id+'@example.com',id,hash,'CUSTOMER',new Date().toISOString(),'ACTIVE',new Date().toISOString());
    DB.sqlite.prepare('INSERT INTO user_roles VALUES(?,?)').run(id,role);
  }
  return env;
}
async function call(env,path,{method='GET',body,cookie,originHeader=origin}={}){
  const headers={'Content-Type':'application/json','x-session-id':'11111111-1111-4111-8111-111111111111'};
  if(originHeader)headers.Origin=originHeader;
  if(cookie)headers.Cookie=cookie;
  return worker.fetch(new Request(origin+'/api/v1/'+path,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})}),env);
}
async function login(env,id){
  const r=await call(env,'auth/login',{method:'POST',body:{email:id+'@example.com',password:'Correct horse 123',remember:true}});
  assert.equal(r.status,200);
  return r.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
}
test('system policy and protected operation matrix',async()=>{
  assert.deepEqual([...SYSTEM_ROLES.SUPER_ADMIN.permissions].sort(),Object.keys(PERMISSIONS).sort());
  const env=setup();
  const routes=[['admin/users','GET','users.read'],['admin/roles','GET','users.read'],['admin/permissions','GET','permissions.manage'],
    ['admin/audit','GET','audit.read'],['admin/analytics','GET','analytics.view'],['admin/reports/export','GET','reports.export'],
    ['admin/settings','GET','settings.manage'],['admin/products','GET','catalog.read'],['admin/inventory','GET','inventory.manage'],
    ['admin/categories','POST','categories.manage'],['admin/tasks','POST','tasks.manage'],['admin/notifications','POST','notifications.manage']];
  for(const [id,role] of [['super','SUPER_ADMIN'],['admin','ADMIN'],['staff','STAFF'],['user','USER']]){
    const cookie=await login(env,id);
    for(const [path,method,permission] of routes){
      const r=await call(env,path,{method,cookie,...(method==='POST'?{body:{}}:{})});
      const allowed=SYSTEM_ROLES[role].permissions.includes(permission);
      if(!allowed) assert.equal(r.status,403,id+' '+path);
      else assert.notEqual(r.status,403,id+' '+path);
    }
  }
  assert.equal((await call(env,'admin/users')).status,401);
  assert.equal((await call(env,'admin/users',{method:'POST',body:{role:'SUPER_ADMIN'},cookie:await login(env,'user')})).status,403);
});
test('role changes apply to active sessions and super protection',async()=>{
  const env=setup(),superCookie=await login(env,'super'),userCookie=await login(env,'user'),adminCookie=await login(env,'admin');
  assert.equal((await call(env,'admin/users/super',{method:'PATCH',cookie:adminCookie,body:{status:'SUSPENDED'}})).status,403);
  assert.equal((await call(env,'admin/users/user/roles',{method:'PUT',cookie:adminCookie,body:{roles:['SUPER_ADMIN']}})).status,403);
  assert.equal((await call(env,'admin/users/user/roles',{method:'PUT',cookie:superCookie,body:{roles:['STAFF']}})).status,200);
  assert.equal((await call(env,'admin/products',{cookie:userCookie})).status,200);
  assert.equal((await call(env,'admin/users/super/roles',{method:'PUT',cookie:superCookie,body:{roles:['USER']}})).status,409);
  assert.throws(()=>env.DB.sqlite.prepare("UPDATE users SET status='SUSPENDED' WHERE id='super'").run());
  assert.equal(canManageTarget({roles:['ADMIN'],permissions:['users.update']},{roles:['STAFF'],permissions:['records.approve']}),false);
});
test('session rotation, revocation, CSRF and ownership',async()=>{
  const env=setup(),cookie=await login(env,'user'),other=await login(env,'other');
  assert.equal((await call(env,'account/profile',{method:'PATCH',cookie,originHeader:'https://evil.example',body:{name:'Changed'}})).status,403);
  assert.equal((await call(env,'account/profile',{method:'PATCH',cookie,body:{name:'Changed',id:'other',role:'SUPER_ADMIN'}})).status,200);
  assert.equal((await env.DB.prepare("SELECT name FROM users WHERE id='other'").first()).name,'other');
  const r=await call(env,'auth/refresh',{method:'POST',cookie});assert.equal(r.status,200);
  const rotated=r.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
  assert.equal((await call(env,'auth/me',{cookie:rotated})).status,200);
  assert.equal((await call(env,'auth/refresh',{method:'POST',cookie})).status,401);
  assert.equal((await call(env,'auth/me',{cookie:rotated})).status,401);
  assert.equal((await call(env,'auth/me',{cookie:other})).status,200);
  assert.equal((await call(env,'auth/sessions/revoke-all',{method:'POST',cookie:other})).status,200);
  assert.equal((await call(env,'auth/me',{cookie:other})).status,401);
});
test('registration verification reset and single-use tokens',async()=>{
  const env=setup(),original=globalThis.fetch;let mail='';
  globalThis.fetch=async(_url,opts)=>{mail=JSON.parse(opts.body).text;return new Response('{}',{status:200});};
  try{
    assert.equal((await call(env,'auth/register',{method:'POST',body:{name:'New User',email:'new@example.com',password:'Correct horse 123',role:'SUPER_ADMIN'}})).status,200);
    const token=mail.match(/token=([a-f0-9]{64})/)[1];
    assert.equal((await call(env,'auth/verify-email',{method:'POST',body:{token}})).status,200);
    assert.equal((await call(env,'auth/verify-email',{method:'POST',body:{token}})).status,400);
    assert.equal((await call(env,'auth/login',{method:'POST',body:{email:'new@example.com',password:'Correct horse 123'}})).status,403);
    const admin=await login(env,'super');
    const account=env.DB.sqlite.prepare("SELECT id FROM users WHERE email='new@example.com'").get();
    assert.equal((await call(env,'admin/users/'+account.id,{method:'PATCH',cookie:admin,body:{status:'ACTIVE'}})).status,200);
    const r=await call(env,'auth/login',{method:'POST',body:{email:'new@example.com',password:'Correct horse 123'}});
    assert.equal(r.status,200);assert.deepEqual((await r.json()).data.user.roles,['USER']);
    const cookie=r.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
    assert.equal((await call(env,'auth/forgot-password',{method:'POST',body:{email:'new@example.com'}})).status,200);
    const reset=mail.match(/token=([a-f0-9]{64})/)[1];
    assert.equal((await call(env,'auth/reset-password',{method:'POST',body:{token:reset,password:'A new password 456'}})).status,200);
    assert.equal((await call(env,'auth/me',{cookie})).status,401);
    assert.equal((await call(env,'auth/reset-password',{method:'POST',body:{token:reset,password:'A new password 456'}})).status,400);
  }finally{globalThis.fetch=original;}
});
test('notification isolation, audit and analytics',async()=>{
  const env=setup(),a=await login(env,'super'),u=await login(env,'user'),o=await login(env,'other');
  assert.equal((await call(env,'admin/notifications',{method:'POST',cookie:a,body:{message:'Store update'}})).status,200);
  const notes=(await (await call(env,'notifications',{cookie:u})).json()).data;
  assert.equal(notes.length,1);
  await call(env,'notifications/read',{method:'POST',cookie:o,body:{id:notes[0].id}});
  assert.equal((await (await call(env,'notifications',{cookie:u})).json()).data[0].read_at,null);
  const audit=(await (await call(env,'admin/audit',{cookie:a})).json()).data.items;
  assert.ok(audit.some(r=>r.action==='notification.announce'));
  const analytics=(await (await call(env,'admin/analytics',{cookie:a})).json()).data;
  assert.equal(analytics.roles.reduce((n,r)=>n+r.count,0),5);
});
test('expired access tokens cannot access protected APIs',async()=>{
  const env=setup(),cookie=await login(env,'admin');
  env.DB.sqlite.exec('UPDATE sessions SET expires=0');
  assert.equal((await call(env,'admin/users',{cookie})).status,401);
});


test('Staff to Admin is visible in the existing session and Users table',async()=>{
  const env=setup(),cookie=await login(env,'super'),staff=await login(env,'staff');
  const saved=await call(env,'admin/users/staff/roles',{method:'PUT',cookie,body:{roles:['ADMIN']}});
  assert.equal(saved.status,200);
  assert.deepEqual((await saved.json()).data.roles,['ADMIN']);
  assert.deepEqual((await (await call(env,'auth/me',{cookie:staff})).json()).data.roles,['ADMIN']);
  const list=await (await call(env,'admin/users',{cookie})).json();
  assert.deepEqual(list.data.items.find(u=>u.id==='staff').roles,['ADMIN']);
});
