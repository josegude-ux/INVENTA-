'use strict';
// INVENTA 0.33.0 · Gestión → Campañas: «Eliminar campaña» (CP000-045). Supabase simulado, datos ficticios.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const wm=fs.readFileSync(path.join(root,'warehouse-management.js'),'utf8');
const FUTURE=()=>Math.floor(Date.now()/1000)+3600;
const CAMPS=[{id:'00000000-0000-4000-8000-00000000ca01',name:'Inventario ficticio',kind:'annual',status:'active',created_at:'2026-11-30T10:00:00Z'},
             {id:'00000000-0000-4000-8000-00000000ca02',name:'Prueba cerrada',kind:'micro',status:'closed',created_at:'2026-11-20T10:00:00Z'}];
const tick=async()=>{for(let i=0;i<6;i++)await new Promise(r=>setImmediate(r));};

function mgmt(opts={}){
 const calls=[],html=[];let answer=opts.answer;
 const store=new Map([['visura-inventa-auth-v2',JSON.stringify({access_token:'t',refresh_token:'r',expires_at:FUTURE(),user:{id:'u-1'}})]]);
 const fetch=async(url,o={})=>{
  const p=url.replace(/^https:\/\/[^/]+/,''),method=o.method||'GET';calls.push({p,method,body:o.body});
  const reply=(status,data)=>({ok:status<400,status,text:async()=>JSON.stringify(data)});
  if(/^\/rest\/v1\/profiles\?user_id=eq\./.test(p))return reply(200,[{user_id:'u-1',role:opts.role||'admin',enabled:true,display_name:'Admin ficticio'}]);
  if(p.startsWith('/rest/v1/rpc/delete_campaign')){
   if(opts.serverError)return reply(403,{code:'42501',message:'Solo Administración puede eliminar campañas'});
   const b=JSON.parse(o.body);const c=CAMPS.find(x=>x.id===b.p_campaign);
   return reply(200,{campaign_id:c.id,name:c.name,status:c.status,kind:c.kind,deleted:{assignments:33,segment_locations:33,segments:1,counts:1,movements:0,stock_snapshot:0,incidents:0,campaigns:1}});
  }
  if(p.startsWith('/rest/v1/campaigns'))return reply(200,CAMPS);
  return reply(200,[]);
 };
 const doc={getElementById:id=>({value:'',textContent:''}),createElement:()=>({click(){},remove(){}}),body:{appendChild(){}}};
 const listeners={};const win={location:{href:'https://example.invalid/INVENTA-/'},history:{replaceState(){}},addEventListener:(k,f)=>{listeners[k]=f;}};
 const prompts=[];
 const factory=new Function('window','document','fetch','localStorage','crypto','place','go','managerUser','consultUser','screen','confirm','homeIcon','URL','Blob','setTimeout','prompt',wm+';\nreturn window.INVENTA_MGMT;');
 const api=factory(win,doc,fetch,{getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},{randomUUID:()=>'id'},
  h=>html.push(h),()=>{},'','','management',()=>true,n=>'<svg data-icon="'+n+'"></svg>',{createObjectURL:()=>'blob:x',revokeObjectURL(){}},function(){},()=>{},
  (msg)=>{prompts.push(msg);return answer;});
 return {api,calls,html,prompts,last:()=>html.at(-1)||'',setAnswer:v=>answer=v,
  boot:async()=>{listeners.DOMContentLoaded&&listeners.DOMContentLoaded();await tick();},
  rpc:()=>calls.filter(c=>c.p.startsWith('/rest/v1/rpc/delete_campaign'))};
}
async function campaigns(h){await h.boot();h.api.open('campaigns');await tick();}

test('1 · Administración ve «Eliminar campaña» en cada campaña, también la activa',async()=>{
 const h=mgmt();await campaigns(h);
 const t=h.last();
 assert.match(t,/Eliminar campaña: Inventario ficticio/);
 assert.match(t,/Eliminar campaña: Prueba cerrada/);
 assert.match(t,/class="vis-button-secondary management-danger" onclick="INVENTA_MGMT\.deleteCampaign\('00000000-0000-4000-8000-00000000ca01'\)"/);
});

