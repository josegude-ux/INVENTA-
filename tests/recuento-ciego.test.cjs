'use strict';
// INVENTA 0.32.2 · recuento ciego en Mis recuentos (Supabase simulado, datos ficticios).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.join(__dirname,'../real-counts.js'),'utf8');
const CAMP='camp-1';
const ASSIGN=[{id:'as-1',campaign_id:CAMP,location_code:'K00-P01',campaigns:{name:'Anual ficticia',status:'active'}}];
const LIST={cycle:1,articles:[{product_code:'ART-1',description:'Artículo ficticio',unit:'UD',lot:'',counted:false},{product_code:'ART-2',description:'Con lote',unit:'CJ',lot:'L1',counted:true}]};

function fixture(responses=[]){
 const memory=new Map(),calls=[],html=[];const queue=responses.slice();
 const els=new Map([['realSyncStatus',{textContent:'',dataset:{}}],['realDiagStatus',{textContent:''}],['realAssignment',{value:''}],['realArticles',{innerHTML:''}],['realCatalog',{innerHTML:''}]]);
 const values={realProduct:{value:''},realLot:{value:''},realQty:{value:''}};
 const management={profile:{display_name:'Operario Uno'},getUserId:()=>'op-1',isAuthenticated:()=>true,refreshProfile:async()=>{},logout:async()=>{},
  realApi:async(table,params,method,body)=>{calls.push({table,params,method,body});
   if(table==='rpc/submit_count'){const r=queue.shift();if(r instanceof Error)throw r;return r||{status:'saved',attempt:1,cycle:1,expected:true};}
   if(table==='rpc/location_articles')return LIST;
   if(table==='assignments')return ASSIGN;if(table==='rpc/my_segments')return [];
   if(table==='products')return [{code:'ART-9',description:'Otro <b>ficticio</b>'}];
   return [];}};
 const w={INVENTA_MGMT:management,navigator:{},addEventListener(){}};
 vm.runInNewContext(src,{window:w,document:{getElementById:id=>els.get(id)||values[id]||null},
  localStorage:{getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v)},crypto:{randomUUID:()=>'mut-'+calls.length},
  place:h=>html.push(h),go(){},homeIcon:n=>'<svg data-icon="'+n+'"></svg>'});
 return {api:w.INVENTA_REAL,calls,html,els,values,memory,last:()=>html.at(-1)||''};
}
async function ready(f){await f.api.open();f.els.get('realAssignment').value='as-1';await f.api.articles();}

test('al elegir ubicación se pide la lista por GET y se pinta sin cantidades',async()=>{
 const f=fixture();await ready(f);
 const c=f.calls.find(x=>x.table==='rpc/location_articles');
 assert.equal(c.method,'GET');
 assert.match(c.params,/p_campaign=camp-1&p_location=K00-P01/);
 const h=f.els.get('realArticles').innerHTML;
 assert.match(h,/Artículos esperados en K00-P01 · Primer recuento/);
 assert.match(h,/ART-1 · Artículo ficticio · UD/);
 assert.match(h,/ART-2 · Con lote · CJ · lote L1 · ✓ contado/);
 assert.doesNotMatch(h,/quantity|teórico \d|\b\d+ unidades/);
 assert.ok(!f.calls.some(x=>x.table==='stock_snapshot'),'nunca se pide el teórico');
});

test('pulsar un artículo rellena artículo y lote',async()=>{
 const f=fixture();await ready(f);
 f.api.choose(1);
 assert.equal(f.values.realProduct.value,'ART-2');assert.equal(f.values.realLot.value,'L1');assert.equal(f.values.realQty.value,'');
});

