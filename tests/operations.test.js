import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';
import {database} from './d1.js';
import bcrypt from 'bcryptjs';
test('additive operations and existing storefront',async()=>{
 const DB=database(),env={DB};
 const password=await bcrypt.hash('Test fixture password',10);
 DB.sqlite.prepare("INSERT INTO users(id,email,name,password_hash,role,created_at,status) VALUES('a','a@example.com','Admin',?,'ADMIN',?,'ACTIVE')").run(password,new Date().toISOString());
 DB.sqlite.exec("INSERT INTO user_roles VALUES('a','SUPER_ADMIN')");
 const origin='https://test.example';
 async function request(path,method='GET',body,cookie=''){
  return worker.fetch(new Request(origin+'/api/v1/'+path,{method,headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}),env);
 }
 const login=await request('auth/login','POST',{email:'a@example.com',password:'Test fixture password'});
 const cookie=login.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
 const settings={storeName:'Nool & Nila',tagline:'Handloom',whatsappNumber:'',supportEmail:'',supportPhone:'',freeShippingThresholdPaise:600000,standardShippingFeePaise:30000,lowStockThreshold:4};
 assert.equal((await request('admin/settings','PATCH',settings,cookie)).status,200);
 assert.equal((await (await request('settings')).json()).data.standardShippingFeePaise,30000);
 assert.equal((await request('admin/categories','POST',{name:'Test collection',slug:'test-collection',description:'Test'},cookie)).status,200);
 assert.ok((await (await request('categories')).json()).data.some(c=>c.slug==='test-collection'));
 const products=(await (await request('admin/inventory','GET',null,cookie)).json()).data.products;
 const p=products[0],before=p.stockQuantity;
 assert.equal((await request('admin/inventory/adjustments','POST',{productId:p.id,quantityChange:1,reason:'Stock receipt'},cookie)).status,200);
 const inv=(await (await request('admin/inventory','GET',null,cookie)).json()).data;
 assert.equal(inv.products.find(x=>x.id===p.id).stockQuantity,before+1);
 assert.equal(inv.recentMovements.length,1);
 assert.equal((await request('products')).status,200);
 assert.equal((await request('admin/users/export','GET',null,cookie)).status,200);
});
