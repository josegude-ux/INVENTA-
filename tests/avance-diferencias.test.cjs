'use strict';
// INVENTA 0.34.0 · Avance y diferencias (Supervisión). Cálculo puro + pestaña de Gestión con Supabase simulado.
// Datos ficticios.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const D=require('../progress-diff.js');
const wm=fs.readFileSync(path.join(root,'warehouse-management.js'),'utf8');

const BC=[
 {location_code:'E01-P02',product_code:'ART-0331',description:'Bebida ficticia roja',unit:'BOTELLA',quantity:120},
 {location_code:'E01-P02',product_code:'ART-1503',description:'Bebida ficticia promo',unit:'BOTELLA',quantity:48},
 {location_code:'E01-P02',product_code:'ART-2000',description:'Zumo ficticio',unit:'UD',quantity:36},
 {location_code:'A04-P02',product_code:'ART-0412',description:'Refresco ficticio',unit:'LATA',quantity:60},
 {location_code:'A04-P03',product_code:'ART-0500',description:'Agua ficticia',unit:'UD',quantity:3},
 {location_code:'A04-P03',product_code:'ART-0500',description:'Agua ficticia',unit:'UD',quantity:7}, // otra línea de BC del mismo artículo y ubicación: se suma (10)
 {location_code:'K00-P01',product_code:'ART-9',description:'Pendiente ficticio',unit:'UD',quantity:5}];
const C=(id,loc,p,q,actor,extra={})=>Object.assign({id,location_code:loc,product_code:p,quantity:q,actor_id:actor,cycle:1,previous_id:null,created_at:'2026-11-30T10:0'+id.slice(-1)+':00Z'},extra);
const COUNTS=[
 C('c1','E01-P02','ART-0331',96,'u1'),            // -24 → grande
 C('c2','E01-P02','ART-1503',47,'u1'),            // -1 (2 %) → pequeña
 C('c3','E01-P02','ART-2000',30,'u2'),            // primero 30…
 C('c4','E01-P02','ART-2000',36,'u2',{previous_id:'c3'}), // …corregido a 36 → cuadra
 C('c5','A04-P02','ART-0412',0,'u3'),             // no encontrado → grande
 C('c6','A04-P02','ART-0900',24,'u3'),            // no estaba en BC → grande
 C('c7','A04-P03','ART-0500',9,'u2'),             // -1 sobre 10 = 10 % exacto → pequeña
];
const PROFILES=[{user_id:'u1',display_name:'Operario Uno'},{user_id:'u2',display_name:'Operario Dos'},{user_id:'u3',display_name:'Operario Tres'}];
const ASSIGN=['E01-P02','A04-P02','A04-P03','K00-P01','K00-P02'].map(l=>({location_code:l}));
const data=()=>({bcLines:BC,counts:COUNTS,assignments:ASSIGN,secondLocations:[],profiles:PROFILES});

test('1 · umbral: grande con más de 5 unidades o más del 10 %; 10 % exacto es pequeña',()=>{
 assert.deepEqual({...D.classify(100,100)},{kind:'ok',diff:0,label:''});
 assert.equal(D.classify(100,95).kind,'small','5 unidades y 5 % → pequeña');
 assert.equal(D.classify(100,94).kind,'big','6 unidades → grande');
 assert.equal(D.classify(10,9).kind,'small','10 % exacto → pequeña');
 assert.equal(D.classify(3,2).kind,'big','33 % → grande aunque sea 1 unidad');
 assert.equal(D.classify(1000,1050).kind,'big','+50 → grande aunque sea 5 %');
 assert.deepEqual({...D.classify(60,0)},{kind:'big',diff:-60,label:'No encontrado'});
 assert.deepEqual({...D.classify(null,24)},{kind:'big',diff:24,label:'No estaba en BC'});
 assert.equal(D.classify(null,0).kind,'ok','0 de algo que no estaba en BC cuadra');
 assert.equal(D.classify(0,2).kind,'big','BC 0 y aparece algo → grande');
 assert.equal(D.classify(48,'47,5'.replace(',','.')).kind,'small');
});

