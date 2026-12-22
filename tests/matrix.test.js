import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';
import {database} from './d1.js';
import bcrypt from 'bcryptjs';
test('protected operation matrix rejects customer and guest requests',async()=>{
 const DB=database(),env={DB},origin='https://example.test';
 const pw=await bcrypt.hash('Fixture customer password',10);
 DB.sqlite.prepare("INSERT INTO users(id,email,name,password_hash,role,created_at,status) VALUES('u','u@example.test','User',?,'CUSTOMER',?,'ACTIVE')").run(pw,new Date().toISOString());
 DB.sqlite.exec("INSERT INTO user_roles VALUES('u','USER')");
 const send=(path,method,cookie='')=>worker.fetch(new Request(origin+'/api/v1/'+path,{method,headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},...(['POST','PATCH','PUT'].includes(method)?{body:'{}'}:{})}),env);
 const login=await worker.fetch(new Request(origin+'/api/v1/auth/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({email:'u@example.test',password:'Fixture customer password'})}),env);
 const cookie=login.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
 const routes=[['admin/users','GET'],['admin/users','POST'],['admin/users/u','GET'],['admin/users/u','PATCH'],['admin/users/u','DELETE'],
 ['admin/users/u/roles','PUT'],['admin/users/u/sessions/revoke','POST'],['admin/users/export','GET'],['admin/roles','GET'],['admin/roles','POST'],
 ['admin/roles/custom','PATCH'],['admin/permissions','GET'],['admin/audit','GET'],['admin/analytics','GET'],['admin/reports/export','GET'],
 ['admin/dashboard','GET'],['admin/products','GET'],['admin/products','POST'],['admin/products/x','PATCH'],['admin/products/x','DELETE'],
 ['admin/upload','POST'],['admin/orders','GET'],['admin/orders/abc/status','PATCH'],['admin/inventory','GET'],['admin/inventory/adjustments','POST'],
 ['admin/categories','GET'],['admin/categories','POST'],['admin/settings','GET'],['admin/settings','PATCH'],['admin/tasks','GET'],['admin/tasks','POST'],
 ['admin/notifications','POST'],['account/reports','GET'],['account/reports','POST']];
 for(const [path,method] of routes){
  assert.equal((await send(path,method)).status,401,'guest '+method+' '+path);
  assert.equal((await send(path,method,cookie)).status,403,'user '+method+' '+path);
 }
});
test('analytics filters use real records',async()=>{
 const DB=database(),env={DB},origin='https://example.test';
 const pw=await bcrypt.hash('Fixture admin password',10),date=new Date().toISOString();
 DB.sqlite.prepare("INSERT INTO users(id,email,name,password_hash,role,created_at,status) VALUES('a','a@example.test','Admin',?,'ADMIN',?,'ACTIVE')").run(pw,date);
 DB.sqlite.exec("INSERT INTO user_roles VALUES('a','SUPER_ADMIN')");
 DB.sqlite.prepare('INSERT INTO orders VALUES(?,?,?,?,?)').run('o','NN-1','u:a',JSON.stringify({status:'CONFIRMED'}),date);
 const login=await worker.fetch(new Request(origin+'/api/v1/auth/login',{method:'POST',headers:{Origin:origin},body:JSON.stringify({email:'a@example.test',password:'Fixture admin password'})}),env);
 const cookie=login.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
 const get=async q=>(await (await worker.fetch(new Request(origin+'/api/v1/admin/analytics?'+q,{headers:{Cookie:cookie}}),env)).json()).data;
 assert.equal((await get('status=CONFIRMED')).orders[0].count,1);
 assert.equal((await get('status=REJECTED')).orders.length,0);
 assert.equal((await get('role=USER')).registrations.length,0);
 assert.equal((await get('category=missing')).orders.length,0);
});
