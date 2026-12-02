'use strict';
// INVENTA 0.39.0 · Descolocados: faltas y sobras del mismo artículo en ubicaciones distintas → traspaso en BC.
// Cálculo puro + Gestión con Supabase simulado. Datos ficticios, sin lotes.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const D=require('../progress-diff.js');
const wm=fs.readFileSync(path.join(root,'warehouse-management.js'),'utf8');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');

const L=(loc,p,q,desc)=>({location_code:loc,product_code:p,description:desc||'',unit:'UD',quantity:q});
const BC=[
 L('A03-P02','ART-1042',20,'Barril ficticio 30 L'),
 L('B02-P01','ART-2210',30,'Caja ficticia 24 latas'),
 L('B04-P03','ART-2210',5,'Caja ficticia 24 latas'),
 L('C01-P01','ART-2210',4,'Caja ficticia 24 latas'),
 L('A04-P02','ART-0412',60,'Refresco ficticio'),
 L('K00-P01','ART-1042',7,'Barril ficticio 30 L')];
const C=(id,loc,p,q,actor,extra={})=>Object.assign({id,location_code:loc,product_code:p,quantity:q,actor_id:actor,cycle:1,previous_id:null,created_at:'2026-12-02T08:0'+id.slice(-1)+':00Z'},extra);
const COUNTS=[
 C('c1','A03-P02','ART-1042',8,'u1'),     // −12
 C('c2','A05-P01','ART-1042',12,'u2'),    // +12 (no estaba en BC)
 C('c3','B02-P01','ART-2210',18,'u1'),    // −12
 C('c4','B04-P03','ART-2210',15,'u2'),    // +10
 C('c5','C01-P01','ART-2210',5,'u2'),     // +1
 C('c6','A04-P02','ART-0412',52,'u1'),    // −8 sin pareja
 C('c7','K00-P01','ART-1042',9,'u3')];    // +2, pero K00-P01 no está terminada (falta ART-9)
const BC2=BC.concat([L('K00-P01','ART-9',3,'Otro ficticio')]);
const PROFILES=[{user_id:'u1',display_name:'Operario Uno'},{user_id:'u2',display_name:'Operario Dos'},{user_id:'u3',display_name:'Operario Tres'}];
const ASSIGN=['A03-P02','A05-P01','B02-P01','B04-P03','C01-P01','A04-P02','K00-P01'].map(l=>({location_code:l}));
const data=(extra={})=>({bcLines:BC2,counts:COUNTS,assignments:ASSIGN,secondLocations:[],profiles:PROFILES,...extra});

test('1 · empareja faltas y sobras del mismo artículo; lo emparejado es traspaso y el resto ajuste',()=>{
 const m=D.misplaced(D.compute(data()));
 assert.deepEqual(m.groups.map(g=>g.product_code+' neto '+g.net),['ART-1042 neto 0','ART-2210 neto -1']);
 assert.deepEqual(m.transfers.map(t=>t.product_code+' '+t.from+'→'+t.to+' '+t.qty),['ART-1042 A03-P02→A05-P01 12','ART-2210 B02-P01→B04-P03 10','ART-2210 B02-P01→C01-P01 1']);
 assert.deepEqual(m.groups[1].rest,[{location_code:'B02-P01',adjust:-1}],'queda un ajuste real de −1');
 assert.deepEqual(m.groups[0].rest,[]);
 assert.equal(m.groups[0].description,'Barril ficticio 30 L');
 assert.ok(!m.transfers.some(t=>t.from==='K00-P01'||t.to==='K00-P01'),'ubicaciones sin terminar no entran');
});

test('2 · «Ajustes BC»: los traspasos sustituyen a los ajustes emparejados; lo no emparejado sigue',()=>{
 const a=D.adjustments(D.compute(data()));
 assert.equal(a.transfers.length,3);
 assert.deepEqual(a.lines.map(r=>r.location_code+'/'+r.product_code+' '+r.adjust),['A04-P02/ART-0412 -8','B02-P01/ART-2210 -1','K00-P01/ART-1042 2']);
 assert.deepEqual(a.notInBc.map(r=>r.location_code),[],'la sobra que no estaba en BC se explica entera con el traspaso');
 const b=a.lines.find(r=>r.location_code==='B02-P01');
 assert.equal(b.diff,-12);assert.equal(b.transferred,11);assert.equal(b.key,'B02-P01|ART-2210|18|r-1','la clave cambia si una parte pasa a traspaso');
 assert.equal(a.lines.find(r=>r.location_code==='A04-P02').key,'A04-P02|ART-0412|52','sin traspaso la clave es la de siempre');
 assert.equal(a.transfers[0].key,'T|ART-1042|A03-P02|A05-P01|12');
});

