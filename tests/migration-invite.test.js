import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';
import {database} from './d1.js';
import bcrypt from 'bcryptjs';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
test('invited accounts choose their own password',async()=>{
 const DB=database(),origin='https://example.test',env={DB,RESEND_API_KEY:'fixture',MAIL_FROM:'test@example.test',PUBLIC_ORIGIN:origin};
 const ph=await bcrypt.hash('Fixture administrator password',10);
 DB.sqlite.prepare("INSERT INTO users(id,email,name,password_hash,role,created_at,status) VALUES('s','s@example.test','Super',?,'ADMIN',?,'ACTIVE')").run(ph,new Date().toISOString());
 DB.sqlite.exec("INSERT INTO user_roles VALUES('s','SUPER_ADMIN')");
 const call=(path,body,cookie='')=>worker.fetch(new Request(origin+'/api/v1/'+path,{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)}),env);
 const login=await call('auth/login',{email:'s@example.test',password:'Fixture administrator password'});
 const cookie=login.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
 const fetch=globalThis.fetch;let mail;
 globalThis.fetch=async(_,o)=>{mail=JSON.parse(o.body).text;return new Response('{}');};
 try{
  assert.equal((await call('admin/users',{name:'Invited User',email:'invite@example.test'},cookie)).status,200);
  const token=mail.match(/token=([a-f0-9]{64})/)[1];
  assert.equal((await call('auth/reset-password',{token,password:'Unique invite password'})).status,200);
  assert.equal((await call('auth/login',{email:'invite@example.test',password:'Unique invite password'})).status,200);
 }finally{globalThis.fetch=fetch;}
});
test('migration preserves legacy accounts and sessions',()=>{
 const db=new DatabaseSync(':memory:');
 for(const f of ['schema.sql','admin-migration.sql','catalog-migration.sql'])db.exec(readFileSync(new URL('../'+f,import.meta.url),'utf8'));
 db.exec("INSERT INTO users VALUES('u','u@example.test','Legacy',NULL,'hash','ADMIN','2020-01-01'); INSERT INTO sessions VALUES('token','u',9999999999999);");
 for(const f of ['0001_access.sql','0002_system_policy.sql','0003_operations.sql','0004_reports.sql'])db.exec(readFileSync(new URL('../migrations/'+f,import.meta.url),'utf8'));
 assert.equal(db.prepare('SELECT name FROM users').get().name,'Legacy');
 assert.equal(db.prepare('SELECT role_id FROM user_roles').get().role_id,'ADMIN');
 assert.equal(db.prepare('SELECT session_id FROM sessions').get().session_id,'token');
 db.close();
});
