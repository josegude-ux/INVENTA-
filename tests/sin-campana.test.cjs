'use strict';
// INVENTA 0.35.2 · Sin campaña activa: aviso en «Mis recuentos», pasos guiados en Resumen de Gestión
// y aviso con botón en Avance y Tramos. Supabase simulado, datos ficticios.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const rc=fs.readFileSync(path.join(root,'real-counts.js'),'utf8');
const wm=fs.readFileSync(path.join(root,'warehouse-management.js'),'utf8');
const tick=async()=>{for(let i=0;i<8;i++)await new Promise(r=>setImmediate(r));};

// ── Mis recuentos ──
function operator(opts={}){
 const memory=new Map(Object.entries(opts.storage||{})),html=[],calls=[];
 const els=new Map([['realSyncStatus',{textContent:'',dataset:{}}],['realDiagStatus',{textContent:''}]]);
 const mg={profile:{display_name:'Operario Uno'},getUserId:()=>'op-1',isAuthenticated:()=>true,refreshProfile:async()=>{},
  realApi:async(t,p)=>{calls.push(t);
   if(t==='campaigns')return opts.active?[{id:'camp-1',name:'Anual ficticia'}]:[];
   if(t==='assignments')return opts.assign||[];
   if(t==='counts')return [];return [];}};
 const w={INVENTA_MGMT:mg,navigator:{},addEventListener(){}};
 vm.runInNewContext(rc,{window:w,document:{getElementById:id=>els.get(id)||null},localStorage:{getItem:k=>memory.has(k)?memory.get(k):null,setItem:(k,v)=>memory.set(k,v)},
  crypto:{randomUUID:()=>'x'},place:h=>html.push(h),go(){},homeIcon:n=>'<svg data-icon="'+n+'"></svg>'});
 return {api:w.INVENTA_REAL,last:()=>html.at(-1)||'',calls};
}

test('1 · operario sin inventario abierto: aviso claro, botón Actualizar y sin buscador',async()=>{
 const f=operator();await f.api.open();const h=f.last();
 assert.match(h,/No hay ningún inventario abierto/);
 assert.match(h,/Cuando Supervisión abra el inventario y te asigne un tramo, aparecerá aquí\./);
 assert.match(h,/onclick="INVENTA_REAL\.reload\(\)"[^>]*>.*Actualizar/);
 assert.doesNotMatch(h,/Escanear ubicación|realFindLoc/,'sin buscador: no hay nada que buscar');
 assert.ok(f.calls.includes('campaigns'),'consulta la campaña activa (RLS: solo la activa)');
});

test('2 · inventario abierto pero sin ubicaciones para esta cuenta',async()=>{
 const f=operator({active:true});await f.api.open();
 assert.match(f.last(),/No tienes ubicaciones asignadas/);assert.match(f.last(),/Hay un inventario abierto \(«Anual ficticia»\)/);
});

test('3 · avisa de lo que queda en el móvil: pendientes y rechazados',async()=>{
 const body={campaign_id:'c',location_code:'K00-P01',product_code:'ART-1',lot:'',quantity:1,actor_id:'op-1',entries:[],client_mutation_id:'m1'};
 const f=operator({storage:{'inventa-count-outbox-v1:op-1':JSON.stringify([{body}]),'inventa-count-rejected-v1:op-1':JSON.stringify([{body,reason:'x'}])}});
 await f.api.open();
 assert.match(f.last(),/1 recuento sigue en este móvil sin enviar/);
 assert.match(f.last(),/1 recuento rechazado por el servidor/);
});

test('4 · con ubicaciones asignadas todo sigue como antes',async()=>{
 const f=operator({active:true,assign:[{id:'a1',campaign_id:'camp-1',location_code:'K00-P01',campaigns:{name:'Anual ficticia',status:'active'}}]});
 await f.api.open();
 assert.match(f.last(),/Selecciona el pasillo que vas a contar/);assert.doesNotMatch(f.last(),/No hay ningún inventario abierto/);
});