test('3 · sin parejas no cambia nada; decimales y empates en orden estable',()=>{
 const solo=D.adjustments(D.compute(data({counts:COUNTS.filter(c=>c.id==='c6')})));
 assert.deepEqual(solo.transfers,[]);
 const dec=D.misplaced(D.compute({bcLines:[L('A01-P01','X',2.5),L('A01-P02','X',0)],counts:[C('d1','A01-P01','X',1,'u1'),C('d2','A01-P02','X',1.5,'u1')],assignments:[],profiles:[]}));
 assert.deepEqual(dec.transfers.map(t=>t.qty),[1.5]);
 const tie=D.misplaced(D.compute({bcLines:[L('A01-P01','X',4),L('A01-P03','X',0),L('A01-P02','X',0)],counts:[C('e1','A01-P01','X',0,'u1'),C('e2','A01-P03','X',2,'u1'),C('e3','A01-P02','X',2,'u1')],assignments:[],profiles:[]}));
 assert.deepEqual(tie.transfers.map(t=>t.to),['A01-P02','A01-P03']);
 assert.deepEqual(D.misplaced({locations:[]}),{groups:[],transfers:[],used:{}});
});

const FUTURE=()=>Math.floor(Date.now()/1000)+3600;
const tick=async()=>{for(let i=0;i<8;i++)await new Promise(r=>setImmediate(r));};
function mgmt(opts={}){
 const calls=[],out=[],blobs=[],printed=[];let confirmAnswer=true;
 const store=new Map([['visura-inventa-auth-v2',JSON.stringify({access_token:'t',refresh_token:'r',expires_at:FUTURE(),user:{id:'s-1'}})]]);
 const fetch=async(url,o={})=>{
  const p=decodeURIComponent(url.replace(/^https:\/\/[^/]+/,'')),method=o.method||'GET';calls.push({p,method,body:o.body?JSON.parse(o.body):null});
  const reply=(status,d)=>({ok:status<400,status,text:async()=>JSON.stringify(d)});
  if(p.startsWith('/rest/v1/profiles?user_id=eq.'))return reply(200,[{user_id:'s-1',role:'supervisor',enabled:true,display_name:'Supervisión ficticia'}]);
  if(p.startsWith('/rest/v1/campaigns'))return reply(200,[{id:'camp-1',name:'Anual ficticia',status:'active'}]);
  if(p.startsWith('/rest/v1/bc_import_current'))return reply(200,[{import_id:'imp-1',updated_at:'2026-12-01T08:00:00Z'}]);
  if(p.startsWith('/rest/v1/bc_import_lines'))return reply(200,/offset=0/.test(p)?BC2:[]);
  if(p.startsWith('/rest/v1/counts'))return reply(200,/offset=0/.test(p)?COUNTS:[]);
  if(p.startsWith('/rest/v1/assignments'))return reply(200,/offset=0/.test(p)?ASSIGN:[]);
  if(p.startsWith('/rest/v1/segment_locations'))return reply(200,/offset=0/.test(p)?(opts.inSecond||[]).map(l=>({location_code:l})):[]);
  if(p.startsWith('/rest/v1/segments'))return reply(200,opts.inSecond?[{id:'seg-x'}]:[]);
  if(p.startsWith('/rest/v1/profiles'))return reply(200,PROFILES.map(x=>({...x,role:'operator',enabled:true})));
  if(p.startsWith('/rest/v1/rpc/preview_segment')){const b=JSON.parse(o.body);return reply(200,{fingerprint:'fp-'+b.p_from,total:1});}
  if(p.startsWith('/rest/v1/rpc/assign_segment')){const b=JSON.parse(o.body);return reply(200,{segment_id:'seg-'+b.p_from});}
  return reply(200,[]);
 };
 const doc={getElementById:()=>({value:'',textContent:''}),createElement:()=>({click(){},remove(){}}),body:{appendChild(){}}};
 const listeners={};const win={open:()=>({document:{open(){},write:t=>printed.push(t),close(){}}}),INVENTA_DIFF:D,location:{href:'https://example.invalid/INVENTA-/'},history:{replaceState(){}},addEventListener:(k,f)=>{listeners[k]=f;}};
 const factory=new Function('window','document','fetch','localStorage','crypto','place','go','managerUser','consultUser','screen','confirm','homeIcon','URL','Blob','setTimeout','prompt',wm+';\nreturn window.INVENTA_MGMT;');
 const api=factory(win,doc,fetch,{getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},{randomUUID:()=>'mut-'+calls.length},
  h=>out.push(h),()=>{},'','','management',()=>confirmAnswer,n=>'<svg data-icon="'+n+'"></svg>',{createObjectURL:()=>'blob:x',revokeObjectURL(){}},function(parts){blobs.push(parts.join(''));},()=>{},()=>null);
 return {api,calls,blobs,printed,store,last:()=>out.at(-1)||'',boot:async()=>{listeners.DOMContentLoaded&&listeners.DOMContentLoaded();await tick();},rpc:n=>calls.filter(c=>c.p.startsWith('/rest/v1/rpc/'+n))};
}
async function openProgress(h){await h.boot();h.api.open('progress');await tick();}

