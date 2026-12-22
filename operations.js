export const DEFAULT_SETTINGS={storeName:'Nool & Nila',tagline:'Threads of tradition. Woven for today.',
  whatsappNumber:'',supportEmail:'',supportPhone:'',freeShippingThresholdPaise:500000,standardShippingFeePaise:25000,lowStockThreshold:3};
export function validContact(key,value) {
  if (!value) return true;
  if (key==='whatsappNumber') return /^[1-9]\d{9,14}$/.test(value) && value!=='919876543210';
  if (key==='supportEmail') return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  return /^\+?[0-9 ()-]+$/.test(value) && /^\d{7,15}$/.test(value.replace(/\D/g,'')) && !/^(91)?9876543210$/.test(value.replace(/\D/g,''));
}
export async function settings(db) {
  const row=await db.prepare("SELECT payload FROM app_settings WHERE id='store'").first();
  const result={...DEFAULT_SETTINGS,...(row?JSON.parse(row.payload):{})};
  for(const key of ['whatsappNumber','supportPhone','supportEmail']){
    if(!validContact(key,result[key])) result[key]='';
  }
  return result;
}
export async function categoryList(db,base) {
  const rows=(await db.prepare('SELECT payload FROM category_overrides').all()).results;
  const map=new Map(base.map(c=>[c.id,c]));
  for(const r of rows){const c=JSON.parse(r.payload);map.set(c.id,c);}
  return [...map.values()];
}
