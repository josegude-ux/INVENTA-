/* INVENTA: authenticated counts, individual or in pair («Mi tramo»). Demo data never enters this queue.
   Pair rule: one phone, one count. The author of each entry is whoever has the session open;
   the server fills in the partner from the active tramo. Relevo = send pending, the other person signs in.
   0.40.0 · Managers start a count here: pick the aisle, confirm and count. No tramo/campaign vocabulary needed.
   0.37.0 · «Avisar de una incidencia»: quick sheet, offline queue without duplicates and «Mis avisos».
   0.38.0 · «Mis avisos»: resolved first with the supervisor's note.
   0.32.10 · Loose units first; full pallets in an optional drop-down.
   0.32.9 · «Los pendientes no están (0)», states Contada / En curso / Pendiente and jump to the next pending location.
   0.32.8 · «Otro artículo» searches the catalogue; permanent server rejections are set aside; pallet data remembered per article.
   0.32.7 · Same route and look as the consultation: pasillo → ubicación → artículo → recuento.
   No lot field, no BC stock, pallet calculator by notes («apuntes») with a running total. */
(function(root){
'use strict';
var visible=false,busy=false,serial=0,assignments=[],counts=[],segments=[],message='',lastRead='',diagnostic='',diagnosticBusy=false,diagnosticSerial=0;
var articles=null,articleSerial=0;
/* Navigation and the count in progress (memory only; the queue is what persists). */
var view='aisles',aisleSel='',current='',article=null,notes=[],calc=['','','',''],loose='';
/* 0.32.8 · «Otro artículo»: búsqueda en el catálogo (solo lectura). */
var search={q:'',loading:false,error:'',list:[]},searchSerial=0,searchTimer=null;
/* 0.32.9 · Artículos ya leídos de cada ubicación (por asignación) y aviso de ubicación completa. */
var known={},notice='';
/* 0.35.2 · Campaña activa visible para el operario (RLS: solo la activa); null = no hay inventario abierto. */
var activeCampaign=undefined;
/* 0.32.10 · Desplegable de palés: abierto si el artículo ya se contó con palés en este móvil o si se abre a mano. */
var palletOpen=false;
/* 0.37.0 · Avisar de una incidencia: hoja rápida, cola propia sin conexión y «Mis avisos» de la ubicación. */
var sheet=null,myIncidents=null,incSerial=0;
/* 0.40.0 · Empezar un recuento por pasillo (Supervisión y Administración). quick: datos leídos; quickWho: quién cuenta. */
var quick=null,quickWho='',quickBusy=false,quickNote='';
/* Unidades que se cuentan enteras: una caja es 1, no sus botellas. */
var WHOLE={CAJA:'Cajas',PACK:'Packs',BARRIL:'Barriles'};
function wholeUnit(){return WHOLE[String(article&&article.unit||'').trim().toUpperCase()]||'';}
function isManager(){return !!(m().isManager&&m().isManager());}
var MOTIVES=[{id:'blocked',category:'location',label:'Ubicación inaccesible',icon:'map-pin'},{id:'damaged',category:'other',label:'Producto dañado',icon:'package'},
 {id:'barcode',category:'barcode',label:'Código ilegible',icon:'scan-barcode'},{id:'mixed',category:'difference',label:'Artículos mezclados',icon:'refresh-cw'},
 {id:'missing',category:'missing',label:'No encuentro el artículo',icon:'search'},{id:'other',category:'other',label:'Otro motivo',icon:'pencil'}];
var INC_STATE={open:'Abierta',review:'En revisión',resolved:'Resuelta'};
function m(){return root.INVENTA_MGMT;}
function esc(x){return String(x==null?'':x).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function js(x){return esc(JSON.stringify(String(x==null?'':x)));}
function value(id){var el=document.getElementById(id);return el?String(el.value==null?'':el.value).trim():'';}
function key(uid){return 'inventa-count-outbox-v1:'+uid;}
function read(uid){var rows=JSON.parse(localStorage.getItem(key(uid))||'[]');if(!Array.isArray(rows))throw Error('Cola local dañada; conserva los datos y contacta con Administración.');return rows;}
function write(uid,rows){localStorage.setItem(key(uid),JSON.stringify(rows));}
/* 0.32.8 · Apuntes que el servidor rechaza para siempre (artículo inexistente, dato no válido): se apartan
   para que no bloqueen la cola y el usuario decide. Nunca se borran solos. */
function rkey(uid){return 'inventa-count-rejected-v1:'+uid;}
function ikey(uid){return 'inventa-incident-outbox-v1:'+uid;}
function readInc(uid){try{var r=JSON.parse(localStorage.getItem(ikey(uid))||'[]');return Array.isArray(r)?r:[];}catch(e){return [];}}
function writeInc(uid,rows){localStorage.setItem(ikey(uid),JSON.stringify(rows));}
function readRejected(uid){try{var r=JSON.parse(localStorage.getItem(rkey(uid))||'[]');return Array.isArray(r)?r:[];}catch(e){return [];}}
function writeRejected(uid,rows){localStorage.setItem(rkey(uid),JSON.stringify(rows));}
function permanent(e){return !!e&&(e.kind==='reference'||e.kind==='invalid');}
/* 0.32.8 · Datos del palé recordados por artículo, solo en este móvil. */
function pkey(uid){return 'inventa-pallet-v1:'+uid;}
function palletMemory(){var uid=m().getUserId();if(!uid)return {};try{var x=JSON.parse(localStorage.getItem(pkey(uid))||'{}');return x&&typeof x==='object'&&!Array.isArray(x)?x:{};}catch(e){return {};}}
function rememberPallet(product,f){var uid=m().getUserId();if(!uid||!product)return;try{var x=palletMemory();x[product]=f.slice(1,4);localStorage.setItem(pkey(uid),JSON.stringify(x));}catch(e){}}
function canonical(x){if(Array.isArray(x))return x.map(canonical);if(x&&typeof x==='object'){var out={};Object.keys(x).sort().forEach(function(k){out[k]=canonical(x[k]);});return out;}return x;}
function payloadEqual(a,b){
 return ['campaign_id','location_code','product_code','lot','quantity','actor_id','previous_id','correction_reason','client_mutation_id'].every(function(k){return (a[k]??null)===(b[k]??null);})&&JSON.stringify(canonical(a.entries))===JSON.stringify(canonical(b.entries));
}
/* Numbers typed on a phone: comma or dot, never negative, at most three decimals. */
function parse(v){var s=String(v==null?'':v).trim().replace(/\s/g,'').replace(',','.');if(!s||!/^\d*\.?\d*$/.test(s)||s==='.')return NaN;return Number(s);}
function round3(n){return Math.round(n*1000)/1000;}
function fmt(n){return round3(n).toLocaleString('es-ES');}
function icon(n,s){s=s||20;return '<svg class="vis-icon" width="'+s+'" height="'+s+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><use href="#vis-icon-'+n+'"/></svg>';}
async function flush(){
 var uid=m().getUserId();if(!uid)throw Error('Inicia sesión para sincronizar.');
 var run=async function(){
  if(busy)return;busy=true;
  try{
   await m().refreshProfile();
   if(!m().isAuthenticated()||m().getUserId()!==uid)throw Error('Cuenta no habilitada. La cola se conserva en este dispositivo.');
   var batch=read(uid),rejected=0;
   for(var item of batch){
    if(m().getUserId()!==uid)throw Error('La sesión cambió; envío detenido.');
    var body=item.body;
    try{await m().realApi('counts','', 'POST',body);}
    catch(e){
     if(permanent(e)){
      // Never retried and never dropped: moved aside with the reason so the rest of the queue goes on.
      var r=readRejected(uid);r.push({body:body,queued_at:item.queued_at,rejected_at:new Date().toISOString(),reason:e.message,kind:e.kind});writeRejected(uid,r);
      write(uid,read(uid).filter(function(x){return x.body.client_mutation_id!==body.client_mutation_id;}));rejected++;continue;
     }
     // A lost response can mean the server already committed. Confirm exact identity and payload.
     if(e.status!==409)throw e;
     var saved=await m().realApi('counts','select=*&client_mutation_id=eq.'+encodeURIComponent(body.client_mutation_id));
     if(saved.length!==1||!payloadEqual(saved[0],body))throw Error('Conflicto: otro recuento corrigió el original o la clave ya tiene otros datos. Conservado para revisión.');
    }
    write(uid,read(uid).filter(function(x){return x.body.client_mutation_id!==body.client_mutation_id;}));
   }
   var incNote=await flushIncidents(uid);
   message=rejected?rejected+(rejected===1?' recuento rechazado por el servidor; revísalo en «Rechazados».':' recuentos rechazados por el servidor; revísalos en «Rechazados».'):incNote||'Envíos confirmados por el servidor.';
  }finally{busy=false;}
 };
 if(root.navigator&&root.navigator.locks)return root.navigator.locks.request('inventa-count-sync:'+uid,run);
 return run();
}
/* Avisos pendientes de enviar. La tabla de incidencias no tiene clave antiduplicados: antes de reenviar un aviso
   que ya se intentó (la respuesta pudo perderse con el envío hecho), se busca uno propio idéntico creado desde
   que se puso en cola; si existe, se da por enviado y no se duplica. */
async function flushIncidents(uid){
 var note='';
 for(var item of readInc(uid)){
  var b=item.body;
  if(item.tries){
   var q='select=id&reported_by=eq.'+encodeURIComponent(uid)+'&campaign_id=eq.'+encodeURIComponent(b.campaign_id)+'&location_code=eq.'+encodeURIComponent(b.location_code)+'&category=eq.'+encodeURIComponent(b.category)
    +'&description=eq.'+encodeURIComponent(b.description)+(b.product_code?'&product_code=eq.'+encodeURIComponent(b.product_code):'&product_code=is.null')+'&created_at=gte.'+encodeURIComponent(item.queued_at)+'&limit=1';
   var found=await m().realApi('incidents',q);
   if(Array.isArray(found)&&found.length){writeInc(uid,readInc(uid).filter(function(x){return x.id!==item.id;}));continue;}
  }
  writeInc(uid,readInc(uid).map(function(x){return x.id===item.id?Object.assign({},x,{tries:(x.tries||0)+1}):x;}));
  try{await m().realApi('incidents','','POST',b);}
  catch(e){
   if(permanent(e)){writeInc(uid,readInc(uid).filter(function(x){return x.id!==item.id;}));note='Un aviso no lo aceptó el servidor ('+e.message+'). Vuelve a enviarlo.';continue;}
   throw e;
  }
  writeInc(uid,readInc(uid).filter(function(x){return x.id!==item.id;}));
 }
 return note;
}
function pendingCount(){var uid=m().getUserId();try{return uid?read(uid):[];}catch(e){return null;}}
function status(){
 if(!visible)return;
 var e=document.getElementById('realSyncStatus'),d=document.getElementById('realDiagStatus'),uid=m().getUserId(),pending=0;
 try{pending=uid?read(uid).length:0;}
 catch(error){pending='?';message='Cola local inaccesible. No se ha borrado ningún registro.';}
 if(e){e.textContent=pending+' pendientes · '+message;e.title=pending+' pendientes en este dispositivo · '+message;if(e.dataset)e.dataset.tone=pending===0&&(message==='Lectura actualizada.'||message==='Envíos confirmados por el servidor.')?'ok':'warn';}
 if(d)d.textContent=diagnostic||'Comprobación de acceso pendiente.';
}
function isPair(){return segments.some(function(s){return !!s.partner_id;});}
function cycleName(c){return Number(c)===2?'Segundo recuento (ciego)':'Primer recuento';}
/* Orden de recorrido: posición dentro de su tramo; lo que no es de un tramo va al final. */
function order(){var pos={};segments.forEach(function(s,si){(s.locations||[]).forEach(function(l){pos[s.campaign_id+'|'+l.code]=si*100000+l.position;});});return pos;}
function sortedAssignments(){var pos=order();return assignments.slice().sort(function(a,b){var x=pos[a.campaign_id+'|'+a.location_code],y=pos[b.campaign_id+'|'+b.location_code];x=x==null?1e9:x;y=y==null?1e9:y;return x-y||String(a.location_code).localeCompare(String(b.location_code));});}
function nextPending(s){return (s.locations||[]).filter(function(l){return !l.counted;});}
/* Pasillo como en la consulta: letra A–T seguida de dígitos y guion; el resto va a «Otras ubicaciones». */
function aisleOf(code){var c=String(code||'').trim().toUpperCase();return /^[A-T][0-9]{2,}[-_]/.test(c)?c.charAt(0):'OTROS';}
function latest(){return counts.filter(function(c){return !counts.some(function(n){return n.previous_id===c.id;});});}
function queuedFor(a,product){var q=pendingCount()||[];return q.filter(function(x){return x.body.campaign_id===a.campaign_id&&x.body.location_code===a.location_code&&(product==null||x.body.product_code===product);});}
function locationCounted(a){
 var seg=false;segments.forEach(function(s){if(s.campaign_id===a.campaign_id)(s.locations||[]).forEach(function(l){if(l.code===a.location_code&&l.counted)seg=true;});});
 return seg||counts.some(function(c){return c.campaign_id===a.campaign_id&&c.location_code===a.location_code;})||queuedFor(a).length>0;
}
/* 0.32.9 · Estado real: «Contada» solo con todos sus artículos contados; «En curso» si faltan algunos.
   Sin la lista de artículos leída en este móvil se usa lo que dice el servidor (algún recuento = contada). */
function locationState(a){
 var list=known[a.id];
 if(Array.isArray(list)&&list.length){var n=list.filter(function(p){return articleCounted(a,p);}).length;return n===list.length?'ok':n?'part':'pend';}
 return locationCounted(a)?'ok':'pend';
}
var STATE={ok:'Contada',part:'En curso',pend:'Pendiente'};
function isDone(a){return locationState(a)==='ok';}
function byId(id){return assignments.find(function(x){return x.id===id;});}
function currentAssignment(){return byId(current);}
function tramoTitle(s){var a=aisleOf(s.from);return a!=='OTROS'&&a===aisleOf(s.to)?'Pasillo '+a+' · '+s.from+' → '+s.to:'Mi tramo · '+s.from+' → '+s.to;}
function tramoCard(s){
 var done=(s.locations||[]).filter(function(l){return l.counted;}).length,total=(s.locations||[]).length,next=nextPending(s);
 var people=s.partner_id?'Pareja: '+(s.me_name||'Tú')+' + '+(s.partner_name||'Sin nombre'):'Individual: '+(s.me_name||'Tú');
 return '<section class="real-counts-card real-tramo vis-card" aria-label="'+esc('Mi tramo '+s.from+' a '+s.to)+'"><h2>'+esc(tramoTitle(s))+'</h2>'
  +'<p class="real-counts-help vis-help">'+esc(cycleName(s.cycle)+' · '+(s.campaign_name||'')+' · '+people)+'</p>'
  +'<progress class="segment-progress" max="'+esc(total)+'" value="'+esc(done)+'" aria-label="'+esc('Avance de '+s.from+' a '+s.to)+'"></progress>'
  +'<p class="real-counts-help vis-help">'+esc(done+' de '+total+' ubicaciones con recuento'+(next.length?' · siguiente: '+next[0].code:' · completo'))+'</p>'
  +(next.length?'<button type="button" class="vis-button-primary" onclick="INVENTA_REAL.pick('+js(s.campaign_id)+','+js(next[0].code)+')">'+icon('arrow-right')+' '+esc('Ir a la siguiente: '+next[0].code)+'</button>':'')
  +(s.partner_id?'<p class="real-counts-help vis-help">Cada apunte queda a nombre de quien tiene la sesión abierta. Para el relevo, envía lo pendiente y que '+esc(s.partner_name||'tu pareja')+' inicie sesión en este móvil.</p><button type="button" class="vis-button-secondary" onclick="INVENTA_REAL.handover()">'+esc('Relevo: pasar a '+(s.partner_name||'la pareja'))+'</button>':'')
  +'</section>';
}
function item(onclick,lead,title,sub,extraClass){
 return '<button type="button" class="vis-list-item'+(extraClass?' '+extraClass:'')+'" onclick="'+onclick+'"><span class="vis-list-icon">'+lead+'</span><span class="vis-list-copy"><strong>'+title+'</strong><small>'+sub+'</small></span><span class="vis-list-chevron">'+icon('chevron-right')+'</span></button>';
}
function backButton(label){return '<button type="button" class="vis-button-secondary" onclick="INVENTA_REAL.back()">'+icon('arrow-left')+' '+esc(label)+'</button>';}
function searchBox(){
 return '<button type="button" class="vis-button-primary real-scan" onclick="INVENTA_REAL.scan()">'+icon('scan-barcode')+' Escanear ubicación</button>'
  +'<div class="real-field vis-field"><label for="realFindLoc">Buscar ubicación</label><input id="realFindLoc" class="real-field-control vis-control" autocomplete="off" autocapitalize="characters" enterkeyhint="search" placeholder="Código de ubicación, p. ej. K00-P02" oninput="INVENTA_REAL.findLocation(false)" onkeydown="if(event.key===\'Enter\'){event.preventDefault();INVENTA_REAL.findLocation(true);}"></div>';
}
function rejectedCard(){
 var uid=m().getUserId(),r=uid?readRejected(uid):[];if(!r.length)return '';
 return '<section class="vis-card real-rejected" role="alert"><h2>'+icon('triangle-alert')+' Rechazados por el servidor ('+r.length+')</h2><p class="vis-help">No se han guardado. Vuelve a contar el artículo correcto y después descarta el apunte rechazado.</p>'
  +r.map(function(x,i){var b=x.body||{};return '<div class="real-note"><span class="real-note-text"><strong>'+esc(b.location_code+' · '+b.product_code+' · '+fmt(Number(b.quantity)))+'</strong><br><small>'+esc(x.reason||'Rechazado')+'</small></span><button type="button" class="vis-button-secondary real-discard" onclick="INVENTA_REAL.discard('+i+')">Descartar</button></div>';}).join('')+'</section>';
}
function syncCard(){
 var chevron=homeIcon('chevron-down'),refresh=homeIcon('refresh-cw');
 return '<section class="real-counts-card real-sync-card vis-card" aria-label="Sincronización"><div class="real-sync-line"><p id="realSyncStatus" role="status" aria-live="polite"></p><button type="button" class="real-counts-icon vis-icon-button vis-icon-button--outline" onclick="INVENTA_REAL.reload()" aria-label="Actualizar lecturas" title="Actualizar lecturas">'+refresh+'</button></div><button type="button" class="real-counts-secondary vis-button-secondary" onclick="INVENTA_REAL.sync()">Sincronizar y comprobar servidor</button><details class="real-counts-details real-diagnostic vis-accordion"><summary>Diagnóstico'+chevron+'</summary><button type="button" class="real-counts-secondary vis-button-secondary" onclick="INVENTA_REAL.diagnose()">Comprobar acceso REAL · solo lectura</button><p id="realDiagStatus" role="status" aria-live="polite"></p><p class="real-counts-help vis-help">Esta comprobación no guarda recuentos ni modifica la base de datos.</p></details></section>';
}
/* ── 0.40.0 · «¿Qué pasillo vas a contar?» ── */
function canStart(){return isManager()&&(!!activeCampaign||!!(m().isAdmin&&m().isAdmin()));}
function mineAisle(k){return assignments.some(function(a){return aisleOf(a.location_code)===k;});}
/* La fecha del stock de BC a la vista: con un Excel viejo, las diferencias no valen. */
function stockNote(){
 if(quick.importedAt===''||quick.importedAt===undefined)return '<p class="real-nowork-warn">No hay stock de BC cargado: súbelo en «Gestión del almacén → Existencias BC» antes de contar.</p>';
 if(quick.importedAt===null)return '';
 var old=Date.now()-Date.parse(quick.importedAt)>864e5,when=new Date(quick.importedAt).toLocaleString('es-ES',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
 return '<p class="'+(old?'real-nowork-warn':'vis-help')+'">'+esc('Stock de BC cargado el '+when+'.'+(old?' Tiene más de un día: sube un Excel nuevo antes de empezar o saldrán diferencias falsas.':''))+'</p>';
}
function quickHtml(first){
 if(!canStart())return '';
 var body;
 if(!quick||quick.loading)body='<p class="vis-help">Cargando pasillos…</p>';
 else if(quick.error)body='<p class="vis-help" role="alert">'+esc(quick.error)+'</p><button type="button" class="vis-button-secondary" onclick="INVENTA_REAL.reload()">'+icon('refresh-cw')+' Reintentar</button>';
 else{
  var uid=m().getUserId(),others=quick.people.filter(function(p){return p.user_id!==uid;});
  body=stockNote()+(activeCampaign&&activeCampaign.started?'<p class="vis-help">'+esc('Se añade al recuento abierto «'+activeCampaign.name+'».')+'</p>':'')+(others.length?'<div class="vis-field"><label for="realQuickWho">¿Quién cuenta?</label><select class="vis-control" id="realQuickWho" onchange="INVENTA_REAL.quickWho(this.value)"><option value="">Yo</option>'+others.map(function(p){return '<option value="'+esc(p.user_id)+'"'+(quickWho===p.user_id?' selected':'')+'>'+esc(p.display_name||'Sin nombre')+'</option>';}).join('')+'</select></div>':'')
   +'<div class="real-quick-grid">'+quick.aisles.map(function(a){return '<button type="button" class="real-quick-aisle" aria-label="'+esc('Contar el pasillo '+a.key+', '+a.count+' ubicaciones')+'"'+(quickBusy?' disabled':'')+' onclick="INVENTA_REAL.start('+js(a.key)+')"><b>'+esc(a.key)+'</b><small>'+esc(a.count+(a.count===1?' ubicación':' ubicaciones'))+'</small></button>';}).join('')+'</div>'
   +(quickBusy?'<p class="vis-help" role="status">Preparando el recuento…</p>':'');
 }
 if(first)return '<section class="vis-card real-quick"><h2>¿Qué pasillo vas a contar?</h2><p class="vis-help">Toca la letra del pasillo y empieza.</p>'+body+'</section>';
 return '<details class="vis-card real-quick vis-accordion"><summary>Contar otro pasillo'+icon('chevron-down')+'</summary>'+body+'</details>';
}
async function loadQuick(){
 if(!canStart()||!m().quickData||(quick&&quick.aisles))return;
 if(!quick||quick.error)quick={loading:true};
 var uid=m().getUserId();
 try{var d=await m().quickData();if(uid!==m().getUserId())return;quick={aisles:d.aisles,people:d.people,importedAt:d.importedAt};}
 catch(e){quick={error:'No se pudieron leer los pasillos: '+(e&&e.message||'error de conexión')};}
 if(view==='aisles')draw();
}
async function start(k){
 if(quickBusy||!quick||!quick.aisles)return false;
 var uid=m().getUserId(),who=quickWho||uid,mine=who===uid;
 if(mine&&mineAisle(k)){openAisle(k);return true;}
 var a=quick.aisles.find(function(x){return x.key===k;});if(!a)return false;
 var person=mine?null:quick.people.find(function(p){return p.user_id===who;}),name=person&&person.display_name||'';
 if(root.confirm&&!root.confirm(mine?'¿Empezar a contar el pasillo '+k+'? ('+a.count+' ubicaciones)':'¿Encargar el pasillo '+k+' a '+name+'? ('+a.count+' ubicaciones)'))return false;
 quickBusy=true;quickNote='';draw();
 try{
  await m().quickStart(k,who);quickBusy=false;
  if(!mine){quickWho='';quickNote='Pasillo '+k+' encargado a '+name+'. Le aparece en su móvil al entrar en «Hacer inventario».';}
  await reload();
  if(mine){var f=sortedAssignments().filter(function(x){return aisleOf(x.location_code)===k;}),p=f.find(function(x){return !isDone(x);})||f[0];if(p)openLocation(p.id);}
  return true;
 }catch(e){quickBusy=false;await reload();quickNote='No se pudo empezar: '+(e&&e.message||'error de conexión');draw();return false;}
}
function results(){
 var n=(pendingCount()||[]).length;
 if(n){quickNote=n+(n===1?' recuento sigue':' recuentos siguen')+' en este móvil sin enviar. Pulsa «Sincronizar y comprobar servidor» antes de ver el resultado.';draw();return false;}
 visible=false;serial++;m().openResults();return true;
}
/* ── Pantalla 1 · pasillos ── */
function aislesHtml(){
 var list=sortedAssignments(),groups=[],seen={};
 list.forEach(function(a){var k=aisleOf(a.location_code);if(!seen[k]){seen[k]={key:k,items:[]};groups.push(seen[k]);}seen[k].items.push(a);});
 var note=quickNote?'<div class="vis-card real-notice" role="status">'+esc(quickNote)+'</div>':'';
 var result=isManager()&&activeCampaign?'<button type="button" class="vis-button-secondary" onclick="INVENTA_REAL.results()">'+icon('list-checks')+' Ver diferencias y terminar</button>':'';
 if(!list.length)return note+(canStart()?quickHtml(true)+(activeCampaign&&activeCampaign.started?result:''):noWorkHtml());
 var html=note+segments.map(tramoCard).join('')+result+quickHtml(false)+searchBox();
 html+='<p class="vis-help">Selecciona el pasillo que vas a contar.</p>';
 return html+groups.map(function(g){
  var done=g.items.filter(isDone).length,other=g.key==='OTROS';
  return item('INVENTA_REAL.aisle('+js(g.key)+')',other?icon('plus'):esc(g.key),other?'Otras ubicaciones':'Pasillo '+esc(g.key),esc(g.items.length+(g.items.length===1?' ubicación':' ubicaciones')+' · '+done+(done===1?' contada':' contadas')),done===g.items.length?'real-done':'');
 }).join('');
}
/* 0.35.2 · Sin trabajo: sin inventario abierto, o abierto pero sin ubicaciones para esta cuenta.
   Avisa de lo que queda en el móvil (pendiente de enviar o rechazado) para que no se pierda. */
function noWorkHtml(){
 var uid=m().getUserId(),pend=(pendingCount()||[]).length,rej=uid?readRejected(uid).length:0;
 var title=activeCampaign===null?'No hay ningún inventario abierto':'No tienes ubicaciones asignadas';
 var text=activeCampaign===null?'Cuando Supervisión abra el inventario y te asigne un tramo, aparecerá aquí.':'Hay un inventario abierto'+(activeCampaign&&activeCampaign.name?' («'+activeCampaign.name+'»)':'')+', pero todavía no te han asignado ubicaciones. Pide a Supervisión que te asigne un tramo.';
 return '<section class="vis-card real-nowork" role="status"><h2>'+icon('list-checks',22)+' '+esc(title)+'</h2><p class="vis-help">'+esc(text)+'</p>'
  +(pend?'<p class="real-nowork-warn">'+esc(pend+(pend===1?' recuento sigue':' recuentos siguen')+' en este móvil sin enviar. Pulsa «Sincronizar y comprobar servidor».')+'</p>':'')
  +(rej?'<p class="real-nowork-warn">'+esc(rej+(rej===1?' recuento rechazado por el servidor: revísalo arriba.':' recuentos rechazados por el servidor: revísalos arriba.'))+'</p>':'')
  +'<button type="button" class="vis-button-primary" onclick="INVENTA_REAL.reload()">'+icon('refresh-cw')+' Actualizar</button></section>';
}
/* ── Pantalla 2 · ubicaciones del pasillo ── */
function locationsHtml(){
 var list=sortedAssignments().filter(function(a){return aisleOf(a.location_code)===aisleSel;}),done=list.filter(isDone).length;
 return searchBox()+backButton('Volver a los pasillos')
  +'<h2>'+esc((aisleSel==='OTROS'?'Otras ubicaciones':'Pasillo '+aisleSel)+' · '+done+' de '+list.length+' contadas')+'</h2>'
  +(list.map(function(a){var st=locationState(a);
   return item('INVENTA_REAL.location('+js(a.id)+')',icon(st==='ok'?'circle-check':'map-pin',24),esc(a.location_code),'<span class="real-state real-state--'+st+'">'+STATE[st]+'</span> · '+esc(a.campaigns&&a.campaigns.name||''),st==='ok'?'real-done':st==='part'?'real-part':'');
  }).join('')||'<div class="vis-empty">No hay ubicaciones asignadas en este pasillo.</div>');
}
/* ── Pantalla 3 · ficha de la ubicación con sus artículos (sin existencias) ── */
function articleCounted(a,p){
 return !!p.counted||counts.some(function(c){return c.campaign_id===a.campaign_id&&c.location_code===a.location_code&&c.product_code===p.product_code;})||queuedFor(a,p.product_code).length>0;
}
function articleQty(a,product){
 var q=queuedFor(a,product);if(q.length)return q[q.length-1].body.quantity;
 var l=latest().filter(function(c){return c.campaign_id===a.campaign_id&&c.location_code===a.location_code&&c.product_code===product;});
 return l.length?l[0].quantity:null;
}
function articlesHtml(){
 var a=currentAssignment();
 if(!a)return '<p class="real-counts-help vis-help">Elige una ubicación para ver sus artículos (sin existencias).</p>';
 if(!articles||articles.loading)return '<p class="real-counts-help vis-help">Cargando artículos de '+esc(a.location_code)+'…</p>';
 var out='';
 if(articles.error)out='<p class="real-counts-help vis-help" role="alert">No se pudieron leer los artículos de '+esc(a.location_code)+': '+esc(articles.error)+'. Puedes contar otro artículo con «Otro artículo».</p>';
 else if(!articles.list.length)out=articles.source==='none'?'<p class="real-counts-help vis-help" role="alert">Aún no hay ninguna importación de BC cargada: no hay artículos que mostrar. Avisa a Administración y, mientras tanto, usa «Otro artículo».</p>':'<div class="vis-empty">BC no tiene artículos en '+esc(a.location_code)+'. Si está vacía de verdad, pasa a la siguiente ubicación. Si encuentras alguno, usa «Otro artículo».</div>';
 out+=articles.list.map(function(p,i){
  var ok=articleCounted(a,p),q=ok?articleQty(a,p.product_code):null;
  return item('INVENTA_REAL.choose('+i+')',icon(ok?'circle-check':'package',24),esc(p.description||p.product_code),esc(p.product_code)+(p.unit?' · '+esc(p.unit):'')+' · <span class="real-state real-state--'+(ok?'ok':'pend')+'">'+(ok?'Contado'+(q!=null?': '+esc(fmt(Number(q)))+(p.unit?' '+esc(p.unit):''):''):'Pendiente')+'</span>'+(theoryOf(p.product_code)===null?'':'<span class="real-theory">Teórico: '+esc(fmt(theoryOf(p.product_code))+(p.unit?' '+p.unit:''))+'</span>'),ok?'real-done':'');
 }).join('');
 return out+item('INVENTA_REAL.other()',icon('plus',24),'Otro artículo','Busca o escanea en el catálogo uno que no aparece aquí','real-other');
}
function drawArticles(){var el=document.getElementById('realArticles');if(el)el.innerHTML=articlesHtml();}
function locationHtml(){
 var a=currentAssignment();if(!a)return backButton('Volver a las ubicaciones')+'<div class="vis-empty">Esa ubicación ya no está asignada a esta cuenta.</div>';
 var list=articles&&articles.list||[],done=list.filter(function(p){return articleCounted(a,p);}).length,cyc=articles&&articles.cycle;
 var next=nextLocation(a);
 var pend=pendingArticles(a);
 return (notice?'<div class="vis-card real-notice" role="status">'+icon('circle-check')+' '+esc(notice)+'</div>':'')
  +'<div class="vis-card real-location-card"><h2>'+icon('map-pin')+' '+esc(a.location_code)+'</h2><p class="vis-help">'+esc((cyc?cycleName(cyc)+' · ':'')+'Toca un artículo para contarlo'+(isAdmin()?'':' · sin existencias a la vista'))+'</p>'+theoryNote()
  +(list.length?'<span class="vis-chip">'+esc(done+' de '+list.length+' contados')+'</span>':'')+(openIncidents(a)?' <span class="vis-chip real-inc-chip">'+icon('triangle-alert',14)+' '+esc(openIncidents(a)+(openIncidents(a)===1?' aviso abierto':' avisos abiertos'))+'</span>':'')+'</div>'
  +'<div id="realArticles" class="real-articles vis-stack" aria-live="polite">'+articlesHtml()+'</div>'
  +(pend.length&&!(articles&&articles.loading)?'<button type="button" class="vis-button-secondary real-zero" onclick="INVENTA_REAL.zeroPending()">'+icon('x')+' '+esc('Los pendientes no están (0) · '+pend.length+(pend.length===1?' artículo':' artículos'))+'</button>':'')
  +(next?'<button type="button" class="vis-button-primary" onclick="INVENTA_REAL.location('+js(next.id)+')">'+icon('arrow-right')+' '+esc('Siguiente ubicación · '+next.location_code)+'</button>':'')
  +'<button type="button" class="vis-button-secondary real-inc-open" onclick="INVENTA_REAL.incident()">'+icon('triangle-alert')+' Avisar de una incidencia</button>'
  +backButton('Volver a las ubicaciones')+searchBox()+myIncidentsHtml(a);
}
/* «Mis avisos» de la ubicación: los enviados (servidor) y los que esperan en este móvil. */
function myIncidentsFor(a){
 var uid=m().getUserId(),queued=uid?readInc(uid).filter(function(x){return x.body.campaign_id===a.campaign_id&&x.body.location_code===a.location_code;}).map(function(x){return Object.assign({},x.body,{status:'queued',created_at:x.queued_at});}):[];
 var sent=(myIncidents&&myIncidents.key===a.id?myIncidents.list:[]).slice();
 /* 0.38.0 · Primero lo resuelto (con la nota de Supervisión), después en revisión y abiertos; los de este móvil al final. */
 var rank={resolved:0,review:1,open:2};
 sent.sort(function(x,y){var d=(rank[x.status]==null?3:rank[x.status])-(rank[y.status]==null?3:rank[y.status]);return d||String(y.resolved_at||y.created_at||'').localeCompare(String(x.resolved_at||x.created_at||''));});
 return sent.concat(queued);
}
function openIncidents(a){return myIncidentsFor(a).filter(function(x){return x.status!=='resolved';}).length;}
function myIncidentsHtml(a){
 var list=myIncidentsFor(a);if(!list.length)return '';
 return '<section class="vis-card real-inc-list"><h3>'+esc('Mis avisos en '+a.location_code)+'</h3>'+list.map(function(x){
  var st=x.status==='queued'?'<span class="real-state real-state--pend">Pendiente de enviar</span>':'<span class="real-state real-state--'+(x.status==='resolved'?'ok':x.status==='review'?'part':'pend')+'">'+esc(INC_STATE[x.status]||x.status)+'</span>';
  return '<div class="real-note"><span class="real-note-text"><strong>'+esc(x.description)+'</strong><br><small>'+esc((x.product_code||'Toda la ubicación')+' · '+(x.created_at?new Date(x.created_at).toLocaleString('es-ES'):''))+'</small>'+(x.resolution?'<br><small class="inc-reply">'+esc('Supervisión: «'+x.resolution+'»')+'</small>':'')+'</span>'+st+'</div>';}).join('')+'</section>';
}
async function loadMyIncidents(){
 var a=currentAssignment(),uid=m().getUserId(),ticket=++incSerial;if(!a||!uid)return;
 try{var r=await m().realApi('incidents','select=id,location_code,product_code,category,description,status,resolution,created_at,resolved_at&reported_by=eq.'+encodeURIComponent(uid)+'&campaign_id=eq.'+encodeURIComponent(a.campaign_id)+'&location_code=eq.'+encodeURIComponent(a.location_code)+'&order=created_at.desc&limit=20');
  if(ticket!==incSerial)return;myIncidents={key:a.id,list:Array.isArray(r)?r:[]};if(view==='location')draw();}
 catch(e){/* sin conexión: se ven solo los pendientes de este móvil */}
}
/* Hoja rápida: motivo (obligatorio), artículo (opcional, o toda la ubicación) y nota. */
function sheetHtml(){
 if(!sheet)return '';
 var a=currentAssignment();if(!a)return '';
 var arts=(articles&&articles.list)||[];
 return '<div class="real-sheet-backdrop" onclick="INVENTA_REAL.incidentClose()"></div><section class="real-sheet" role="dialog" aria-modal="true" aria-labelledby="realSheetTitle">'
  +'<div class="real-sheet-head"><div><h2 id="realSheetTitle">Avisar de una incidencia</h2><p class="vis-help">'+esc(a.location_code+' · Supervisión lo verá en «Avisos»')+'</p></div><button type="button" class="vis-icon-button vis-icon-button--outline" aria-label="Cerrar" onclick="INVENTA_REAL.incidentClose()">'+icon('x',18)+'</button></div>'
  +'<div class="real-sheet-grid">'+MOTIVES.map(function(mo){var on=sheet.motive===mo.id;return '<button type="button" class="real-motive'+(on?' real-motive--on':'')+'" aria-pressed="'+(on?'true':'false')+'" onclick="INVENTA_REAL.incidentMotive('+js(mo.id)+')"><span>'+icon(mo.icon,18)+'</span><strong>'+esc(mo.label)+'</strong></button>';}).join('')+'</div>'
  +'<div class="real-field vis-field"><label for="realIncProduct">Artículo (opcional)</label><select id="realIncProduct" class="real-field-control vis-control" onchange="INVENTA_REAL.incidentProduct(this.value)"><option value="">Toda la ubicación</option>'
  +arts.map(function(p){return '<option value="'+esc(p.product_code)+'"'+(sheet.product===p.product_code?' selected':'')+'>'+esc(p.product_code+' · '+(p.description||''))+'</option>';}).join('')
  +(sheet.product&&!arts.some(function(p){return p.product_code===sheet.product;})?'<option value="'+esc(sheet.product)+'" selected>'+esc(sheet.product)+'</option>':'')+'</select></div>'
  +'<div class="real-field vis-field"><label for="realIncNote">Nota'+(sheet.motive==='other'?' (obligatoria)':' (opcional)')+'</label><input id="realIncNote" class="real-field-control vis-control" maxlength="300" autocomplete="off" value="'+esc(sheet.note)+'" oninput="INVENTA_REAL.incidentNote(this.value)"></div>'
  +'<button type="button" class="vis-button-primary" onclick="INVENTA_REAL.incidentSend()"'+(sheet.motive?'':' aria-disabled="true"')+'>'+icon('triangle-alert')+' Enviar aviso</button>'
  +'<p class="vis-help real-sheet-foot">Sin conexión se guarda en el móvil y se envía después.</p></section>';
}
function incidentOpen(product){if(!currentAssignment())return false;sheet={motive:'',product:product||(view==='count'&&article?article.product_code:''),note:''};draw();return true;}
function incidentClose(){sheet=null;draw();}
async function incidentSend(){
 try{
  var a=currentAssignment(),uid=m().getUserId();if(!a||!sheet)return false;
  var mo=MOTIVES.find(function(x){return x.id===sheet.motive;});
  if(!mo)throw Error('Elige qué pasa.');
  var note=String(sheet.note||'').trim().replace(/\s+/g,' ').slice(0,300);
  if(mo.id==='other'&&note.length<3)throw Error('Escribe en la nota qué pasa.');
  var body={campaign_id:a.campaign_id,location_code:a.location_code,product_code:sheet.product||null,category:mo.category,description:mo.label+(note?' · '+note:''),reported_by:uid};
  var q=readInc(uid);q.push({id:crypto.randomUUID(),body:body,queued_at:new Date(Date.now()-1000).toISOString(),tries:0});writeInc(uid,q);
  sheet=null;message='Aviso guardado en este móvil; enviando…';draw();
  await sync();await loadMyIncidents();return true;
 }catch(e){message=failText(e);status();return false;}
}
function otherHtml(){
 var a=currentAssignment();if(!a)return backButton('Volver')+'<div class="vis-empty">Elige primero una ubicación.</div>';
 return backButton('Volver a '+a.location_code)
  +'<div class="vis-card"><h2>'+icon('search')+' Otro artículo en '+esc(a.location_code)+'</h2><p class="vis-help">Busca en el catálogo por código, descripción o código de barras. Solo se pueden contar artículos que existen en el catálogo.</p></div>'
  +'<button type="button" class="vis-button-primary real-scan" onclick="INVENTA_REAL.scanArticle()">'+icon('scan-barcode')+' Escanear artículo</button>'
  +'<div class="real-field vis-field"><label for="realProdSearch">Buscar artículo</label><input id="realProdSearch" class="real-field-control vis-control" autocomplete="off" enterkeyhint="search" placeholder="Código, descripción o código de barras" value="'+esc(search.q)+'" oninput="INVENTA_REAL.searchProducts(this.value)" onkeydown="if(event.key===\'Enter\'){event.preventDefault();INVENTA_REAL.searchProducts(this.value,true);}"></div>'
  +'<div id="realProdResults" class="vis-stack" aria-live="polite">'+resultsHtml()+'</div>';
}
function resultsHtml(){
 if(search.loading)return '<p class="vis-help">Buscando en el catálogo…</p>';
 if(search.error)return '<p class="vis-help" role="alert">'+esc(search.error)+'</p>';
 if(cleanQuery(search.q).length<2)return '<p class="vis-help">Escribe al menos 2 caracteres.</p>';
 if(!search.list.length)return '<div class="vis-empty">No hay ningún artículo del catálogo con «'+esc(search.q)+'». Revisa el código; si el artículo es nuevo, avisa a Administración.</div>';
 return search.list.map(function(p,i){return item('INVENTA_REAL.pickProduct('+i+')',icon('package',24),esc(p.description||p.code),esc(p.code)+(p.unit?' · '+esc(p.unit):''));}).join('')+(search.list.length>=20?'<p class="vis-help">Se muestran los 20 primeros. Afina la búsqueda.</p>':'');
}
function drawResults(){var el=document.getElementById('realProdResults');if(el)el.innerHTML=resultsHtml();}
/* Texto seguro para el filtro de PostgREST: sin comas, paréntesis ni comodines propios. */
function cleanQuery(q){return String(q||'').trim().replace(/[^0-9A-Za-zÀ-ÿ\s._\/-]/g,'').replace(/\s+/g,' ').slice(0,60);}
async function runSearch(q){
 var ticket=++searchSerial,c=cleanQuery(q);search={q:q,loading:true,error:'',list:[]};drawResults();
 try{
  var like=encodeURIComponent('*'+c.replace(/ /g,'*')+'*'),exact=encodeURIComponent(c);
  var r=await Promise.all([
   m().realApi('products','select=code,description,unit&or=(code.ilike.'+like+',description.ilike.'+like+',barcode.eq.'+exact+')&order=code.asc&limit=20'),
   m().realApi('barcodes','select=product_code&code=eq.'+exact+'&limit=5').catch(function(){return [];})
  ]);
  var list=Array.isArray(r[0])?r[0]:[],extra=(Array.isArray(r[1])?r[1]:[]).map(function(b){return b.product_code;}).filter(function(code){return !list.some(function(p){return p.code===code;});});
  if(extra.length){var more=await m().realApi('products','select=code,description,unit&code=in.('+extra.map(function(x){return encodeURIComponent('"'+String(x).replace(/"/g,'')+'"');}).join(',')+')');if(Array.isArray(more))list=more.concat(list);}
  if(ticket!==searchSerial)return null;
  var up=c.toUpperCase();list.sort(function(a,b){return (String(b.code).toUpperCase()===up)-(String(a.code).toUpperCase()===up);});
  search={q:q,loading:false,error:'',list:list.slice(0,20)};
 }catch(e){if(ticket!==searchSerial)return null;search={q:q,loading:false,error:'No se pudo buscar en el catálogo: '+(e&&e.message||'error de conexión')+'. Sin catálogo no se puede contar otro artículo.',list:[]};}
 drawResults();return search.list;
}
function searchProducts(q,now){
 q=String(q==null?'':q);if(searchTimer){clearTimeout(searchTimer);searchTimer=null;}
 if(cleanQuery(q).length<2){searchSerial++;search={q:q,loading:false,error:'',list:[]};drawResults();return Promise.resolve([]);}
 if(now||typeof setTimeout!=='function')return runSearch(q);
 return new Promise(function(res){searchTimer=setTimeout(function(){searchTimer=null;res(runSearch(q));},300);});
}
function pickProduct(i){var p=search.list[i];if(!p)return false;return startCount({product_code:p.code,description:p.description||'',unit:p.unit||''});}
async function scannedArticle(raw){
 view='other';
 var list=await runSearch(String(raw||'').trim());
 if(list&&list.length){var up=cleanQuery(raw).toUpperCase(),hit=list.length===1?0:list.findIndex(function(p){return String(p.code).toUpperCase()===up;});if(hit>=0)return pickProduct(hit);}
 draw();return false;
}
function scanArticle(){if(typeof root.openScanner==='function')root.openScanner('realart');else{var el=document.getElementById('realProdSearch');if(el&&el.focus)el.focus();}}
function nextLocation(a){var list=sortedAssignments(),i=list.findIndex(function(x){return x.id===a.id;});for(var j=i+1;j<list.length;j++)if(!isDone(list[j]))return list[j];return null;}
/* Tras guardar, la lista leída de la ubicación lo marca como contado (la lectura de recuentos solo trae los últimos 100). */
function markCounted(a,product){(known[a.id]||[]).forEach(function(p){if(p.product_code===product)p.counted=true;});}
function pendingArticles(a){var list=a&&known[a.id];return Array.isArray(list)?list.filter(function(p){return !articleCounted(a,p);}):[];}
/* Tras guardar: si la ubicación queda completa, pasa a la siguiente pendiente del recorrido. */
function advance(a,saved){
 if(!isDone(a)){notice='';message=saved;view='location';draw();return false;}
 var next=nextLocation(a);
 if(next){openLocation(next.id);notice=a.location_code+' completa · ahora '+next.location_code+'.';message=saved;draw();return true;}
 notice=a.location_code+' completa · no quedan ubicaciones pendientes en tu recorrido.';message=saved;view='location';draw();return false;
}
/* ── Pantalla 4 · recuento del artículo: apuntes de palés y sueltas con total ── */
function total(){return round3(notes.reduce(function(s,n){return s+n.quantity;},0));}
function palletPreview(){var f=calc.map(parse);if(f.some(function(x){return !Number.isFinite(x);}))return null;return round3(f.reduce(function(a,b){return a*b;},1));}
function priorOwn(){
 var a=currentAssignment(),uid=m().getUserId();if(!a||!article)return null;
 return latest().find(function(c){return c.campaign_id===a.campaign_id&&c.location_code===a.location_code&&c.product_code===article.product_code&&c.actor_id===uid;})||null;
}
function noteLabel(n){return n.type==='pallet'?(wholeUnit()?n.factors.slice(0,3):n.factors).map(fmt).join(' × '):wholeUnit()||'Unidades sueltas';}
function typedLoose(){var q=parse(loose);return Number.isFinite(q)?round3(q):null;}
/* Palés escritos sin pulsar «Añadir»: cuentan también al guardar (tras añadir, la casilla «Palés» queda vacía). */
function typedPallet(){if(!String(calc[0]).trim())return null;var f=calc.map(parse);return f.some(function(x){return !Number.isFinite(x)||x<=0;})?NaN:round3(f.reduce(function(a,b){return a*b;},1));}
function liveTotal(){return round3(total()+(typedLoose()||0)+(typedPallet()||0));}
function hasCount(){return notes.length>0||typedLoose()!==null||typedPallet()>0;}
function clearInput(id){var el=document.getElementById(id);if(el)el.value='';}
function countHtml(){
 var a=currentAssignment(),unit=article&&article.unit||'UD',t=liveTotal(),prev=palletPreview(),prior=priorOwn();
 if(!a||!article)return backButton('Volver')+'<div class="vis-empty">Elige un artículo de la ubicación.</div>';
 var palletSum=notes.filter(function(n){return n.type==='pallet';}).reduce(function(s,n){return s+n.quantity;},0),looseSum=round3(total()-palletSum);
 var whole=wholeUnit(),fields=whole?['Palés',whole+'/base','Alturas']:['Palés','Cajas/base','Alturas','Uds/caja'];
 return ''
  +'<div class="vis-list-item real-count-article"><span class="vis-list-icon">'+icon('package',24)+'</span><span class="vis-list-copy"><strong>'+esc(article.description||article.product_code)+'</strong><small>'+esc(article.product_code+' · '+unit+' · '+a.location_code)+(theoryOf(article.product_code)===null?'':'<span class="real-theory">Teórico: '+esc(fmt(theoryOf(article.product_code))+' '+unit)+'</span>')+'</small></span></div>'
  +(prior?'<div class="vis-card real-prior"><p class="vis-help">'+esc('Ya contaste '+fmt(Number(prior.quantity))+' '+unit+' el '+new Date(prior.created_at).toLocaleString('es-ES')+'. Al guardar, este recuento lo sustituye.')+'</p><div class="real-field vis-field"><label for="realReason">Motivo de la corrección (obligatorio)</label><input id="realReason" class="real-field-control vis-control" autocomplete="off"></div></div>':'')
  /* 0.32.10 · Primero las unidades sueltas (lo habitual); los palés completos, en un desplegable opcional. */
  +'<section class="vis-card real-calc real-loose-card"><h3>'+icon('package')+' '+esc(whole||'Unidades sueltas')+'</h3>'
  +'<div class="real-loose"><div class="real-field vis-field"><label for="realQty">'+esc(whole||'Unidades')+'</label><input id="realQty" class="real-field-control vis-control" inputmode="decimal" type="text" autocomplete="off" value="'+esc(loose)+'" oninput="INVENTA_REAL.calc()" onkeydown="if(event.key===\'Enter\'){event.preventDefault();INVENTA_REAL.save();}"></div><button type="button" class="vis-button-secondary" onclick="INVENTA_REAL.addLoose()">+ Sumar</button></div></section>'
  +(notes.length?'<section class="vis-card real-notes"><h3>Apuntes</h3>'
  +(notes.length?notes.map(function(n,i){return '<div class="real-note"><span class="vis-chip">'+(n.type==='pallet'?'PALÉS':'SUELTAS')+'</span><span class="real-note-text">'+esc(noteLabel(n))+'</span><strong>'+esc(fmt(n.quantity))+'</strong><button type="button" class="vis-icon-button vis-icon-button--outline" onclick="INVENTA_REAL.remove('+i+')" aria-label="'+esc('Quitar apunte de '+fmt(n.quantity))+'">'+icon('x',18)+'</button></div>';}).join(''):'<p class="vis-help">Si no hay nada, escribe 0. Usa «+ Sumar» solo si lo cuentas en varias partes.</p>')
  +'</section>':'')
  +'<section class="real-total-card" aria-live="polite"><small>Total contado</small><p id="realTotal"><b>'+esc(fmt(t))+'</b> '+esc(unit)+'</p><small>'+(notes.length?esc(fmt(palletSum)+' en palés + '+fmt(looseSum)+' sueltas'):(wholeUnit()==='Cajas'?'Escribe cuántas cajas hay (cajas, no botellas) y pulsa Guardar. Si no hay, escribe 0.':'Escribe la cantidad y pulsa Guardar. Si no hay, escribe 0.'))+'</small></section>'
  +'<details id="realPallets" class="vis-card real-calc real-pallets vis-accordion"'+(palletOpen?' open':'')+' ontoggle="INVENTA_REAL.pallets(this.open)"><summary><span>'+icon('calculator')+' Palés completos (opcional)</span>'+icon('chevron-down')+'</summary><div class="real-calc-grid'+(whole?' real-calc-grid--3':'')+'">'
  +fields.map(function(l,i){return '<div class="real-field vis-field"><label for="realFactor'+i+'">'+l+'</label><input id="realFactor'+i+'" class="real-field-control vis-control" inputmode="decimal" type="text" autocomplete="off" value="'+esc(calc[i])+'" oninput="INVENTA_REAL.calc()"></div>';}).join('')
  +'</div><button type="button" id="realAddPallet" class="vis-button-secondary" onclick="INVENTA_REAL.addPallet()">'+esc(prev===null?'+ Añadir palés (rellena los '+(wholeUnit()?3:4)+' datos)':'+ Añadir '+fmt(prev)+' (palés)')+'</button></details>'
  +'<button type="button" class="vis-button-secondary real-inc-open" onclick="INVENTA_REAL.incident()">'+icon('triangle-alert')+' Avisar de una incidencia con este artículo</button>'
  +backButton('Volver a '+a.location_code);
}
function readCalc(){[0,1,2,3].forEach(function(i){var el=document.getElementById('realFactor'+i);if(el)calc[i]=String(el.value==null?'':el.value);});if(wholeUnit())calc[3]='1';var q=document.getElementById('realQty');if(q)loose=String(q.value==null?'':q.value);}
function drawCalc(){readCalc();var b=document.getElementById('realAddPallet'),p=palletPreview();if(b)b.textContent=p===null?'+ Añadir palés (rellena los '+(wholeUnit()?3:4)+' datos)':'+ Añadir '+fmt(p)+' (palés)';
 var t=document.getElementById('realTotal');if(t)t.innerHTML='<b>'+esc(fmt(liveTotal()))+'</b> '+esc(article&&article.unit||'UD');
 var sv=document.getElementById('realSave');if(sv){sv.innerHTML=icon('check')+' '+esc(saveLabel());if(hasCount())sv.removeAttribute('aria-disabled');else sv.setAttribute('aria-disabled','true');}}
function saveLabel(){var unit=article&&article.unit||'UD';return hasCount()?'Guardar '+fmt(liveTotal())+' '+unit:'Escribe la cantidad para guardar';}
/* ── Dibujo ── */
function draw(){
 if(!visible)return;
 var body=view==='other'?otherHtml():view==='count'?countHtml():view==='location'?locationHtml():view==='locations'?locationsHtml():aislesHtml();
 var html='<div class="real-counts-view vis-stack"><div class="real-counts-intro vis-title"><h1>Mis recuentos</h1><p>'+esc(m().profile.display_name)+(isAdmin()?' · Administrador: ves el stock teórico':' · Stock teórico oculto')+'</p><span class="real-counts-chip vis-chip">'+(isPair()?'CUENTA REAL · RECUENTO EN PAREJA':'CUENTA REAL · RECUENTO INDIVIDUAL')+'</span></div>'
  +(view==='aisles'?'':'<p id="realSyncStatus" class="real-sync-mini vis-help" role="status" aria-live="polite"></p>')+(view==='aisles'?rejectedCard():'')+body+(view==='aisles'?syncCard():'')+'</div>'+((view==='location'||view==='count')?sheetHtml():'');
 var foot=view==='count'
  ?'<button type="button" id="realSave" class="real-counts-save real-counts-primary vis-button-primary" onclick="INVENTA_REAL.save()"'+(hasCount()?'':' aria-disabled="true"')+'>'+icon('check')+' '+esc(saveLabel())+'</button>'
  :'<button class="back" onclick="INVENTA_REAL.close()">'+icon('arrow-left')+' Menú principal</button>';
 place(html,foot,'Mis recuentos');status();
}
function go2(v){view=v;draw();var c=document.getElementById('content');if(c&&typeof c.scrollTo==='function'){try{c.scrollTo(0,0);}catch(e){}}}
async function diagnose(){
 if(diagnosticBusy)return false;
 var uid=m().getUserId(),ticket=++diagnosticSerial;
 if(!uid||!m().isAuthenticated()){diagnostic='Acceso no disponible: inicia sesión con una cuenta habilitada.';status();return false;}
 diagnosticBusy=true;diagnostic='Comprobando la conexión de solo lectura…';status();
 try{
  await m().refreshProfile();
  if(ticket!==diagnosticSerial||uid!==m().getUserId()||!m().isAuthenticated())throw Error('La sesión cambió o fue revocada.');
  var active=await m().realApi('assignments','select=id,campaigns!inner(status)&campaigns.status=eq.active&active=eq.true&operator_id=eq.'+encodeURIComponent(uid)+'&limit=500');
  if(ticket!==diagnosticSerial||uid!==m().getUserId()||!m().isAuthenticated())return false;
  var history=await m().realApi('counts','select=id&limit=1');
  if(ticket!==diagnosticSerial||uid!==m().getUserId()||!m().isAuthenticated())return false;
  if(!Array.isArray(active)||!Array.isArray(history))throw Error('Respuesta del servidor no reconocida.');
  diagnostic='INVENTA real: sesión y lecturas autorizadas. '+active.length+' asignación(es) activas visibles.'+(active.length?' Ya puedes elegir una ubicación asignada.':' No hay asignaciones activas para esta cuenta. Solicita al supervisor activar campaña y asignar ubicación.');
  status();return true;
 }catch(error){
  if(ticket!==diagnosticSerial||uid!==m().getUserId())return false;
  diagnostic='No se pudo verificar el acceso: '+String(error&&error.message||'error de conexión').slice(0,160);
  status();return false;
 }finally{diagnosticBusy=false;}
}
async function reload(){
 var ticket=++serial,uid=m().getUserId();
 try{
  await m().refreshProfile();
  if(!m().isAuthenticated())throw Error('Cuenta pendiente o deshabilitada.');
  var data=await Promise.all([
   m().realApi('assignments','select=*,campaigns!inner(name,status)&campaigns.status=eq.active&active=eq.true&operator_id=eq.'+encodeURIComponent(uid)+'&order=created_at.desc&limit=500'),
   readCounts(),
   m().realApi('rpc/my_segments','','GET').catch(function(){return [];}),
   m().realApi('campaigns','select=id,name&status=eq.active&limit=1').catch(function(){return null;})
  ]);
  if(ticket!==serial||uid!==m().getUserId())return;
  assignments=data[0];counts=data[1];segments=Array.isArray(data[2])?data[2]:[];activeCampaign=Array.isArray(data[3])?(data[3][0]||null):undefined;lastRead=new Date().toLocaleString('es-ES');message='Lectura actualizada.';
  if(current&&!byId(current)){current='';article=null;notes=[];view='aisles';}
  if(activeCampaign&&isManager()){var any=await m().realApi('segments','select=id&campaign_id=eq.'+encodeURIComponent(activeCampaign.id)+'&limit=1').catch(function(){return [];});if(ticket!==serial||uid!==m().getUserId())return;activeCampaign.started=Array.isArray(any)&&any.length>0;}
  if(view==='count')readCalc();
  draw();loadQuick();
 }catch(e){message=e.message;status();if(!lastRead)draw();}
}
/* 0.40.0 · El servidor devuelve una línea por lote; INVENTA no gestiona lotes: un artículo, una línea. */
function mergeLots(rows){
 var by={},out=[];
 (Array.isArray(rows)?rows:[]).forEach(function(x){var o=by[x.product_code];if(o){o.counted=o.counted||x.counted;return;}o=by[x.product_code]=Object.assign({},x);out.push(o);});
 return out;
}
/* Todos los recuentos visibles, por páginas: con más de una página, los primeros ya no vuelven a salir pendientes. */
async function readCounts(){
 var all=[];
 for(var o=0;o<20000;o+=1000){var r=await m().realApi('counts','select=*&order=created_at.desc,id.desc&limit=1000'+(o?'&offset='+o:''));if(!Array.isArray(r))break;all=all.concat(r);if(r.length<1000)break;}
 return all;
}
/* 0.41.0 · Stock teórico, solo Administración. El servidor (RLS) no deja leer estas tablas a los operarios;
   Supervisión sigue contando a ciegas en esta pantalla. Suma los lotes. */
function isAdmin(){return !!(m().isAdmin&&m().isAdmin());}
function theoryOf(code){var t=articles&&articles.theory;return isAdmin()&&t&&t.by?(t.by[code]||0):null;}
function theoryNote(){
 if(!isAdmin()||!articles||articles.loading)return '';
 var t=articles.theory;
 if(t&&t.by)return '<p class="vis-help real-theory-note">'+esc('Stock teórico'+(t.at?' del Excel cargado el '+new Date(t.at).toLocaleString('es-ES',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}):'')+'. Solo lo ven los administradores.')+'</p>';
 return articles.theoryError?'<p class="vis-help" role="alert">No se pudo leer el stock teórico. Pulsa «Volver a las ubicaciones» y entra otra vez.</p>':'';
}
async function loadArticles(){
 var ticket=++articleSerial,a=currentAssignment();
 if(!a){articles=null;drawArticles();return null;}
 articles={location:a.location_code,campaign:a.campaign_id,loading:true,list:[]};drawArticles();
 try{
  var r=await m().realApi('rpc/location_articles','p_campaign='+encodeURIComponent(a.campaign_id)+'&p_location='+encodeURIComponent(a.location_code),'GET');
  if(Array.isArray(r))r=r[0];
  if(ticket!==articleSerial)return null;
  articles={location:a.location_code,campaign:a.campaign_id,cycle:(r&&r.cycle)||1,source:(r&&r.source)||'',list:mergeLots(r&&r.articles)};known[a.id]=articles.list;
  if(isAdmin()){var th=null,bad=false;try{th=await m().readTheory(a.campaign_id,a.location_code,articles.source);}catch(e){bad=true;}if(ticket!==articleSerial)return null;articles.theory=th;articles.theoryError=bad;}
 }catch(e){if(ticket!==articleSerial)return null;articles={location:a.location_code,campaign:a.campaign_id,error:e.message,list:[]};}
 if(view==='location')draw();else drawArticles();
 return articles;
}
/* ── Navegación ── */
function openAisle(k){aisleSel=k;go2('locations');}
function openLocation(id){
 var a=byId(id);if(!a){message='Esa ubicación ya no está asignada a esta cuenta. Pulsa Actualizar.';status();return false;}
 notice='';
 if(current!==id){articles=null;}
 current=id;aisleSel=aisleOf(a.location_code);article=null;notes=[];sheet=null;if(!myIncidents||myIncidents.key!==id)myIncidents=null;go2('location');loadArticles();loadMyIncidents();return true;
}
function startCount(p){
 article={product_code:p.product_code,description:p.description||'',unit:p.unit||''};notes=[];loose='';
 var mem=palletMemory()[p.product_code];calc=Array.isArray(mem)&&mem.length===3?[''].concat(mem.map(String)):['','','',''];palletOpen=Array.isArray(mem);if(wholeUnit())calc[3]='1';
 message='Cuenta '+p.product_code+' y pulsa Guardar.'+(Array.isArray(mem)?' Datos del palé recordados de la última vez.':'');go2('count');return true;
}
function choose(i){var p=articles&&articles.list[i];if(!p)return false;return startCount(p);}
function other(){if(!currentAssignment())return false;search={q:'',loading:false,error:'',list:[]};go2('other');return true;}
function back(){
 notice='';
 if(view==='count'||view==='other'){article=null;notes=[];go2('location');return;}
 if(view==='location'){go2('locations');return;}
 go2('aisles');
}
function pick(campaign,code){var a=assignments.find(function(x){return x.campaign_id===campaign&&x.location_code===code;});if(!a){message='Esa ubicación ya no está asignada a esta cuenta. Pulsa Actualizar.';status();return false;}return openLocation(a.id);}
/* 0.32.4 · Buscar o escanear ubicación: vale con lectores que escriben el código y pulsan Intro.
   Solo abre ubicaciones asignadas a esta cuenta; si no lo está, lo dice y no deja registrar ahí. */
function locKey(v){return String(v||'').toUpperCase().replace(/[^0-9A-Z]/g,'');}
function findLocation(final){
 var el=document.getElementById('realFindLoc'),raw=arguments.length>1&&arguments[1]!=null?arguments[1]:(el?el.value:'');var q=locKey(raw);
 if(!q){return false;}
 var list=sortedAssignments(),hit=list.filter(function(a){return locKey(a.location_code)===q;})[0];
 if(!hit&&!final){var starts=list.filter(function(a){return locKey(a.location_code).indexOf(q)===0;});if(starts.length===1){message='Pulsa Intro para abrir '+starts[0].location_code+'.';status();return true;}return false;}
 if(hit&&final){message='Ubicación '+hit.location_code+' abierta.';openLocation(hit.id);return true;}
 if(hit)return true;
 if(final){message=String(raw).trim()+' no está asignada a esta cuenta. No se puede registrar ahí; avisa a Supervisión si debería estarlo.';status();}
 return false;
}
function scan(){if(typeof root.openScanner==='function')root.openScanner('real');else{var el=document.getElementById('realFindLoc');if(el&&el.focus)el.focus();}}
function scanned(raw){return findLocation(true,raw);}
/* ── Apuntes ── */
function addPallet(){
 readCalc();var f=calc.map(parse);
 if(f.some(function(x){return !Number.isFinite(x);})){message='Rellena los '+(wholeUnit()?3:4)+' datos del palé con números (coma o punto para decimales).';status();return false;}
 if(f.some(function(x){return x<=0;})){message='Los datos del palé deben ser mayores que cero.';status();return false;}
 var q=round3(f.reduce(function(a,b){return a*b;},1));
 palletOpen=true;notes.push({type:'pallet',factors:f,quantity:q});rememberPallet(article&&article.product_code,f);calc[0]='';clearInput('realFactor0');message='Añadidos '+fmt(q)+' en palés.';draw();return true;
}
function addLoose(){
 readCalc();var q=parse(loose);
 if(!Number.isFinite(q)){message='Escribe las unidades sueltas (0 si no hay ninguna).';status();return false;}
 notes.push({type:'units',quantity:round3(q)});loose='';clearInput('realQty');message='Sumadas '+fmt(q)+'.';draw();return true;
}
function removeNote(i){if(!notes[i])return false;readCalc();notes.splice(i,1);message='Apunte quitado.';draw();return true;}
/* 0.32.9 · «Los pendientes no están (0)»: un recuento 0 por cada artículo de la lista sin contar,
   con un apunte «not_found» para distinguirlo de un 0 escrito a mano. Nunca toca los ya contados. */
async function zeroPending(){
 try{
  if(busy)return false;
  var uid=m().getUserId();if(!m().isAuthenticated())throw Error('Inicia sesión con una cuenta habilitada.');
  var a=currentAssignment();if(!a)throw Error('Selecciona una ubicación asignada.');
  var pend=pendingArticles(a);if(!pend.length)throw Error('No quedan artículos pendientes en esta ubicación.');
  if(root.confirm&&!root.confirm('¿Registrar 0 en '+pend.length+(pend.length===1?' artículo pendiente':' artículos pendientes')+' de '+a.location_code+' ('+pend.map(function(p){return p.product_code;}).join(', ')+')?\nLos ya contados no cambian.'))return false;
  var queue=read(uid),at=new Date().toISOString();
  pend.forEach(function(p){queue.push({body:{campaign_id:a.campaign_id,location_code:a.location_code,product_code:p.product_code,lot:'',quantity:0,actor_id:uid,entries:[{type:'not_found',quantity:0}],client_mutation_id:crypto.randomUUID(),previous_id:null,correction_reason:null},queued_at:at});});
  write(uid,queue);pend.forEach(function(p){markCounted(a,p.product_code);});
  advance(a,'Guardado 0 en '+pend.length+(pend.length===1?' artículo':' artículos')+' de '+a.location_code+'; enviando…');
  await sync();return true;
 }catch(e){message=failText(e);status();return false;}
}
function discard(i){
 var uid=m().getUserId();if(!uid)return false;var r=readRejected(uid),x=r[i];if(!x)return false;
 var b=x.body||{};if(root.confirm&&!root.confirm('¿Descartar el recuento rechazado de '+b.product_code+' en '+b.location_code+'? No se ha guardado en el servidor.'))return false;
 r.splice(i,1);writeRejected(uid,r);message='Recuento rechazado descartado.';draw();return true;
}
async function handover(){
 try{
  var uid=m().getUserId();if(!uid)throw Error('No hay sesión abierta.');
  var pair=segments.find(function(s){return s.partner_id;});if(!pair)throw Error('Este tramo no es en pareja.');
  await flush();
  if(read(uid).length)throw Error('Quedan apuntes sin confirmar; el relevo se hace cuando todo esté enviado.');
  if(readRejected(uid).length)throw Error('Hay recuentos rechazados por el servidor; revísalos antes del relevo.');
  if(readInc(uid).length)throw Error('Quedan avisos de incidencia sin enviar; el relevo se hace cuando todo esté enviado.');
  message='Relevo: '+(pair.partner_name||'tu pareja')+' debe iniciar sesión en este móvil.';
  visible=false;serial++;segments=[];assignments=[];counts=[];
  await m().logout();
  return true;
 }catch(e){message='Relevo no hecho: '+e.message;status();return false;}
}
function failText(e,prefix){
 var uid=m().getUserId(),n=uid?read(uid).length:0;
 var kept=n?' '+n+(n===1?' apunte sigue guardado':' apuntes siguen guardados')+' en este móvil.':'';
 return e&&e.kind==='session_expired'?e.message+kept:(prefix||'')+(e&&e.message||'Error desconocido.')+(e&&e.kind==='network'?kept:'');
}
async function sync(){try{await flush();var note=message;await reload();if(/rechazad|no lo aceptó/.test(note)){message=note;status();}}catch(e){message=failText(e,'Pendiente: ');status();}}
async function save(){
 try{
  if(busy)return false;
  var uid=m().getUserId();if(!m().isAuthenticated())throw Error('Inicia sesión con una cuenta habilitada.');
  var assignment=currentAssignment();
  if(!assignment)throw Error('Selecciona una ubicación asignada.');
  if(!article||!article.product_code)throw Error('Elige el artículo que vas a contar.');
  readCalc();
  if(String(loose).trim()&&typedLoose()===null)throw Error('La cantidad escrita no es un número válido.');
  if(Number.isNaN(typedPallet()))throw Error('Faltan datos del palé: complétalos o borra la casilla «Palés».');
  if(!hasCount())throw Error('Escribe la cantidad; si no hay nada, escribe 0.');
  var quantity=liveTotal();
  if(!Number.isFinite(quantity)||quantity>1000000000)throw Error('Cantidad fuera de rango.');
  var prior=priorOwn(),reason=value('realReason');
  if(prior&&reason.length<5)throw Error('Explica el motivo de la corrección (mínimo 5 caracteres).');
  /* 0.40.0 · Lo escrito y no sumado entra también: basta con escribir la cantidad y guardar. */
  if(typedPallet()>0){var pf=calc.map(parse);notes.push({type:'pallet',factors:pf,quantity:typedPallet()});rememberPallet(article.product_code,pf);calc[0]='';clearInput('realFactor0');}
  if(typedLoose()!==null){notes.push({type:'units',quantity:typedLoose()});loose='';clearInput('realQty');}
  var entries=notes.map(function(n){return n.type==='pallet'?{type:'pallet',factors:n.factors.slice(),quantity:n.quantity}:{type:'units',quantity:n.quantity};});
  var body={campaign_id:assignment.campaign_id,location_code:assignment.location_code,product_code:article.product_code,lot:prior?prior.lot:'',quantity:quantity,actor_id:uid,entries:entries,client_mutation_id:crypto.randomUUID(),previous_id:prior?prior.id:null,correction_reason:prior?reason:null};
  var queue=read(uid);queue.push({body:body,queued_at:new Date().toISOString()});write(uid,queue);
  markCounted(assignment,article.product_code);
  var saved='Guardado '+fmt(quantity)+' de '+article.product_code+' en este móvil; enviando…';
  article=null;notes=[];advance(assignment,saved);
  await sync();return true;
 }catch(e){message=failText(e);status();return false;}
}
root.INVENTA_REAL={
 total:drawCalc,calc:drawCalc,totalValue:total,notes:function(){return JSON.parse(JSON.stringify(notes));},view:function(){return view;},
 incident:incidentOpen,incidentClose:incidentClose,incidentSend:incidentSend,incidentMotive:function(id){if(sheet){sheet.motive=id;draw();}},incidentProduct:function(v){if(sheet)sheet.product=v||'';},incidentNote:function(v){if(sheet)sheet.note=String(v==null?'':v);},incidentsQueued:function(){var u=m().getUserId();return u?readInc(u):[];},
 articles:loadArticles,choose:choose,other:other,pallets:function(open){palletOpen=!!open;return palletOpen;},palletsOpen:function(){return palletOpen;},zeroPending:zeroPending,state:function(id){var a=byId(id);return a?locationState(a):null;},searchProducts:searchProducts,pickProduct:pickProduct,scanArticle:scanArticle,scannedArticle:scannedArticle,discard:discard,rejected:function(){var u=m().getUserId();return u?readRejected(u):[];},back:back,aisle:openAisle,location:openLocation,findLocation:findLocation,pick:pick,scan:scan,scanned:scanned,
 addPallet:addPallet,addLoose:addLoose,remove:removeNote,handover:handover,isBusy:function(){return busy;},
 leave:function(){visible=false;serial++;diagnosticSerial++;diagnostic='';},
 start:start,quickWho:function(v){quickWho=String(v||'');},results:results,pending:function(){return (pendingCount()||[]).length;},
 open:function(){visible=true;quick=null;quickWho='';quickBusy=false;quickNote='';assignments=[];counts=[];segments=[];articles=null;known={};notice='';activeCampaign=undefined;sheet=null;myIncidents=null;lastRead='';diagnostic='';view='aisles';search={q:'',loading:false,error:'',list:[]};aisleSel='';current='';article=null;notes=[];draw();return reload();},
 close:function(){visible=false;serial++;diagnosticSerial++;diagnostic='';go('home');},
 reload:reload,sync:sync,diagnose:diagnose,save:save,flush:flush,payloadEqual:payloadEqual,aisleOf:aisleOf,parse:parse};
root.addEventListener('online',function(){if(m().isAuthenticated())sync();});
root.addEventListener('storage',function(e){if(e.key==='visura-inventa-auth-v2'){visible=false;serial++;diagnosticSerial++;diagnostic='';assignments=[];counts=[];segments=[];}else status();});
})(window);
