'use strict';
// INVENTA 0.36.0 · Preparar inventario: reparto en tramos (puro) y pantalla de Gestión con Supabase simulado.
// Datos ficticios. La coincidencia exacta con el servidor se comprueba en tests/preparar-lab (PostgreSQL).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const P=require('../prepare-plan.js');
const wm=fs.readFileSync(path.join(__dirname,'../warehouse-management.js'),'utf8');
const L=(codes,enabled=true)=>codes.map(code=>({code,enabled}));
const gen=(a,k,p)=>{const out=[];for(let i=0;i<k;i++)for(let j=1;j<=p;j++)out.push(`${a}${String(i).padStart(2,'0')}-P${String(j).padStart(2,'0')}`);return out;};
const LOCS=[...L(gen('A',3,4)),...L(gen('B',2,4)),...L(gen('D',2,4)),...L(gen('E',3,4)),...L(['A01-P05'],false),...L(['MUELLE-1','MUELLE-2'])];

test('1 · orden natural igual que el servidor (location_sort_key) y formato',()=>{
 assert.equal(P.sortKey('K3-P10'),'K000000000003-P000000000010');
 assert.equal(P.sortKey('k03-p10'),P.sortKey('K3-P10'));
 assert.ok(P.cmp('Z2-P1','Z10-P1')<0,'Z2 antes que Z10');
 assert.ok(P.cmp('A09-P10','A10-P01')<0);
 assert.equal(P.shape('K03-P03-A'),'K#-P#-A');
 assert.deepEqual(P.aisles(LOCS).map(a=>a.key+':'+a.count),['A:12','B:8','D:8','E:12','OTROS:2'],'las deshabilitadas no cuentan');
});

test('2 · tramos contiguos: nunca cruzan de pasillo (para el servidor A## y B## son formatos distintos); las deshabilitadas no cortan',()=>{
 const runs=P.runs(LOCS,{A:true,B:true,E:true});
 assert.deepEqual(runs.map(r=>r[0]+'→'+r[r.length-1]+'('+r.length+')'),['A00-P01→A02-P04(12)','B00-P01→B01-P04(8)','E00-P01→E02-P04(12)'],'D no elegido no entra');
 assert.equal(P.runs(L(['K00-P01','K00-P02','K00-P03']).concat(L(['K00-P02'],false)),{K:true}).length,1);
 assert.ok(!runs.flat().includes('A01-P05'),'la deshabilitada no entra');
});

test('3 · reparto equilibrado con parejas: cada grupo recibe la cuota y los tramos siguen el recorrido',()=>{
 const pl=P.plan({locations:LOCS,aisles:{A:true,B:true,E:true},people:['u1','u2','u3','u4'],pairs:{u3:'u4'}});
 assert.equal(pl.total,32);
 assert.deepEqual(pl.groups,[{operator:'u1',partner:null},{operator:'u2',partner:null},{operator:'u3',partner:'u4'}]);
 assert.deepEqual(pl.perGroup.map(g=>g.count),[11,11,10],'11/11/10');
 assert.deepEqual(pl.segments.map(s=>s.operator+':'+s.from+'→'+s.to+'('+s.count+')'),['u1:A00-P01→A02-P03(11)','u2:A02-P04→A02-P04(1)','u2:B00-P01→B01-P04(8)','u2:E00-P01→E00-P02(2)','u3:E00-P03→E02-P04(10)']);
 assert.equal(pl.segments[4].partner,'u4');
 assert.deepEqual(pl.segments.map(s=>s.cutsAisle),[true,false,false,true,false]);
 assert.equal(pl.segments[0].cutsAisle,true,'u1 termina dentro del pasillo A que sigue u2');
 assert.equal(pl.segments.reduce((t,s)=>t+s.count,0),pl.total,'todas las ubicaciones, una sola vez');
 const all=pl.segments.flatMap(s=>s.codes);assert.equal(new Set(all).size,all.length);
});

test('4 · casos límite: nadie o nada elegido, más personas que ubicaciones, pareja inválida',()=>{
 assert.deepEqual(P.plan({locations:LOCS,aisles:{A:true},people:[]}).segments,[]);
 assert.deepEqual(P.plan({locations:LOCS,aisles:{},people:['u1']}).segments,[]);
 const many=P.plan({locations:L(['A00-P01','A00-P02']),aisles:{A:true},people:['u1','u2','u3']});
 assert.deepEqual(many.perGroup.map(g=>g.count),[1,1,0]);assert.equal(many.segments.length,2,'quien no recibe ubicaciones no tiene tramo');
 assert.deepEqual(P.groups(['u1','u2'],{u1:'u9'}),[{operator:'u1',partner:null},{operator:'u2',partner:null}],'la pareja debe estar elegida');
 assert.deepEqual(P.groups(['u1','u2'],{u1:'u2',u2:'u1'}),[{operator:'u1',partner:'u2'}]);
 const fmt=P.plan({locations:LOCS,aisles:{OTROS:true},people:['u1']});
 assert.deepEqual(fmt.segments.map(s=>s.from+'→'+s.to),['MUELLE-1→MUELLE-2']);
});

