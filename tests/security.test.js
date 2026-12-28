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

test('QR checkout, protected verification, duplicate UTR, coupon and order ownership',async()=>{
 const env=setup(),cookie=await login(env,'super'),customer=await login(env,'user'),other=await login(env,'other');
 async function send(path,body,c=cookie,expected=200){
   const r=await call(env,path,{cookie:c,method:body?'POST':'GET',body:body??undefined});
   const data=await r.json();assert.equal(r.status,expected,path+' '+(data.message||r.status));return data.data
 }
 const cfg={upi:'test@bank',payee:'Fixture',confirmed:true,coupon:'FESTIVE',percent:10,loyalty:true};
 await send('shop/config',cfg,customer,403);
 await send('shop/config',cfg);
 const p=(await send('products?inStock=true')).items[0];
 env.DB.sqlite.prepare('UPDATE inventory SET stock=10 WHERE product_id=?').run(p.id);
 const address={customerName:'Example',customerPhone:'9000000000',streetAddress:'Test Street',city:'Test',state:'Tamil Nadu',postalCode:'600001',coupon:'festive',giftWrap:true};
 for(let i=0;i<2;i++){
   await send('cart/items',{productId:p.id,quantity:1},customer);
   await send('orders/request',{...address,expectedTotal:1},customer,409);
   const {order:o}=await send('orders/request',address,customer,201);
   assert.equal(o.gpay.upi,cfg.upi);assert.equal(o.paymentStatus,'AWAITING_GPAY');assert.equal(o.discountPaise,Math.floor(p.pricePaise/10));
   await send('shop/order?id='+o.id,null,other,404);
   const reference='123456789012',b={id:o.id,reference,payerUpi:'buyer@bank',amount:o.totalPaise,confirmed:true};
   await send('shop/order',{...b,action:'reference'},customer,i?409:200);
   if(!i){
     await send('shop/order',{...b,action:'verify'},customer,403);
     await send('shop/order',{...b,action:'verify'},cookie);
   }
   assert.equal((await send('shop/order?id='+o.id,null,customer)).paymentStatus,i?'AWAITING_GPAY':'PAID');
 }
 assert.equal((await send('shop/report')).sales.length,1);
 await send('shop/report',null,other,403);
 await send('shop/shift',{});await send('shop/shift',{end:true});
 await send('shop/purchase',{supplier:'Test',product:p.id,cost:5000,units:2});
 assert.equal((await send('shop/report')).purchases.length,1);
});
test('authenticator enrolment, replay protection and single-use recovery',async()=>{
 const env=setup(),cookie=await login(env,'user');env.FACTOR_KEY=btoa('x'.repeat(32));
 const {TOTP,Secret}=await import('otpauth'),secret=new Secret({size:20}),code=new TOTP({secret}).generate();
 const password='Correct horse 123';
 const r=await call(env,'account/factor',{cookie,method:'POST',body:{action:'enable',secret:secret.base32,password,code}});
 assert.equal(r.status,200);const {recovery}=(await r.json()).data;
 for(const [otp,status] of [['',401],[code,401],[recovery,200]]){
  const res=await call(env,'auth/login',{method:'POST',body:{email:'user@example.com',password,otp}});
  assert.equal(res.status,status);
 }
 assert.equal(env.DB.sqlite.prepare('SELECT count(*) n FROM shop_factors').get().n,0)
});

