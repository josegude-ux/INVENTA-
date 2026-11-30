'use strict';
// INVENTA 0.32.9 · «Los pendientes no están (0)», estado Contada / En curso / Pendiente y paso a la siguiente
// ubicación pendiente (Supabase simulado, datos ficticios).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.join(__dirname,'../real-counts.js'),'utf8');
const A=(id,loc)=>({id,campaign_id:'camp-1',location_code:loc,campaigns:{name:'Anual ficticia',status:'active'}});
const ASSIGN=[A('as-1','K00-P01'),A('as-2','K00-P02'),A('as-3','K00-P03')];
const ART={'K00-P01':['ART-1','ART-2','ART-3'],'K00-P02':['ART-4'],'K00-P03':['ART-5']};
const tick=()=>new Promise(r=>setImmediate(r));

function fixture(opts={}){
 const memory=new Map(),calls=[],html=[],server=(opts.counts||[]).slice();
 const els=new Map([['realSyncStatus',{textContent:'',dataset:{}}],['realDiagStatus',{textContent:''}]]);
 const input=id=>{if(!els.has(id))els.set(id,{value:''});return els.get(id);};
 let confirmAnswer=true,confirmText='';
 const mg={profile:{display_name:'Operario Uno'},getUserId:()=>'op-1',isAuthenticated:()=>true,refreshProfile:async()=>{},logout:async()=>{},
  realApi:async(table,params,method,body)=>{calls.push({table,params,method,body});
   if(table==='assignments')return ASSIGN;
   if(table==='rpc/location_articles'){const loc=decodeURIComponent((/p_location=([^&]*)/.exec(params)||[])[1]);return {cycle:1,source:'bc_current',articles:(ART[loc]||[]).map(c=>({product_code:c,description:'Ficticio '+c,unit:'UD'}))};}
   if(method==='POST'){if(opts.offline)throw Object.assign(TypeError('Sin conexión'),{kind:'network'});if(!opts.forget)server.push({...body,id:'id-'+server.length,created_at:'2026-11-30T12:00:00Z'});return [body];}
   if(table==='counts')return server.slice().reverse();
   return [];}};
 const w={INVENTA_MGMT:mg,navigator:{},addEventListener(){},confirm:t=>{confirmText=t;return confirmAnswer;}};
 vm.runInNewContext(src,{window:w,document:{getElementById:id=>/^real(Factor\d|Qty|Reason|ProdSearch)$/.test(id)?input(id):els.get(id)||null},
  localStorage:{getItem:k=>memory.has(k)?memory.get(k):null,setItem:(k,v)=>memory.set(k,v)},crypto:{randomUUID:()=>'mut-'+calls.length+'-'+Math.random()},
  place:h=>html.push(h),go(){},homeIcon:n=>'<svg data-icon="'+n+'"></svg>'});
 const set=(id,v)=>{input(id).value=v;};
 const posts=()=>calls.filter(c=>c.method==='POST').map(c=>c.body);
 return {api:w.INVENTA_REAL,calls,html,set,memory,last:()=>html.at(-1)||'',status:()=>els.get('realSyncStatus').textContent,posts,
  confirm:v=>confirmAnswer=v,confirmText:()=>confirmText,queue:()=>JSON.parse(memory.get('inventa-count-outbox-v1:op-1')||'[]')};
}
async function at(f,id){f.api.location(id);await tick();}
async function count(f,i,qty){f.api.choose(i);f.set('realQty',String(qty));f.api.addLoose();await f.api.save();await tick();}

test('1 · «Los pendientes no están (0)» registra 0 solo en los pendientes y con apunte «no encontrado»',async()=>{
 const f=fixture();await f.api.open();await at(f,'as-1');
 await count(f,0,7);
 assert.equal(f.api.view(),'location','con artículos pendientes se queda en la ubicación');
 assert.match(f.last(),/Los pendientes no están \(0\) · 2 artículos/);
 assert.equal(await f.api.zeroPending(),true);
 assert.match(f.confirmText(),/Registrar 0 en 2 artículos pendientes de K00-P01 \(ART-2, ART-3\)/);
 const p=f.posts();
 assert.deepEqual(p.map(b=>b.product_code+':'+b.quantity),['ART-1:7','ART-2:0','ART-3:0'],'el contado no cambia');
 assert.deepEqual(JSON.parse(JSON.stringify(p[1].entries)),[{type:'not_found',quantity:0}]);
 assert.equal(p[1].lot,'');assert.equal(p[1].previous_id,null);
 assert.ok(new Set(p.map(b=>b.client_mutation_id)).size===3,'una clave por recuento');
});

