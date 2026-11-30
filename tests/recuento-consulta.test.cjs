'use strict';
// INVENTA 0.32.7 · Mis recuentos con el recorrido de la consulta: pasillo → ubicación → artículo → recuento.
// Sin lote, sin existencias de BC y calculadora de palés por apuntes (Supabase simulado, datos ficticios).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.join(__dirname,'../real-counts.js'),'utf8');
const A=(id,loc)=>({id,campaign_id:'camp-1',location_code:loc,campaigns:{name:'Anual ficticia',status:'active'}});
const ASSIGN=[A('as-1','K00-P01'),A('as-2','K00-P02'),A('as-3','L01-P01'),A('as-4','MUELLE-1')];
const LIST={cycle:1,source:'bc_current',articles:[{product_code:'ART-1',description:'Bebida ficticia roja',unit:'BOTELLA',lot:'',counted:false},
                                                {product_code:'ART-2',description:'Bebida ficticia promo',unit:'CJ',lot:'L1',counted:false}]};
const tick=()=>new Promise(r=>setImmediate(r));

function fixture(opts={}){
 const memory=new Map(),calls=[],html=[],foot=[];
 const els=new Map([['realSyncStatus',{textContent:'',dataset:{}}],['realDiagStatus',{textContent:''}],['realFindLoc',{value:''}]]);
 const input=id=>{if(!els.has(id))els.set(id,{value:''});return els.get(id);};
 let prior=opts.counts||[];
 const mg={profile:{display_name:'Operario Uno'},getUserId:()=>'op-1',isAuthenticated:()=>true,refreshProfile:async()=>{},logout:async()=>{},
  realApi:async(table,params,method,body)=>{calls.push({table,params,method,body});
   if(table==='rpc/location_articles'){if(opts.fail)throw Error('Esta función aún no está disponible en el servidor (falta una actualización). Avisa a soporte.');return opts.list||LIST;}
   if(table==='assignments')return ASSIGN;if(method==='POST'){if(opts.offline)throw Object.assign(TypeError('Sin conexión'),{kind:'network'});return [body];}
   if(table==='counts')return prior;return [];}};
 const w={INVENTA_MGMT:mg,navigator:{},addEventListener(){},prompt:()=>opts.prompt||''};
 vm.runInNewContext(src,{window:w,document:{getElementById:id=>/^real(Factor\d|Qty|Reason)$/.test(id)?input(id):els.get(id)||null},
  localStorage:{getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v)},crypto:{randomUUID:()=>'mut-'+calls.length},
  place:(h,f)=>{html.push(h);foot.push(f);},go(){},homeIcon:n=>'<svg data-icon="'+n+'"></svg>'});
 const set=(id,v)=>{input(id).value=v;};
 const posts=()=>calls.filter(c=>c.method==='POST');
 return {api:w.INVENTA_REAL,calls,posts,html,set,memory,els,last:()=>html.at(-1)||'',foot:()=>foot.at(-1)||'',status:()=>els.get('realSyncStatus').textContent};
}
async function atLocation(f,id='as-1'){await f.api.open();f.api.location(id);await tick();}

test('1 · pasillos: agrupa las ubicaciones asignadas como la consulta, con contadas',async()=>{
 const f=fixture({counts:[{id:'c1',campaign_id:'camp-1',location_code:'K00-P01',product_code:'ART-1',quantity:3,actor_id:'op-1',lot:'',created_at:'2026-11-30T10:00:00Z'}]});
 await f.api.open();const h=f.last();
 assert.match(h,/Selecciona el pasillo que vas a contar/);
 assert.match(h,/Escanear ubicación/);
 assert.match(h,/<strong>Pasillo K<\/strong><small>2 ubicaciones · 1 contada<\/small>/);
 assert.match(h,/<strong>Pasillo L<\/strong><small>1 ubicación · 0 contadas<\/small>/);
 assert.match(h,/<strong>Otras ubicaciones<\/strong>/,'lo que no sigue el patrón va aparte, como en la consulta');
 assert.ok(h.indexOf('Pasillo K')<h.indexOf('Pasillo L'));
 assert.doesNotMatch(h,/realLot|Lote/i,'no hay campo de lote');
});