test('no coincide: el apunte sale de la cola y queda en «Revisar»',async()=>{
 const f=fixture([{status:'recount',attempt:1,cycle:1,expected:true}]);await ready(f);
 f.api.choose(0);f.values.realQty.value='3';
 await f.api.save();
 const sent=f.calls.find(x=>x.table==='rpc/submit_count');
 assert.deepEqual(Object.keys(sent.body).sort(),['p_campaign','p_entries','p_location','p_lot','p_mutation_id','p_previous','p_product','p_quantity','p_reason']);
 assert.equal(sent.body.p_quantity,3);
 assert.equal(JSON.parse(f.memory.get('inventa-count-outbox-v1:op-1')).length,0,'la cola queda vacía');
 assert.equal(JSON.stringify(f.api.review().map(x=>x.location_code+'|'+x.product_code)),JSON.stringify(['K00-P01|ART-1']));
 assert.match(f.els.get('realSyncStatus').textContent,/No coincide en 1 artículo: vuelve a contar/);
 await f.api.reload();
 assert.match(f.last(),/Revisar: vuelve a contar/);
 assert.match(f.last(),/K00-P01 · ART-1/);
});

test('volver a contar desde «Revisar» y confirmar la diferencia la quita de la lista',async()=>{
 const f=fixture([{status:'recount',attempt:1,cycle:1,expected:true},{status:'difference',attempt:2,cycle:1,expected:true}]);await ready(f);
 f.api.choose(0);f.values.realQty.value='3';await f.api.save();
 f.els.get('realAssignment').value='';
 assert.equal(f.api.recount(0),true);
 assert.equal(f.els.get('realAssignment').value,'as-1');
 assert.equal(f.values.realProduct.value,'ART-1');assert.equal(f.values.realQty.value,'');
 f.values.realQty.value='4';await f.api.save();
 assert.equal(f.api.review().length,0);
 assert.match(f.els.get('realSyncStatus').textContent,/1 diferencia confirmada para revisión de Supervisión/);
});

test('coincide: mensaje de confirmación y sin «Revisar»',async()=>{
 const f=fixture([{status:'saved',attempt:1,cycle:1,expected:true}]);await ready(f);
 f.api.choose(0);f.values.realQty.value='10';await f.api.save();
 assert.equal(f.api.review().length,0);
 assert.match(f.els.get('realSyncStatus').textContent,/Envíos confirmados por el servidor/);
});

test('sin conexión el apunte se conserva y se compara al sincronizar',async()=>{
 const off=Object.assign(Error('Sin conexión'),{status:0});
 const f=fixture([off,{status:'recount',attempt:1,cycle:1,expected:true}]);await ready(f);
 f.api.choose(0);f.values.realQty.value='3';await f.api.save();
 assert.equal(JSON.parse(f.memory.get('inventa-count-outbox-v1:op-1')).length,1,'pendiente en el móvil');
 await f.api.sync();
 assert.equal(JSON.parse(f.memory.get('inventa-count-outbox-v1:op-1')).length,0);
 assert.equal(f.api.review().length,1,'al sincronizar pasa a «Revisar»');
});

test('respuesta desconocida: el apunte no se pierde',async()=>{
 const f=fixture([{status:'raro'}]);await ready(f);
 f.api.choose(0);f.values.realQty.value='3';await f.api.save();
 assert.equal(JSON.parse(f.memory.get('inventa-count-outbox-v1:op-1')).length,1);
});

test('artículo fuera de la lista: búsqueda en el catálogo segura y escapada',async()=>{
 const f=fixture();await ready(f);
 f.values.realProduct.value="a*,)";
 await f.api.searchCatalog();
 assert.equal(f.calls.filter(x=>x.table==='products').length,0,'menos de 3 caracteres válidos: no busca');
 f.values.realProduct.value="AR*T-9),x";
 await f.api.searchCatalog();
 const c=f.calls.find(x=>x.table==='products');
 assert.match(c.params,/or=\(code\.ilike\.\*ART-9x\*,description\.ilike\.\*ART-9x\*\)/,'se quitan * , ) del filtro');
 assert.match(f.els.get('realCatalog').innerHTML,/<option value="ART-9">Otro &lt;b&gt;ficticio&lt;\/b&gt;<\/option>/);
});
