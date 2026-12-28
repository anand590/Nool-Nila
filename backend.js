import {validContact} from './operations.js';
import {config,discount,shop,paymentIdFor,readOrder} from './shop.js';
import { principal, requirePermission, checkOrigin, recordAudit, notify } from './security.js';
import { hasPermission } from './access-policy.js';
const json = (data, status=200) => Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const ok = data => json({success:true,data});
const fail = (message,status=400) => { throw Object.assign(new Error(message),{status}); };
const uuid = () => crypto.randomUUID();
export async function handle(request, env, path, products, allProducts, categories, settings) {
  const db = env.DB;
  const stmt = (sql,...args) => db.prepare(sql).bind(...args);
  const one = (sql,...args) => stmt(sql,...args).first();
  const run = (sql,...args) => stmt(sql,...args).run();
  try {
    const method = request.method;
    checkOrigin(request);
    const user = await principal(request,db);
    const guest = request.headers.get("x-session-id") || "";
    const validGuest = /^[0-9a-f-]{36}$/i.test(guest);
    const owner = user ? "u:"+user.id : validGuest ? "g:"+guest : null;
    if(path==='admin/clip'&&method==='POST'){
      requirePermission(user,'catalog.write');
      const size=Number(request.headers.get('content-length'));
      if(!Number.isInteger(size)||size<16||size>8000000||request.headers.get('content-type')!=='video/mp4')fail('Choose an MP4 up to 8 MB.');
      const data=await request.arrayBuffer();
      if(data.byteLength!==size||new TextDecoder().decode(data.slice(4,8))!=='ftyp')fail('Invalid MP4.');
      const id=uuid(),parts=[];
      for(let offset=0;offset<size;offset+=1000000)parts.push(stmt('INSERT INTO shop_clips VALUES(?,?,?)',id,parts.length,data.slice(offset,offset+1000000)));
      await db.batch(parts);await recordAudit(db,user,'catalog.video','clip',id,{size});
      return ok({url:'/media/clip/'+id});
    }
    if (path === 'admin/upload' && method === 'POST') {
      requirePermission(user,'catalog.write');
      const limit = 2 * 1024 * 1024;
      if (Number(request.headers.get('content-length') || 0) > limit) fail('Image is too large. Maximum upload is 2 MB.',413);
      const reader = request.body?.getReader();
      if (!reader) fail('Image is required.');
      const chunks=[]; let size=0;
      while (true) {
        const {done,value}=await reader.read();
        if (done) break;
        size+=value.byteLength;
        if (size>limit) { await reader.cancel(); fail('Image is too large. Maximum upload is 2 MB.',413); }
        chunks.push(value);
      }
      let data=new Uint8Array(size), offset=0;
      for (const chunk of chunks) { data.set(chunk,offset); offset+=chunk.byteLength; }
      if ((request.headers.get('content-type') || '').includes('multipart/form-data')) {
        let form;
        try { form=await new Response(data,{headers:{'content-type':request.headers.get('content-type')}}).formData(); }
        catch { fail('Invalid image upload.'); }
        const file=form.get('image');
        if (!file || typeof file.arrayBuffer !== 'function') fail('Image is required.');
        data=new Uint8Array(await file.arrayBuffer());
      }
      const jpeg=data[0]===0xff && data[1]===0xd8 && data[2]===0xff;
      const png=[137,80,78,71,13,10,26,10].every((v,i)=>data[i]===v);
      const webp=String.fromCharCode(...data.slice(0,4))==='RIFF' && String.fromCharCode(...data.slice(8,12))==='WEBP';
      if (!jpeg && !png && !webp) fail('Use a JPEG, PNG or WebP image.');
      const type=jpeg ? 'image/jpeg' : png ? 'image/png' : 'image/webp';
      const id=uuid();
      await run('INSERT INTO media(id,content_type,data,created_at) VALUES(?,?,?,?)',id,type,data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),new Date().toISOString());
      return ok({url:'/media/'+id});
    }
    let body = {};
    if (['POST','PATCH','PUT'].includes(method)) {
      if (Number(request.headers.get('content-length') || 0) > 16384) fail('Request too large',413);
      const text = await request.text();
      if (text.length > 16384) fail('Request too large',413);
      try { body = text ? JSON.parse(text) : {}; } catch { fail('Invalid JSON'); }
      if (!body || typeof body !== 'object' || Array.isArray(body)) fail('Invalid request');
    }
    if(path.startsWith('shop/'))return ok(await shop({db,path,user,body,owner,method,request,products,allProducts,env}));
    if (path.startsWith('admin/')) {
      const reviewing = path.startsWith('admin/orders') && !hasPermission(user,method==='GET'?'orders.read':'orders.update') && hasPermission(user,'records.approve');
      if (reviewing) requirePermission(user,'records.approve');
      else requirePermission(user,path==='admin/dashboard' ? 'dashboard.view' :
        path.startsWith('admin/orders') ? (method==='GET'?'orders.read':'orders.update') :
        path.startsWith('admin/products') ? (method==='GET'?'catalog.read':'catalog.write') :
        path.startsWith('admin/inventory') ? 'inventory.manage' :
        path.startsWith('admin/categories') ? (method==='GET'?'catalog.read':'categories.manage') : 'settings.manage');
      const orders = async () => {
        const rows=reviewing || path==='admin/dashboard' && !hasPermission(user,'orders.read')
          ? await stmt('SELECT o.payload FROM orders o JOIN order_assignments a ON a.order_id=o.id WHERE a.user_id=? ORDER BY o.created_at DESC',user.id).all()
          : await stmt('SELECT payload FROM orders ORDER BY created_at DESC').all();
        return rows.results.map(r=>readOrder(r.payload));
      };
      if (path === 'admin/dashboard' && method === 'GET') {
        const scoped=!hasPermission(user,'orders.read');
        const mayRead=hasPermission(user,'orders.read') || hasPermission(user,'records.approve');
        const from=scoped?'FROM orders o JOIN order_assignments a ON a.order_id=o.id WHERE a.user_id=?':'FROM orders o';
        const args=scoped?[user.id]:[];
        const grouped=(await stmt("SELECT json_extract(o.payload,'$.status') AS status,COUNT(*) AS n "+from+" GROUP BY status",...args).all()).results;
        if(!mayRead) grouped.length=0;
        const count=s=>grouped.find(r=>r.status===s)?.n || 0;
        const recent=mayRead?(await stmt('SELECT o.payload '+from+' ORDER BY o.created_at DESC LIMIT 6',...args).all()).results.map(r=>readOrder(r.payload)):[];
        const low=hasPermission(user,'catalog.read')?{n:products.filter(p=>p.stockQuantity<=settings.lowStockThreshold).length}:{n:0};
        const stats={totalOrders:grouped.reduce((n,r)=>n+r.n,0),pendingConfirmations:count('PENDING_CONFIRMATION'),
          confirmedOrders:count('CONFIRMED'),processingOrders:count('PROCESSING'),shippedOrders:count('SHIPPED'),deliveredOrders:count('DELIVERED'),
          lowStockCount:low.n,totalProducts:hasPermission(user,'catalog.read')?products.length:0,recentOrders:recent};
        stats.factorEnabled=!!await one('SELECT 1 FROM shop_factors WHERE actor=?',user.id);
        if(hasPermission(user,'settings.manage')){
          stats.emailDelivery=!!(env.RESEND_API_KEY && env.MAIL_FROM);
          stats.contactConfigured=!!(settings.whatsappNumber||settings.supportPhone||settings.supportEmail);
          stats.mediaBytes=(await one('SELECT coalesce(sum(length(data)),0) AS n FROM media')).n+
            (await one('SELECT coalesce(sum(length(data)),0) AS n FROM shop_clips')).n;
        }
        if(hasPermission(user,'catalog.read')){
          stats.units=products.reduce((n,p)=>n+p.stockQuantity,0);
          stats.soldOut=products.filter(p=>!p.stockQuantity).length;
          stats.archived=allProducts.filter(p=>!p.isActive && (p.stage||'archive')==='archive').length;
          stats.singlePhoto=products.filter(p=>p.images.length<2).length;
          stats.noVideo=products.filter(p=>!p.video).length;
        }
        if(hasPermission(user,'users.read')) {
          const u=await one("SELECT COUNT(*) AS total,SUM(CASE WHEN status='ACTIVE' THEN 1 ELSE 0 END) AS active,SUM(CASE WHEN status='PENDING' THEN 1 ELSE 0 END) AS pending FROM users");
          stats.users={total:u.total,active:u.active || 0,pending:u.pending || 0};
        }
        if(hasPermission(user,'audit.read')) {
          const a=await one("SELECT COUNT(*) AS n FROM audit_logs WHERE action='login.failed' AND created_at>=?",new Date(Date.now()-86400000).toISOString());
          stats.failedLogins24h=a.n;
        }
        return ok(stats);
      }      if (path === 'admin/orders' && method === 'GET') {
        const q = new URL(request.url).searchParams, search=(q.get('search') || '').toLowerCase();
        const digits=search.replace(/[\s-]/g,'');
        return ok((await orders()).filter(o=>{
          if(q.get('status') && o.status!==q.get('status')) return false;
          if(/^\d{12}$/.test(digits)) return o.reference===digits;
          return !search || o.reference===digits || [o.orderNumber,o.paymentId,o.customerName,o.customerPhone,o.reference,o.payerName,o.payerUpi]
            .some(field=>field?.toLowerCase().includes(search.trim()));
        }));
      }
      const match = path.match(/^admin\/orders\/([a-f0-9-]+)\/status$/);
      if (match && method === 'PATCH') {
        if (reviewing) {
          if (!await one('SELECT order_id FROM order_assignments WHERE order_id=? AND user_id=?',match[1],user.id) ||
            !['CONFIRMED','REJECTED'].includes(body.status)) fail('Assigned review access required.',403);
        }
        const row = await one('SELECT payload FROM orders WHERE id=?',match[1]);
        if (!row) fail('Order not found.',404);
        const order = readOrder(row.payload);
        const allowed = { PENDING_CONFIRMATION:['CONFIRMED','REJECTED','CANCELLED'], CONFIRMED:['PROCESSING','CANCELLED'],
          PROCESSING:['SHIPPED','CANCELLED'], SHIPPED:['DELIVERED'], DELIVERED:[], CANCELLED:[], REJECTED:[] };
        if(order.gpay && ['PROCESSING','SHIPPED','DELIVERED'].includes(body.status) && order.paymentStatus!=='PAID')fail('Verify the GPay transaction before processing.');
        if (!allowed[order.status]?.includes(body.status)) fail('Invalid order status transition.');
        const now = new Date().toISOString();
        order.status=body.status; order.updatedAt=now;
        if (typeof (body.trackingCarrier ?? body.carrierName) === 'string') order.trackingCarrier=(body.trackingCarrier ?? body.carrierName).slice(0,100);
        if(body.trackingUrl){
           let link;try{link=new URL(body.trackingUrl)}catch{fail('Invalid courier URL');}
           if(link.protocol!=='https:'||!/(^|\.)(bluedart\.com|delhivery\.com|indiapost\.gov\.in|dtdc\.in|dtdc\.com|shiprocket\.in)$/.test(link.hostname))fail('Use the courier’s official HTTPS tracking link.');
           order.trackingUrl=link.href;
        }
        if (typeof (body.trackingNumber ?? body.trackingNo) === 'string') order.trackingNumber=(body.trackingNumber ?? body.trackingNo).slice(0,100);
        order.statusHistory.unshift({ id:uuid(), status:body.status, createdAt:now, createdByName:user.name,
          notes:typeof body.notes==='string' ? body.notes.slice(0,500) : null });
        const result = await run('UPDATE orders SET payload=? WHERE id=? AND payload=?',JSON.stringify(order),match[1],row.payload);
        if (!result.meta.changes) fail('Order changed. Refresh and try again.',409);
        await recordAudit(db,user,'order.status','order',match[1],{status:body.status});
        if(order.userId) await notify(db,order.userId,'request','Order '+order.orderNumber+' is now '+body.status+'.');
        if(order.whatsappOptIn && env.WA_TOKEN && env.WA_PHONE_ID && env.WA_TEMPLATE && /^v\d+\.\d+$/.test(env.WA_VERSION)){
          let delivered=false;
          try{
            const result=await fetch('https://graph.facebook.com/'+env.WA_VERSION+'/'+encodeURIComponent(env.WA_PHONE_ID)+'/messages',{
              method:'POST',headers:{Authorization:'Bearer '+env.WA_TOKEN,'Content-Type':'application/json'},signal:AbortSignal.timeout(5000),
              body:JSON.stringify({messaging_product:'whatsapp',to:'91'+order.customerPhone,type:'template',template:{name:env.WA_TEMPLATE,language:{code:env.WA_LANGUAGE||'en'},components:[{type:'body',parameters:[order.orderNumber,order.status].map(text=>({type:'text',text}))}]}})
            });
            delivered=result.ok;
          }catch{}
          await recordAudit(db,user,delivered?'whatsapp.accepted':'whatsapp.failed','order',order.id);
        }
        return ok(order);
      }
      if (path === 'admin/categories' && method === 'GET') {
        const cats = categories;
        return ok(cats);
      }
      if (path==='admin/settings' && method==='GET') return ok(settings);
      if (path==='admin/settings' && method==='PATCH') {
        const b=body;
        const text=['storeName','tagline','whatsappNumber','supportEmail','supportPhone'];
        const nums=['freeShippingThresholdPaise','standardShippingFeePaise','lowStockThreshold'];
        if(text.some(k=>typeof b[k]!=='string' || b[k].length>250) || !b.storeName.trim() ||
          nums.some(k=>!Number.isSafeInteger(b[k]) || b[k]<0 || b[k]>1000000000)) fail('Invalid store settings.');
        for(const key of ['whatsappNumber','supportPhone','supportEmail']){
          b[key]=b[key].trim();
          if(!validContact(key,b[key]))fail('Check your business contact details. Use international digits for WhatsApp or leave it blank.');
        }
        const value=Object.fromEntries([...text,...nums].map(k=>[k,b[k]]));
        await run("INSERT INTO app_settings(id,payload) VALUES('store',?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload",JSON.stringify(value));
        await recordAudit(db,user,'settings.update','settings','store');
        return ok(value);
      }
      if (path==='admin/inventory' && method==='GET') {
        const movements=(await stmt('SELECT m.*,u.name AS actorName,i.product_id AS productId FROM inventory_movements m LEFT JOIN users u ON u.id=m.actor_id JOIN inventory i ON i.product_id=m.product_id ORDER BY m.created_at DESC LIMIT 100').all()).results;
        return ok({products:allProducts.filter(p=>p.isActive||['draft','review'].includes(p.stage)),lowStockThreshold:settings.lowStockThreshold,recentMovements:movements.map(m=>({...m,id:m.id,quantityChange:m.quantity_change,previousStock:m.previous_stock,newStock:m.new_stock,reason:m.reason,createdAt:m.created_at,product:allProducts.find(p=>p.id===m.product_id),createdByName:m.actorName}))});
      }
      if (path==='admin/inventory/adjustments' && method==='POST') {
        const b=body;
        if(!allProducts.some(p=>p.id===b.productId) || !Number.isSafeInteger(b.quantityChange) || !b.quantityChange ||
          Math.abs(b.quantityChange)>100000 || typeof b.reason!=='string' || b.reason.trim().length<3 || b.reason.length>500) fail('Invalid stock adjustment.');
        const old=await one('SELECT stock FROM inventory WHERE product_id=?',b.productId);
        if(!old || old.stock+b.quantityChange<0) fail('Insufficient stock.');
        const movement=uuid(),ts=new Date().toISOString();
        const result=await db.batch([
          stmt('UPDATE inventory SET stock=stock+? WHERE product_id=? AND stock=?',b.quantityChange,b.productId,old.stock),
          stmt('INSERT INTO inventory_movements(id,product_id,quantity_change,previous_stock,new_stock,reason,actor_id,created_at) SELECT ?,?,?,?,?,?,?,? WHERE changes()=1',movement,b.productId,b.quantityChange,old.stock,old.stock+b.quantityChange,b.reason.trim(),user.id,ts)
        ]);
        if(!result[0].meta.changes) fail('Stock changed. Please retry.',409);
        await recordAudit(db,user,'inventory.adjust','product',b.productId,{change:b.quantityChange});
        return ok({id:movement});
      }
      if(path==='admin/categories' && method==='POST') {
        const b=body;
        if(typeof b.name!=='string' || b.name.trim().length<2 || b.name.length>100 ||
          typeof b.slug!=='string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(b.slug) || b.slug.length>100 ||
          typeof b.description!=='string' || b.description.length>2000 || categories.some(c=>c.slug===b.slug)) fail('Invalid or duplicate collection.');
        const c={id:uuid(),name:b.name.trim(),slug:b.slug,description:b.description,imageUrl:typeof b.imageUrl==='string'?b.imageUrl.slice(0,500):'',displayOrder:categories.length+1,isActive:true,productCount:0};
        await run('INSERT INTO category_overrides(id,slug,payload) VALUES(?,?,?)',c.id,c.slug,JSON.stringify(c));
        await recordAudit(db,user,'category.create','category',c.id);
        return ok(c);
      }      if (path === 'admin/products' && method === 'GET') {
        const q=new URL(request.url).searchParams, search=(q.get('search') || '').toLowerCase();
        const view=q.get('view')||'live';
        const list=allProducts.filter(p=>(view==='live'?p.isActive:!p.isActive&&(p.stage||'archive')===view) && [p.name,p.sku,p.fabric,p.slug].join(' ').toLowerCase().includes(search));
        const page=Math.max(1,Number(q.get('page')) || 1), limit=Math.min(100,Math.max(1,Number(q.get('limit')) || 20));
        if(view==='archive')list.sort((a,b)=>Number(!!a.testFixture)-Number(!!b.testFixture) ||
          String(b.updatedAt).localeCompare(String(a.updatedAt)));
        const items=list.slice((page-1)*limit,page*limit).map(p=>{
          const issues=p.testFixture?['Automated test listing']:[];
          const cover=p.images[0]?.url;
          if(!cover) issues.push('Missing photograph');
          else if(products.some(other=>other.id!==p.id && other.images[0]?.url===cover)) issues.push('Shared cover');
          if(p.pricePaise<100000) issues.push('Verify price below ₹1,000');
          if(p.mrpPaise && p.pricePaise<p.mrpPaise*0.25) issues.push('Check price against MRP');
          if(p.isActive && p.stockQuantity<=settings.lowStockThreshold) issues.push(p.stockQuantity?'Low stock':'Sold out');
          return {...p,issues};
        });
        return ok({items,lowStockThreshold:settings.lowStockThreshold,total:list.length,page,limit,totalPages:Math.ceil(list.length/limit)});
      }
      const productMatch=path.match(/^admin\/products\/([a-zA-Z0-9_-]+)$/);
      if ((path === 'admin/products' && method === 'POST') || (productMatch && ['PATCH','DELETE'].includes(method))) {
        const existing=productMatch ? allProducts.find(p=>p.id===productMatch[1]) : null;
        if (productMatch && !existing) fail('Saree not found.',404);
        if (method === 'DELETE') {
          const p={...existing,stage:'archive',isActive:false,updatedAt:new Date().toISOString()};
          await run('INSERT INTO product_overrides(id,slug,sku,payload) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET slug=excluded.slug,sku=excluded.sku,payload=excluded.payload',p.id,p.slug,p.sku,JSON.stringify(p));
          await recordAudit(db,user,'catalog.archive','product',p.id);
          return ok(p);
        }
        const name=typeof body.name==='string' ? body.name.trim() : '';
        const slug=typeof body.slug==='string' ? body.slug.trim().toLowerCase() : '';
        const sku=typeof body.sku==='string' ? body.sku.trim() : '';
        const category=categories.find(c=>c.id===body.categoryId);
        if (name.length<2 || name.length>150 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length>150 ||
          !sku || sku.length>80 || !category || !Number.isSafeInteger(body.pricePaise) || body.pricePaise<=0 ||
          !Number.isSafeInteger(body.stockQuantity) || body.stockQuantity<0 || body.stockQuantity>100000 ||
          (body.mrpPaise != null && (!Number.isSafeInteger(body.mrpPaise) || body.mrpPaise<0))) fail('Check the saree name, SKU, category, price and stock.');
        if (allProducts.some(p=>p.id!==existing?.id && (p.slug===slug || p.sku.toLowerCase()===sku.toLowerCase()))) fail('This SKU or URL slug already exists. Use a unique value.',409);
        const fields=['fabric','weave','zariType','color','description','washCare','occasion'];
        if (fields.some(k=>typeof body[k]!=='string' || !body[k].trim() || body[k].length>4000)) fail('Complete the saree details.');
        const validPhoto=url=>url==='/uploads/bde0c1c9-154f-4051-91bd-07a9973c7df6.jpg' ||
          (/^(\/media\/[a-f0-9-]{36}|\/images\/[a-zA-Z0-9_./-]+|https:\/\/[^\s]+)$/.test(url) &&
          !url.includes('..') && !/\/sarees\/default\.(jpg|svg)$/i.test(url));
        const image=body.images?.[0]?.url;
        if (typeof image!=='string' || !validPhoto(image)) fail('Provide a valid photograph URL.');
        const now=new Date().toISOString(), id=existing?.id || uuid();
        const options=await config(db);
        if(existing&&body.previousStock!==undefined&&body.previousStock!==existing.stockQuantity)fail('Stock changed since you opened this saree. Reopen it to avoid overwriting stock.',409);
        const stage=['draft','review'].includes(body.stage)?body.stage:body.isActive===false?'draft':options.approval&&!hasPermission(user,'records.approve')?'review':'live';
        if(!Array.isArray(body.images)||body.images.length>10||body.images.some(i=>typeof i?.url!=='string'||i.url.length>600||!validPhoto(i.url)))fail('Check gallery URLs.');
        if(new Set(body.images.map(i=>i.url)).size!==body.images.length)fail('Choose different photographs for each gallery position.');
        if(body.video && !/^(https:\/\/[^\s]{1,500}|\/media\/clip\/[a-f0-9-]{36})$/.test(body.video))fail('Use a secure video URL.');
        const p={...existing,testFixture:false,id,name,slug,sku,categoryId:category.id,category:{id:category.id,name:category.name,slug:category.slug},
          fabric:body.fabric,weave:body.weave,zariType:body.zariType,color:body.color,colorHex:body.colorHex || null,
          description:body.description,washCare:body.washCare,occasion:body.occasion,pricePaise:body.pricePaise,
          mrpPaise:body.mrpPaise ?? null,stockQuantity:body.stockQuantity,lengthMeters:existing?.lengthMeters??5.5,blouseIncluded:existing?.blouseIncluded??true,
          blouseDetails:body.blouseDetails || null,isFeatured:!!body.isFeatured,isNewArrival:!!body.isNewArrival,
          stage,isActive:stage==='live',video:body.video||'',colourGroup:typeof body.colourGroup==='string'?body.colourGroup.trim().slice(0,80):'',createdAt:existing?.createdAt || now,updatedAt:now,
          images:body.images.map((i,index)=>({id:uuid(),productId:id,url:i.url,altText:String(i.altText||name).slice(0,180),displayOrder:index,createdAt:now})),variants:existing?.variants || []};
        try {
          await db.batch([
            stmt('INSERT INTO inventory(product_id,stock) VALUES(?,?) ON CONFLICT(product_id) DO UPDATE SET stock=excluded.stock',id,p.stockQuantity),
            stmt('INSERT INTO product_overrides(id,slug,sku,payload) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET slug=excluded.slug,sku=excluded.sku,payload=excluded.payload',id,slug,sku,JSON.stringify(p))
          ]);
        } catch { fail('Unable to save saree. Check the SKU and slug.',409); }
        await recordAudit(db,user,existing?'catalog.update':'catalog.create','product',id,{stage,sku,stock:p.stockQuantity,price:p.pricePaise,previousPrice:existing?.pricePaise});
        return ok(p);
      }
      fail('This administration action is not configured.',503);
    }
    if (!owner) fail('A valid session is required. Refresh the page.',401);
    const byId = id => products.find(p => p.id === id);
    const cartData = async () => {
      const rows = (await stmt('SELECT * FROM cart WHERE owner=?',owner).all()).results;
      const items = rows.map(r => ({ id:r.product_id, cartId:owner, productId:r.product_id, quantity:r.quantity, variantId:null, variant:null, product:byId(r.product_id) })).filter(r=>r.product);
      const subtotalPaise = items.reduce((s,r)=>s+r.product.pricePaise*r.quantity,0);
      return { id:owner, items, subtotalPaise, itemCount:items.reduce((s,r)=>s+r.quantity,0), shippingEstimatePaise:subtotalPaise && subtotalPaise<settings.freeShippingThresholdPaise ? settings.standardShippingFeePaise : 0, freeShippingQualified:subtotalPaise>=settings.freeShippingThresholdPaise, freeShippingRemainingPaise:Math.max(0,settings.freeShippingThresholdPaise-subtotalPaise) };
    };
    if(path==='cart/whatsapp-enquiry' && method==='GET'){
      const {items}=await cartData();
      const message='Hello, please confirm availability for '+items.map(r=>r.product.sku+' × '+r.quantity).join(', ');
      const enabled=!!settings.whatsappNumber && items.length>0;
      return ok({message,isConfigured:enabled,url:enabled?'https://wa.me/'+settings.whatsappNumber+'?text='+encodeURIComponent(message):null});
    }
    if (path === 'cart' && method === 'GET') return ok(await cartData());
    if (path === 'cart' && method === 'DELETE') { await run('DELETE FROM cart WHERE owner=?',owner); return ok(await cartData()); }
    if (path === 'cart/merge' && method === 'POST' && user && validGuest) {
      const guestOwner = 'g:'+guest;
      await db.batch([
        stmt('INSERT INTO cart(owner,product_id,quantity) SELECT ?,product_id,quantity FROM cart WHERE owner=? ON CONFLICT(owner,product_id) DO UPDATE SET quantity=MIN(10,cart.quantity+excluded.quantity)',owner,guestOwner),
        stmt('DELETE FROM cart WHERE owner=?',guestOwner),
        stmt('INSERT OR IGNORE INTO wishlist(owner,product_id) SELECT ?,product_id FROM wishlist WHERE owner=?',owner,guestOwner),
        stmt('DELETE FROM wishlist WHERE owner=?',guestOwner)
      ]);
      return ok(await cartData());
    }
    if (path === 'cart/items' && method === 'POST') {
      const p = byId(body.productId);
      const qty = body.quantity;
      if (!p || !Number.isInteger(qty) || qty<1 || qty>10 || body.variantId) fail('Invalid product or quantity.');
      const stock = await one('SELECT stock FROM inventory WHERE product_id=?',p.id);
      const existing = await one('SELECT quantity FROM cart WHERE owner=? AND product_id=?',owner,p.id);
      if (!stock || (existing?.quantity || 0)+qty>Math.min(10,stock.stock)) fail('Insufficient stock.');
      await run('INSERT INTO cart(owner,product_id,quantity) VALUES(?,?,?) ON CONFLICT(owner,product_id) DO UPDATE SET quantity=MIN(10,cart.quantity+excluded.quantity)',owner,p.id,qty);
      return ok(await cartData());
    }
    if (path.startsWith('cart/items/')) {
      const id = path.slice(11);
      if (method === 'DELETE') await run('DELETE FROM cart WHERE owner=? AND product_id=?',owner,id);
      else if (method === 'PATCH') {
        const q = body.quantity, stock = await one('SELECT stock FROM inventory WHERE product_id=?',id);
        if (!Number.isInteger(q) || q<1 || q>10 || !stock || q>stock.stock) fail('Invalid quantity or insufficient stock.');
        await run('UPDATE cart SET quantity=? WHERE owner=? AND product_id=?',q,owner,id);
      } else fail('Method not allowed',405);
      return ok(await cartData());
    }
    const wishlistData = async () => {
      const rows = (await stmt('SELECT product_id FROM wishlist WHERE owner=?',owner).all()).results;
      return rows.map(r=>({ id:r.product_id, productId:r.product_id, product:byId(r.product_id) })).filter(r=>r.product);
    };
    if (path === 'wishlist' && method === 'GET') return ok(await wishlistData());
    if (path === 'wishlist/items' && method === 'POST') {
      if (!byId(body.productId)) fail('Product not found.',404);
      await run('INSERT OR IGNORE INTO wishlist(owner,product_id) VALUES(?,?)',owner,body.productId);
      return ok(await wishlistData());
    }
    if (path.startsWith('wishlist/items/') && method === 'DELETE') {
      await run('DELETE FROM wishlist WHERE owner=? AND product_id=?',owner,path.slice(15));
      return ok(await wishlistData());
    }
    if (path === 'orders/request' && method === 'POST') {
      const required = ['customerName','customerPhone','streetAddress','city','state','postalCode'];
      if (required.some(k=>typeof body[k] !== 'string' || !body[k].trim() || body[k].length>300) ||
        body.customerName.trim().length<2 || body.streetAddress.trim().length<5 ||
        !/^[6-9]\d{9}$/.test(body.customerPhone) || !/^\d{6}$/.test(body.postalCode) ||
        (body.customerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.customerEmail))) fail('Please check the delivery details.');
      const cart = await cartData();
      if (!cart.items.length) fail('Your cart is empty.');
      const id=uuid(), createdAt=new Date().toISOString(), orderNumber='NN-'+new Date().getFullYear()+'-'+id.replaceAll('-','').slice(0,12).toUpperCase();
      const items=cart.items.map(r=>({ id:uuid(), productId:r.productId, productName:r.product.name, productSku:r.product.sku, fabric:r.product.fabric, color:r.product.color, imageUrl:r.product.images[0]?.url || '', pricePaise:r.product.pricePaise, quantity:r.quantity, totalPaise:r.product.pricePaise*r.quantity }));
      const shippingFeePaise=cart.subtotalPaise>=settings.freeShippingThresholdPaise ? 0 : settings.standardShippingFeePaise;
      const cfg=await config(db),points=body.points||0;
      const couponSaving=discount(cfg,body.coupon,cart.subtotalPaise);
      if(!Number.isSafeInteger(points)||points<0||points&&(!user||!cfg.loyalty||points*100>=cart.subtotalPaise-couponSaving))fail('Invalid reward points.');
      const discountPaise=couponSaving+points*100;
      const total=cart.subtotalPaise+shippingFeePaise-discountPaise;
      if(body.expectedTotal!==undefined&&body.expectedTotal!==total)fail('Your total changed. Review the bag and reapply any coupon.',409);
      const order={paymentId:paymentIdFor(orderNumber),whatsappOptIn:body.updates===true,loyalty:!!cfg.loyalty,points,giftWrap:!!body.giftWrap,giftMessage:body.giftWrap?String(body.giftMessage||'').slice(0,250):'',gpay:cfg.upi?{upi:cfg.upi,payee:cfg.payee}:null, id, orderNumber, userId:user?.id || null, customerName:body.customerName, customerEmail:body.customerEmail || null, customerPhone:body.customerPhone, shippingStreet:body.streetAddress, shippingLandmark:body.landmark || null, shippingCity:body.city, shippingState:body.state, shippingPostalCode:body.postalCode, customerNotes:body.customerNotes || null, status:'PENDING_CONFIRMATION', paymentStatus:cfg.upi?'AWAITING_GPAY':'NOT_CONFIGURED', subtotalPaise:cart.subtotalPaise, shippingFeePaise, discountPaise,totalPaise:total, items, statusHistory:[{id:uuid(),status:'PENDING_CONFIRMATION',createdAt}], createdAt, updatedAt:createdAt };
      try {
        await db.batch([
          stmt('INSERT INTO orders(id,number,owner,payload,created_at) VALUES(?,?,?,?,?)',id,orderNumber,owner,JSON.stringify(order),createdAt),
          ...(points?[stmt("INSERT INTO shop_redemptions VALUES(?,?,?)",id,user.id,points)]:[]),
          ...items.map(i=>stmt('INSERT INTO order_items(order_id,product_id,quantity) VALUES(?,?,?)',id,i.productId,i.quantity))
        ]);
      } catch { fail('Stock changed. Please review your cart and try again.',409); }
      if(user) await notify(db,user.id,'request','Order '+orderNumber+' was received.');
      return json({ success:true, data:{ order, whatsapp:{ url:null, message:'Order request received.', isConfigured:false }, nextSteps:['The boutique will review your request.'] } },201);
    }
    if (path === 'orders' && method === 'GET') {
      if (!user) fail('Please sign in.',401);
      const rows=(await stmt('SELECT payload FROM orders WHERE owner=? ORDER BY created_at DESC',owner).all()).results;
      return ok(rows.map(r=>readOrder(r.payload)));
    }
    fail('Endpoint unavailable.',404);
  } catch (e) {
    return json({ success:false, message:e.status ? e.message : 'Unable to complete the request.' },e.status || 500);
  }
}




