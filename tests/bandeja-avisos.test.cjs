'use strict';
// INVENTA 0.38.0 · Bandeja de avisos (Gestión, Supervisión). Supabase simulado. Datos ficticios.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const D=require('../progress-diff.js');
const wm=fs.readFileSync(path.join(root,'warehouse-management.js'),'utf8');
const rc=fs.readFileSync(path.join(root,'real-counts.js'),'utf8');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');

const INC=()=>[
 {id:'i1',campaign_id:'camp-1',location_code:'A03-P02',product_code:'ART-1042',category:'difference',description:'Artículos mezclados · cajas abiertas detrás',status:'open',reported_by:'u2',created_at:'2026-12-01T08:02:00Z'},
 {id:'i2',campaign_id:'camp-1',location_code:'B01-P04',product_code:null,category:'barcode',description:'Código ilegible',status:'open',reported_by:'u1',created_at:'2026-12-01T07:47:00Z'},
 {id:'i3',campaign_id:'camp-1',location_code:'A05-P01',product_code:'ART-2210',category:'other',description:'Otro motivo · palé mal apilado',status:'open',reported_by:'u1',created_at:'2026-12-01T07:30:00Z'},
 {id:'i4',campaign_id:'camp-1',location_code:'B02-P01',product_code:null,category:'barcode',description:'Código ilegible',status:'review',reported_by:'u2',created_at:'2026-12-01T07:05:00Z'},
 {id:'i5',campaign_id:'camp-1',location_code:'A01-P01',product_code:null,category:'location',description:'Ubicación inaccesible',status:'resolved',resolution:'Pasillo despejado',resolved_by:'s-1',resolved_at:'2026-12-01T08:20:00Z',reported_by:'u1',created_at:'2026-12-01T06:00:00Z'}];
const PROFILES=[{user_id:'u1',display_name:'Operario Uno',enabled:true},{user_id:'u2',display_name:'Operario Dos',enabled:true},{user_id:'u9',display_name:'Operario Baja',enabled:false},{user_id:'s-1',display_name:'Supervisión ficticia',enabled:true}];

const FUTURE=()=>Math.floor(Date.now()/1000)+3600;
const tick=async()=>{for(let i=0;i<8;i++)await new Promise(r=>setImmediate(r));};
function mgmt(opts={}){
 const calls=[],out=[];let confirmAnswer=true;const inc=INC();
 const store=new Map([['visura-inventa-auth-v2',JSON.stringify({access_token:'t',refresh_token:'r',expires_at:FUTURE(),user:{id:'s-1'}})]]);
 const fetch=async(url,o={})=>{
  const p=decodeURIComponent(url.replace(/^https:\/\/[^/]+/,'')),method=o.method||'GET',body=o.body?JSON.parse(o.body):null;calls.push({p,method,body});
  const reply=(status,d)=>({ok:status<400,status,text:async()=>JSON.stringify(d)});
  if(p.startsWith('/rest/v1/profiles?user_id=eq.'))return reply(200,[{user_id:'s-1',role:opts.role||'supervisor',enabled:true,display_name:'Supervisión ficticia'}]);
  if(p.startsWith('/rest/v1/campaigns'))return reply(200,opts.noCampaign?[{id:'camp-0',name:'Cerrada ficticia',status:'closed'}]:[{id:'camp-1',name:'Prueba diciembre',status:'active'}]);
  if(p.startsWith('/rest/v1/incidents')&&method==='PATCH'){
   if(opts.rejectPatch)return reply(403,{code:'42501',message:'permission denied for table incidents'});
   const id=p.match(/id=eq\.([^&]+)/)[1];const x=inc.find(i=>i.id===id);Object.assign(x,body);return reply(200,[x]);}
  if(p.startsWith('/rest/v1/incidents'))return reply(200,inc);
  if(p.startsWith('/rest/v1/locations'))return reply(200,[{code:'A01-P01'},{code:'A03-P02'}]);
  if(p.startsWith('/rest/v1/profiles'))return reply(200,PROFILES);
  if(p.startsWith('/rest/v1/rpc/preview_segment'))return reply(200,{fingerprint:'fp-'+body.p_from,total:1});
  if(p.startsWith('/rest/v1/rpc/assign_segment'))return reply(200,{segment_id:'seg-'+body.p_from});
  return reply(200,[]);
 };
 const doc={getElementById:()=>({value:'',textContent:''}),createElement:()=>({click(){},remove(){}}),body:{appendChild(){}}};
 const listeners={};const win={open:()=>null,INVENTA_DIFF:D,location:{href:'https://example.invalid/INVENTA-/'},history:{replaceState(){}},addEventListener:(k,f)=>{listeners[k]=f;}};
 const factory=new Function('window','document','fetch','localStorage','crypto','place','go','managerUser','consultUser','screen','confirm','homeIcon','URL','Blob','setTimeout','prompt',wm+';\nreturn window.INVENTA_MGMT;');
 const api=factory(win,doc,fetch,{getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},{randomUUID:()=>'mut-'+calls.length},
  h=>out.push(h),()=>{},'','','management',()=>confirmAnswer,n=>'<svg data-icon="'+n+'"></svg>',{createObjectURL:()=>'blob:x',revokeObjectURL(){}},function(){},()=>{},()=>null);
 return {api,calls,inc,last:()=>out.at(-1)||'',confirm:v=>confirmAnswer=v,boot:async()=>{listeners.DOMContentLoaded&&listeners.DOMContentLoaded();await tick();},
  patches:()=>calls.filter(c=>c.method==='PATCH'&&c.p.startsWith('/rest/v1/incidents')),rpc:n=>calls.filter(c=>c.p.startsWith('/rest/v1/rpc/'+n))};
}
async function openTab(h){await h.boot();h.api.open('incidents');await tick();}

