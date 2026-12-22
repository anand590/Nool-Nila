export const DEFAULT_SETTINGS={storeName:'Nool & Nila',tagline:'Threads of tradition. Woven for today.',
  whatsappNumber:'',supportEmail:'',supportPhone:'',freeShippingThresholdPaise:500000,standardShippingFeePaise:25000,lowStockThreshold:3};
export async function settings(db) {
  const row=await db.prepare("SELECT payload FROM app_settings WHERE id='store'").first();
  return {...DEFAULT_SETTINGS,...(row?JSON.parse(row.payload):{})};
}
export async function categoryList(db,base) {
  const rows=(await db.prepare('SELECT payload FROM category_overrides').all()).results;
  const map=new Map(base.map(c=>[c.id,c]));
  for(const r of rows){const c=JSON.parse(r.payload);map.set(c.id,c);}
  return [...map.values()];
}