// ── Pantalla de Gestión ──
const FUTURE=()=>Math.floor(Date.now()/1000)+3600;
const tick=async()=>{for(let i=0;i<10;i++)await new Promise(r=>setImmediate(r));};
const PEOPLE=[{user_id:'a-1',display_name:'Admin ficticio',role:'admin',enabled:true},{user_id:'u1',display_name:'Operario Uno',role:'operator',enabled:true},{user_id:'u2',display_name:'Operario Dos',role:'operator',enabled:true},
 {user_id:'u3',display_name:'Operario Tres',role:'operator',enabled:true},{user_id:'u4',display_name:'Operaria Cuatro',role:'operator',enabled:true}];
function gestion(opts={}){
 const html=[],calls=[];let confirmAnswer=true;
 const store=new Map([['visura-inventa-auth-v2',JSON.stringify({access_token:'t',refresh_token:'r',expires_at:FUTURE(),user:{id:'a-1'}})]]);
 const fetch=async(url,o={})=>{
  const p=decodeURIComponent(url.replace(/^https:\/\/[^/]+/,'')),method=o.method||'GET',body=o.body?JSON.parse(o.body):null;calls.push({p,method,body});
  const reply=(st,d)=>({ok:st<400,status:st,text:async()=>JSON.stringify(d)});
  if(p.startsWith('/rest/v1/profiles?user_id=eq.'))return reply(200,[{user_id:'a-1',role:opts.role||'admin',enabled:true,display_name:'Admin ficticio'}]);
  if(p.startsWith('/rest/v1/campaigns')&&method==='POST')return reply(201,[{id:'camp-new',...body}]);
  if(p.startsWith('/rest/v1/campaigns')&&method==='PATCH')return opts.failOpen?reply(409,{code:'23505',message:'duplicate key value violates unique constraint "one_active_inventa_campaign"'}):reply(200,[{id:'camp-new',...body}]);
  if(p.startsWith('/rest/v1/campaigns'))return reply(200,opts.active?[{id:'c0',name:'Anual en curso',status:'active'}]:[]);
  if(p.startsWith('/rest/v1/locations'))return reply(200,/offset=0/.test(p)?LOCS:[]);
  if(p.startsWith('/rest/v1/profiles'))return reply(200,PEOPLE);
  if(p.startsWith('/rest/v1/rpc/preview_segment')){const pl=P.plan({locations:LOCS,aisles:{A:true,B:true,D:true,E:true},people:['x']});const s=P.runs(LOCS,{A:true,B:true,D:true,E:true}).flat().sort(P.cmp);
   const i=s.indexOf(body.p_from),j=s.indexOf(body.p_to);return reply(200,{total:j-i+1,fingerprint:'fp-'+body.p_from});}
  if(p.startsWith('/rest/v1/rpc/assign_segment'))return body.p_from===opts.rejectFrom?reply(400,{code:'P0001',message:'Operario Dos no está habilitado'}):reply(200,{segment_id:'s-'+body.p_from});
  return reply(200,[]);
 };
 const listeners={};
 const win={location:{href:'https://example.invalid/INVENTA-/'},history:{replaceState(){}},addEventListener:(k,f)=>{listeners[k]=f;},INVENTA_PLAN:P,INVENTA_DIFF:require('../progress-diff.js')};
 const factory=new Function('window','document','fetch','localStorage','crypto','place','go','managerUser','consultUser','screen','confirm','homeIcon','URL','Blob','setTimeout','prompt',wm+';\nreturn window.INVENTA_MGMT;');
 let n=0;
 const api=factory(win,{getElementById:()=>({value:'',textContent:''})},fetch,{getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},{randomUUID:()=>'mut-'+(n++)},
  h=>html.push(h),()=>{},'','','management',()=>confirmAnswer,x=>'<svg data-icon="'+x+'"></svg>',{},function(){},()=>{},()=>null);
 return {api,calls,last:()=>html.at(-1)||'',confirm:v=>confirmAnswer=v,boot:async()=>{listeners.DOMContentLoaded&&listeners.DOMContentLoaded();await tick();},
  writes:()=>calls.filter(c=>c.method!=='GET'&&!/token/.test(c.p))};
}
async function openPrep(g){await g.boot();g.api.open('prepare');await tick();}

