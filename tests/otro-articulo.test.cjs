'use strict';
// INVENTA 0.32.8 · «Otro artículo» con buscador del catálogo, cola que aparta rechazos permanentes
// y datos del palé recordados por artículo (Supabase simulado, datos ficticios).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.join(__dirname,'../real-counts.js'),'utf8');
const ASSIGN=[{id:'as-1',campaign_id:'camp-1',location_code:'K00-P01',campaigns:{name:'Anual ficticia',status:'active'}}];
const CATALOG=[{code:'ART-1',description:'Bebida ficticia roja',unit:'BOTELLA',barcode:'8400000000011'},
               {code:'ART-12',description:'Bebida ficticia azul',unit:'CJ',barcode:''},
               {code:'ZUMO-3',description:'Zumo ficticio',unit:'UD',barcode:''}];
const tick=()=>new Promise(r=>setImmediate(r));
const ref=()=>Object.assign(Error('Hace referencia a algo que no existe (ubicación, artículo o campaña). Revisa los datos.'),{status:409,code:'23503',kind:'reference'});

function fixture(opts={}){
 const memory=new Map(Object.entries(opts.storage||{})),calls=[],html=[];
 const els=new Map([['realSyncStatus',{textContent:'',dataset:{}}],['realDiagStatus',{textContent:''}]]);
 const input=id=>{if(!els.has(id))els.set(id,{value:''});return els.get(id);};
 let confirmAnswer=true;
 const like=(params,txt)=>{const m=/ilike\.([^,)]*)/.exec(decodeURIComponent(params));if(!m)return false;const needle=m[1].replace(/\*/g,'').toLowerCase();return String(txt).toLowerCase().includes(needle);};
 const mg={profile:{display_name:'Operario Uno'},getUserId:()=>'op-1',isAuthenticated:()=>true,refreshProfile:async()=>{},logout:async()=>{},
  realApi:async(table,params,method,body)=>{calls.push({table,params,method,body});
   if(table==='assignments')return ASSIGN;
   if(table==='rpc/location_articles')return {cycle:1,source:'bc_current',articles:[{product_code:'ART-1',description:'Bebida ficticia roja',unit:'BOTELLA'}]};
   if(table==='products'){if(opts.offline)throw Object.assign(TypeError('Sin conexión con el servidor.'),{kind:'network'});
    const p=decodeURIComponent(params);
    if(/code=in\./.test(p))return CATALOG.filter(c=>p.includes('"'+c.code+'"'));
    const ex=(/barcode\.eq\.([^)]*)\)/.exec(p)||[])[1];
    return CATALOG.filter(c=>like(params,c.code)||like(params,c.description)||(ex&&c.barcode===ex)).slice(0,20);}
   if(table==='barcodes'){const code=(/code=eq\.([^&]*)/.exec(decodeURIComponent(params))||[])[1];return code==='BAR-ZUMO'?[{product_code:'ZUMO-3'}]:[];}
   if(method==='POST'){if(opts.reject&&opts.reject(body))throw ref();if(opts.offlinePost)throw Object.assign(TypeError('Sin conexión'),{kind:'network'});return [body];}
   return [];}};
 const w={INVENTA_MGMT:mg,navigator:{},addEventListener(){},confirm:()=>confirmAnswer};
 vm.runInNewContext(src,{window:w,document:{getElementById:id=>/^real(Factor\d|Qty|Reason|ProdSearch)$/.test(id)?input(id):els.get(id)||null},
  localStorage:{getItem:k=>memory.has(k)?memory.get(k):null,setItem:(k,v)=>memory.set(k,v)},crypto:{randomUUID:()=>'mut-'+calls.length},
  place:h=>html.push(h),go(){},homeIcon:n=>'<svg data-icon="'+n+'"></svg>'});
 const set=(id,v)=>{input(id).value=v;};
 return {api:w.INVENTA_REAL,calls,html,set,memory,last:()=>html.at(-1)||'',status:()=>els.get('realSyncStatus').textContent,
  posts:()=>calls.filter(c=>c.method==='POST'),confirm:v=>confirmAnswer=v};
}
async function atLocation(f){await f.api.open();f.api.location('as-1');await tick();}