test('2 · diferencias: recuento vigente (corrección y ciclo 2), líneas de BC sumadas y orden por gravedad',()=>{
 const r=D.compute(data());
 const key=x=>x.location_code+'/'+x.product_code+'='+x.kind+':'+x.diff;
 assert.deepEqual(r.diffs.map(key),['A04-P02/ART-0412=big:-60','A04-P02/ART-0900=big:24','E01-P02/ART-0331=big:-24','A04-P03/ART-0500=small:-1','E01-P02/ART-1503=small:-1']);
 const e=r.locations.find(l=>l.code==='E01-P02');
 assert.equal(e.lines.find(l=>l.product_code==='ART-2000').kind,'ok','la corrección sustituye al original');
 assert.equal(e.lines.find(l=>l.product_code==='ART-0331').actor,'Operario Uno');
 assert.equal(r.locations.find(l=>l.code==='A04-P03').lines[0].bc,10,'varias líneas de BC del mismo artículo y ubicación se suman (sin lotes)');
 // ciclo 2 manda sobre el 1
 const r2=D.compute({...data(),counts:COUNTS.concat([C('c8','E01-P02','ART-0331',120,'u2',{cycle:2,created_at:'2026-11-30T09:00:00Z'})])});
 assert.equal(r2.locations.find(l=>l.code==='E01-P02').lines.find(l=>l.product_code==='ART-0331').kind,'ok');
 assert.equal(r2.locations.find(l=>l.code==='E01-P02').lines.find(l=>l.product_code==='ART-0331').cycle,2);
});

test('3 · avance por ubicación y pasillo con el mismo criterio que el operario',()=>{
 const r=D.compute(data());
 const st=c=>r.locations.find(l=>l.code===c).state;
 assert.equal(st('E01-P02'),'ok');assert.equal(st('A04-P02'),'ok');assert.equal(st('K00-P01'),'pend');assert.equal(st('K00-P02'),'pend','asignada sin BC ni recuento');
 assert.deepEqual({...r.totals},{locations:5,counted:3,part:0,pend:2,ok:1,small:2,big:3,inSecond:0,percent:60});
 assert.deepEqual(r.aisles.map(a=>a.key+':'+a.counted+'/'+a.total+' b'+a.big+' s'+a.small+' o'+a.ok),['A:2/2 b1 s1 o0','E:1/1 b1 s0 o0','K:0/2 b0 s0 o0']);
 const part=D.compute({...data(),counts:[C('c1','E01-P02','ART-0331',96,'u1')]});
 assert.equal(part.locations.find(l=>l.code==='E01-P02').state,'part');
 assert.equal(part.locations.find(l=>l.code==='E01-P02').lines.find(l=>l.product_code==='ART-1503').kind,'pend');
});

test('4 · por persona y ubicaciones ya en 2º recuento',()=>{
 const r=D.compute({...data(),secondLocations:['E01-P02']});
 assert.deepEqual(r.people.map(p=>p.name+':'+p.articles+'/'+p.locations),['Operario Dos:2/2','Operario Tres:2/1','Operario Uno:2/1']);
 assert.equal(r.totals.inSecond,1);assert.ok(r.diffs.filter(d=>d.location_code==='E01-P02').every(d=>d.inSecond));
 const sinAsignar=D.compute({bcLines:BC,counts:[],assignments:[],profiles:[]});
 assert.equal(sinAsignar.totals.locations,4,'sin asignaciones se usa BC como universo');
});

