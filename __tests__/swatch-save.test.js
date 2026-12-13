const {patchSwatch,patchCatalogSwatch,verifySwatch}=require('../api/_lib/color-swatch-store');
const base=[
 {option1_value:'S',option3_value:'Light green',qty:2,price:88.23,admin_price:88.23},
 {option1_value:'S',option3_value:'Dark green',qty:2,price:88.23,admin_price:88.23,style_swatch_color:'#80843f'},
 {option1_value:'M',option3_value:'Dark green',qty:3,price:92,admin_price:92,admin_sale_price:80}
];
test('saving one manual swatch changes only that color across sizes, never price or inventory',()=>{
 const next=patchSwatch(base,3,'Dark green','#b6c37a');
 expect(next[0]).toEqual(base[0]);
 expect(next[1]).toEqual({...base[1],style_swatch_color:'#b6c37a'});
 expect(next[2]).toEqual({...base[2],style_swatch_color:'#b6c37a'});
 expect(verifySwatch(next,3,'Dark green','#b6c37a')).toBe(true);
 expect(base[1].style_swatch_color).toBe('#80843f');
 expect(verifySwatch(next,3,'Dark green','#80843f')).toBe(false);
});
test('resetting to auto clears only the selected correction',()=>{
 let next=patchSwatch(base,3,'Dark green',null);
 expect(next[1]).not.toHaveProperty('style_swatch_color');
 expect(next[2].admin_sale_price).toBe(80);
 expect(verifySwatch(next,3,'Dark green',null)).toBe(true);
});
test('catalog color-only save adds identity-only records and does not override stock or price',()=>{
 const next=patchCatalogSwatch([],base,3,'Dark green','#b6c37a');
 expect(next).toHaveLength(2);
 expect(next[0]).toEqual({option1_value:'S',option3_value:'Dark green',style_swatch_color:'#b6c37a'});
 expect(next[1]).not.toHaveProperty('price');
 expect(next[1]).not.toHaveProperty('qty');
 expect(()=>patchCatalogSwatch([],base,3,'unknown','#ffffff')).toThrow(/Save product/);
});
test('frontend replacement of a live manual color blocks stale photo results, and reset restores auto',()=>{
 const fs=require('fs'),vm=require('vm'),C=require('../js/color-swatches');
 const html=fs.readFileSync(require.resolve('../product.html'),'utf8');
 const a=html.indexOf('    function applyLiveSwatch('),b=html.indexOf('    async function refreshLiveSwatches',a);
 const ctx={ColorSwatches:C};vm.createContext(ctx);vm.runInContext(html.slice(a,b),ctx);
 const styles={},attrs={};const button={dataset:{val:'Dark green',swatchSource:'photo'},classList:{contains:n=>n==='color-swatch'},
 setAttribute:(k,v)=>attrs[k]=v,style:{setProperty:(k,v)=>styles[k]=v}};
 ctx.applyLiveSwatch(button,'#b6c37a');
 expect(button.dataset.swatchSource).toBe('manual');expect(styles['--swatch-color']).toBe('#b6c37a');
 expect(html).toContain("if(b.dataset.swatchSource==='manual')return;");
 ctx.applyLiveSwatch(button,null);
 expect(button.dataset.swatchSource).toBe('reference');
});
