'use strict';
// INVENTA 0.32.4 · informe de campaña, buscar/escanear ubicación y errores claros (datos ficticios, sin red).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const wm=fs.readFileSync(path.join(root,'warehouse-management.js'),'utf8');
const rc=fs.readFileSync(path.join(root,'real-counts.js'),'utf8');
const FUTURE=()=>Math.floor(Date.now()/1000)+3600;

function mgmt(opts={}){
 const calls=[],downloads=[],values={managerEmail:'persona@example.invalid',managerPassword:'x',...(opts.values||{})},msg={};
 const store=new Map(Object.entries(opts.storage||{}));
 const fetch=opts.fetch||(async(url,o={})=>{
  calls.push({url,headers:o.headers||{}});
  const reply=(status,data)=>({ok:status<400,status,text:async()=>JSON.stringify(data)});
  const p=url.replace(/^https:\/\/[^/]+/,'');
  if(/^\/rest\/v1\/profiles\?user_id=eq\./.test(p))return reply(200,[{user_id:'u-1',role:opts.role||'supervisor',enabled:true,display_name:'Supervisión ficticia'}]);
  const t=p.split('?')[0].replace('/rest/v1/','');
  if(opts.tables&&t in opts.tables){const off=Number((/offset=(\d+)/.exec(p)||[])[1]||0);return reply(200,opts.tables[t].slice(off,off+1000));}
  return reply(200,[]);
 });
 const doc={getElementById:id=>{if(id==='managerError'){msg[id]=msg[id]||{textContent:''};return msg[id];}return {value:values[id]??'',textContent:''};},
  createElement:()=>({click(){downloads.push(this.download);},remove(){}}),body:{appendChild(){}}};
 const listeners={};const win={location:{href:'https://josegude-ux.github.io/INVENTA-/'},history:{replaceState(){}},addEventListener:(k,f)=>{listeners[k]=f;}};
 const blobs=[];
 const factory=new Function('window','document','fetch','localStorage','crypto','place','go','managerUser','consultUser','screen','confirm','homeIcon','URL','Blob','setTimeout',wm+';\nreturn window.INVENTA_MGMT;');
 const api=factory(win,doc,fetch,{getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},{randomUUID:()=>'id'},()=>{},()=>{},'','','home',()=>true,()=>'',
  {createObjectURL:b=>{blobs.push(b);return 'blob:x';},revokeObjectURL(){}},function(parts){this.text=parts.join('');},()=>{});
 const boot=async()=>{listeners.DOMContentLoaded();for(let i=0;i<5;i++)await new Promise(r=>setImmediate(r));};
 return {api,calls,downloads,blobs,boot,msg:id=>(msg[id]||{}).textContent||''};
}
const err=(m,extra={})=>Object.assign(Error(m),extra);

// ── 3 · Errores claros ──
test('errores técnicos en castellano y con qué hacer',()=>{
 const {api}=mgmt();
 const c=(m,x)=>api.clearError(err(m,x));
 assert.equal(c('JWT expired',{status:401,code:'PGRST303'}).kind,'session_expired');
 assert.match(c('JWT expired',{status:401}).message,/sesión ha caducado.*Vuelve a entrar/);
 assert.match(c('Invalid Refresh Token: Refresh Token Not Found',{status:400}).message,/sesión ha caducado/);
 assert.match(c('permission denied for table counts',{status:403,code:'42501'}).message,/No tienes permiso/);
 assert.match(c('new row violates row-level security policy for table "incidents"',{status:403}).message,/No tienes permiso/);
 assert.match(c('duplicate key value violates unique constraint',{status:409,code:'23505'}).message,/Ya existe un registro igual/);
 assert.match(c('insert or update violates foreign key constraint',{status:409,code:'23503'}).message,/no existe/);
 assert.match(c('Could not find the function inventa.x in the schema cache',{status:404,code:'PGRST202'}).message,/falta una actualización/);
 assert.match(c('Bad gateway',{status:502}).message,/servidor no responde/);
 assert.match(c('Too many',{status:429}).message,/Demasiadas peticiones/);
 const raw=c('JWT expired',{status:401});assert.equal(raw.raw,'JWT expired','se conserva el texto original');
});

test('los mensajes del servidor ya en castellano no se tocan',()=>{
 const {api}=mgmt();
 assert.equal(api.clearError(err('Solo Supervisor o Administrador',{status:403,code:'42501'})).message,'Solo Supervisor o Administrador');
 assert.equal(api.clearError(err('No tienes asignada esa ubicación',{status:400,code:'P0001'})).message,'No tienes asignada esa ubicación');
 assert.equal(api.clearError(err('Invalid login credentials',{status:400})).message,'Invalid login credentials','el acceso conserva su mensaje propio');
});