test('5 · pestaña solo para Administración, con pasillos preseleccionados y botón bloqueado hasta completar',async()=>{
 let g=gestion({role:'supervisor'});await g.boot();g.api.open('dashboard');await tick();assert.doesNotMatch(g.last(),/management-tab-prepare/,'Supervisión no la ve');
 g=gestion();await openPrep(g);const t=g.last();
 assert.match(t,/id="management-tab-prepare"/);
 assert.match(t,/<h3><span class="prep-num" aria-hidden="true">1<\/span>Campaña<\/h3>/);
 assert.match(t,/aria-pressed="true"[^>]*>A · 12</);assert.match(t,/aria-pressed="true"[^>]*>D · 8</);assert.match(t,/aria-pressed="false"[^>]*>Otras · 2</,'«Otras» no viene marcada');
 assert.match(t,/40 ubicaciones habilitadas en los pasillos elegidos/);
 assert.doesNotMatch(t,/>Admin ficticio</,'Administración no sale como persona que cuenta');
 assert.match(t,/<button type="button" class="vis-button-primary" disabled[^>]*>Completa nombre, pasillos y personas/);
 assert.equal(g.writes().length,0);
});

test('6 · elegir pasillos, personas y pareja muestra el reparto',async()=>{
 const g=gestion();await openPrep(g);
 g.api.prepAisle('D');await tick();g.api.prepName('Inventario ficticio 2026');
 for(const u of ['u1','u2','u3','u4'])g.api.prepPerson(u);await tick();
 g.api.prepPair('u3','u4');await tick();const t=g.last();
 assert.match(t,/32 ubicaciones habilitadas/);
 assert.match(t,/3 grupos \(cada pareja cuenta como uno\)/);
 assert.match(t,/Operaria Cuatro: en pareja con Operario Tres\./);assert.doesNotMatch(t,/id="prepPair_u4"/,'sin selector para quien ya es pareja');
 assert.match(t,/<strong>Operario Uno<\/strong><small>A00-P01 → A02-P03<\/small><span class="progress-badge progress-badge--small">Corta un pasillo/);
 assert.match(t,/<strong>Operario Tres \+ Operaria Cuatro<\/strong><small>E00-P03 → E02-P04<\/small>/);
 assert.match(t,/<strong>Operario Dos<\/strong><small>A02-P04 · B00-P01 → B01-P04 · E00-P01 → E00-P02<\/small>/);
 assert.match(t,/Abrir inventario y asignar 5 tramos/);
 assert.match(t,/Se crea «Inventario ficticio 2026»\./);
});

test('7 · «Abrir inventario»: crea en borrador, abre y asigna cada tramo con su huella; avisa del que falla',async()=>{
 const g=gestion({rejectFrom:'E00-P01'});await openPrep(g);
 g.api.prepAisle('D');g.api.prepName('Inventario ficticio 2026');for(const u of ['u1','u2','u3','u4'])g.api.prepPerson(u);g.api.prepPair('u3','u4');await tick();
 g.confirm(false);assert.equal(await g.api.prepRun(),false);assert.equal(g.writes().length,0,'cancelar no crea nada');
 g.confirm(true);await g.api.prepRun();await tick();
 const w=g.writes();
 assert.deepEqual(w[0].body,{name:'Inventario ficticio 2026',kind:'annual',status:'draft',created_by:'a-1'});
 assert.equal(w[1].method,'PATCH');assert.match(w[1].p,/campaigns\?id=eq\.camp-new/);assert.equal(w[1].body.status,'active');
 const assigns=w.filter(c=>c.p.startsWith('/rest/v1/rpc/assign_segment')).map(c=>c.body);
 assert.deepEqual(assigns.map(b=>[b.p_from,b.p_to,b.p_cycle,b.p_operator,b.p_partner,b.p_fingerprint,b.p_campaign]),[
  ['A00-P01','A02-P03',1,'u1',null,'fp-A00-P01','camp-new'],['A02-P04','A02-P04',1,'u2',null,'fp-A02-P04','camp-new'],['B00-P01','B01-P04',1,'u2',null,'fp-B00-P01','camp-new'],
  ['E00-P01','E00-P02',1,'u2',null,'fp-E00-P01','camp-new'],['E00-P03','E02-P04',1,'u3','u4','fp-E00-P03','camp-new']]);
 assert.match(g.last(),/Inventario «Inventario ficticio 2026» abierto: 4 de 5 tramos asignados \(32 ubicaciones\)\. Faltan por asignar en «Tramos»: E00-P01→E00-P02: Operario Dos no está habilitado/);
 assert.equal(g.api.prepState().name,'','formulario limpio después');
});

test('8 · si no se puede abrir, lo dice y no asigna tramos; con campaña activa no deja preparar otra',async()=>{
 let g=gestion({failOpen:true});await openPrep(g);
 g.api.prepName('Inventario ficticio 2026');g.api.prepPerson('u1');await tick();await g.api.prepRun();await tick();
 assert.match(g.last(),/creada en borrador, pero no se pudo abrir/);
 assert.equal(g.writes().filter(c=>/assign_segment/.test(c.p)).length,0);
 g=gestion({active:true});await openPrep(g);
 assert.match(g.last(),/Ya hay una campaña activa \(«Anual en curso»\)\. Ciérrala en «Campañas» antes de preparar otra/);
 assert.doesNotMatch(g.last(),/prepRun/);
});