test('4 · chip «Descolocados» con tarjetas por artículo, neto, traspaso y ajuste que queda; solo lectura',async()=>{
 const h=mgmt();await openProgress(h);
 assert.match(h.last(),/Descolocados · 2/);
 h.api.progressView('misplaced');await tick();const t=h.last();
 assert.match(t,/<strong>ART-1042<\/strong> · Barril ficticio 30 L/);assert.match(t,/Neto 0/);assert.match(t,/Neto -1/);
 assert.match(t,/mis-loc--short"><b>A03-P02<\/b><small>BC 20 · 8<\/small><b class="mis-num">-12<\/b>/);
 assert.match(t,/Traspaso<br><b>12 →<\/b>/);
 assert.match(t,/mis-loc--extra"><b>A05-P01<\/b><small>No en BC · 12<\/small><b class="mis-num">\+12<\/b>/);
 assert.match(t,/Queda un ajuste real de -1 en B02-P01\./);
 assert.equal((t.match(/<b>B02-P01<\/b><small>BC 30 · 18<\/small>/g)||[]).length,1,'la falta de B02-P01 no se repite');assert.match(t,/mis-loc--again"><b>B02-P01<\/b><small>misma ubicación<\/small>/);
 assert.match(t,/Elegir las 2 ubicaciones para 2º recuento/);assert.match(t,/Elegir las 3 ubicaciones para 2º recuento/);
 assert.ok(!h.calls.some(c=>c.method!=='GET'&&!/token/.test(c.p)),'solo lecturas');
});

test('5 · elegir el grupo para 2º recuento usa el envío de siempre (una ubicación por tramo, ciclo 2)',async()=>{
 const h=mgmt();await openProgress(h);h.api.progressView('misplaced');await tick();
 h.api.misPick('ART-1042');await tick();
 assert.match(h.last(),/Quitar de la selección para 2º recuento/);assert.match(h.last(),/Mandar 2 ubicaciones a 2º recuento/);
 h.api.misPick('ART-1042');await tick();assert.match(h.last(),/Elige ubicaciones para el 2º recuento/,'se puede quitar');
 h.api.misPick('ART-1042');h.api.progressPerson('u3');await h.api.progressSend();await tick();
 assert.deepEqual(h.rpc('assign_segment').map(c=>c.body.p_from+'/'+c.body.p_cycle+'/'+c.body.p_operator),['A03-P02/2/u3','A05-P01/2/u3']);
 assert.equal(h.api.misPick('NO-EXISTE'),false);
});

test('6 · ubicaciones ya en 2º recuento: no se pueden volver a elegir',async()=>{
 const h=mgmt({inSecond:['A03-P02','A05-P01']});await openProgress(h);h.api.progressView('misplaced');await tick();
 assert.match(h.last(),/Ya están en 2º recuento\./);
});

test('7 · «Ajustes BC»: sección de traspasos marcable, CSV con Tipo y Hacia ubicación, impresión',async()=>{
 const h=mgmt();await openProgress(h);h.api.progressView('adjust');await tick();let t=h.last();
 assert.match(t,/<h3>Traspasos de ubicación \(3\)<\/h3>/);assert.match(t,/<h3>Ajustes de cantidad \(3\)<\/h3>/);
 assert.ok(t.indexOf('Traspasos de ubicación')<t.indexOf('Ajustes de cantidad'),'los traspasos van primero');
 assert.match(t,/<strong>A03-P02 → A05-P01<\/strong><span class="progress-badge progress-badge--nav">Traspaso<\/span>/);
 assert.match(t,/0 de 6 introducidos en BC/);
 h.api.adjustToggle('T|ART-1042|A03-P02|A05-P01|12');await tick();t=h.last();
 assert.match(t,/1 de 6 introducidos en BC/);assert.doesNotMatch(t,/A03-P02 → A05-P01/,'lo introducido se oculta en «Pendientes»');
 await h.api.adjustDownload();const csv=h.blobs.at(-1);
 assert.match(csv,/"Introducido en BC";"Tipo";"Hacia ubicación"/);
 assert.match(csv,/"A03-P02";"ART-1042";"Barril ficticio 30 L";"UD";"";"";"12";"";"";"Sí";"Traspaso";"A05-P01"/);
 assert.match(csv,/"B02-P01";"ART-2210";"Caja ficticia 24 latas";"UD";"30";"18";"-1";"Grande";"1º";"";"Ajuste";""/);
 assert.doesNotMatch(csv,/[Ll]ote/);
 h.api.adjustPrint();const pr=h.printed.at(-1);
 assert.match(pr,/<td>A03-P02 → A05-P01<\/td><td>Traspaso<\/td>/);assert.match(pr,/<th>Ajuste \/ Traspaso<\/th>/);
});

test('8 · estilos de Descolocados presentes',()=>{
 assert.match(html,/\.mis-row\{/);assert.match(html,/\.mis-loc--short\{/);
});