test('sin red: mensaje claro en vez de «Failed to fetch»',async()=>{
 const {api,msg}=mgmt({fetch:async()=>{throw new TypeError('Failed to fetch');}});
 await api.signIn();
 assert.match(msg('managerError'),/Sin conexión con el servidor/);
 assert.doesNotMatch(msg('managerError'),/Failed to fetch/);
});

test('credenciales incorrectas siguen guiando a «He olvidado mi contraseña»',async()=>{
 const f=async()=>({ok:false,status:400,text:async()=>JSON.stringify({error:'invalid_grant',error_description:'Invalid login credentials'})});
 const {api,msg}=mgmt({fetch:f});
 await api.signIn();
 assert.match(msg('managerError'),/Correo o contraseña incorrectos/);
});

// ── 1 · Informe de campaña ──
const NAMES=[{user_id:'op-1',display_name:'Operario Uno'},{user_id:'op-2',display_name:'Operario Dos'},{user_id:'op-3',display_name:'Operario Tres'}];
const DATA={
 stock:[{location_code:'K00-P10',product_code:'ART-1',lot:'',quantity:10,products:{description:'Ficticio uno'}},
        {location_code:'K00-P02',product_code:'ART-2',lot:'L1',quantity:5.5,products:{description:'Ficticio dos'}},
        {location_code:'K00-P02',product_code:'ART-3',lot:'',quantity:3,products:{description:'Sin contar'}}],
 counts:[{id:'c1',location_code:'K00-P10',product_code:'ART-1',lot:'',quantity:9,cycle:1,actor_id:'op-1',partner_id:'op-2',created_at:'2026-11-30T08:00:00Z'},
         {id:'c2',location_code:'K00-P10',product_code:'ART-1',lot:'',quantity:10,cycle:1,actor_id:'op-1',partner_id:'op-2',previous_id:'c1',created_at:'2026-11-30T08:05:00Z'},
         {id:'c3',location_code:'K00-P10',product_code:'ART-1',lot:'',quantity:11,cycle:2,actor_id:'op-3',created_at:'2026-11-30T09:00:00Z'},
         {id:'c4',location_code:'K00-P02',product_code:'ART-2',lot:'L1',quantity:4,cycle:1,actor_id:'op-1',created_at:'2026-11-30T08:10:00Z'},
         {id:'c5',location_code:'K00-P02',product_code:'ART-9',lot:'',quantity:2,cycle:1,actor_id:'op-1',created_at:'2026-11-30T08:11:00Z',products:{description:'No esperado'}}],
 incidents:[{location_code:'K00-P02',product_code:'ART-2',status:'open'},{location_code:'K00-P02',product_code:'ART-2',status:'resolved'}],
 profiles:NAMES};

test('informe: una línea por ubicación y artículo (sin lotes), en orden natural',()=>{
 const {api}=mgmt();const rows=api.campaignReportRows(DATA);
 assert.equal(rows[0][0],'Ubicación');assert.equal(rows[0].length,14);
 assert.ok(!rows[0].some(h=>/lote/i.test(h)),'0.35.1: sin columna «Lote»');
 assert.deepEqual(rows.slice(1).map(r=>r[0]+'|'+r[1]),['K00-P02|ART-2','K00-P02|ART-3','K00-P02|ART-9','K00-P10|ART-1'],'P02 antes que P10');
});

test('informe: recuento vigente (corrección), diferencias, segundo recuento, pareja e incidencias',()=>{
 const {api}=mgmt();const r=Object.fromEntries(api.campaignReportRows(DATA).slice(1).map(x=>[x[0]+'|'+x[1],x]));
 const a=r['K00-P10|ART-1'];
 assert.equal(a[4],'10','vale la corrección, no el original');assert.equal(a[5],'0');assert.equal(a[6],'Coincide');
 assert.equal(a[7],'Operario Uno');assert.equal(a[8],'Operario Dos');
 assert.equal(a[10],'11');assert.equal(a[11],'1');assert.equal(a[12],'Operario Tres');
 const b=r['K00-P02|ART-2'];
 assert.equal(b[3],'5,5','decimales con coma para Excel');assert.equal(b[5],'-1,5');assert.equal(b[6],'Diferencia');assert.equal(b[13],1,'solo incidencias abiertas');
 assert.equal(r['K00-P02|ART-3'][6],'Sin contar');
 const n=r['K00-P02|ART-9'];assert.equal(n[3],'');assert.equal(n[2],'No esperado');assert.equal(n[5],'2','artículo no esperado: diferencia frente a 0');
});

