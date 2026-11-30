'use strict';
// INVENTA 0.37.0 · Avisar de una incidencia desde el recuento: hoja rápida, cola sin conexión sin duplicados,
// «Mis avisos» y marca en Avance y diferencias. Supabase simulado, datos ficticios.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.join(__dirname,'../real-counts.js'),'utf8');
const ASSIGN=[{id:'as-1',campaign_id:'camp-1',location_code:'K00-P02',campaigns:{name:'Anual ficticia',status:'active'}}];
const tick=async()=>{for(let i=0;i<8;i++)await new Promise(r=>setImmediate(r));};

function fixture(opts={}){
 const memory=new Map(Object.entries(opts.storage||{})),calls=[],html=[],server=(opts.server||[]).slice();
 const els=new Map([['realSyncStatus',{textContent:'',dataset:{}}],['realDiagStatus',{textContent:''}]]);
 let mode=opts.mode||'ok';
 const mg={profile:{display_name:'Operario Uno'},getUserId:()=>'op-1',isAuthenticated:()=>true,refreshProfile:async()=>{},logout:async()=>{},
  realApi:async(t,p,method,body)=>{calls.push({t,p,method,body});
   if(t==='assignments')return ASSIGN;
   if(t==='campaigns')return [{id:'camp-1',name:'Anual ficticia'}];
   if(t==='rpc/my_segments')return opts.pair?[{campaign_id:'camp-1',partner_id:'op-2',partner_name:'Operario Dos',me_name:'Operario Uno',from:'K00-P02',to:'K00-P02',cycle:1,locations:[{code:'K00-P02',position:1,counted:false}]}]:[];
   if(t==='rpc/location_articles')return {cycle:1,articles:[{product_code:'ART-0331',description:'Bebida ficticia roja',unit:'BOTELLA'},{product_code:'ART-1503',description:'Bebida ficticia promo',unit:'BOTELLA'}]};
   if(t==='incidents'&&method==='POST'){
    if(mode==='offline')throw Object.assign(TypeError('Sin conexión'),{kind:'network'});
    if(mode==='lost'){server.push({...body,id:'i'+server.length,status:'open',created_at:new Date().toISOString()});throw Object.assign(TypeError('Respuesta perdida'),{kind:'network'});}
    if(mode==='invalid')throw Object.assign(Error('Dato no válido'),{kind:'invalid'});
    server.push({...body,id:'i'+server.length,status:'open',created_at:new Date().toISOString()});return [body];}
   if(t==='incidents'){
    const q=decodeURIComponent(p);
    if(/&limit=1$/.test(q))return server.filter(x=>q.includes('description=eq.'+x.description)&&q.includes('category=eq.'+x.category));
    return server.filter(x=>q.includes('location_code=eq.'+x.location_code)).slice().reverse();}
   return [];}};
 const w={INVENTA_MGMT:mg,navigator:{},addEventListener(){}};
 let n=0;
 vm.runInNewContext(src,{window:w,document:{getElementById:id=>els.get(id)||null},localStorage:{getItem:k=>memory.has(k)?memory.get(k):null,setItem:(k,v)=>memory.set(k,v)},
  crypto:{randomUUID:()=>'id-'+(n++)},place:h=>html.push(h),go(){},homeIcon:x=>'<svg data-icon="'+x+'"></svg>'});
 return {api:w.INVENTA_REAL,calls,last:()=>html.at(-1)||'',server,setMode:m=>mode=m,status:()=>els.get('realSyncStatus').textContent,
  posts:()=>calls.filter(c=>c.t==='incidents'&&c.method==='POST').map(c=>c.body),queue:()=>JSON.parse(memory.get('inventa-incident-outbox-v1:op-1')||'[]')};
}
async function atLocation(f){await f.api.open();f.api.location('as-1');await tick();}