test('2 · ubicaciones del pasillo con su estado y vuelta a los pasillos',async()=>{
 const f=fixture({counts:[{id:'c1',campaign_id:'camp-1',location_code:'K00-P01',product_code:'ART-1',quantity:3,actor_id:'op-1',lot:'',created_at:'2026-11-30T10:00:00Z'}]});
 await f.api.open();f.api.aisle('K');const h=f.last();
 assert.match(h,/Volver a los pasillos/);
 assert.match(h,/Pasillo K · 1 de 2 contadas/);
 assert.match(h,/<strong>K00-P01<\/strong><small><span class="real-state real-state--ok">Contada/);
 assert.match(h,/<strong>K00-P02<\/strong><small><span class="real-state real-state--pend">Pendiente/);
 assert.doesNotMatch(h,/L01-P01/);
 f.api.back();assert.equal(f.api.view(),'aisles');
});

test('3 · ficha de la ubicación: artículos como tarjetas por GET, sin existencias ni lote',async()=>{
 const f=fixture();await atLocation(f);
 const c=f.calls.find(x=>x.table==='rpc/location_articles');
 assert.equal(c.method,'GET');assert.match(c.params,/p_campaign=camp-1&p_location=K00-P01/);
 const h=f.last();
 assert.match(h,/Volver a las ubicaciones/);
 assert.match(h,/K00-P01<\/h2>/);
 assert.match(h,/sin existencias \(según la última importación de BC\)/);
 assert.match(h,/<strong>Bebida ficticia roja<\/strong><small>ART-1 · BOTELLA · <span class="real-state real-state--pend">Pendiente/);
 assert.match(h,/0 de 2 contados/);
 assert.match(h,/Otro artículo/);
 assert.match(h,/Siguiente ubicación · K00-P02/);
 assert.doesNotMatch(h,/lote|L1/i,'el lote no se muestra');
 assert.ok(!f.calls.some(x=>x.table==='stock_snapshot'),'nunca se piden las existencias de BC');
});

test('3b · sin artículos, sin importación y con fallo: se puede contar otro artículo',async()=>{
 let f=fixture({list:{cycle:2,articles:[]}});await atLocation(f);
 assert.match(f.last(),/BC no tiene artículos en K00-P01/);assert.match(f.last(),/Segundo recuento \(ciego\)/);
 f=fixture({list:{cycle:1,source:'none',articles:[]}});await atLocation(f);
 assert.match(f.last(),/Aún no hay ninguna importación de BC cargada/);
 f=fixture({fail:true,prompt:'art-9'});await atLocation(f);
 assert.match(f.last(),/No se pudieron leer los artículos de K00-P01: Esta función aún no está disponible/);
 assert.equal(f.api.other(),true);assert.equal(f.api.view(),'count');assert.match(f.last(),/ART-9 · UD · K00-P01/);
});

test('4 · calculadora por apuntes: palés + sueltas, total y quitar apunte',async()=>{
 const f=fixture();await atLocation(f);f.api.choose(0);
 assert.equal(f.api.view(),'count');
 assert.match(f.last(),/Volver a K00-P01/);
 assert.match(f.foot(),/Añade un apunte para guardar/);
 f.set('realFactor0','2');f.set('realFactor1','8');f.set('realFactor2','4');
 f.api.calc();assert.equal(f.els.get('realAddPallet'),undefined,'sin botón en el simulador no falla');
 assert.equal(f.api.addPallet(),false,'faltan datos');assert.match(f.status(),/Rellena los 4 datos del palé/);
 f.set('realFactor3','6');assert.equal(f.api.addPallet(),true);
 f.set('realFactor0','1');assert.equal(f.api.addPallet(),true,'los otros 3 datos se conservan para el siguiente palé');
 f.set('realQty','5');assert.equal(f.api.addLoose(),true);
 assert.equal(f.api.totalValue(),581);
 assert.match(f.last(),/<b>581<\/b> BOTELLA/);
 assert.match(f.last(),/576 en palés \+ 5 sueltas/);
 assert.match(f.last(),/2 × 8 × 4 × 6/);
 assert.match(f.foot(),/Guardar 581 BOTELLA/);
 f.api.remove(1);assert.equal(f.api.totalValue(),389);
 assert.match(f.foot(),/Guardar 389 BOTELLA/);
});