// ── Pestaña de Gestión ──
const FUTURE=()=>Math.floor(Date.now()/1000)+3600;
const tick=async()=>{for(let i=0;i<8;i++)await new Promise(r=>setImmediate(r));};
function mgmt(opts={}){
 const calls=[],html=[],blobs=[],printed=[];let confirmAnswer=true;
 const store=new Map([['visura-inventa-auth-v2',JSON.stringify({access_token:'t',refresh_token:'r',expires_at:FUTURE(),user:{id:'s-1'}})]]);
 const fetch=async(url,o={})=>{
  const p=decodeURIComponent(url.replace(/^https:\/\/[^/]+/,'')),method=o.method||'GET';calls.push({p,method,body:o.body?JSON.parse(o.body):null});
  const reply=(status,d)=>({ok:status<400,status,text:async()=>JSON.stringify(d)});
  if(p.startsWith('/rest/v1/profiles?user_id=eq.'))return reply(200,[{user_id:'s-1',role:opts.role||'supervisor',enabled:true,display_name:'Supervisión ficticia'}]);
  if(p.startsWith('/rest/v1/campaigns'))return reply(200,opts.noCampaign?[]:[{id:'camp-1',name:'Anual ficticia',status:'active'}]);
  if(p.startsWith('/rest/v1/bc_import_current'))return reply(200,[{import_id:'imp-1',updated_at:'2026-11-18T08:22:51Z'}]);
  if(p.startsWith('/rest/v1/bc_import_lines'))return reply(200,/offset=0/.test(p)?BC:[]);
  if(p.startsWith('/rest/v1/counts'))return reply(200,/offset=0/.test(p)?COUNTS:[]);
  if(p.startsWith('/rest/v1/assignments'))return reply(200,/offset=0/.test(p)?ASSIGN:[]);
  if(p.startsWith('/rest/v1/segments'))return reply(200,[]);
  if(p.startsWith('/rest/v1/profiles'))return reply(200,PROFILES.map(x=>({...x,role:'operator',enabled:true})));
  if(p.startsWith('/rest/v1/rpc/preview_segment')){const b=JSON.parse(o.body);return reply(200,{fingerprint:'fp-'+b.p_from,total:1});}
  if(p.startsWith('/rest/v1/rpc/assign_segment')){const b=JSON.parse(o.body);if(b.p_from==='A04-P02'&&opts.rejectA)return reply(400,{code:'P0001',message:'Operario Tres participó en el primer recuento de A04-P02; el segundo recuento debe hacerlo otra persona'});return reply(200,{segment_id:'seg-'+b.p_from});}
  return reply(200,[]);
 };
 const doc={getElementById:id=>({value:'',textContent:''}),createElement:()=>({click(){},remove(){}}),body:{appendChild(){}}};
 const listeners={};const win={open:()=>({document:{open(){},write:t=>printed.push(t),close(){}}}),INVENTA_DIFF:D,location:{href:'https://example.invalid/INVENTA-/'},history:{replaceState(){}},addEventListener:(k,f)=>{listeners[k]=f;}};
 const factory=new Function('window','document','fetch','localStorage','crypto','place','go','managerUser','consultUser','screen','confirm','homeIcon','URL','Blob','setTimeout','prompt',wm+';\nreturn window.INVENTA_MGMT;');
 const api=factory(win,doc,fetch,{getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},{randomUUID:()=>'mut-'+calls.length},
  h=>html.push(h),()=>{},'','','management',()=>confirmAnswer,n=>'<svg data-icon="'+n+'"></svg>',{createObjectURL:()=>'blob:x',revokeObjectURL(){}},function(parts){blobs.push(parts.join(''));},()=>{},()=>null);
 return {api,calls,html,blobs,printed,store,last:()=>html.at(-1)||'',confirm:v=>confirmAnswer=v,boot:async()=>{listeners.DOMContentLoaded&&listeners.DOMContentLoaded();await tick();},
  reads:t=>calls.filter(c=>c.p.startsWith('/rest/v1/'+t)&&c.method==='GET').length,rpc:n=>calls.filter(c=>c.p.startsWith('/rest/v1/rpc/'+n))};
}
async function open(h){await h.boot();h.api.open('progress');await tick();}

test('5 · pestaña «Avance y diferencias»: indicadores y diferencias grandes primero, solo lectura',async()=>{
 const h=mgmt();await open(h);const t=h.last();
 assert.match(t,/id="management-tab-progress"[^>]*>.*Avance y diferencias/);
 assert.ok(t.indexOf('management-tab-dashboard')<t.indexOf('management-tab-progress')&&t.indexOf('management-tab-progress')<t.indexOf('management-tab-campaigns'),'tras Resumen');
 assert.match(t,/<strong>60 %<\/strong><span>Avance · 3 de 5<\/span>/);
 assert.match(t,/<strong>3<\/strong><span>Diferencias grandes<\/span>/);
 assert.match(t,/Grandes · 3/);assert.match(t,/Pequeñas · 2/);
 assert.match(t,/Grande: más de 5 unidades o más del 10 %/);
 assert.ok(t.indexOf('A04-P02')<t.indexOf('E01-P02'),'la mayor diferencia arriba');
 assert.match(t,/<strong>1<\/strong><span>Cuadran<\/span>/);
 assert.match(t,/No encontrado/);assert.match(t,/No estaba en BC/);
 assert.match(t,/<b>-24<\/b><small>BC 120 · 96<\/small>/);
 assert.doesNotMatch(t,/Bebida ficticia promo/,'las pequeñas no salen con el filtro «Grandes»');
 assert.ok(!h.calls.some(c=>c.method!=='GET'&&!/rpc\/|token/.test(c.p)),'solo lecturas');
});