// ── Gestión ──
const FUTURE=()=>Math.floor(Date.now()/1000)+3600;
function gestion(opts={}){
 const html=[];
 const store=new Map([['visura-inventa-auth-v2',JSON.stringify({access_token:'t',refresh_token:'r',expires_at:FUTURE(),user:{id:'s-1'}})]]);
 const fetch=async(url,o={})=>{
  const p=decodeURIComponent(url.replace(/^https:\/\/[^/]+/,''));
  const reply=(st,d)=>({ok:st<400,status:st,text:async()=>JSON.stringify(d)});
  if(p.startsWith('/rest/v1/profiles?user_id=eq.'))return reply(200,[{user_id:'s-1',role:opts.role||'admin',enabled:true,display_name:'Gestión ficticia'}]);
  if(p.startsWith('/rest/v1/campaigns'))return reply(200,/status=eq\.active/.test(p)?(opts.campaigns||[]).filter(c=>c.status==='active'):(opts.campaigns||[]));
  if(p.startsWith('/rest/v1/segments'))return reply(200,opts.segments||[]);
  return reply(200,[]);
 };
 const listeners={};const win={location:{href:'https://example.invalid/INVENTA-/'},history:{replaceState(){}},addEventListener:(k,f)=>{listeners[k]=f;},INVENTA_DIFF:require('../progress-diff.js')};
 const factory=new Function('window','document','fetch','localStorage','crypto','place','go','managerUser','consultUser','screen','confirm','homeIcon','URL','Blob','setTimeout','prompt',wm+';\nreturn window.INVENTA_MGMT;');
 const api=factory(win,{getElementById:()=>({value:'',textContent:''})},fetch,{getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},{randomUUID:()=>'id'},
  h=>html.push(h),()=>{},'','','management',()=>true,n=>'<svg data-icon="'+n+'"></svg>',{},function(){},()=>{},()=>null);
 return {api,last:()=>html.at(-1)||'',boot:async()=>{listeners.DOMContentLoaded&&listeners.DOMContentLoaded();await tick();}};
}

test('5 · Resumen sin campañas: pasos 1·2·3; Administración empieza con «Preparar inventario» (0.36.0)',async()=>{
 const g=gestion();await g.boot();g.api.open('dashboard');await tick();const t=g.last();
 assert.match(t,/<h2>No hay campaña activa<\/h2>/);
 assert.match(t,/Los operarios no ven nada en «Mis recuentos» hasta completar estos pasos/);
 assert.match(t,/start-step--current"><span class="start-step-num" aria-hidden="true">1<\/span><span class="start-step-copy"><b>Crear la campaña<\/b>/);
 assert.match(t,/onclick="INVENTA_MGMT\.open\('prepare'\)">Preparar inventario/);
 assert.ok(t.indexOf('start-steps')<t.indexOf('Estado general'),'arriba del resumen');
});

test('6 · borrador creado: paso 1 hecho, paso 2 «Activarla» actual',async()=>{
 const g=gestion({campaigns:[{id:'c1',name:'Anual ficticia',status:'draft',kind:'annual',created_at:'2026-11-30T10:00:00Z'}]});await g.boot();g.api.open('dashboard');await tick();const t=g.last();
 assert.match(t,/start-step--done"><span class="start-step-num" aria-hidden="true">✓<\/span><span class="start-step-copy"><b>Crear la campaña · hecho<\/b><small>Borrador listo: «Anual ficticia»\.<\/small>/);
 assert.match(t,/start-step--current"><span class="start-step-num" aria-hidden="true">2<\/span><span class="start-step-copy"><b>Activarla<\/b>/);
});

test('7 · activa sin tramos: aviso y «Ir a Tramos»; activa con tramos: sin pasos',async()=>{
 const act=[{id:'c1',name:'Anual ficticia',status:'active',kind:'annual',created_at:'2026-11-30T10:00:00Z'}];
 let g=gestion({campaigns:act});await g.boot();g.api.open('dashboard');await tick();
 assert.match(g.last(),/La campaña activa aún no tiene tramos/);assert.match(g.last(),/onclick="INVENTA_MGMT\.open\('assignments'\)">Ir a Tramos/);
 g=gestion({campaigns:act,segments:[{id:'s1'}]});await g.boot();g.api.open('dashboard');await tick();
 assert.doesNotMatch(g.last(),/start-steps/);
});

test('8 · Supervisión ve que crear y activar lo hace Administración, sin botón',async()=>{
 const g=gestion({role:'supervisor'});await g.boot();g.api.open('dashboard');await tick();const t=g.last();
 assert.match(t,/Lo hace Administración\./);
 assert.doesNotMatch(t,/start-step-go/,'sin botón a una acción que no puede hacer');
});

test('9 · Avance y Tramos sin campaña: aviso con botón «Ir a Campañas»',async()=>{
 let g=gestion();await g.boot();g.api.open('progress');await tick();
 assert.match(g.last(),/No hay ninguna campaña activa/);assert.match(g.last(),/INVENTA_MGMT\.open\('campaigns'\)/);
 g=gestion();await g.boot();g.api.open('assignments');await tick();
 assert.match(g.last(),/No hay campañas abiertas\. Crea una campaña antes de asignar tramos\./);assert.match(g.last(),/INVENTA_MGMT\.open\('campaigns'\)/);
});