test('informe: el CSV neutraliza fórmulas y comillas',()=>{
 const {api}=mgmt();const csv=api.csvSafe([['=HYPERLINK("x")','normal','-5','@SUM']]);
 assert.ok(csv.startsWith('﻿'));
 assert.equal(csv.slice(1),`"'=HYPERLINK(""x"")";"normal";"-5";"'@SUM"`);
});

test('informe: descarga para Supervisión, paginada y con el esquema inventa',async()=>{
 const many=Array.from({length:1500},(_,i)=>({location_code:'Z'+String(i).padStart(4,'0'),product_code:'ART-1',lot:'',quantity:1,products:{description:'x'}}));
 const h=mgmt({storage:{'visura-inventa-auth-v2':JSON.stringify({access_token:'t',refresh_token:'r',expires_at:FUTURE(),user:{id:'u-1'}})},
  tables:{campaigns:[{name:'Anual ficticia 2026'}],stock_snapshot:many,counts:[],incidents:[],profiles:NAMES}});
 await h.boot();
 await h.api.exportCampaignReport('00000000-0000-4000-8000-00000000ca01');
 assert.equal(h.downloads.length,1);assert.match(h.downloads[0],/^INVENTA_informe_Anual_ficticia_2026_\d{4}-\d{2}-\d{2}\.csv$/);
 const stockCalls=h.calls.filter(c=>c.url.includes('/rest/v1/stock_snapshot'));
 assert.equal(stockCalls.length,2,'1500 filas → 2 páginas');assert.match(stockCalls[1].url,/offset=1000/);
 assert.equal(stockCalls[0].headers['Accept-Profile'],'inventa');
 assert.equal(h.blobs[0].text.split('\r\n').length,1501,'cabecera + 1500 líneas');
});

test('informe: una cuenta Operario no puede generarlo',async()=>{
 const h=mgmt({role:'operator',storage:{'visura-inventa-auth-v2':JSON.stringify({access_token:'t',refresh_token:'r',expires_at:FUTURE(),user:{id:'u-1'}})}});
 await h.boot();
 await h.api.exportCampaignReport('camp');
 assert.equal(h.downloads.length,0);
 assert.ok(!h.calls.some(c=>c.url.includes('stock_snapshot')),'el operario no pide el teórico');
});

