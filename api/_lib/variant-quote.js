const P = require('../../js/variant-pricing');
const catalog = require('../../products.json');
const PREFIX = 'admin_variant_prices:';
async function quote(supabase, items, allowUnavailable = false) {
  const handles = [...new Set(items.filter(i=>i.handle&&!i.price_id).map(i=>i.handle))];
  if (!handles.length) return items.map(i=>({price:Number(i.price),onSale:false,variant:i.variant}));
  const responses=await Promise.all([
    supabase.from('custom_products').select('*').in('handle',handles),
    supabase.from('product_overrides').select('*').in('handle',handles),
    supabase.from('site_settings').select('key,value').in('key',handles.map(h=>PREFIX+h))
  ]);
  if(responses.some(r=>r.error)) throw new Error('Could not verify current product prices');
  const [custom,overrides,settings]=responses.map(r=>r.data||[]);
  return items.map(i=>{
    if(!i.handle || i.price_id) return {price:Number(i.price),onSale:false,variant:i.variant};
    try {
    const product=custom.find(p=>p.handle===i.handle)||catalog.find(p=>p.handle===i.handle);
    if(!product) throw new Error('Product no longer available');
    const ov={...(overrides.find(p=>p.handle===i.handle)||{})};
    const saved=settings.find(s=>s.key===PREFIX+i.handle);
    if(saved) ov.admin_variants=JSON.parse(saved.value);
    const p=P.merge(product,ov);
    const variant=P.resolve(p,i);
    const quantity=Math.max(1,parseInt(i.qty??i.quantity)||1);
    if(ov.in_stock===false || (variant?Number(variant.qty)<quantity:Number(p.total_qty)<quantity)) throw new Error('Not enough stock for '+p.title);
    const result=P.price(p,variant);
    if(!(result.amount>0)) throw new Error('Price not available for '+p.title);
    return {price:result.amount,onSale:result.onSale,variant:variant?P.tuple(variant):null};
    } catch(err) {
      if (!allowUnavailable) throw err;
      return {error:err.message};
    }
  });
}
module.exports={quote};
