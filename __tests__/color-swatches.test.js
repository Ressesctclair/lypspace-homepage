const C = require('../js/color-swatches');
const P = require('../js/variant-pricing');
function image(r,g,b) {
  const width=20,height=20,data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=(y*width+x)*4, center=x>3&&x<16&&y>3&&y<16;
    data.set(center?[r,g,b,255]:[245,240,230,255],i);
  }
  return {width,height,data};
}
test('only real color labels automatically become swatches',()=>{
  expect(C.reference('GREEN')).toBeTruthy();
  expect(C.reference('Light Blue')).toBeTruthy();
  expect(C.reference('白色')).toBeTruthy();
  for(const name of ['Size 6','#Y298E','#087','Earring','A set'])expect(C.reference(name)).toBeNull();
  expect(C.isColorOption('Color')).toBe(true);
  expect(C.isColorOption('Style')).toBe(false);
});
test('choose a color actually sampled from matching product photos, not the beige background',()=>{
  const photos=[image(41,130,91),image(231,184,44)];
  expect(C.choose(photos,'Green')).toBe('#29825b');
  expect(C.choose(photos,'Yellow')).toBe('#e7b82c');
  expect(C.choose([image(120,80,50)],'Blue')).toBeNull();
});
test('saved correction overrides reference and catalog merging preserves it',()=>{
  expect(C.validHex('#238f77')).toBe(true);
  expect(C.validHex('url(evil)')).toBe(false);
  const v={option1_value:'M',option2_name:'Color',option2_value:'Green',price:62,qty:3};
  const product=P.merge({price:62,variants:[v]},{admin_variants:[{...v,swatch_color:'#238f77'}]});
  expect(product.variants[0].swatch_color).toBe('#238f77');
});
test('admin saves the sampled correction for each variant sharing the color, retaining prices and quantities',()=>{
 const fs=require('fs'),vm=require('vm');
 const html=fs.readFileSync(require.resolve('../admin-products.html'),'utf8');
 const start=html.indexOf('  function getVariants()'),end=html.indexOf('  // ── Photo color sampling',start);
 const rows=[['S','GREEN','',5,62,''],['M','Green','',3,72,65],['M','YELLOW','',2,60,'']].map(values=>({
  querySelectorAll:()=>values.map(value=>({value:String(value)})),dataset:{}
 }));
 const context={ColorSwatches:C,swatchEdits:new Map([['green','#29825b']]),document:{getElementById:()=>({value:'60'}),querySelectorAll:()=>rows}};
 vm.createContext(context);vm.runInContext(html.slice(start,end),context);
 const variants=JSON.parse(JSON.stringify(context.getVariants()));
 expect(variants[0]).toMatchObject({swatch_color:'#29825b',admin_price:62,qty:5});
 expect(variants[1]).toMatchObject({swatch_color:'#29825b',admin_price:72,admin_sale_price:65,qty:3});
 expect(variants[2]).not.toHaveProperty('swatch_color');
});
test('storefront renders real colors as accessible circles and keeps size, style and mislabeled data as text',()=>{
 const fs=require('fs'),vm=require('vm');
 const html=fs.readFileSync(require.resolve('../product.html'),'utf8');
 const a=html.indexOf('function renderOptButton('),b=html.indexOf('const renderOptGroup',a);
 const c={ColorSwatches:C,esc:x=>String(x)};
 vm.createContext(c);vm.runInContext(html.slice(a,b),c);
 const circle=c.renderOptButton('Color',{value:'GREEN',qty:2,swatch:'#29825b'});
 expect(circle).toContain('color-swatch');
 expect(circle).toContain('aria-label="GREEN"');
 expect(circle).toContain('--swatch-color:#29825b');
 expect(circle).toContain('data-swatch-source="manual"');
 expect(c.renderOptButton('Size',{value:'M',qty:2})).not.toContain('color-swatch');
 expect(c.renderOptButton('Color',{value:'Size 6',qty:2})).not.toContain('color-swatch');
});
test('green product photos may be turquoise-green rather than a generic CSS green',()=>{
 expect(C.choose([image(58,147,130)],'GREEN')).toBe('#3a9382');
});
test('styles containing only color names are treated as a color selector, not real style names',()=>{
 expect(C.isColorGroup('Style',[{value:'Light green'},{value:'Dark green'}])).toBe(true);
 expect(C.isColorGroup('Style',[{value:'Oval diamond ring'},{value:'Heart diamond ring'}])).toBe(false);
 expect(C.isColorGroup('Style',[{value:'Blue'},{value:'Long sleeve'}])).toBe(false);
 expect(C.isColorGroup('Size',[{value:'S'},{value:'M'}])).toBe(false);
});
test('light and dark green sampling distinguishes the actual shades in product photos',()=>{
 const photos=[image(190,211,132),image(55,98,62)];
 expect(C.choose(photos,'Light green')).toBe('#bed384');
 expect(C.choose(photos,'Dark green')).toBe('#37623e');
});
test('style photo corrections stay on the style and preserve regular Color corrections',()=>{
 const v={option1_value:'S',option2_name:'Color',option2_value:'Blue',option3_name:'Style',option3_value:'Light green',price:88.23,qty:3};
 const p=P.merge({price:88.23,variants:[v]},{admin_variants:[{...v,swatch_color:'#123456',style_swatch_color:'#bed384'}]});
 expect(p.variants[0]).toMatchObject({swatch_color:'#123456',style_swatch_color:'#bed384',price:88.23,qty:3});
});
test('any actual color name becomes a circle, even if saved in Size or Style; non-color choices remain text',()=>{
 const fs=require('fs'),vm=require('vm');
 const html=fs.readFileSync(require.resolve('../product.html'),'utf8');
 const a=html.indexOf('function renderOptButton('),b=html.indexOf('const renderOptGroup',a);
 const c={ColorSwatches:C,esc:x=>String(x)};
 vm.createContext(c);vm.runInContext(html.slice(a,b),c);
 expect(c.renderOptButton('Style',{value:'Light green',qty:3})).toContain('color-swatch');
 expect(c.renderOptButton('Size',{value:'BLUE',qty:3})).toContain('color-swatch');
 expect(c.renderOptButton('Style',{value:'WHITE COLOR',qty:3})).toContain('color-swatch');
 expect(c.renderOptButton('Style',{value:'Oval Diamond Ring with gold U-prong',qty:3})).not.toContain('color-swatch');
 expect(c.renderOptButton('Size',{value:'M',qty:3})).not.toContain('color-swatch');
 expect(c.renderOptButton('Other',{value:'Ocean fabric',swatch:'#447788',qty:3})).toContain('color-swatch');
});
test('manual corrections from all three fields persist independently',()=>{
 const fs=require('fs'),vm=require('vm');
 const html=fs.readFileSync(require.resolve('../admin-products.html'),'utf8');
 const first=html.indexOf('  function getVariants()'),last=html.indexOf('  // ── Photo color sampling',first);
 const rows=[['BLUE','White','Light green','3','88.23','']].map(values=>({querySelectorAll:()=>values.map(value=>({value})),dataset:{}}));
 const c={ColorSwatches:C,swatchEdits:new Map([[C.swatchKey(1,'BLUE'),'#123456'],[C.swatchKey(2,'White'),'#f0f0e9'],[C.swatchKey(3,'Light green'),'#bed384']]),
 document:{getElementById:()=>({value:'88.23'}),querySelectorAll:()=>rows}};
 vm.createContext(c);vm.runInContext(html.slice(first,last),c);
 const v=JSON.parse(JSON.stringify(c.getVariants()))[0];
 expect(v).toMatchObject({option1_value:'BLUE',option2_value:'White',option3_value:'Light green',size_swatch_color:'#123456',swatch_color:'#f0f0e9',style_swatch_color:'#bed384',admin_price:88.23,qty:3});
});
test('swatches are filled edge to edge; selection has no black border or empty ring',()=>{
 const fs=require('fs');const html=fs.readFileSync(require.resolve('../product.html'),'utf8');
 const normal=html.match(/\.var-btn\.color-swatch\s*\{([^}]+)\}/)[1];
 const active=html.match(/\.var-btn\.color-swatch\.active\s*\{([^}]+)\}/)[1];
 expect(normal).toContain('padding:0');expect(normal).toContain('border:0');expect(normal).toContain('background:var(--swatch-color)');
 expect(active).toContain('border:0');expect(active).toContain('padding:0');expect(active).not.toContain('var(--black)');
});
test('dark green can be an olive shade photographed in the actual product, not generic green',()=>{
 const photos=[image(197,208,138),image(114,132,63)];
 expect(C.choose(photos,'Dark green')).toBe('#72843f');
});