test('6 · filtros, pestaña por pasillo con ficha de ubicación y por persona; la caché evita recargar',async()=>{
 const h=mgmt();await open(h);const n=h.reads('bc_import_lines');
 h.api.progressFilter('small');await tick();assert.match(h.last(),/Bebida ficticia promo/);assert.doesNotMatch(h.last(),/Refresco ficticio/);
 assert.equal(h.reads('bc_import_lines'),n,'cambiar de filtro no vuelve a leer BC');
 h.api.progressView('aisles');await tick();
 assert.match(h.last(),/<strong>Pasillo A<\/strong><small>2 de 2 contadas · <span class="progress-badge progress-badge--big">1 grande/);
 assert.match(h.last(),/<strong>Pasillo K<\/strong><small>0 de 2 contadas · <span class="progress-badge progress-badge--pend">Sin empezar/);
 h.api.progressAisle('E');await tick();assert.match(h.last(),/Pasillo E · 1 de 1 contadas/);
 h.api.progressLocation('E01-P02');await tick();
 assert.match(h.last(),/<h3>E01-P02<\/h3>/);assert.match(h.last(),/Zumo ficticio/);assert.match(h.last(),/Elegir para 2º recuento/);
 h.api.progressView('people');await tick();
 assert.match(h.last(),/Operario Dos/);assert.match(h.last(),/2 artículos en 2 ubicaciones/);
 h.api.progressRefresh();await tick();assert.ok(h.reads('bc_import_lines')>n,'«Actualizar» vuelve a leer');
});

test('7 · mandar a 2º recuento: una ubicación por tramo de ciclo 2 y aviso de las que rechaza el servidor',async()=>{
 const h=mgmt({rejectA:true});await open(h);
 assert.match(h.last(),/Elige ubicaciones para el 2º recuento/);
 h.api.progressToggle('A04-P02');await tick();h.api.progressToggle('E01-P02');await tick();
 assert.match(h.last(),/Mandar 2 ubicaciones a 2º recuento/);
 await h.api.progressSend();await tick();
 assert.match(h.last(),/elige la persona para el 2º recuento/);
 h.api.progressPerson('u2');
 h.confirm(false);assert.equal(await h.api.progressSend(),false);assert.equal(h.rpc('assign_segment').length,0,'cancelar no manda nada');
 h.confirm(true);await h.api.progressSend();await tick();
 const a=h.rpc('assign_segment').map(c=>c.body);
 assert.deepEqual(a.map(b=>[b.p_from,b.p_to,b.p_cycle,b.p_operator,b.p_partner,b.p_fingerprint]),[['A04-P02','A04-P02',2,'u2',null,'fp-A04-P02'],['E01-P02','E01-P02',2,'u2',null,'fp-E01-P02']]);
 assert.match(h.last(),/1 ubicación mandada a 2º recuento \(E01-P02\)\. No se mandaron: A04-P02: Operario Tres participó/);
 assert.deepEqual(Object.keys(h.api.progressState().selected).filter(k=>h.api.progressState().selected[k]),['A04-P02'],'la rechazada sigue elegida');
});

test('8 · sin campaña activa lo dice; Operario no llega (sin pestaña de Gestión)',async()=>{
 const h=mgmt({noCampaign:true});await open(h);
 assert.match(h.last(),/No hay ninguna campaña activa/);
 const src=fs.readFileSync(path.join(root,'real-counts.js'),'utf8');
 assert.doesNotMatch(src,/bc_import_lines|stock_snapshot/,'la app del operario nunca lee BC');
});

