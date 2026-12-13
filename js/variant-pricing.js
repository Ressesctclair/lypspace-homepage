(function (root, factory) {
  const pricing = factory();
  if (typeof module === 'object' && module.exports) module.exports = pricing;
  else root.VariantPricing = pricing;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const tuple = v => [1,2,3].map(i => String(v?.['option'+i+'_value'] ?? ''));
  const key = v => JSON.stringify(tuple(v));
  const money = v => v == null || v === '' || !Number.isFinite(Number(v)) || Number(v)<0 ? null : Number(v);
  const round = v => Math.round((v + Number.EPSILON) * 100) / 100;
  function price(product, variant) {
    const productBase = money(product.price) ?? 0;
    const base = money(variant?.admin_price) ?? money(variant?.price) ?? productBase;
    const specificSale = money(variant?.admin_sale_price);
    const globalSale = money(product.sale_price);
    let amount = base;
    if (specificSale !== null && specificSale < base) amount = specificSale;
    else if (globalSale !== null && globalSale > 0 && globalSale < productBase) amount = base * globalSale / productBase;
    return {base:round(base),amount:round(amount),onSale:round(amount)<round(base)};
  }
  function merge(product, override = {}) {
    const p = {...product,price:override.price ?? product.price,sale_price:override.sale_price ?? product.sale_price ?? null};
    const saved = Array.isArray(override.admin_variants) ? override.admin_variants : [];
    const seen = new Set();
    p.variants = (product.variants || []).map(v => {
      const k=key(v); seen.add(k);
      const row=saved.find(s=>key(s)===k);
      return {...v,price:override.price!=null && Number(v.price)===Number(product.price) ? p.price : v.price,qty:row?.qty ?? override.variant_qtys?.[v.option1_value] ?? v.qty,
        ...(row ? {admin_price:row.admin_price,admin_sale_price:row.admin_sale_price,swatch_color:row.swatch_color,size_swatch_color:row.size_swatch_color,style_swatch_color:row.style_swatch_color}: {})};
    });
    saved.forEach(v=>{if(!seen.has(key(v))) {p.variants.push({...v,price:p.price}); seen.add(key(v));}});
    Object.entries(override.variant_qtys || {}).forEach(([size,qty])=>{
      if(!p.variants.some(v=>String(v.option1_value)===size)) p.variants.push({option1_name:'SIZE',option1_value:size,price:p.price,qty});
    });
    return p;
  }
  function summary(product) {
    const variants = product.variants || [];
    if (!variants.some(v=>money(v.admin_price)!==null || money(v.admin_sale_price)!==null)) return {...price(product,null),varied:false};
    const available=variants.filter(v=>Number(v.qty)>0);
    const prices=(available.length?available:variants).map(v=>price(product,v)).filter(v=>v.base>0);
    if(!prices.length) return {...price(product,null),varied:false};
    const low=prices.reduce((a,b)=>a.amount<=b.amount?a:b);
    return {...low,varied:prices.some(p=>p.amount!==low.amount)};
  }
  function resolve(product, item) {
    const variants=product.variants || [];
    if (!variants.length) return null;
    let matches;
    if (Array.isArray(item.variant) && item.variant.length===3) {
      matches=variants.filter(v=>key(v)===JSON.stringify(item.variant.map(x=>String(x??''))));
    } else {
      matches=variants.filter(v=>{
        const values=tuple(v).filter(Boolean);
        return values.length ? String(item.name||'').endsWith(' ('+values.join(' / ')+')') : product.title===item.name;
      });
    }
    if(matches.length!==1) throw new Error('Please reselect the product options for '+product.title);
    return matches[0];
  }
  return {tuple,key,price,summary,merge,resolve};
});