test('2 · cancelar la confirmación no guarda nada',async()=>{
 const f=fixture();await f.api.open();await at(f,'as-1');
 f.confirm(false);assert.equal(await f.api.zeroPending(),false);
 assert.equal(f.posts().length,0);assert.equal(f.queue().length,0);assert.equal(f.api.view(),'location');
});

test('3 · estados: Pendiente → En curso → Contada (también en el avance del pasillo)',async()=>{
 const f=fixture();await f.api.open();await at(f,'as-1');
 assert.equal(f.api.state('as-1'),'pend');
 await count(f,0,7);
 assert.equal(f.api.state('as-1'),'part');
 f.api.back();f.api.back();f.api.aisle('K');
 assert.match(f.last(),/<strong>K00-P01<\/strong><small><span class="real-state real-state--part">En curso/);
 assert.match(f.last(),/Pasillo K · 0 de 3 contadas/,'«En curso» no cuenta como contada');
 await at(f,'as-1');await f.api.zeroPending();
 assert.equal(f.api.state('as-1'),'ok');
 f.api.back();f.api.aisle('K');
 assert.match(f.last(),/<strong>K00-P01<\/strong><small><span class="real-state real-state--ok">Contada/);
 assert.match(f.last(),/Pasillo K · 1 de 3 contadas/);
});

test('4 · al completar la ubicación salta a la siguiente pendiente con aviso',async()=>{
 const f=fixture();await f.api.open();await at(f,'as-2');
 await count(f,0,4);
 assert.equal(f.api.view(),'location');
 assert.match(f.last(),/K00-P03<\/h2>/,'pasa a K00-P03 (K00-P01 queda atrás en el recorrido)');
 assert.match(f.last(),/K00-P02 completa · ahora K00-P03\./);
 assert.match(f.calls.filter(c=>c.table==='rpc/location_articles').at(-1).params,/p_location=K00-P03/);
 f.api.back();f.api.aisle('K');assert.doesNotMatch(f.last(),/completa · ahora/,'el aviso desaparece al navegar');
});

test('5 · la última del recorrido: se queda en ella y lo dice',async()=>{
 const f=fixture();await f.api.open();await at(f,'as-3');
 await count(f,0,1);
 assert.match(f.last(),/K00-P03<\/h2>/);assert.match(f.last(),/K00-P03 completa · no quedan ubicaciones pendientes/);
});

test('6 · sin conexión: los 0 quedan en la cola y la ubicación ya figura como contada',async()=>{
 const f=fixture({offline:true});await f.api.open();await at(f,'as-1');
 await f.api.zeroPending();
 assert.equal(f.queue().length,3);
 assert.equal(f.api.state('as-1'),'ok');
 assert.match(f.last(),/K00-P02<\/h2>/,'pasa a la siguiente aunque no haya conexión');
});

test('6b · aunque el servidor no devuelva el recuento en la lectura (más de 100), la ficha lo mantiene contado',async()=>{
 const f=fixture({forget:true});await f.api.open();await at(f,'as-1');
 await count(f,0,7);
 assert.equal(f.api.state('as-1'),'part');
 assert.match(f.last(),/ART-1 · UD · <span class="real-state real-state--ok">Contado/);
});

test('7 · sin la lista leída se respeta lo que dice el servidor; sin pendientes no hay botón',async()=>{
 const f=fixture({counts:[{id:'c1',campaign_id:'camp-1',location_code:'K00-P02',product_code:'ART-4',quantity:2,actor_id:'op-2',lot:'',created_at:'2026-11-30T10:00:00Z'}]});
 await f.api.open();
 assert.equal(f.api.state('as-2'),'ok');assert.equal(f.api.state('as-3'),'pend');
 await at(f,'as-2');
 assert.doesNotMatch(f.last(),/Los pendientes no están/);
 assert.equal(await f.api.zeroPending(),false);assert.match(f.status(),/No quedan artículos pendientes/);
});