test('4b · números del móvil: coma decimal, cero válido en sueltas, negativos y texto no',async()=>{
 const f=fixture();await atLocation(f);f.api.choose(0);
 assert.equal(f.api.parse('2,5'),2.5);assert.ok(Number.isNaN(f.api.parse('-1')));assert.ok(Number.isNaN(f.api.parse('abc')));assert.ok(Number.isNaN(f.api.parse('')));
 f.set('realQty','0');assert.equal(f.api.addLoose(),true);assert.equal(f.api.totalValue(),0);
 assert.match(f.foot(),/Guardar 0 BOTELLA/);
 f.set('realFactor0','0');f.set('realFactor1','8');f.set('realFactor2','4');f.set('realFactor3','6');
 assert.equal(f.api.addPallet(),false);assert.match(f.status(),/mayores que cero/);
});

test('5 · guardar: un único recuento con lo que muestra el total, sin lote, y vuelve a la ficha',async()=>{
 const f=fixture();await atLocation(f);f.api.choose(1);
 assert.equal(await f.api.save(),false,'sin apuntes no se guarda');assert.match(f.status(),/Añade al menos un apunte/);
 f.set('realFactor0','2');f.set('realFactor1','8');f.set('realFactor2','4');f.set('realFactor3','6');f.api.addPallet();
 f.set('realQty','5');f.api.addLoose();
 assert.equal(await f.api.save(),true);
 const p=f.posts();assert.equal(p.length,1);
 const b=p[0].body;
 assert.equal(p[0].table,'counts');
 assert.equal(b.product_code,'ART-2');assert.equal(b.location_code,'K00-P01');
 assert.equal(b.quantity,389);assert.equal(b.lot,'','sin lote aunque BC tenga uno');
 assert.deepEqual(JSON.parse(JSON.stringify(b.entries)),[{type:'pallet',factors:[2,8,4,6],quantity:384},{type:'units',quantity:5}]);
 assert.equal(b.previous_id,null);
 assert.equal(f.api.view(),'location');
});

test('5b · sin conexión: el apunte queda en el móvil y la ficha lo marca como contado',async()=>{
 const f=fixture({offline:true});await atLocation(f);f.api.choose(0);
 f.set('realQty','7');f.api.addLoose();await f.api.save();
 assert.equal(JSON.parse(f.memory.get('inventa-count-outbox-v1:op-1')).length,1);
 assert.match(f.last(),/ART-1 · BOTELLA · <span class="real-state real-state--ok">Contado: 7 BOTELLA/);
});

test('6 · corregir el propio recuento: pide motivo y enlaza el original',async()=>{
 const prior={id:'c-9',campaign_id:'camp-1',location_code:'K00-P01',product_code:'ART-1',quantity:12,actor_id:'op-1',lot:'',created_at:'2026-11-30T09:00:00Z'};
 const f=fixture({counts:[prior]});await atLocation(f);
 assert.match(f.last(),/Contado: 12 BOTELLA/);
 f.api.choose(0);assert.match(f.last(),/Ya contaste 12 BOTELLA/);
 f.set('realQty','10');f.api.addLoose();
 assert.equal(await f.api.save(),false);assert.match(f.status(),/motivo de la corrección/);
 f.set('realQty','10');f.api.addLoose();f.api.remove(1);
 f.set('realReason','Recontado tras mover palé');
 assert.equal(await f.api.save(),true);
 const b=f.posts()[0].body;assert.equal(b.previous_id,'c-9');assert.equal(b.correction_reason,'Recontado tras mover palé');assert.equal(b.quantity,10);
});

test('7 · escanear o buscar abre la ficha; lo no asignado no se abre',async()=>{
 const f=fixture();await f.api.open();
 assert.equal(f.api.scanned('k00 p02'),true);await tick();
 assert.equal(f.api.view(),'location');assert.match(f.last(),/K00-P02<\/h2>/);
 assert.match(f.calls.filter(x=>x.table==='rpc/location_articles').at(-1).params,/p_location=K00-P02/);
 assert.equal(f.api.scanned('Z99-P99'),false);assert.match(f.status(),/Z99-P99 no está asignada a esta cuenta/);
});
