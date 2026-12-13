const C=require('../../js/color-swatches');
const P=require('../../js/variant-pricing');
const same=(v,slot,label)=>C.normalize(v['option'+slot+'_value'])===C.normalize(label);
function patchSwatch(variants,slot,label,color){
  if(!Array.isArray(variants)||!C.swatchField(slot)||!String(label||'').trim()||(color!==null&&!C.validHex(color))) throw new Error('Invalid color selection');
  let matched=0;
  const field=C.swatchField(slot);
  const next=variants.map(v=>{
    if(!same(v,slot,label))return v;
    matched++;
    const copy={...v};
    if(color===null)delete copy[field];else copy[field]=color.toLowerCase();
    return copy;
  });
  if(!matched)throw new Error('Save product options first, then save the color.');
  return next;
}
function patchCatalogSwatch(saved,catalog,slot,label,color){
  const rows=[...(saved||[])], keys=new Set(rows.map(P.key));
  for(const v of catalog||[]){
    if(!same(v,slot,label)||keys.has(P.key(v)))continue;
    const identity={};
    for(let s=1;s<=3;s++)for(const type of ['name','value']){
      const k='option'+s+'_'+type;if(v[k]!=null)identity[k]=v[k];
    }
    rows.push(identity);keys.add(P.key(v));
  }
  return patchSwatch(rows,slot,label,color);
}
function verifySwatch(variants,slot,label,color){
  const matches=(variants||[]).filter(v=>same(v,slot,label)),field=C.swatchField(slot);
  return matches.length>0&&matches.every(v=>color===null?!v[field]:String(v[field]||'').toLowerCase()===color.toLowerCase());
}
module.exports={patchSwatch,patchCatalogSwatch,verifySwatch};