test('2 · Supervisión no ve el botón ni puede llamar a la función desde la app',async()=>{
 const h=mgmt({role:'supervisor',answer:'Inventario ficticio'});await campaigns(h);
 assert.doesNotMatch(h.last(),/Eliminar campaña/);
 assert.equal(h.api.deleteCampaign('00000000-0000-4000-8000-00000000ca01'),false);
 assert.equal(h.rpc().length,0);assert.equal(h.prompts.length,0);
});

test('3 · cancelar o escribir otro nombre no llama al servidor',async()=>{
 const h=mgmt({answer:null});await campaigns(h);
 assert.equal(h.api.deleteCampaign('00000000-0000-4000-8000-00000000ca01'),false);
 assert.match(h.prompts[0],/Eliminar la campaña «Inventario ficticio» \(ACTIVA\)/);
 assert.match(h.prompts[0],/No se puede deshacer/);assert.match(h.prompts[0],/Escribe el nombre exacto/);
 h.setAnswer('inventario ficticio');assert.equal(h.api.deleteCampaign('00000000-0000-4000-8000-00000000ca01'),false);await tick();
 assert.equal(h.rpc().length,0);
 assert.match(h.last(),/No se ha eliminado: el nombre escrito no coincide exactamente con «Inventario ficticio»/);
});

test('4 · nombre exacto: llama a rpc/delete_campaign por POST y muestra el resumen',async()=>{
 const h=mgmt({answer:'Inventario ficticio'});await campaigns(h);
 await h.api.deleteCampaign('00000000-0000-4000-8000-00000000ca01');await tick();
 const r=h.rpc();assert.equal(r.length,1);assert.equal(r[0].method,'POST');
 assert.deepEqual(JSON.parse(r[0].body),{p_campaign:'00000000-0000-4000-8000-00000000ca01',p_confirm:'Inventario ficticio'});
 assert.match(h.last(),/Campaña «Inventario ficticio» eliminada: 1 recuentos, 33 asignaciones, 1 tramos, 33 ubicaciones de tramo, 0 movimientos, 0 líneas de teórico, 0 incidencias\./);
 assert.ok(!h.calls.some(c=>c.method==='DELETE'),'nunca se borra la tabla directamente');
});

test('5 · si el servidor lo rechaza, se avisa y no se da por borrada',async()=>{
 const h=mgmt({answer:'Prueba cerrada',serverError:true});await campaigns(h);
 await h.api.deleteCampaign('00000000-0000-4000-8000-00000000ca02');await tick();
 assert.match(h.last(),/No se ha podido guardar: Solo Administración puede eliminar campañas/);
 assert.doesNotMatch(h.last(),/eliminada:/);
});

test('6 · la migración cumple CP000-045 (comprobación de texto)',()=>{
 const sql=fs.readFileSync(path.join(root,'supabase/visura-unificado-pendiente/20261130180000_inventa_borrar_campana.sql'),'utf8');
 assert.match(sql,/security definer\s+set search_path = ''/);
 assert.match(sql,/inventa_internal\.is_admin\(\)/);assert.doesNotMatch(sql,/inventa\.is_admin\(/);
 assert.match(sql,/revoke execute on function inventa\.delete_campaign\(uuid, text\) from public, anon;/);
 assert.match(sql,/grant execute on function inventa\.delete_campaign\(uuid, text\) to authenticated;/);
 const order=['inventa.assignments','inventa.segment_locations','inventa.segments where','inventa.counts','inventa.movements','inventa.stock_snapshot','inventa.incidents','inventa.campaigns where'].map(t=>sql.indexOf('delete from '+t));
 assert.ok(order.every(i=>i>0),'borra todas las tablas');
 assert.deepEqual([...order].sort((a,b)=>a-b),order,'en el orden fijado por 000');
 assert.ok(sql.indexOf("p_confirm <> c.name")<order[0],'comprueba la confirmación antes de borrar nada');
 assert.match(sql,/insert into inventa\.audit_events/);
});
