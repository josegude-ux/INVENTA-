'use strict';
// INVENTA 0.32.5 · referencias de la ubicación en Mis recuentos, sin existencias de BC (Supabase simulado, datos ficticios).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.join(__dirname,'../real-counts.js'),'utf8');
const ASSIGN=[{id:'as-1',campaign_id:'camp-1',location_code:'K00-P01',campaigns:{name:'Anual ficticia',status:'active'}},
              {id:'as-2',campaign_id:'camp-1',location_code:'K00-P02',campaigns:{name:'Anual ficticia',status:'active'}}];
const LIST={cycle:1,articles:[{product_code:'ART-1',description:'Artículo ficticio',unit:'UD',lot:'',counted:false},
                             {product_code:'ART-2',description:'Con lote',unit:'CJ',lot:'L1',counted:true}]};

function fixture(opts={}){
 const memory=new Map(),calls=[],html=[];
 const els=new Map([['realSyncStatus',{textContent:'',dataset:{}}],['realDiagStatus',{textContent:''}],['realAssignment',{value:''}],['realArticles',{innerHTML:''}],['realFindLoc',{value:''}]]);
 const values={realProduct:{value:''},realLot:{value:''},realQty:{value:''}};
 const mg={profile:{display_name:'Operario Uno'},getUserId:()=>'op-1',isAuthenticated:()=>true,refreshProfile:async()=>{},logout:async()=>{},
  realApi:async(table,params,method,body)=>{calls.push({table,params,method,body});
   if(table==='rpc/location_articles'){if(opts.fail)throw Object.assign(Error('Esta función aún no está disponible en el servidor (falta una actualización). Avisa a soporte.'),{kind:'missing_function'});return opts.list||LIST;}
   if(table==='assignments')return ASSIGN;if(method==='POST')return [body];return [];}};
 const w={INVENTA_MGMT:mg,navigator:{},addEventListener(){}};
 vm.runInNewContext(src,{window:w,document:{getElementById:id=>els.get(id)||values[id]||null},
  localStorage:{getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v)},crypto:{randomUUID:()=>'mut-'+calls.length},
  place:h=>html.push(h),go(){},homeIcon:n=>'<svg data-icon="'+n+'"></svg>'});
 return {api:w.INVENTA_REAL,calls,html,els,values,memory,last:()=>html.at(-1)||'',list:()=>els.get('realArticles').innerHTML};
}
async function ready(f,id='as-1'){await f.api.open();f.els.get('realAssignment').value=id;await f.api.articles();}

test('la pantalla incluye el hueco de referencias y el desplegable las carga al cambiar',async()=>{
 const f=fixture();await f.api.open();
 assert.match(f.last(),/id="realArticles"/);
 assert.match(f.last(),/id="realAssignment" onchange="INVENTA_REAL\.articles\(\)"/);
 assert.match(f.last(),/Elige una ubicación para ver sus referencias \(sin existencias\)/);
});

test('referencias por GET, con código, descripción, unidad, lote y «contado», sin existencias',async()=>{
 const f=fixture();await ready(f);
 const c=f.calls.find(x=>x.table==='rpc/location_articles');
 assert.equal(c.method,'GET');assert.match(c.params,/p_campaign=camp-1&p_location=K00-P01/);
 assert.match(f.list(),/Referencias en K00-P01 · Primer recuento/);
 assert.match(f.list(),/ART-1 · Artículo ficticio · UD/);
 assert.match(f.list(),/ART-2 · Con lote · CJ · lote L1 · ✓ contado/);
 assert.doesNotMatch(f.list(),/quantity|existencias: \d/);
 assert.ok(!f.calls.some(x=>x.table==='stock_snapshot'),'nunca se piden las existencias de BC');
});

test('pulsar una referencia rellena artículo y lote, y el registro sigue como antes',async()=>{
 const f=fixture();await ready(f);
 assert.equal(f.api.choose(1),true);
 assert.equal(f.values.realProduct.value,'ART-2');assert.equal(f.values.realLot.value,'L1');
 f.values.realQty.value='3';await f.api.save();
 const post=f.calls.find(x=>x.method==='POST');
 assert.equal(post.table,'counts','se registra en counts como en la 0.32.4');
 assert.equal(post.body.product_code,'ART-2');assert.equal(post.body.quantity,3);
});

test('buscar o escanear la ubicación también carga sus referencias',async()=>{
 const f=fixture();await f.api.open();
 f.els.get('realFindLoc').value='K00-P02';f.api.findLocation(true);
 await new Promise(r=>setImmediate(r));
 const c=f.calls.filter(x=>x.table==='rpc/location_articles').at(-1);
 assert.match(c.params,/p_location=K00-P02/);
});

test('ubicación sin referencias y fallo del servidor: se puede seguir escribiendo el artículo',async()=>{
 let f=fixture({list:{cycle:2,articles:[]}});await ready(f);
 assert.match(f.list(),/BC no tiene referencias en K00-P01/);
 f=fixture({fail:true});await ready(f);
 assert.match(f.list(),/No se pudieron leer las referencias de K00-P01: Esta función aún no está disponible.*Puedes escribir el artículo abajo/);
});

test('sin ubicación elegida no se consulta nada',async()=>{
 const f=fixture();await f.api.open();
 f.els.get('realAssignment').value='';await f.api.articles();
 assert.equal(f.calls.filter(x=>x.table==='rpc/location_articles').length,0);
});