test('1 · incBoard: contadores por estado, filtros por motivo y pasillo, más recientes primero',()=>{
 const h=mgmt();const B=h.api.incBoard;
 const b=B(INC(),{status:'open',category:'',aisle:''});
 assert.deepEqual(b.counts,{open:3,review:1,resolved:1});
 assert.deepEqual(b.rows.map(x=>x.id),['i1','i2','i3']);
 assert.deepEqual(b.aisles,['A','B']);assert.deepEqual(b.categories,['barcode','difference','location','other']);
 assert.deepEqual(B(INC(),{status:'open',category:'',aisle:'A'}).rows.map(x=>x.id),['i1','i3']);
 assert.deepEqual(B(INC(),{status:'open',category:'barcode',aisle:''}).rows.map(x=>x.id),['i2']);
 assert.deepEqual(B(INC(),{status:'resolved',category:'',aisle:''}).rows.map(x=>x.id),['i5']);
 assert.deepEqual(B(null,{status:'open'}).counts,{open:0,review:0,resolved:0});
});

test('2 · pestaña «Avisos»: lee solo la campaña activa, muestra contadores, nombres y no escribe nada',async()=>{
 const h=mgmt();await openTab(h);const t=h.last();
 assert.match(t,/id="management-tab-incidents"[^>]*><span>Avisos<\/span>/);
 assert.match(t,/Bandeja de avisos/);assert.match(t,/Campaña «Prueba diciembre»/);
 assert.match(t,/Abiertos · 3/);assert.match(t,/En revisión · 1/);assert.match(t,/Resueltos · 1/);
 assert.match(t,/A03-P02 · ART-1042/);assert.match(t,/— Operario Dos/);
 assert.doesNotMatch(t,/B02-P01/,'los «en revisión» no salen en Abiertos');
 assert.ok(h.calls.some(c=>c.method==='GET'&&/\/rest\/v1\/incidents\?select=\*&campaign_id=eq\.camp-1&/.test(c.p)),'filtra por la campaña activa');
 assert.ok(!h.calls.some(c=>c.method!=='GET'&&!/token/.test(c.p)),'solo lecturas');
 assert.match(t,/Registrar un aviso a mano/);
});

test('3 · sin campaña activa: avisos recientes de todas las campañas y sin opción de 2º recuento',async()=>{
 const h=mgmt({noCampaign:true});await openTab(h);
 assert.match(h.last(),/Sin campaña activa · avisos recientes de todas las campañas/);
 assert.ok(h.calls.some(c=>/\/rest\/v1\/incidents\?select=\*&order=created_at\.desc&limit=500/.test(c.p)));
 h.api.incOpen('i1');await tick();assert.match(h.last(),/role="dialog"/);assert.doesNotMatch(h.last(),/2º recuento/);
});

test('4 · filtros y estados desde la interfaz',async()=>{
 const h=mgmt();await openTab(h);
 h.api.incFilter('aisle','B');await tick();assert.match(h.last(),/incOpen\('i2'\)/);assert.doesNotMatch(h.last(),/incOpen\('i1'\)/);
 h.api.incFilter('aisle','');h.api.incFilter('category','other');await tick();assert.match(h.last(),/incOpen\('i3'\)/);assert.doesNotMatch(h.last(),/incOpen\('i2'\)/);
 h.api.incFilter('category','');h.api.incStatus('resolved');await tick();
 assert.match(h.last(),/A01-P01/);assert.match(h.last(),/Nota: «Pasillo despejado»/);
 assert.equal(h.api.incStatus('raro'),false);assert.equal(h.api.incFilter('otro','x'),false);
});

