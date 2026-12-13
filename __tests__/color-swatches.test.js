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
