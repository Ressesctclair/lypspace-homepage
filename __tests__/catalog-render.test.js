const fs=require('fs'),vm=require('vm');
const pricing=require('../js/variant-pricing');
const html=fs.readFileSync(require.resolve('../catalog.html'),'utf8');
const render=html.slice(html.indexOf('    function render()'),html.indexOf('    function renderPagination'));
const stock=html.slice(html.indexOf('    function isSoldOut('),html.indexOf('    function buildFilters('));
test('catalog renders clickable in-stock and sold-out products with current variant prices',()=>{
 const products=[
  {handle:'available',title:'Available',price:60,total_qty:2,variants:[{admin_price:62,qty:1},{admin_price:65,qty:1}]},
  {handle:'soldout',title:'Sold out',price:70,total_qty:0,variants:[]}
 ];
 const grid={},count={};
 const c={allProducts:products,activeCategory:'All',searchTerm:'',currentPage:1,PAGE_SIZE:24,URLSearchParams,
  inventoryMap:{},document:{getElementById:id=>id==='catalog-grid'?grid:count},
  VariantPricing:pricing,MediaType:{pickCoverUrl:()=>''},esc:x=>String(x),
  renderPagination:()=>{},saveCatalogState:()=>{},syncCatalogUrl:()=>{}};
 vm.createContext(c);
 vm.runInContext(stock+render+'\nrender();',c);
 expect(count.textContent).toBe('2 products');
 expect(grid.innerHTML).toContain('/product?h=available');
 expect(grid.innerHTML).toContain('From $62.00');
 expect(grid.innerHTML).toContain('/product?h=soldout');
 expect(grid.innerHTML).toContain('sold-out-badge');
});