test('5 · hoja «Resolver»: exige nota, guarda estado, nota, quién y cuándo; el aviso pasa a Resueltos',async()=>{
 const h=mgmt();await openTab(h);
 h.api.incOpen('i2');await tick();let t=h.last();
 assert.match(t,/role="dialog" aria-modal="true" aria-labelledby="incSheetTitle"/);assert.match(t,/<h2 id="incSheetTitle">B01-P04<\/h2>/);
 assert.match(t,/Nota para el operario/);assert.match(t,/>En revisión<\/button>/);assert.match(t,/Enviar la ubicación a 2º recuento/);
 h.api.incNote('  ');await h.api.incResolve();await tick();
 assert.equal(h.patches().length,0);assert.match(h.last(),/al menos 3 caracteres/);assert.match(h.last(),/incSheetTitle/,'la hoja sigue abierta');
 h.api.incNote('Etiqueta   repuesta, ya puedes contarla.');await h.api.incResolve();await tick();
 const pa=h.patches().at(-1);assert.match(pa.p,/incidents\?id=eq\.i2$/);
 assert.equal(pa.body.status,'resolved');assert.equal(pa.body.resolution,'Etiqueta repuesta, ya puedes contarla.');assert.equal(pa.body.resolved_by,'s-1');assert.ok(pa.body.resolved_at);
 t=h.last();assert.doesNotMatch(t,/incSheetTitle/,'se cierra la hoja');assert.match(t,/resuelto\. El operario verá la nota en «Mis avisos»/);
 assert.match(t,/Abiertos · 2/);assert.match(t,/Resueltos · 2/);
});

test('6 · «En revisión» con nota opcional y asignado a quien lo revisa',async()=>{
 const h=mgmt();await openTab(h);
 h.api.incOpen('i3');await tick();await h.api.incReview();await tick();
 const pa=h.patches().at(-1);assert.deepEqual(pa.body,{status:'review',assigned_to:'s-1'});
 assert.match(h.last(),/En revisión · 2/);
 h.api.incStatus('review');await tick();h.api.incOpen('i4');await tick();
 assert.doesNotMatch(h.last(),/>En revisión<\/button>/,'ya está en revisión: solo «Resolver»');
});

test('7 · mandar a 2º recuento desde el aviso: exige persona, tramo de ciclo 2 de una ubicación y aviso en revisión',async()=>{
 const h=mgmt();await openTab(h);
 h.api.incOpen('i1');await tick();
 assert.doesNotMatch(h.last(),/Operario Baja/,'solo personas habilitadas');
 await h.api.incSecond();await tick();assert.match(h.last(),/elige la persona para el 2º recuento/);assert.equal(h.rpc('assign_segment').length,0);
 h.confirm(false);h.api.incOp('u1');await h.api.incSecond();assert.equal(h.rpc('assign_segment').length,0,'cancelar no manda nada');
 h.confirm(true);await h.api.incSecond();await tick();
 const pv=h.rpc('preview_segment').at(-1).body;assert.deepEqual([pv.p_campaign,pv.p_from,pv.p_to,pv.p_cycle],['camp-1','A03-P02','A03-P02',2]);
 const as=h.rpc('assign_segment').at(-1).body;assert.equal(as.p_operator,'u1');assert.equal(as.p_fingerprint,'fp-A03-P02');assert.equal(as.p_cycle,2);
 const pa=h.patches().at(-1);assert.equal(pa.body.status,'review');assert.equal(pa.body.resolution,'Ubicación enviada a 2º recuento.');
 assert.match(h.last(),/A03-P02 mandada a 2º recuento; el aviso queda en revisión/);
});

test('8 · si el servidor rechaza el cambio lo dice y no da el aviso por resuelto',async()=>{
 const h=mgmt({rejectPatch:true});await openTab(h);
 h.api.incOpen('i2');await tick();h.api.incNote('Revisado');await h.api.incResolve();await tick();
 assert.match(h.last(),/No se ha podido guardar:/);assert.match(h.last(),/Abiertos · 3/);assert.match(h.last(),/incSheetTitle/,'la hoja sigue abierta para reintentar');
});

test('9 · un operario no ve la pestaña de Gestión ni puede resolver',async()=>{
 const h=mgmt({role:'operator'});await h.boot();
 assert.equal(h.api.incResolve(),false);assert.equal(h.api.incReview(),false);assert.equal(h.api.incSecond(),false);
 assert.equal(h.patches().length,0);
});

test('10 · «Mis avisos» del operario: resueltos primero con la nota de Supervisión; versión y caché a 0.38.0',()=>{
 assert.match(rc,/var rank=\{resolved:0,review:1,open:2\}/);
 assert.match(rc,/return sent\.concat\(queued\);/);
 assert.match(rc,/status,resolution,created_at,resolved_at&reported_by/);
 assert.match(rc,/class="inc-reply">'\+esc\('Supervisión: «'/);
 assert.match(html,/const APP_VERSION='0\.38\.0'/);assert.match(html,/warehouse-management\.js\?v=0\.38\.0/);assert.match(html,/\.inc-item\{/);
 const sw=fs.readFileSync(path.join(root,'service-worker.js'),'utf8');assert.match(sw,/inventa-demo-v0380-01/);assert.doesNotMatch(sw,/v=0\.37\.0/);
 assert.equal(JSON.parse(fs.readFileSync(path.join(root,'version.json'),'utf8')).version,'0.38.0');
});