// ── 2 · Buscar o escanear ubicación ──
function counts(){
 const pages=[],last=()=>pages.at(-1)||'';
 const memory=new Map(),els=new Map([['realSyncStatus',{textContent:'',dataset:{}}],['realDiagStatus',{textContent:''}],['realAssignment',{value:''}],['realFindLoc',{value:''}]]);
 const ASSIGN=['K00-P02','K00-P10','K01-P01'].map(c=>({id:'as-'+c,campaign_id:'camp',location_code:c,campaigns:{name:'Anual ficticia',status:'active'}}));
 const m={profile:{display_name:'Operario Uno'},getUserId:()=>'op-1',isAuthenticated:()=>true,refreshProfile:async()=>{},logout:async()=>{},
  realApi:async(t,p,method)=>{if(t==='assignments')return ASSIGN;if(t==='rpc/location_articles')return {cycle:1,articles:[{product_code:'ART-1',description:'Ficticio',unit:'UD'}]};if(method==='POST'){throw Object.assign(Error('La sesión ha caducado. Vuelve a entrar con tu correo y contraseña.'),{kind:'session_expired',status:401});}return [];}};
 const w={INVENTA_MGMT:m,navigator:{},addEventListener(){}};
 vm.runInNewContext(rc,{window:w,document:{getElementById:id=>els.get(id)||({value:{realProduct:'ART-1',realQty:'3'}[id]||''})},localStorage:{getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v)},
  crypto:{randomUUID:()=>'mut'},place:h=>pages.push(h),go(){},homeIcon:n=>'<svg data-icon="'+n+'"></svg>'});

 return {api:w.INVENTA_REAL,els,memory,find:v=>{els.get('realFindLoc').value=v;},sel:()=>w.INVENTA_REAL.view()==='location'?(/vis-icon-map-pin"\/><\/svg> ([A-Z0-9-]+)<\/h2>/.exec(last())||[])[1]:'',status:()=>els.get('realSyncStatus').textContent};
}

test('escáner (código + Intro): selecciona la ubicación asignada y deja el campo listo',async()=>{
 const f=counts();await f.api.open();
 f.find('k00 p10');assert.equal(f.api.findLocation(true),true);
 assert.equal(f.sel(),'K00-P10','abre la ficha de la ubicación');
 assert.match(f.status(),/Ubicación K00-P10 abierta/);
});

test('mientras se escribe solo elige si hay una única coincidencia',async()=>{
 const f=counts();await f.api.open();
 f.find('K0');assert.equal(f.api.findLocation(false),false);assert.equal(f.sel(),'');
 f.find('K01');assert.equal(f.api.findLocation(false),true);assert.equal(f.sel(),'','no abre mientras se escribe');
 assert.match(f.status(),/Pulsa Intro para abrir K01-P01/);
});

test('ubicación no asignada: lo dice y no selecciona nada',async()=>{
 const f=counts();await f.api.open();
 f.find('K09-P99');assert.equal(f.api.findLocation(true),false);
 assert.equal(f.sel(),'');assert.match(f.status(),/K09-P99 no está asignada a esta cuenta/);
 assert.equal(f.api.findLocation.length,1);
});

test('sesión caducada al enviar: aviso claro y el apunte sigue en el móvil',async()=>{
 const f=counts();await f.api.open();
 f.find('K00-P02');f.api.findLocation(true);await new Promise(r=>setImmediate(r));
 f.api.choose(0);f.api.addLoose();await f.api.save();
 assert.equal(JSON.parse(f.memory.get('inventa-count-outbox-v1:op-1')).length,1);
 assert.match(f.status(),/sesión ha caducado.*1 apunte sigue guardado en este móvil/);
});

test('0.32.6 · informe: sin teórico de campaña usa la importación BC vigente',async()=>{
 const h=mgmt({storage:{'visura-inventa-auth-v2':JSON.stringify({access_token:'t',refresh_token:'r',expires_at:FUTURE(),user:{id:'u-1'}})},
  tables:{campaigns:[{name:'Inventario ficticio'}],stock_snapshot:[],counts:[],incidents:[],profiles:NAMES,
   bc_import_current:[{import_id:'imp-1'}],
   bc_import_lines:[{location_code:'K00-P01',product_code:'ART-1',lot:'',quantity:12,description:'Cerveza ficticia'}]}});
 await h.boot();
 await h.api.exportCampaignReport('00000000-0000-4000-8000-00000000ca01');
 assert.ok(h.calls.some(c=>/bc_import_lines\?.*import_id=eq\.imp-1/.test(c.url)),'lee las líneas de la importación vigente');
 const line=h.blobs[0].text.split('\r\n')[1];
 assert.equal(line,'"K00-P01";"ART-1";"Cerveza ficticia";"12";"";"";"Sin contar";"";"";"";"";"";"";""','0.35.1: sin columna de lote');
});

// ── 0.35.1 · sin lotes ──
test('0.35.1 · informe: varias líneas de BC del mismo artículo y ubicación se suman y cuadran con un único recuento',()=>{
 const {api}=mgmt();
 const rows=api.campaignReportRows({stock:[{location_code:'A01-P01',product_code:'ART-1',lot:'L1',quantity:3,products:{description:'Ficticio'}},{location_code:'A01-P01',product_code:'ART-1',lot:'L2',quantity:7,products:{description:'Ficticio'}}],
  counts:[{id:'c1',location_code:'A01-P01',product_code:'ART-1',lot:'',quantity:10,cycle:1,actor_id:'op-1',created_at:'2026-11-30T08:00:00Z'}],incidents:[],profiles:NAMES});
 assert.equal(rows.length,2,'una sola línea');
 assert.deepEqual(rows[1].slice(0,7),['A01-P01','ART-1','Ficticio','10','10','0','Coincide']);
});

test('0.35.1 · Movimientos y Posiciones fijas sin lotes en el código de Gestión',()=>{
 const src=require('node:fs').readFileSync(require('node:path').join(__dirname,'../warehouse-management.js'),'utf8');
 assert.doesNotMatch(src,/moveLot|snapLot/,'sin campo «Lote» en Movimientos ni en Existencias');
 assert.doesNotMatch(src,/'Lote'|Lotes: /,'sin columna ni detalle de lotes');
 assert.match(src,/api\('movements','', 'POST',\{[^}]*lot:''/,'el movimiento se envía sin lote');
});