test('1 · «Otro artículo» abre el buscador del catálogo, no una ventana del navegador',async()=>{
 const f=fixture();await atLocation(f);
 assert.match(f.last(),/Otro artículo/);
 assert.equal(f.api.other(),true);assert.equal(f.api.view(),'other');
 const h=f.last();
 assert.match(h,/Otro artículo en K00-P01/);assert.match(h,/Escanear artículo/);assert.match(h,/id="realProdSearch"/);
 assert.match(h,/Escribe al menos 2 caracteres/);assert.match(h,/Volver a K00-P01/);
 assert.doesNotMatch(src,/prompt\(/,'ya no se usa window.prompt');
 f.api.back();assert.equal(f.api.view(),'location');
});

test('2 · busca por código o descripción (GET al catálogo, máx. 20) y elegir abre el recuento',async()=>{
 const f=fixture();await atLocation(f);f.api.other();
 const list=await f.api.searchProducts('art-1',true);
 assert.deepEqual(list.map(p=>p.code),['ART-1','ART-12'],'el código exacto va primero');
 const c=f.calls.filter(x=>x.table==='products').at(-1);
 assert.equal(c.method,undefined,'lectura');assert.match(c.params,/select=code,description,unit&or=\(code\.ilike\./);assert.match(c.params,/limit=20/);
 assert.equal((await f.api.searchProducts('zumo',true))[0].code,'ZUMO-3');
 assert.equal(f.api.pickProduct(0),true);assert.equal(f.api.view(),'count');
 assert.match(f.last(),/<strong>Zumo ficticio<\/strong><small>ZUMO-3 · UD · K00-P01/);
});

test('3 · sin resultados o sin conexión no se puede contar un artículo inventado',async()=>{
 let f=fixture();await atLocation(f);f.api.other();
 assert.deepEqual(await f.api.searchProducts('NOEXISTE',true),[]);
 f.api.other();f.api.searchProducts('a');assert.equal(f.calls.filter(x=>x.table==='products').length,1,'con 1 carácter no busca');
 f=fixture({offline:true});await atLocation(f);f.api.other();
 await f.api.searchProducts('ART-1',true);
 assert.equal(f.api.pickProduct(0),false);assert.equal(f.api.view(),'other');
});

test('4 · caracteres raros no rompen el filtro del servidor',async()=>{
 const f=fixture();await atLocation(f);f.api.other();
 await f.api.searchProducts('ART-1),code.eq.(x',true);
 const p=decodeURIComponent(f.calls.filter(x=>x.table==='products').at(-1).params);
 assert.equal((p.match(/\(/g)||[]).length,1,'solo el paréntesis propio del or=(...)');
 assert.doesNotMatch(p,/,code\.eq\.\(x/);
});

test('5 · escanear el artículo: código de barras del catálogo o de la tabla de códigos',async()=>{
 let f=fixture();await atLocation(f);f.api.other();
 assert.equal(await f.api.scannedArticle('8400000000011'),true);assert.equal(f.api.view(),'count');assert.match(f.last(),/ART-1 · BOTELLA/);
 f=fixture();await atLocation(f);f.api.other();
 assert.equal(await f.api.scannedArticle('BAR-ZUMO'),true);assert.match(f.last(),/ZUMO-3 · UD/);
 f=fixture();await atLocation(f);f.api.other();
 assert.equal(await f.api.scannedArticle('0000'),false);assert.equal(f.api.view(),'other');assert.match(f.last(),/No hay ningún artículo del catálogo/);
});

test('6 · cola: un artículo inexistente se aparta y no bloquea los demás recuentos',async()=>{
 const good={campaign_id:'camp-1',location_code:'K00-P01',product_code:'ART-1',lot:'',quantity:2,actor_id:'op-1',entries:[],client_mutation_id:'m-good',previous_id:null,correction_reason:null};
 const bad={...good,product_code:'NOEXISTE',client_mutation_id:'m-bad'};
 const f=fixture({reject:b=>b.product_code==='NOEXISTE',storage:{'inventa-count-outbox-v1:op-1':JSON.stringify([{body:bad},{body:good}])}});
 await f.api.open();await f.api.sync();
 assert.deepEqual(f.posts().map(p=>p.body.client_mutation_id),['m-bad','m-good'],'sigue con el siguiente');
 assert.deepEqual(JSON.parse(f.memory.get('inventa-count-outbox-v1:op-1')),[],'la cola queda libre');
 const r=f.api.rejected();assert.equal(r.length,1);assert.equal(r[0].body.client_mutation_id,'m-bad');assert.equal(r[0].kind,'reference');
 assert.match(f.status(),/1 recuento rechazado por el servidor/);
 assert.match(f.last(),/Rechazados por el servidor \(1\)/);assert.match(f.last(),/K00-P01 · NOEXISTE · 2/);
 assert.equal(await f.api.handover(),false,'sin relevo con rechazados pendientes');
 f.confirm(false);assert.equal(f.api.discard(0),false);assert.equal(f.api.rejected().length,1,'cancelar no borra');
 f.confirm(true);assert.equal(f.api.discard(0),true);assert.equal(f.api.rejected().length,0);
 assert.doesNotMatch(f.last(),/Rechazados por el servidor/);
});

test('6b · errores pasajeros (sin conexión) siguen en la cola, no se apartan',async()=>{
 const f=fixture({offlinePost:true});await atLocation(f);f.api.choose(0);f.set('realQty','3');f.api.addLoose();await f.api.save();
 assert.equal(JSON.parse(f.memory.get('inventa-count-outbox-v1:op-1')).length,1);assert.equal(f.api.rejected().length,0);
});

test('7 · datos del palé recordados por artículo y solo en este móvil',async()=>{
 const f=fixture();await atLocation(f);f.api.choose(0);
 f.set('realFactor0','2');f.set('realFactor1','8');f.set('realFactor2','4');f.set('realFactor3','6');f.api.addPallet();
 assert.deepEqual(JSON.parse(f.memory.get('inventa-pallet-v1:op-1')),{'ART-1':[8,4,6]});
 f.api.back();f.api.choose(0);
 assert.match(f.status(),/Datos del palé recordados/);
 assert.match(f.last(),/id="realFactor0"[^>]*value=""/,'los palés se escriben cada vez');
 assert.match(f.last(),/id="realFactor1"[^>]*value="8"/);assert.match(f.last(),/id="realFactor3"[^>]*value="6"/);
 f.api.back();f.api.other();await f.api.searchProducts('zumo',true);f.api.pickProduct(0);
 assert.match(f.last(),/id="realFactor1"[^>]*value=""/,'otro artículo no hereda los datos');
 assert.ok(!f.calls.some(c=>/pallet/i.test(c.table)),'no se envía nada al servidor');
});

test('7b · memoria del palé dañada no rompe el recuento',async()=>{
 const f=fixture({storage:{'inventa-pallet-v1:op-1':'{roto'}});await atLocation(f);
 assert.equal(f.api.choose(0),true);assert.match(f.last(),/id="realFactor1"[^>]*value=""/);
});

// ── 0.32.10 · sueltas primero, palés en desplegable opcional ──
test('8 · el recuento muestra primero las sueltas y los palés en un desplegable cerrado',async()=>{
 const f=fixture();await atLocation(f);f.api.choose(0);
 const h=f.last();
 assert.ok(h.indexOf('id="realQty"')<h.indexOf('id="realPallets"'),'sueltas antes que palés');
 assert.match(h,/<details id="realPallets"[^>]*ontoggle="INVENTA_REAL\.pallets\(this\.open\)">/);
 assert.doesNotMatch(h,/<details id="realPallets"[^>]* open/,'cerrado por defecto');
 assert.match(h,/Palés completos \(opcional\)/);
 f.set('realQty','5');assert.equal(f.api.addLoose(),true,'se cuenta solo con sueltas');
 assert.doesNotMatch(f.last(),/<details id="realPallets"[^>]* open/,'añadir sueltas no lo abre');
});

test('9 · el desplegable se queda abierto al usarlo y se abre solo si el artículo ya se contó con palés',async()=>{
 const f=fixture();await atLocation(f);f.api.choose(0);
 f.api.pallets(true);f.set('realFactor0','2');f.set('realFactor1','8');f.set('realFactor2','4');f.set('realFactor3','6');f.api.addPallet();
 assert.match(f.last(),/<details id="realPallets"[^>]* open/,'sigue abierto tras añadir');
 f.api.back();f.api.choose(0);
 assert.match(f.last(),/<details id="realPallets"[^>]* open/,'abierto: este artículo usa palés');
 f.api.back();f.api.other();await f.api.searchProducts('zumo',true);f.api.pickProduct(0);
 assert.doesNotMatch(f.last(),/<details id="realPallets"[^>]* open/,'otro artículo empieza cerrado');
});