// ── 0.35.0 · Lista de ajustes para BC (a mano, sin lotes) ──
test('9 · ajustes: solo líneas que no coinciden, en orden de ubicación; lo que no estaba en BC va aparte; sin lotes',()=>{
 const a=D.adjustments(D.compute(data()));
 assert.deepEqual(a.lines.map(r=>r.location_code+'/'+r.product_code+' '+r.adjust),['A04-P02/ART-0412 -60','A04-P03/ART-0500 -1','E01-P02/ART-0331 -24','E01-P02/ART-1503 -1']);
 assert.deepEqual(a.notInBc.map(r=>r.location_code+'/'+r.product_code+' '+r.adjust),['A04-P02/ART-0900 24']);
 assert.ok(!a.lines.some(r=>r.product_code==='ART-2000'),'lo que cuadra no sale');
 assert.ok(!a.lines.some(r=>'lots' in r||'lot' in r),'sin lotes');
 assert.deepEqual({...a.warnings},{pending:2,part:0,bigNoSecond:3});
 const r2=D.adjustments(D.compute({...data(),secondLocations:['A04-P02']}));
 assert.equal(r2.warnings.bigNoSecond,1,'las mandadas a 2º recuento no cuentan como «sin 2º recuento»');
});

test('10 · pestaña «Ajustes BC»: marcar «introducido» solo en este dispositivo, pendientes/todos, CSV e impresión sin lotes',async()=>{
 const h=mgmt();await h.boot();h.api.open('progress');await tick();
 h.api.progressView('adjust');await tick();let t=h.last();
 assert.match(t,/INVENTA no modifica Business Central/);
 assert.match(t,/0 de 5 introducidos en BC/);
 assert.match(t,/2 ubicaciones sin terminar/);assert.match(t,/3 diferencias grandes sin 2º recuento/);assert.match(t,/1 artículo contado que no estaba en BC/);
 assert.match(t,/<h3>Ajustes de cantidad \(4\)<\/h3>/);assert.match(t,/<h3>No estaban en BC \(1\)<\/h3>/);
 assert.match(t,/<b>-60<\/b><small>BC 60 → 0<\/small>/);assert.match(t,/<small>No en BC → 24<\/small>/);
 assert.doesNotMatch(t,/[Ll]ote/,'sin lotes en pantalla');
 h.api.adjustToggle('A04-P02|ART-0412|0');await tick();t=h.last();
 assert.match(t,/1 de 5 introducidos en BC/);assert.doesNotMatch(t,/Refresco ficticio/,'«Pendientes» oculta lo introducido');
 const saved=JSON.parse(h.store.get('inventa-adjust-done-v1:camp-1:s-1'));assert.deepEqual(Object.keys(saved),['A04-P02|ART-0412|0']);
 assert.ok(!h.calls.some(c=>c.method!=='GET'&&!/token/.test(c.p)),'marcar no escribe en el servidor');
 h.api.adjustShow(true);await tick();assert.match(h.last(),/adjust-item--done/);assert.match(h.last(),/Refresco ficticio/);
 await h.api.adjustDownload();
 const csv=h.blobs.at(-1);assert.match(csv,/"Ubicación";"Artículo";"Descripción";"Unidad";"BC";"Contado";"Ajuste";"Diferencia";"Recuento";"Introducido en BC"/);
 assert.match(csv,/"A04-P02";"ART-0412";"Refresco ficticio";"LATA";"60";"0";"-60";"Grande";"1º";"Sí"/);
 assert.match(csv,/"A04-P02";"ART-0900";"";"";"No en BC";"24";"24";"Grande";"1º";""/);
 assert.doesNotMatch(csv,/[Ll]ote/);
 h.api.adjustPrint();const pr=h.printed.at(-1);assert.match(pr,/Ajustes para introducir en BC · Anual ficticia/);assert.match(pr,/<b>-24<\/b>/);assert.doesNotMatch(pr,/[Ll]ote/);
 h.api.adjustToggle('A04-P02|ART-0412|0');await tick();assert.match(h.last(),/0 de 5 introducidos/,'se puede desmarcar');
});

test('11 · si un 2º recuento cambia la cantidad, la línea vuelve a pendiente',()=>{
 const a1=D.adjustments(D.compute(data())),k1=a1.lines.find(r=>r.product_code==='ART-0331').key;
 const a2=D.adjustments(D.compute({...data(),counts:COUNTS.concat([C('c9','E01-P02','ART-0331',100,'u2',{cycle:2})])}));
 assert.notEqual(a2.lines.find(r=>r.product_code==='ART-0331').key,k1);
});
