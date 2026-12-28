'use strict';
// INVENTA 0.40.0 · Recuento sencillo: elegir pasillo, confirmar y contar (Supabase simulado con estado, datos ficticios).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const rc=read('real-counts.js'),wm=read('warehouse-management.js'),P=require('../prepare-plan.js'),D=require('../progress-diff.js');
const tick=async()=>{for(let i=0;i<25;i++)await new Promise(r=>setImmediate(r));};
const LOCS=['B01-P01','C01-P01','C01-P02','C02-P01','CADCAP'].map(code=>({code,enabled:true}));
const PEOPLE=[{user_id:'me',display_name:'Admin ficticio',role:'admin',enabled:true},{user_id:'u2',display_name:'Operaria Dos',role:'operator',enabled:true}];

function app(opts={}){
 const role=opts.role||'admin',db={campaigns:opts.campaigns||[],segments:[],assignments:[],counts:[]},writes=[],reads=[],html=[],foot=[],went=[],confirms=[];
 const store=new Map([['visura-inventa-auth-v2',JSON.stringify({access_token:'t',refresh_token:'r',expires_at:Math.floor(Date.now()/1000)+3600,user:{id:'me'}})]]);
 let n=0,answer=true;
 const active=()=>db.campaigns.find(c=>c.status==='active');
 const fetch=async(url,o={})=>{
  const p=decodeURIComponent(url.replace(/^https:\/\/[^/]+/,'')),method=o.method||'GET',b=o.body?JSON.parse(o.body):null;
  const ok=d=>({ok:true,status:200,text:async()=>JSON.stringify(d)}),bad=(s,d)=>({ok:false,status:s,text:async()=>JSON.stringify(d)});
  if(method!=='GET')writes.push({p,method,b});else reads.push(p);
  const t=/^\/rest\/v1\/([^?]*)/.exec(p);const table=t&&t[1];
  if(table==='profiles')return ok(/user_id=eq\./.test(p)?[{...PEOPLE[0],role}]:PEOPLE);
  if(table==='locations')return ok(/offset=0/.test(p)?LOCS:[]);
  if(table==='bc_import_current')return ok(opts.noStock?[]:[{import_id:'i1',updated_at:opts.importedAt||new Date().toISOString()}]);
  if(table==='bc_import_lines')return ok(/offset=0/.test(p)?[{location_code:'C01-P01',product_code:'ART-1',description:'Cerveza ficticia',unit:'CAJA',quantity:6},{location_code:'C01-P01',product_code:'ART-1',description:'Cerveza ficticia',unit:'CAJA',quantity:4}]:[]);
  if(table==='campaigns'){
   if(method==='POST'){const c={id:'c'+(db.campaigns.length+1),...b};db.campaigns.push(c);return ok([c]);}
   if(method==='PATCH'){const c=db.campaigns.find(x=>p.includes('id=eq.'+x.id));Object.assign(c,b);return ok([c]);}
   return ok(/status=eq\.active/.test(p)?db.campaigns.filter(c=>c.status==='active'):/status=eq\.closed/.test(p)?db.campaigns.filter(c=>c.status==='closed'):db.campaigns);}
  const inside=(f,t2)=>LOCS.map(l=>l.code).filter(c=>P.shape(c)===P.shape(f)&&P.cmp(c,f)>=0&&P.cmp(c,t2)<=0);
  if(table==='rpc/preview_segment'){const codes=inside(b.p_from,b.p_to),taken=db.assignments.filter(a=>codes.includes(a.location_code));
   return ok({total:codes.length,fingerprint:'fp',conflicts:{count:taken.length,items:taken.map(a=>({location_code:a.location_code,people:'Operaria Dos'}))}});}
  if(table==='rpc/assign_segment'){db.segments.push({id:'s'+(++n),campaign_id:b.p_campaign});inside(b.p_from,b.p_to).forEach(c=>db.assignments.push({id:'a-'+c,campaign_id:b.p_campaign,location_code:c,operator_id:b.p_operator}));return ok({segment_id:'s'+n});}
  if(table==='segments')return ok(/cycle=eq\.2/.test(p)?[]:db.segments);
  if(table==='assignments')return ok(db.assignments.filter(a=>!/operator_id=eq\./.test(p)||a.operator_id==='me').map(a=>({...a,campaigns:active()})));
  if(table==='rpc/location_articles')return ok({cycle:1,source:'bc_current',articles:/C01-P01/.test(p)?['L1','L2','L3'].map(lot=>({product_code:'ART-1',description:'Cerveza ficticia',unit:'CAJA',lot,counted:false})):[]});
  if(table==='counts'){if(method==='POST'){db.counts.push({id:'k'+db.counts.length,cycle:1,created_at:new Date().toISOString(),...b});return ok([b]);}return ok(db.counts);}
  return opts.other?bad(500,{}):ok([]);
 };
 const els=new Map(),el=id=>{if(!els.has(id))els.set(id,{value:'',textContent:'',dataset:{},setAttribute(){},removeAttribute(){}});return els.get(id);};
 const w={location:{href:'https://example.invalid/'},history:{replaceState(){}},navigator:{},INVENTA_PLAN:P,INVENTA_DIFF:D,confirm:t=>{confirms.push(t);return answer;}};
 const listeners={};w.addEventListener=(k,f)=>{listeners[k]=f;};
 const ctx=vm.createContext({window:w,document:{getElementById:el,addEventListener(){}},localStorage:{getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
  crypto:{randomUUID:()=>'m'+(++n)},fetch,confirm:w.confirm,prompt:()=>null,place:(h,f)=>{html.push(h);foot.push(f||'');},go:s=>{went.push(s);if(s==='management')w.INVENTA_MGMT.render();},homeIcon:()=>'<svg></svg>',managerUser:'',consultUser:'',screen:'',setTimeout,clearTimeout,URL,URLSearchParams,Blob});
 vm.runInContext(wm,ctx);vm.runInContext(rc,ctx);
 return {w,db,writes,reads,confirms,went,set:(id,v)=>{el(id).value=v;},last:()=>html.at(-1),foot:()=>foot.at(-1),answer:v=>answer=v,
  boot:async()=>{listeners.DOMContentLoaded();await tick();await w.INVENTA_REAL.open();await tick();}};
}

test('1 · empezar: tocar la letra crea, abre y asigna solo ese pasillo, y entra en su primera ubicación',async()=>{
 const a=app();await a.boot();
 assert.match(a.last(),/¿Qué pasillo vas a contar\?/);assert.match(a.last(),/Contar el pasillo C, 3 ubicaciones/);
 assert.doesNotMatch(a.last(),/OTROS/);assert.match(a.last(),/Stock de BC cargado el/);
 assert.equal(await a.w.INVENTA_REAL.start('C'),true);await tick();
 assert.deepEqual(a.confirms,['¿Empezar a contar el pasillo C? (3 ubicaciones)']);
 assert.equal(a.db.campaigns.length,1);assert.equal(a.db.campaigns[0].status,'active');assert.equal(a.db.campaigns[0].kind,'micro');
 assert.deepEqual(a.db.assignments.map(x=>x.location_code),['C01-P01','C01-P02','C02-P01']);
 assert.equal(a.w.INVENTA_REAL.view(),'location');assert.match(a.last(),/C01-P01/);
});

test('2 · cancelar no crea nada; un recuento abierto y vacío se aprovecha en vez de duplicarlo',async()=>{
 const a=app({campaigns:[{id:'c0',name:'Pasillo C',status:'active'}]});await a.boot();
 a.answer(false);assert.equal(await a.w.INVENTA_REAL.start('C'),false);assert.equal(a.writes.length,0);
 a.answer(true);await a.w.INVENTA_REAL.start('C');assert.equal(a.db.campaigns.length,1);assert.equal(a.db.assignments[0].campaign_id,'c0');
 const w=a.writes.length;assert.equal(await a.w.INVENTA_REAL.start('C'),true);assert.equal(a.writes.length,w,'el pasillo propio se abre, no se vuelve a asignar');
});

test('3 · un artículo con varios lotes sale una vez; se escribe la cantidad y se guarda, en cajas',async()=>{
 const a=app();await a.boot();await a.w.INVENTA_REAL.start('C');await tick();
 assert.equal((a.last().match(/INVENTA_REAL\.choose\(/g)||[]).length,1);
 a.w.INVENTA_REAL.choose(0);assert.match(a.last(),/cajas, no botellas/);assert.doesNotMatch(a.last(),/Uds\/caja/);
 a.set('realQty','1a');assert.equal(await a.w.INVENTA_REAL.save(),false);
 a.set('realQty','5');a.set('realFactor0','1');a.set('realFactor1','10');a.set('realFactor2','');
 assert.equal(await a.w.INVENTA_REAL.save(),false,'palé a medias: no se guarda sin avisar');assert.equal(a.db.counts.length,0);
 a.set('realFactor2','6');assert.equal(await a.w.INVENTA_REAL.save(),true);
 assert.equal(a.db.counts.length,1);assert.equal(a.db.counts[0].quantity,65);
 assert.deepEqual(JSON.parse(JSON.stringify(a.db.counts[0].entries)),[{type:'pallet',factors:[1,10,6,1],quantity:60},{type:'units',quantity:5}]);
});

test('4 · encargar a otra persona y conflicto si ya lo tiene alguien',async()=>{
 const a=app();await a.boot();a.w.INVENTA_REAL.quickWho('u2');await a.w.INVENTA_REAL.start('C');await tick();
 assert.ok(a.db.assignments.every(x=>x.operator_id==='u2'));assert.match(a.last(),/Pasillo C encargado a Operaria Dos/);
 assert.equal(await a.w.INVENTA_REAL.start('C'),false);assert.match(a.last(),/ya lo tiene Operaria Dos/);
});

test('5 · terminar: cierra y las diferencias siguen a la vista; avisa si después cambia el stock de BC',async()=>{
 const a=app();await a.boot();await a.w.INVENTA_REAL.start('C');await tick();
 a.w.INVENTA_REAL.choose(0);a.set('realQty','8');await a.w.INVENTA_REAL.save();await tick();
 assert.equal(a.w.INVENTA_REAL.results(),true);await tick();
 assert.match(a.last(),/Terminar recuento/);assert.match(a.last(),/BC 10 · 8/);
 a.w.INVENTA_MGMT.finishCount();await tick();
 assert.match(a.confirms.at(-1),/Quedan 2 ubicaciones sin terminar/);assert.equal(a.db.campaigns[0].status,'closed');
 assert.match(a.last(),/Recuento terminado el/);assert.match(a.last(),/BC 10 · 8/);assert.doesNotMatch(a.last(),/2º recuento<\/label>|Terminar recuento<\/button>/);
});

test('6 · stock viejo o ausente se avisa; Supervisión sin recuento abierto no puede empezar',async()=>{
 let a=app({importedAt:new Date(Date.now()-3*864e5).toISOString()});await a.boot();assert.match(a.last(),/Tiene más de un día/);
 a=app({noStock:true});await a.boot();assert.match(a.last(),/No hay stock de BC cargado/);
 a=app({role:'supervisor'});await a.boot();assert.doesNotMatch(a.last(),/¿Qué pasillo vas a contar/);assert.match(a.last(),/No hay ningún inventario abierto/);
 await assert.rejects(a.w.INVENTA_MGMT.quickStart('C'),/Solo Administración/);
});

test('7 · teórico: Administración lo ve con los lotes sumados y la fecha; Supervisión ni lo ve ni lo pide',async()=>{
 const asked=a=>a.reads.filter(p=>/bc_import_lines|stock_snapshot/.test(p)).length;
 let a=app();await a.boot();await a.w.INVENTA_REAL.start('C');await tick();
 assert.match(a.last(),/Teórico: 10 CAJA/);assert.match(a.last(),/Stock teórico del Excel cargado el/);assert.ok(asked(a)>0);
 a.w.INVENTA_REAL.choose(0);assert.match(a.last(),/Teórico: 10 CAJA/);
 a=app({role:'supervisor',campaigns:[{id:'c0',name:'R',status:'active'}]});await a.boot();await a.w.INVENTA_REAL.start('C');await tick();
 assert.equal(a.w.INVENTA_REAL.view(),'location');assert.match(a.last(),/ART-1/);assert.doesNotMatch(a.last(),/Teórico: /);assert.match(a.last(),/Stock teórico oculto/);assert.equal(asked(a),0);
});
