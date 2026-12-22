import catalog from './catalog.json' with { type: 'json' };
import {settings,categoryList} from './operations.js';
import { handle } from './backend.js';
import { securityRoute, checkOrigin, HttpError } from './security.js';

const originalProducts = catalog.products;
const categories = catalog.categories.map(c => ({
  ...c, productCount: originalProducts.filter(p => p.categoryId === c.id).length
}));
const ok = data => Response.json({ success: true, data });
const missing = () => Response.json({ success: false, message: 'Not found' }, { status: 404 });
const application = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if(/^\/media\/clip\/[a-f0-9-]{36}$/.test(url.pathname)&&['GET','HEAD'].includes(request.method)){
      const clipId=url.pathname.slice(12);
      const parts=[];
      for(let part=0;part<8;part++){
        const row=await env.DB.prepare('SELECT data FROM shop_clips WHERE id=? AND part=?').bind(clipId,part).first();
        if(!row)break;parts.push(row.data instanceof ArrayBuffer?row.data:Uint8Array.from(row.data));
      }
      if(!parts.length)return missing();
      const clip=new Blob(parts);
      const headers={'Content-Type':'video/mp4','Cache-Control':'public,max-age=31536000,immutable','Accept-Ranges':'bytes'};
      const range=request.headers.get('range')?.match(/^bytes=(\d+)-(\d*)$/);
      const start=range?Number(range[1]):0,end=range?.[2]?Math.min(clip.size-1,Number(range[2])):clip.size-1;
      if(start>end)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+clip.size}});
      if(range)headers['Content-Range']='bytes '+start+'-'+end+'/'+clip.size;
      headers['Content-Length']=String(end-start+1);
      return new Response(request.method==='HEAD'?null:clip.slice(start,end+1),{headers,status:range?206:200});
    }
    if (url.pathname.startsWith('/media/')) {
      const id = url.pathname.slice(7);
      if (!/^[a-f0-9-]{36}$/.test(id) || !['GET','HEAD'].includes(request.method)) return new Response(null,{status:404});
      const row = await env.DB.prepare('SELECT content_type,data FROM media WHERE id=?').bind(id).first();
      if (!row) return new Response(null,{status:404});
      const data = row.data instanceof ArrayBuffer ? row.data : Uint8Array.from(row.data);
      return new Response(request.method === 'HEAD' ? null : data, {headers:{
        'Content-Type':row.content_type, 'Cache-Control':'public,max-age=31536000,immutable',
        'X-Content-Type-Options':'nosniff'
      }});
    }
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    const path = url.pathname.replace(/^\/api\/v1\/?/, '');
    if (/^(auth|account|access|notifications)(\/|$)/.test(path) ||
      /^admin\/(users|roles|permissions|audit|analytics|reports|notifications|tasks)(\/|$)/.test(path)) {
      return securityRoute(request,env,path,originalProducts);
    }
    try { checkOrigin(request); } catch (e) {
      return Response.json({success:false,message:e.message},{status:e instanceof HttpError ? e.status : 403});
    }
    const currentSettings=await settings(env.DB);
    const currentCategories=await categoryList(env.DB,categories);
    const rows = (await env.DB.prepare('SELECT product_id,stock FROM inventory').all()).results;
    const stock = new Map(rows.map(r => [r.product_id,r.stock]));
    const overrides = (await env.DB.prepare('SELECT id,payload FROM product_overrides').all()).results;
    const merged = new Map(originalProducts.map(p=>[p.id,p]));
    for (const row of overrides) merged.set(row.id,JSON.parse(row.payload));
    const allProducts = [...merged.values()].map(p => ({...p,stockQuantity:stock.get(p.id) ?? 0}));
    const products = allProducts.filter(p=>p.isActive);
    if (/^(auth|cart|wishlist|orders|admin|shop)(\/|$)/.test(path)) {
      return handle(request, env, path, products, allProducts, currentCategories, currentSettings);
    }
    if (request.method !== 'GET') return missing();
    const liveCategories = currentCategories.map(c=>({...c,productCount:products.filter(p=>p.categoryId===c.id).length}));
    if (path === 'health') return ok({ status: 'operational' });
    if (path === 'settings') return ok(currentSettings);
    if (path === 'categories') return ok(liveCategories);
    if (path.startsWith('categories/')) {
      const c = liveCategories.find(x => x.slug === decodeURIComponent(path.slice(11)));
      return c ? ok(c) : missing();
    }
    if (path === 'products/featured') return ok(products.filter(p => p.isFeatured).slice(0, 8));
    if (path === 'products/new-arrivals') return ok(products.filter(p => p.isNewArrival).slice(0, 8));
    if (path.startsWith('products/')) {
      const p = products.find(x => x.slug === decodeURIComponent(path.slice(9)));
      return p ? ok({ product: {...p,colours:p.colourGroup?products.filter(i=>i.colourGroup===p.colourGroup).map(({color,slug})=>({color,slug})):[]}, relatedProducts: products.filter(x => x.id !== p.id && x.categoryId === p.categoryId).slice(0, 4) }) : missing();
    }
    if (path === 'products') {
      const q = url.searchParams;
      let items = products.filter(p =>
        (!q.get('category') || [p.categoryId, p.category.slug].includes(q.get('category'))) &&
        (!q.get('fabric') || p.fabric.toLowerCase().includes(q.get('fabric').toLowerCase())) &&
        (!q.get('color') || p.color.toLowerCase().includes(q.get('color').toLowerCase())) &&
        (q.get('inStock') !== 'true' || p.stockQuantity > 0) &&
        (!q.has('minPrice') || p.pricePaise >= Number(q.get('minPrice')) * 100) &&
        (!q.has('maxPrice') || p.pricePaise <= Number(q.get('maxPrice')) * 100) &&
        (!q.get('search') || [p.name,p.sku,p.shortDescription,p.fabric,p.color,p.weave].join(' ').toLowerCase().includes(q.get('search').toLowerCase()))
      );
      if (q.get('sort') === 'price_asc') items.sort((a,b) => a.pricePaise-b.pricePaise);
      if (q.get('sort') === 'price_desc') items.sort((a,b) => b.pricePaise-a.pricePaise);
      if (q.get('sort') === 'featured') items.sort((a,b) => Number(b.isFeatured)-Number(a.isFeatured));
      const page = Math.max(1, Math.floor(Number(q.get('page')) || 1));
      const limit = Math.max(1, Math.min(100, Math.floor(Number(q.get('limit')) || 12)));
      const total = items.length;
      return ok({ items: items.slice((page-1)*limit, page*limit), total, page, limit, totalPages: Math.ceil(total/limit) });
    }
    return missing();
  }
};


export default {
  async fetch(request,env,ctx) {
    const response=await application.fetch(request,env,ctx);
    const headers=new Headers(response.headers);
    headers.set('X-Content-Type-Options','nosniff');
    headers.set('X-Frame-Options','DENY');
    headers.set('Referrer-Policy','strict-origin-when-cross-origin');
    headers.set('Permissions-Policy','camera=(), microphone=(), geolocation=()');
    headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https:; media-src 'self' blob: https:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
    if(new URL(request.url).protocol==='https:') headers.set('Strict-Transport-Security','max-age=31536000');
    return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
  }
};
