import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';
import {database} from './d1.js';
test('manual registration stays pending until authorized attestation',async()=>{
 const DB=database(),env={DB},origin='https://example.test';
 const call=(path,method,body,cookie='')=>worker.fetch(new Request(origin+'/api/v1/'+path,{method,headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)}),env);
 const r=await call('auth/register','POST',{name:'Manual User',email:'manual@example.test',password:'Long fixture password'});
 assert.equal(r.status,200);assert.equal((await r.json()).data.verificationMode,'manual');
 assert.equal((await call('auth/login','POST',{email:'manual@example.test',password:'Long fixture password'})).status,403);
 assert.equal(DB.sqlite.prepare("SELECT status FROM users WHERE email='manual@example.test'").get().status,'PENDING');
});

