const P = require('../js/variant-pricing');
const product = {handle:'aring-5',title:'ARING',price:60,variants:[
 {option1_value:'8',option3_value:'Oval diamond ring',price:60,admin_price:62,admin_sale_price:null,qty:4},
 {option1_value:'8',option3_value:'Heart diamond ring',price:60,admin_price:70,admin_sale_price:65,qty:3}
]};
test('the exact combination overrides legacy price and a sale overrides its own base',()=>{
 expect(P.price(product,product.variants[0])).toEqual({base:62,amount:62,onSale:false});
 expect(P.price(product,product.variants[1])).toEqual({base:70,amount:65,onSale:true});
});
test('legacy products and product-wide sales retain their existing pricing',()=>{
 expect(P.price({price:100,sale_price:80},{price:90})).toEqual({base:90,amount:72,onSale:true});
 expect(P.price({price:100},{price:90})).toEqual({base:90,amount:90,onSale:false});
});
test('legacy carts resolve the exact historical name, not another combination',()=>{
 expect(P.resolve(product,{name:'ARING (8 / Oval diamond ring)'})).toBe(product.variants[0]);
 expect(P.resolve(product,{variant:['8','','Heart diamond ring']})).toBe(product.variants[1]);
 expect(()=>P.resolve(product,{name:'ARING (8 / Unknown ring)'})).toThrow();
});
test('catalog saved combinations synchronize stock and prices without losing existing options',()=>{
 const p=P.merge({price:60,variants:[{option1_name:'Size',option1_value:'8',option3_name:'Style',option3_value:'Oval diamond ring',price:60,qty:5}]},{admin_variants:[{option1_value:'8',option3_value:'Oval diamond ring',admin_price:62,qty:2}]});
 expect(p.variants[0]).toMatchObject({option1_name:'Size',option3_name:'Style',admin_price:62,qty:2});
});
test('catalog shows a From price and existing non-admin pricing stays unchanged',()=>{
 expect(P.summary(product)).toEqual({base:62,amount:62,onSale:false,varied:true});
 expect(P.summary({price:60,variants:[{price:70,qty:1}]})).toEqual({base:60,amount:60,onSale:false,varied:false});
});
test('quote reads the database and returns the actual selected variant amount, even for stale cart prices',async()=>{
 const {quote}=require('../api/_lib/variant-quote');
 const supabase={from:table=>({select:()=>({in:async()=>({data:table==='custom_products'?[product]:[]})})})};
 const q=await quote(supabase,[{handle:'aring-5',name:'ARING (8 / Oval diamond ring)',price:60,qty:2}]);
 expect(q[0]).toEqual({price:62,onSale:false,variant:['8','','Oval diamond ring']});
 await expect(quote(supabase,[{handle:'aring-5',variant:['8','','Oval diamond ring'],qty:100}])).rejects.toThrow('Not enough stock');
});
test('a stale ambiguous cart item is flagged without blocking fresh prices for other lines',async()=>{
 const {quote}=require('../api/_lib/variant-quote');
 const supabase={from:table=>({select:()=>({in:async()=>({data:table==='custom_products'?[product]:[]})})})};
 const result=await quote(supabase,[{handle:'aring-5',name:'ARING (8)',price:60,qty:1},
   {handle:'aring-5',name:'ARING (8 / Oval diamond ring)',price:60,qty:1}],true);
 expect(result[0].error).toMatch(/reselect/);
 expect(result[1].price).toBe(62);
});