test('1 · ficha: botón «Avisar de una incidencia» y hoja rápida con los 6 motivos, artículo y nota',async()=>{
 const f=fixture();await atLocation(f);
 assert.match(f.last(),/onclick="INVENTA_REAL\.incident\(\)"[^>]*>.*Avisar de una incidencia/);
 assert.doesNotMatch(f.last(),/real-sheet"/,'cerrada al entrar');
 f.api.incident();const t=f.last();
 assert.match(t,/role="dialog" aria-modal="true"/);assert.match(t,/K00-P02 · Supervisión lo verá en «Incidencias»/);
 for(const m of ['Ubicación inaccesible','Producto dañado','Código ilegible','Artículos mezclados','No encuentro el artículo','Otro motivo'])assert.match(t,new RegExp(m));
 assert.match(t,/<option value="">Toda la ubicación<\/option><option value="ART-0331">/);
 assert.match(t,/aria-disabled="true"[^>]*>.*Enviar aviso/,'sin motivo no se puede enviar');
 f.api.incidentClose();assert.doesNotMatch(f.last(),/real-sheet"/);
});

test('2 · enviar: categoría del servidor, descripción legible, a nombre de quien avisa; aparece en «Mis avisos»',async()=>{
 const f=fixture();await atLocation(f);
 f.api.incident();f.api.incidentMotive('damaged');f.api.incidentProduct('ART-0331');f.api.incidentNote('  Dos cajas   rotas ');
 assert.equal(await f.api.incidentSend(),true);await tick();
 assert.deepEqual(JSON.parse(JSON.stringify(f.posts())),[{campaign_id:'camp-1',location_code:'K00-P02',product_code:'ART-0331',category:'other',description:'Producto dañado · Dos cajas rotas',reported_by:'op-1'}]);
 assert.deepEqual(f.queue(),[],'la cola queda vacía');
 assert.match(f.last(),/Mis avisos en K00-P02/);assert.match(f.last(),/Producto dañado · Dos cajas rotas/);assert.match(f.last(),/real-state--pend">Abierta/);
 assert.match(f.last(),/1 aviso abierto/);
});

test('3 · validación: sin motivo no envía; «Otro motivo» exige nota; categorías del servidor',async()=>{
 const f=fixture();await atLocation(f);
 f.api.incident();assert.equal(await f.api.incidentSend(),false);assert.match(f.status(),/Elige qué pasa/);
 f.api.incidentMotive('other');assert.equal(await f.api.incidentSend(),false);assert.match(f.status(),/Escribe en la nota qué pasa/);
 f.api.incidentNote('Palé caído');assert.equal(await f.api.incidentSend(),true);
 const cats={blocked:'location',barcode:'barcode',mixed:'difference',missing:'missing'};
 for(const [m,c] of Object.entries(cats)){f.api.incident();f.api.incidentMotive(m);await f.api.incidentSend();assert.equal(f.posts().at(-1).category,c);assert.equal(f.posts().at(-1).product_code,null,'toda la ubicación');}
});

test('4 · sin conexión: queda en el móvil como «Pendiente de enviar» y se envía después',async()=>{
 const f=fixture({mode:'offline'});await atLocation(f);
 f.api.incident();f.api.incidentMotive('blocked');await f.api.incidentSend();await tick();
 assert.equal(f.queue().length,1);assert.match(f.last(),/Pendiente de enviar/);assert.match(f.last(),/1 aviso abierto/);
 f.setMode('ok');await f.api.sync();await tick();
 assert.equal(f.queue().length,0);assert.equal(f.server.length,1);
});

test('5 · respuesta perdida: el reintento comprueba antes y NO duplica el aviso',async()=>{
 const f=fixture({mode:'lost'});await atLocation(f);
 f.api.incident();f.api.incidentMotive('barcode');f.api.incidentNote('Etiqueta rota');await f.api.incidentSend();await tick();
 assert.equal(f.server.length,1,'el servidor lo guardó');assert.equal(f.queue().length,1,'el móvil no lo sabe: sigue en cola');
 f.setMode('ok');await f.api.sync();await tick();
 assert.equal(f.server.length,1,'no se duplica');assert.equal(f.queue().length,0);
 const check=f.calls.filter(c=>c.t==='incidents'&&c.method!=='POST'&&/&limit=1/.test(c.p)).at(-1);
 assert.match(decodeURIComponent(check.p),/reported_by=eq\.op-1&campaign_id=eq\.camp-1&location_code=eq\.K00-P02&category=eq\.barcode&description=eq\.Código ilegible · Etiqueta rota&product_code=is\.null&created_at=gte\./);
});

test('6 · rechazo permanente: se quita de la cola y se avisa; los recuentos no se bloquean',async()=>{
 const f=fixture({mode:'invalid'});await atLocation(f);
 f.api.incident();f.api.incidentMotive('mixed');await f.api.incidentSend();await tick();
 assert.equal(f.queue().length,0);assert.match(f.status(),/Un aviso no lo aceptó el servidor \(Dato no válido\)/);
});

test('7 · desde el recuento: el aviso lleva el artículo; relevo bloqueado con avisos pendientes; respuesta de Supervisión',async()=>{
 const f=fixture({mode:'offline',pair:true,server:[{id:'old',campaign_id:'camp-1',location_code:'K00-P02',product_code:'ART-1503',category:'barcode',description:'Código ilegible',status:'resolved',resolution:'Etiqueta repuesta',created_at:'2026-12-01T08:00:00Z',reported_by:'op-1'}]});
 await atLocation(f);
 assert.match(f.last(),/Supervisión: «Etiqueta repuesta»/);assert.match(f.last(),/real-state--ok">Resuelta/);
 f.api.choose(0);assert.match(f.last(),/Avisar de una incidencia con este artículo/);
 f.api.incident();assert.match(f.last(),/<option value="ART-0331" selected>/,'artículo del recuento preseleccionado');
 f.api.incidentMotive('damaged');await f.api.incidentSend();
 assert.equal(f.queue()[0].body.product_code,'ART-0331');
 assert.equal(await f.api.handover(),false,'sin conexión no hay relevo');assert.match(f.status(),/Relevo no hecho/);assert.equal(f.queue().length,1,'el aviso sigue en el móvil');
 const srcHas=/if\(readInc\(uid\)\.length\)throw Error\('Quedan avisos de incidencia sin enviar/.test(src);assert.ok(srcHas,'con avisos pendientes tampoco hay relevo');
});

test('8 · Avance y diferencias marca las ubicaciones con incidencia abierta (solo lectura)',()=>{
 const wm=fs.readFileSync(path.join(__dirname,'../warehouse-management.js'),'utf8');
 assert.match(wm,/api\('incidents','select=location_code&'\+q\+'&status=neq\.resolved&limit=1000'\)/);
 assert.match(wm,/pBadge\('small','Incidencia abierta'\)/);
});