test('drafts, review queue, archived gallery restore and video byte ranges',async()=>{
 const env=setup(),cookie=await login(env,'super');
 const api=async(path,method='GET',body)=>{const r=await call(env,path,{method,cookie,body});assert.equal(r.status,200,path);return (await r.json()).data};
 const product=(await api('products')).items[0];
 const payload={...product,name:'Test Saree',slug:'test-saree',sku:'TEST-01',stage:'draft',images:[{url:'/images/base.jpg'},{url:'/images/pallu.jpg'}],video:'/media/clip/'+crypto.randomUUID()};
 const created=await api('admin/products','POST',payload);
 assert.equal(created.images.length,2);
 assert.equal((await call(env,'products/test-saree')).status,404);
 const path='admin/products/'+created.id;
 await api(path,'PATCH',{...payload,stage:'review'});
 assert.ok((await api('admin/products?view=review')).items.some(p=>p.id===created.id));
 await api(path,'PATCH',{...payload,stage:'live'});
 await api(path,'DELETE');
 assert.ok((await api('admin/products?view=archive')).items.some(p=>p.id===created.id));
 await api(path,'PATCH',{...payload,stage:'live'});
 assert.equal((await api('products/test-saree')).product.images[1].url,'/images/pallu.jpg');
 const data=new Uint8Array(1000012);data.set([102,116,121,112],4);
 const r=await worker.fetch(new Request(origin+'/api/v1/admin/clip',{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Length':String(data.length),'Content-Type':'video/mp4'},body:data}),env);
 assert.equal(r.status,200);
 const clip=await worker.fetch(new Request(origin+(await r.json()).data.url,{headers:{Range:'bytes=999998-1000003'}}),env);
 assert.equal(clip.status,206);assert.equal((await clip.arrayBuffer()).byteLength,6);
});

test('simultaneous equal GPay orders claim one UTR each and require the correct receipt', async()=>{
  const env=setup();
  const [admin,a,b]=await Promise.all(['super','user','other'].map(id=>login(env,id)));
  const api=async(cookie,path,body,status=200)=>{
    const r=await call(env,path,{cookie,method:body?'POST':'GET',body});
    assert.equal(r.status,status,path);
    return (await r.json()).data;
  };
  await api(admin,'shop/config',{upi:'test@bank',payee:'Fixture',confirmed:true});
  const item=(await api(a,'products?inStock=true')).items[0];
  env.DB.sqlite.prepare('UPDATE inventory SET stock=10 WHERE product_id=?').run(item.id);
  const people=[a,b];
  const pair=await Promise.all(people.map(async(cookie,i)=>{
    await api(cookie,'cart/items',{productId:item.id,quantity:1});
    const r=await api(cookie,'orders/request',{customerName:['Alice','Bob'][i],customerPhone:'900000000'+i,streetAddress:'Test Street',city:'Test',state:'Tamil Nadu',postalCode:'600001'},201);
    return r.order;
  }));
  assert.equal(pair[0].totalPaise,pair[1].totalPaise);
  assert.notEqual(pair[0].orderNumber,pair[1].orderNumber);
  assert.match(pair[0].paymentId,/^PAY[A-Z0-9]+$/);
  assert.notEqual(pair[0].paymentId,pair[1].paymentId);
  // Simulate a pre-upgrade order without modifying any live order.
  env.DB.sqlite.prepare("UPDATE orders SET payload=json_remove(payload,'$.paymentId') WHERE id=?").run(pair[0].id);
  assert.equal((await api(a,'shop/order?id='+pair[0].id)).paymentId,pair[0].paymentId);
  assert.equal((await api(a,'orders'))[0].paymentId,pair[0].paymentId);
  const ref='012345678901', second='123456789012';
  const claim=(i,reference)=>({action:'reference',id:pair[i].id,reference,payerName:'Sender'+i,payerUpi:'Sender.'+i+'@BANK',paymentId:'forged'});
  for (const payerUpi of [undefined,'','123456789012','wrong@@bank',' TEST@bank ','a b@bank']) {
    await api(a,'shop/order',{...claim(0,ref),payerUpi},400);
  }
  assert.equal((await api(a,'shop/order?id='+pair[0].id)).paymentStatus,'AWAITING_GPAY');
  const attempts=await Promise.all(people.map((cookie,i)=>call(env,'shop/order',{method:'POST',cookie,body:claim(i,ref)})));
  assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409]);
  const winner=attempts.findIndex(r=>r.status===200), loser=1-winner;
  const correct={...claim(winner,ref),action:'correction'};
  await api(people[winner],'shop/order',correct,403);
  const corrected=await api(admin,'shop/order',correct);
  assert.equal(corrected.payerUpi,undefined);
  assert.equal(corrected.paymentId,pair[winner].paymentId);
  await api(people[loser],'shop/order',claim(loser,ref));
  await api(people[winner],'shop/order',claim(winner,second));
  const matches=await api(admin,'admin/orders?search='+ref);
  assert.equal(matches.length,1);
  assert.equal(matches[0].id,pair[loser].id);
  assert.ok(matches[0].referenceSubmittedAt);
  for(const [i,order] of pair.entries()){
    const byId=await api(admin,'admin/orders?search='+order.paymentId.toLowerCase());
    assert.equal(byId.length,1);
    assert.equal(byId[0].id,order.id);
    assert.equal(byId[0].payerUpi,'sender.'+i+'@bank');
    assert.equal(byId[0].gpay.upi,'test@bank');
    const byUpi=await api(admin,'admin/orders?search=Sender.'+i+'%40bank');
    assert.equal(byUpi[0].paymentId,order.paymentId);
    await api(people[1-i],'shop/order?id='+order.id,undefined,404);
  }
  assert.equal((await api(admin,'admin/orders?search=Sender'+winner))[0].id,pair[winner].id);
  const verify=(i,reference)=>({action:'verify',confirmed:true,id:pair[i].id,amount:pair[i].totalPaise,reference});
  await api(admin,'shop/order',verify(winner,ref),400);
  await api(admin,'shop/order',{...verify(loser,ref),amount:1},400);
  const verified=await Promise.all([api(admin,'shop/order',verify(loser,ref)),api(admin,'shop/order',verify(winner,second))]);
  assert.ok(verified.every(o=>o.paymentStatus==='PAID'));
  assert.equal(env.DB.sqlite.prepare('SELECT count(*) n FROM shop_payments').get().n,2);
});
