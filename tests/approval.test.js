import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';
import {database} from './d1.js';
import bcrypt from 'bcryptjs';
test('authorized admin approves ordinary pending user without claiming email verification',async()=>{
 const DB=database(),env={DB},origin='https://example.test';
 const hash=await bcrypt.hash('Fixture password 123',10),date=new Date().toISOString();
 for(const [id,role,status] of [['admin','ADMIN','ACTIVE'],['pending','USER','PENDING']]){
  DB.sqlite.prepare("INSERT INTO users(id,email,name,password_hash,role,created_at,status) VALUES(?,?,?,?,?,?,?)").run(id,id+'@example.test',id,hash,'CUSTOMER',date,status);
  DB.sqlite.prepare('INSERT INTO user_roles VALUES(?,?)').run(id,role);
 }
 const call=(path,method,body,cookie='')=>worker.fetch(new Request(origin+'/api/v1/'+path,{method,headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}),env);
 const login=await call('auth/login','POST',{email:'admin@example.test',password:'Fixture password 123'});
 const cookie=login.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
 assert.equal((await call('admin/users/pending','PATCH',{status:'ACTIVE'},cookie)).status,400);
 assert.equal((await call('admin/users/pending','PATCH',{status:'ACTIVE',approveAccount:true},cookie)).status,200);
 assert.equal(DB.sqlite.prepare("SELECT email_verified_at FROM users WHERE id='pending'").get().email_verified_at,null);
 const userLogin=await call('auth/login','POST',{email:'pending@example.test',password:'Fixture password 123'});
 assert.equal(userLogin.status,200);
 const userCookie=userLogin.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
 assert.equal((await call('account/dashboard','GET',null,userCookie)).status,200);
 assert.equal((await call('admin/dashboard','GET',null,userCookie)).status,403);
 const overview=await (await call('admin/dashboard','GET',null,cookie)).json();
 assert.equal(overview.data.users.active,2);assert.equal(overview.data.users.pending,0);
});
