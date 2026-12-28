/* INVENTA · Gestión de almacén conectada a Supabase.
   La app de recuentos DEMO permanece separada: jamás se envían datos TEST a Supabase.
   Nunca usar claves secretas ni service_role en el navegador. */
(function(){
'use strict';
var BASE='https://oevetnszmfxeukcncwji.supabase.co'; // VISURA unificado (control-cargas-movil), esquema inventa
var KEY='sb_publishable_HH9O16zA-hT7ElScoYOSUQ_u-tcD-ei';
var DB_SCHEMA='inventa';
var STORE='visura-inventa-auth-v2';
var session=null,profile=null,section='dashboard',pending=false,notice='';
var catalogView='aisles',catalogAisle='',catalogLocation='',renderSerial=0,refreshTask=null;
var permissionVersions={},fixedReportRows=[];
var segState={campaign:'',cycle:'1',from:'',to:'',op:'',partner:'',preview:null,action:null,list:[]};
function safe(s){return String(s===null||s===undefined?'':s).replace(/[&<>"']/g,function(k){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k];});}
function val(id){var e=document.getElementById(id);return e?e.value.trim():'';}
function show(html,footer){if(typeof place==='function')place(html,footer||'<button class="back" onclick="go(\'home\')"><svg class="vis-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><use href="#vis-icon-arrow-left"/></svg> Menú principal</button>');}
function select(id,label,rows,valueField,labelField){return '<div class="field"><label for="'+id+'">'+safe(label)+'</label><select class="input" id="'+id+'">'+rows.map(function(x){return '<option value="'+safe(x[valueField])+'">'+safe(x[labelField])+'</option>';}).join('')+'</select></div>';}
function alertBox(){return notice?'<div class="alert" role="status">'+safe(notice)+'</div>':'';}
function activity(k){notice=k;return k;}
function authHeaders(){var headers={'apikey':KEY,'Content-Type':'application/json'};if(session&&session.access_token)headers.Authorization='Bearer '+session.access_token;return headers;}
async function request(url,options){var o=options||{};var headers=authHeaders();if(url.indexOf('/auth/v1/token')===0||url.indexOf('/auth/v1/signup')===0||url.indexOf('/auth/v1/recover')===0||url.indexOf('/auth/v1/verify')===0)delete headers.Authorization;o.headers=Object.assign(headers,o.headers||{});var res;try{res=await fetch(BASE+url,o);}catch(e){throw networkError(e);}var data=await res.text(),obj;try{obj=JSON.parse(data);}catch(e){obj=data;}if(!res.ok){var msg=obj&&typeof obj==='object'?(obj.message||obj.msg||obj.error_description||obj.error||obj.hint||obj.code):obj;var err=Error(String(msg||'Error '+res.status));err.status=res.status;err.code=obj&&obj.code;err.errorCode=obj&&typeof obj==='object'?(obj.error_code||null):null;throw clearError(err);}return obj;}
/* 0.32.4 · Errores claros: los mensajes técnicos del servidor llegan en castellano y con qué hacer.
   El texto original se conserva en err.raw. Los mensajes que ya escribe el servidor en castellano no se tocan. */
var SESSION_EXPIRED='La sesión ha caducado. Vuelve a entrar con tu correo y contraseña.';
function networkError(e){var err=Error('Sin conexión con el servidor. Revisa la cobertura o el wifi y vuelve a intentarlo.');err.status=0;err.kind='network';err.raw=e&&e.message;return err;}
function clearError(err){
 var m=String(err.message||''),code=String(err.code||''),mapped=null,kind=null;
 if(/jwt expired|invalid jwt|jwt.*(malformed|invalid)|token.*(expired|is expired)|refresh token not found|invalid refresh token/i.test(m)||code==='PGRST301'||code==='PGRST303'){mapped=SESSION_EXPIRED;kind='session_expired';}
 else if(/permission denied|row-level security|not authorized|insufficient privilege/i.test(m)||code==='42501'&&!/[áéíóúñ¿¡]|Solo |No tienes/.test(m)){mapped='No tienes permiso para esta acción. Si crees que debes tenerlo, avisa a un Administrador.';kind='forbidden';}
 else if(code==='23505'||/duplicate key value/i.test(m)){mapped='Ya existe un registro igual; no se ha guardado de nuevo.';kind='duplicate';}
 else if(code==='23503'||/violates foreign key/i.test(m)){mapped='Hace referencia a algo que no existe (ubicación, artículo o campaña). Revisa los datos.';kind='reference';}
 else if(code==='23514'||code==='22P02'||/violates check constraint|invalid input syntax/i.test(m)){mapped='Algún dato no es válido. Revisa cantidades y campos obligatorios.';kind='invalid';}
 else if(code==='PGRST202'||/could not find the function|schema cache/i.test(m)){mapped='Esta función aún no está disponible en el servidor (falta una actualización). Avisa a soporte.';kind='missing_function';}
 else if(err.status===429){mapped='Demasiadas peticiones seguidas. Espera un momento y vuelve a intentarlo.';kind='rate_limit';}
 else if(err.status>=500){mapped='El servidor no responde bien ahora mismo. Inténtalo de nuevo en unos minutos.';kind='server';}
 if(mapped){err.raw=m;err.message=mapped;err.kind=kind;}
 return err;
}
function saveSession(s){if(s&&!s.expires_at)s.expires_at=Math.floor(Date.now()/1000)+(s.expires_in||3600);session=s;localStorage.setItem(STORE,JSON.stringify(s));}
async function refresh(){
 if(!session||!session.refresh_token)return false;
 if(refreshTask)return refreshTask;
 refreshTask=(async function(){
  try{saveSession(await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:JSON.stringify({refresh_token:session.refresh_token})}));return true;}
  catch(e){if(e.status===400||e.status===401){session=null;profile=null;localStorage.removeItem(STORE);e.raw=e.raw||e.message;e.message=SESSION_EXPIRED;e.kind='session_expired';}throw e;}
 })();
 try{return await refreshTask;}finally{refreshTask=null;}
}
async function api(table,params,method,body){if(session&&session.expires_at&&session.expires_at*1000<Date.now()+90000)await refresh();var opts={method:method||'GET',headers:method&&method!=='GET'?{'Prefer':'return=representation'}:{}};if(body!==undefined)opts.body=JSON.stringify(body);opts.headers['Accept-Profile']=DB_SCHEMA;opts.headers['Content-Profile']=DB_SCHEMA;return request('/rest/v1/'+table+(params?'?'+params:''),opts);}
function isManager(){return !!(session&&profile&&profile.enabled&&['supervisor','admin'].includes(profile.role));}
function isAdmin(){return isManager()&&profile.role==='admin';}
function check(){if(!isManager()){if(typeof go==='function')go('manager-login');return false;}return true;}
async function signIn(){
 var error=document.getElementById('managerError');if(error)error.textContent='Conectando…';
 try{var email=val('managerEmail'),password=val('managerPassword');if(!email||!password)throw Error('Introduce correo electrónico y contraseña.');
 var s=await request('/auth/v1/token?grant_type=password',{method:'POST',body:JSON.stringify({email:email,password:password})});
 session=s;localStorage.setItem(STORE,JSON.stringify(s));
 await loadProfile();
 if(!profile||!profile.enabled){if(error)error.textContent='Cuenta identificada. Pendiente de aprobación por un Administrador.';return;}
 notice='Sesión iniciada. Los permisos se verifican también en Supabase.';if(typeof managerUser!=='undefined')managerUser=profile.display_name||profile.role;go('home');
 }catch(e){if(error)error.textContent=loginMessage(e);}
}
async function register(){
 var error=document.getElementById('managerError');try{
 var email=val('managerEmail'),password=val('managerPassword');
 if(password.length<8)throw Error('La contraseña debe tener al menos ocho caracteres.');
 if(!email)throw Error('Introduce tu correo real.');
 var res=await request('/auth/v1/signup?redirect_to='+encodeURIComponent('https://josegude-ux.github.io/INVENTA-/'),{method:'POST',body:JSON.stringify({email:email,password:password,data:{display_name:val('managerName')}})});
 if(error)error.textContent='Cuenta solicitada. Confirma tu correo si Supabase te envía un enlace. Tu cuenta queda pendiente de aprobación; empieza como Operario sin acceso a datos.';
 return res;
 }catch(e){if(error)error.textContent=e.message;}
}
async function loadProfile(){var u=session&&session.user;if(!u)return;var arr=await api('profiles','user_id=eq.'+encodeURIComponent(u.id)+'&select=*');profile=arr&&arr[0]||null;}
async function restore(){try{session=JSON.parse(localStorage.getItem(STORE)||'null');if(!session)return;if(session.expires_at&&session.expires_at*1000<Date.now()+90000)await refresh();if(session)await loadProfile();if(isManager()&&typeof managerUser!=='undefined')managerUser=profile.display_name||profile.role;}catch(e){session=null;profile=null;}}
async function logout(){fixedReportRows=[];segState={campaign:'',cycle:'1',from:'',to:'',op:'',partner:'',preview:null,action:null,list:[]};try{if(session)await request('/auth/v1/logout',{method:'POST'});}catch(e){}session=null;profile=null;localStorage.removeItem(STORE);if(typeof managerUser!=='undefined')managerUser='';if(typeof consultUser!=='undefined')consultUser='';notice='';go('home');}
/* Recuperar contraseña (0.32.3). El correo lo envía Supabase Auth; el enlace vuelve a INVENTA
   con una sesión de recuperación que solo sirve para fijar la contraseña nueva. Los códigos del
   enlace se borran de la barra de direcciones en cuanto se leen y nunca se guardan en el móvil. */
var RECOVERY_REDIRECT='https://josegude-ux.github.io/INVENTA-/';
var recovery=null,recoveryBusy=false;
function loginMessage(e){
 var m=String(e&&e.message||'');
 if(/invalid login credentials/i.test(m))return 'Correo o contraseña incorrectos. Si no la recuerdas, pulsa «He olvidado mi contraseña».';
 if(/email not confirmed/i.test(m))return 'Tu correo aún no está confirmado. Abre el enlace que te envió Supabase al darte de alta.';
 if(e&&e.status===429)return 'Demasiados intentos seguidos. Espera unos minutos y vuelve a probar.';
 return m||'No se pudo conectar.';
}
function recoveryLinkError(code,description){
 if(code==='otp_expired')return 'El enlace ha caducado o ya se usó. Pide otro con «He olvidado mi contraseña».';
 return 'El enlace de recuperación no es válido'+(description?' ('+description+')':'')+'. Pide otro con «He olvidado mi contraseña».';
}
function readRecoveryLink(href){
 var u;try{u=new URL(href);}catch(e){return null;}
 var h=new URLSearchParams((u.hash||'').replace(/^#/,'')),q=u.searchParams;
 var errCode=h.get('error_code')||q.get('error_code'),err=h.get('error')||q.get('error');
 if(errCode||err)return {error:recoveryLinkError(errCode||err,h.get('error_description')||q.get('error_description')||'')};
 if(h.get('type')==='recovery'&&h.get('access_token'))return {tokens:{access_token:h.get('access_token'),refresh_token:h.get('refresh_token')||'',expires_in:Number(h.get('expires_in'))||3600,expires_at:Number(h.get('expires_at'))||0}};
 if(q.get('type')==='recovery'&&q.get('token_hash'))return {tokenHash:q.get('token_hash')};
 return null;
}
function cleanRecoveryUrl(){
 try{var loc=window.location,u=new URL(loc.href);['token_hash','type','error','error_code','error_description'].forEach(function(k){u.searchParams.delete(k);});
 window.history.replaceState(null,'',u.pathname+(u.search||''));}catch(e){}
}
async function startRecovery(){
 var info=null;try{info=readRecoveryLink(window.location&&window.location.href);}catch(e){}
 if(!info)return false;
 cleanRecoveryUrl();
 if(info.error)recovery={error:info.error};
 else if(info.tokens)recovery={session:info.tokens};
 else{try{recovery={session:await request('/auth/v1/verify',{method:'POST',body:JSON.stringify({type:'recovery',token_hash:info.tokenHash})})};}
  catch(e){recovery={error:recoveryLinkError(e&&e.errorCode,'')};}}
 if(recovery.session&&!recovery.session.expires_at)recovery.session.expires_at=Math.floor(Date.now()/1000)+(recovery.session.expires_in||3600);
 return true;
}
async function forgotPassword(){
 var error=document.getElementById('managerError');
 if(recoveryBusy)return;
 var email=val('managerEmail');
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){if(error)error.textContent='Escribe arriba tu correo y vuelve a pulsar «He olvidado mi contraseña».';return;}
 recoveryBusy=true;if(error)error.textContent='Enviando…';
 try{await request('/auth/v1/recover?redirect_to='+encodeURIComponent(RECOVERY_REDIRECT),{method:'POST',body:JSON.stringify({email:email})});
  if(error)error.textContent='Si ese correo tiene cuenta, recibirás un enlace para elegir una contraseña nueva. Revisa también el correo no deseado y úsalo cuanto antes: caduca.';}
 catch(e){if(error)error.textContent=e&&e.errorCode==='email_address_not_authorized'?'Supabase aún no puede enviar correos a esta dirección (falta configurar el servidor de correo del proyecto). Pide a un Administrador que te cambie la contraseña.':e&&e.status===429?'Ya se han pedido varios correos. Espera unos minutos antes de pedir otro.':'No se pudo pedir el correo: '+loginMessage(e);}
 finally{recoveryBusy=false;}
}
async function savePassword(){
 var error=document.getElementById('recoveryError');
 if(recoveryBusy||!recovery||!recovery.session)return;
 var p1=val('newPassword'),p2=val('newPassword2');
 if(p1.length<8){if(error)error.textContent='La contraseña debe tener al menos ocho caracteres.';return;}
 if(p1!==p2){if(error)error.textContent='Las dos contraseñas no coinciden.';return;}
 if(recovery.session.expires_at*1000<Date.now()){recovery={error:recoveryLinkError('otp_expired','')};renderLogin();return;}
 recoveryBusy=true;if(error)error.textContent='Guardando…';
 try{
  var user=await request('/auth/v1/user',{method:'PUT',headers:{Authorization:'Bearer '+recovery.session.access_token},body:JSON.stringify({password:p1})});
  var s=recovery.session;recovery=null;
  saveSession({access_token:s.access_token,refresh_token:s.refresh_token,expires_at:s.expires_at,expires_in:s.expires_in,user:user&&user.id?user:(s.user||null)});
  try{await loadProfile();}catch(e){profile=null;}
  notice='Contraseña cambiada. Si usas INVENTA instalada en la pantalla de inicio, ábrela y entra con la contraseña nueva.';
  if(isManager()&&typeof managerUser!=='undefined')managerUser=profile.display_name||profile.role;
  if(typeof go==='function')go('home');
 }catch(e){
  if(e&&e.errorCode==='same_password'){if(error)error.textContent='La contraseña nueva debe ser distinta de la anterior.';}
  else if(e&&e.errorCode==='weak_password'){if(error)error.textContent='Supabase considera esa contraseña débil. Usa una más larga o con letras, números y símbolos.';}
  else if(e&&(e.status===401||e.status===403)){recovery={error:recoveryLinkError('otp_expired','')};renderLogin();}
  else if(error)error.textContent='No se pudo guardar: '+loginMessage(e);
 }finally{recoveryBusy=false;}
}
function cancelRecovery(){recovery=null;notice='';restore().then(renderLogin,renderLogin);}
function renderRecovery(){
 if(recovery.error){
  show('<div class="vis-title"><h1>Recuperar contraseña</h1></div>'+mgmtCard('Enlace no válido','<p class="vis-help" role="alert">'+safe(recovery.error)+'</p>'+mgmtButton('Volver a iniciar sesión','cancelRecovery()')));
  return;
 }
 show('<div class="vis-title"><h1>Elige una contraseña nueva</h1><p>Solo tú la conoces. INVENTA no la guarda en el móvil.</p></div>'
  +mgmtCard('Contraseña nueva',
  '<div class="vis-field"><label for="newPassword">Contraseña nueva (mínimo 8 caracteres)</label><input class="vis-control" id="newPassword" type="password" autocomplete="new-password" placeholder="Contraseña nueva"></div>'
  +'<div class="vis-field"><label for="newPassword2">Repite la contraseña nueva</label><input class="vis-control" id="newPassword2" type="password" autocomplete="new-password" placeholder="Repite la contraseña"></div>'
  +'<button class="vis-button-primary" onclick="INVENTA_MGMT.savePassword()">Guardar contraseña nueva</button>'
  +'<p id="recoveryError" class="vis-help" role="status"></p>'
  +mgmtButton('Cancelar','cancelRecovery()')));
}
function renderLogin(){
 if(recovery){renderRecovery();return;}
 show('<div class="vis-title"><h1>Acceso seguro</h1><p>INVENTA usa cuentas personales y permisos de Supabase.</p></div>'
  +mgmtCard('Iniciar sesión',
  mgmtField('managerName','Nombre visible (para solicitar alta)','Tu nombre')
  +mgmtField('managerEmail','Correo electrónico','Tu correo real','email')
  +mgmtField('managerPassword','Contraseña','Contraseña','password')
  +'<button class="vis-button-primary" onclick="INVENTA_MGMT.signIn()">Entrar <svg class="vis-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><use href="#vis-icon-arrow-right"/></svg></button>'
  +'<p id="managerError" class="vis-help" role="status"></p>'
  +mgmtButton('He olvidado mi contraseña','forgotPassword()')+mgmtButton('Solicitar alta (pendiente de aprobación)','register()')+(session?mgmtButton('Cerrar esta sesión','logout()'):''))
  +'<div class="vis-notice">El PIN 1234 solo pertenece a la demostración antigua. Las cuentas reales necesitan confirmar correo y aprobación; empiezan como Operario deshabilitado; el primer Administrador debe habilitarse de forma controlada en Supabase.</div>');
}
function mgmtField(id,label,placeholder,type){return '<div class="vis-field"><label for="'+id+'">'+safe(label)+'</label><input class="vis-control" id="'+id+'" type="'+(type||'text')+'" placeholder="'+safe(placeholder||'')+'"></div>';}
function mgmtSelect(id,label,rows,valueField,labelField){return '<div class="vis-field"><label for="'+id+'">'+safe(label)+'</label><select class="vis-control" id="'+id+'">'+rows.map(function(x){return '<option value="'+safe(x[valueField])+'">'+safe(x[labelField])+'</option>';}).join('')+'</select></div>';}
function mgmtButton(label,fn,primary=false){return '<button class="'+(primary?'vis-button-primary':'vis-button-secondary')+'" onclick="INVENTA_MGMT.'+fn+'">'+(label.startsWith('← ')?homeIcon('arrow-left')+' '+safe(label.slice(2)):safe(label))+'</button>';}
function mgmtCard(title,body){return '<section class="vis-card"><h2>'+safe(title)+'</h2><div class="vis-stack">'+body+'</div></section>';}
function mgmtHeading(k,t,sub){return '<div class="vis-title"><h2>'+safe(t)+'</h2><p>'+safe(sub||'')+'</p></div>';}
function tabs(){return [
 ['dashboard','Resumen'],
 ['progress','Avance y diferencias'],
 ['campaigns','Campañas'],
 ['assignments','Tramos'],
 ['incidents','Avisos'],
 ['catalog','Ubicaciones'],
 ['snapshot','Existencias BC'],
 ['movements','Movimientos'],
 ['history','Auditoría']
 ].concat(isAdmin()?[['prepare','Preparar inventario'],['fixed','Posiciones fijas'],['users','Usuarios y permisos']]:[]).map(function(pair){
  return '<button class="management-tab" type="button" id="management-tab-'+pair[0]+'" role="tab" aria-controls="managementPanel" aria-selected="'+(section===pair[0]?'true':'false')+'" onclick="INVENTA_MGMT.open(\''+pair[0]+'\')"><span>'+pair[1]+'</span></button>';
 }).join('');}
function shell(body){
 return '<div class="vis-title"><div class="management-title"><h1>Gestión almacén</h1><span class="management-dot" role="img" aria-label="Sesión conectada a INVENTA · Supabase"></span></div><p>'+safe(profile.display_name+' · '+(isAdmin()?'Administración completa':'Supervisión'))+'</p></div>'
  +'<div class="management-tabs" role="tablist" aria-label="Secciones de Gestión">'+tabs()+'</div>'
  +(notice?'<div class="vis-notice management-notice'+(notice==='Sesión iniciada. Los permisos se verifican también en Supabase.'?' management-notice--session':/^(No se ha podido guardar:|No se pudo cambiar la posición fija:|Error CSV:|Para evitar bloquear el único administrador)/.test(notice)?'':' vis-notice--info')+'" role="status">'+safe(notice)+'</div>':'')
  +'<div class="management-panel vis-stack" id="managementPanel" role="tabpanel" aria-labelledby="management-tab-'+section+'">'+body+'</div>'
  +'<div class="vis-notice vis-notice--info">No se modifica Business Central automáticamente. Los datos locales de la demo no se envían al servidor.</div>';
}
function metric(label,icon,value,detail,attention=false){return '<div class="vis-card management-metric'+(attention?' management-metric--attention':'')+'"><div class="management-metric-label"><svg class="vis-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><use href="#vis-icon-'+safe(icon)+'"/></svg><span>'+safe(label)+'</span></div><strong>'+safe(value)+'</strong><span class="management-metric-detail">'+safe(detail)+'</span></div>';}
function recentCampaign(x){return '<div class="vis-card management-campaign"><div class="management-campaign-top"><strong>'+safe(x.name)+'</strong><span class="management-campaign-state'+(x.status==='active'?' management-campaign-state--active':'')+'">'+safe(x.status==='active'?'Activa':x.status==='closed'?'Cerrada':x.status==='draft'?'Borrador':x.status)+'</span></div><p class="management-campaign-meta">'+safe(x.kind)+' · <time>'+safe(ftime(x.created_at))+'</time></p></div>';}
function row(label,detail){return '<div class="management-row"><div><b>'+safe(label)+'</b><div class="vis-help">'+safe(detail)+'</div></div></div>';}
function small(text){return '<p class="vis-help">'+safe(text)+'</p>';}
function empty(rows,text){return rows.length?rows.map(function(x){return x;}).join(''):'<div class="vis-empty">'+safe(text||'Todavía no hay datos.')+'</div>';}
function short(id){return String(id||'').slice(0,8);}
function ftime(s){return s?new Date(s).toLocaleString('es-ES'):'—';}
function options(items,k,t){return (items||[]).map(function(o){return '<option value="'+safe(o[k])+'">'+safe(o[t])+'</option>';}).join('');}
function getId(){return session&&session.user&&session.user.id;}
// Solo supervisión puede leer existencias teóricas; respeta RLS del servidor.
async function allConsultRows(table,parameters){
 var out=[],size=1000;
 for(var offset=0;offset<100000;offset+=size){
  var rows=await api(table,parameters+'&limit='+size+'&offset='+offset);
  if(!Array.isArray(rows))throw Error('Respuesta de consulta no válida.');
  out.push.apply(out,rows);
  if(rows.length<size)return out;
 }
 throw Error('Consulta demasiado grande. Filtra o importa un inventario más pequeño.');
}
async function readConsultData(){
 if(!isManager())throw Error('Consulta BC reservada a Supervisor o Administrador.');
 var current=await api('bc_import_current','select=import_id,updated_at&limit=1');
 var active=current[0]||null,latest=[],campaignId=null;
 if(!active){latest=await api('stock_snapshot','select=campaign_id,imported_at&order=imported_at.desc&limit=1');campaignId=latest[0]&&latest[0].campaign_id;}
 var lists=await Promise.all([
  allConsultRows('products','select=code,description,unit,barcode&order=code'),
  allConsultRows('locations','select=code&order=code'),
  allConsultRows('fixed_positions','select=product_code,location_code,priority&order=product_code,location_code'),
  active?allConsultRows('bc_import_lines','select=location_code,product_code,lot,quantity,expiry_date&import_id=eq.'+encodeURIComponent(active.import_id)+'&quantity=neq.0&order=location_code,product_code,lot'):
   (campaignId?allConsultRows('stock_snapshot','select=location_code,product_code,lot,quantity&campaign_id=eq.'+encodeURIComponent(campaignId)+'&order=location_code,product_code,lot'):Promise.resolve([])),
  active?api('bc_import_batches','select=file_name&id=eq.'+encodeURIComponent(active.import_id)+'&limit=1'):
   (campaignId?api('campaigns','select=name,status&id=eq.'+encodeURIComponent(campaignId)+'&limit=1'):Promise.resolve([]))
 ]);
 return {products:lists[0],locations:lists[1],fixed:lists[2],stock:lists[3],
  source:active?((lists[4][0]&&lists[4][0].file_name)||'Excel BC'):(campaignId?((lists[4][0]&&lists[4][0].name)||'Campaña de BC'):'Sin importación BC'),
  importedAt:active?active.updated_at:(latest[0]&&latest[0].imported_at||null)};
}
function curr(a){return a.find(function(x){return x.status==='active';});}
// INVENTA ya almacena las líneas importadas. Al iniciar o recuperar la app
// se vuelve a leer el sello del último stock BC, sin reimportar ni modificarlo.
async function refreshBCStatus(){
 var el=typeof document==='undefined'?null:document.getElementById('bcLiveStatus');
 if(!el||!isManager())return;
 el.dataset.bcState='pending';delete el.dataset.bcExport;
 el.textContent='Consultando la última exportación BC en Supabase…';
 try{
  await loadProfile();
  if(!isManager())return;
  var active=await api('bc_import_current','select=import_id,updated_at&limit=1');
  if(!active||!active.length){if(el.isConnected){el.dataset.bcState='missing';el.textContent='Sin exportación BC publicada todavía.';}return;}
  var id=active[0].import_id;
  var rows=await api('bc_import_batches','select=warehouse,stock_rows,committed_at&id=eq.'+encodeURIComponent(id)+'&limit=1');
  if(!el.isConnected)return;
  var last=active[0].updated_at;
  var stale=Date.now()-new Date(last).getTime()>24*60*60*1000;
  el.dataset.bcState=Number.isFinite(new Date(last).getTime())?(stale?'stale':'fresh'):'unknown';
  if(el.dataset.bcState!=='unknown')el.dataset.bcExport=String(last);
  el.textContent='Supabase conectado · Almacén '+(rows[0]&&rows[0].warehouse||'BC')
   +' · '+(rows[0]&&rows[0].stock_rows||0)+' líneas de stock · Actualización: '+ftime(last)
   +(stale?' · Exportación BC con más de 24 horas':'');
 }catch(e){if(el.isConnected){el.dataset.bcState='error';delete el.dataset.bcExport;el.textContent='No se pudo comprobar la sincronización BC: '+e.message;}}
}
async function dataFor(tab){
 if(tab==='dashboard'){
  var arr=await Promise.all([api('campaigns','select=*&order=created_at.desc&limit=10'),api('locations','select=code'),api('products','select=code'),api('incidents','select=*&status=neq.resolved&limit=10'),api('assignments','select=*&order=created_at.desc&limit=10')]);
  // 0.35.2 · Para los pasos guiados: ¿la campaña activa tiene ya tramos?
  var act=curr(arr[0]),segs=act?await api('segments','select=id&campaign_id=eq.'+encodeURIComponent(act.id)+'&status=eq.active&limit=1').catch(function(){return null;}):[];
  return {campaigns:arr[0],locations:arr[1],products:arr[2],incidents:arr[3],assignments:arr[4],activeHasSegments:Array.isArray(segs)?segs.length>0:null};
 }
 if(tab==='fixed'){
  if(!isAdmin())throw Error('Informe exclusivo de Administración.');
  var rows=[];
  for(var offset=0;offset<50000;offset+=1000){
   var segment=await api('rpc/admin_fixed_positions_report','limit=1000&offset='+offset,'POST',{});
   if(!Array.isArray(segment))throw Error('Informe de posiciones fijas incorrecto.');
   rows.push.apply(rows,segment);
   if(segment.length<1000)break;
  }
  return {rows:rows,imports:await api('fixed_position_imports','select=*&order=imported_at.desc&limit=12')};
 }
 if(tab==='progress')return progressData();
 if(tab==='prepare')return prepareData();
 if(tab==='campaigns')return {campaigns:await api('campaigns','select=*&order=created_at.desc&limit=100')};
 if(tab==='users'){var people=await api('rpc/admin_user_directory','', 'POST',{});people.forEach(function(p){permissionVersions[p.user_id]=p.version;});return {profiles:people};}
 if(tab==='assignments'){
  var base=await Promise.all([api('campaigns','select=id,name,kind,status&status=neq.closed&order=created_at.desc&limit=100'),api('profiles','select=user_id,display_name,role,enabled&enabled=eq.true&order=display_name&limit=500'),allConsultRows('locations','select=code&enabled=eq.true&order=code')]);
  if(!base[0].some(function(c){return c.id===segState.campaign;})){var act=base[0].find(function(c){return c.status==='active';});segState.campaign=act?act.id:(base[0][0]?base[0][0].id:'');segState.preview=null;segState.action=null;}
  var segs=[],loose=[];
  if(segState.campaign){var r=await Promise.all([api('rpc/list_segments','', 'POST',{p_campaign:segState.campaign}),api('assignments','select=id,location_code,operator_id,status,created_at&campaign_id=eq.'+encodeURIComponent(segState.campaign)+'&segment_id=is.null&active=eq.true&order=location_code&limit=200')]);segs=Array.isArray(r[0])?r[0]:[];loose=Array.isArray(r[1])?r[1]:[];}
  segState.list=segs;
  return {campaigns:base[0],profiles:base[1],locations:base[2],segments:segs,loose:loose};
 }
 if(tab==='incidents'){
  var cs=await api('campaigns','select=*&order=created_at.desc&limit=100'),act=(cs||[]).find(function(c){return c.status==='active';})||null;
  var a=await Promise.all([api('incidents','select=*'+(act?'&campaign_id=eq.'+encodeURIComponent(act.id):'')+'&order=created_at.desc&limit=500'),api('locations','select=code&order=code&limit=1500'),api('profiles','select=user_id,display_name,enabled&order=display_name&limit=500')]);
  return {incidents:a[0]||[],campaigns:cs||[],locations:a[1]||[],profiles:a[2]||[],campaign:act};
 }
 if(tab==='catalog'){
  var locations=await allConsultRows('locations','select=code,aisle,zone,description,enabled&order=code');
  if(catalogView!=='detail')return {locations:locations};
  var id=catalogLocation;
  var current=await api('bc_import_current','select=import_id&limit=1');
  var active=current[0]||null,latest=[],campaignId=null;
  if(!active){latest=await api('stock_snapshot','select=campaign_id,imported_at&order=imported_at.desc&limit=1');campaignId=latest[0]&&latest[0].campaign_id;}
  var records=await Promise.all([
   allConsultRows('fixed_positions','select=product_code,location_code,priority&location_code=eq.'+encodeURIComponent(id)+'&order=priority,product_code'),
   active?allConsultRows('bc_import_lines','select=product_code,location_code,lot,quantity,expiry_date&import_id=eq.'+encodeURIComponent(active.import_id)+'&quantity=neq.0&location_code=eq.'+encodeURIComponent(id)+'&order=product_code,lot'):
    (campaignId?allConsultRows('stock_snapshot','select=product_code,location_code,lot,quantity&campaign_id=eq.'+encodeURIComponent(campaignId)+'&location_code=eq.'+encodeURIComponent(id)+'&order=product_code,lot'):Promise.resolve([]))
  ]);
  var ids=[...new Set(records[0].concat(records[1]).map(function(r){return r.product_code;}))];
  var products=[];
  for(var start=0;start<ids.length;start+=70){
   var keyset=ids.slice(start,start+70).map(function(k){return '"'+String(k).replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';});
   products.push.apply(products,await api('products','select=code,description,unit&code=in.'+encodeURIComponent('('+keyset.join(',')+')')));
  }
  return {locations:locations,fixed:records[0],stock:records[1],products:products,hasImport:!!(active||campaignId)};
 }
 if(tab==='snapshot'){var a=await Promise.all([api('bc_import_batches','select=*&order=created_at.desc&limit=20'),api('bc_import_current','select=import_id,updated_at&limit=1')]);return {history:a[0],current:a[1]};}
 if(tab==='movements'){var a=await Promise.all([api('campaigns','select=*&status=eq.active&limit=1'),api('locations','select=code&limit=1500'),api('products','select=code&limit=1500'),api('movements','select=*&order=created_at.desc&limit=100')]);return {campaigns:a[0],locations:a[1],products:a[2],movements:a[3]};}
 if(tab==='history')return {history:await api('audit_events','select=*&order=created_at.desc&limit=100')};
 return {};
}
function contentFor(tab,d){
 if(tab==='dashboard'){
  return startSteps(d)+'<section class="management-summary"><h2>Estado general</h2><div class="management-metrics">'
  +metric('Campañas','list-checks',d.campaigns.length,'Registradas · '+(curr(d.campaigns)?'1 activa':'Ninguna activa'))
  +metric('Ubicaciones','map-pin',d.locations.length,'Registradas')
  +metric('Artículos','package',d.products.length,'Registrados')
  +metric('Incidencias pendientes','triangle-alert',d.incidents.length,'Pendientes · hasta 10',d.incidents.length>0)
  +metric('Asignaciones recientes','users',d.assignments.length,'Últimas 10')+'</div></section>'
  +'<section class="management-summary"><h2>Campañas recientes</h2><div class="management-campaigns">'+empty(d.campaigns.map(recentCampaign),'Aún no hay campañas')+'</div></section>';
 }
 if(tab==='fixed'){
  if(!isAdmin())return mgmtCard('Sin permiso','Solo Administración puede consultar el informe.');
  var records=d.rows||[];fixedReportRows=records;
  var prodCount=new Set(records.map(function(r){return r.product_code;})).size;
  var locCount=new Set(records.map(function(r){return r.location_code;})).size;
  var body=mgmtHeading('GESTIÓN ALMACÉN','Informe de posiciones fijas','Asignaciones registradas en Supabase y stock calculado de la última exportación de BC.')
   +mgmtCard('Resumen',
      row('Asignaciones',records.length+' posiciones artículo/ubicación')
     +row('Artículos distintos',prodCount)
     +row('Ubicaciones distintas',locCount)
     +'<div class="vis-stack">'
     +mgmtButton('Descargar informe CSV · Excel','exportFixedReport()')
     +mgmtButton('Imprimir / Guardar PDF','printFixedReport()')+'</div>')
   +'<div class="vis-field"><label for="fixedReportSearch">Filtrar por artículo, descripción, ubicación o pasillo</label>'
   +'<input class="vis-control" type="search" id="fixedReportSearch" placeholder="Buscar..." oninput="INVENTA_MGMT.filterFixedReport(this.value)"></div>'
   +'<p class="vis-help" id="fixedReportCount" role="status">'+records.length+' asignaciones</p>'
   +'<div id="fixedReportList" class="vis-stack">';
  body+=records.length?records.slice(0,100).map(function(r){
   var txt=[r.product_code,r.product_description,r.location_code,r.aisle].join(' ').toLocaleLowerCase('es');
   var units=Number(r.stock_quantity||0).toLocaleString('es-ES',{maximumFractionDigits:3});
   return '<div class="vis-card fixed-report-row" data-fixed-search="'+safe(txt)+'">'
    +'<div class="management-between"><div><b>'+safe(r.location_code)+'</b><small class="vis-help">'+safe(r.aisle||'')+'</small></div>'
    +'<div class="management-right"><b>'+safe(units)+' '+safe(r.unit||'UD')+'</b><small class="vis-help">Stock calculado BC</small></div></div>'
    +'<p><b>'+safe(r.product_code)+'</b> · '+safe(r.product_description)+'</p>'
    +'<small class="vis-help">Asignada: '+safe(ftime(r.assigned_at))+'</small></div>';
  }).join(''):'<div class="vis-notice">No hay posiciones fijas marcadas todavía. Ve a Ubicaciones y marca los artículos que correspondan.</div>';
  return (window.INVENTA_FIXED_IMPORT?window.INVENTA_FIXED_IMPORT.panel(d.imports):'')
   +body+'</div>'+(records.length>100?'<p class="vis-help">Se muestran las primeras 100 posiciones. Busca un artículo o descarga el informe completo.</p>':'');
 }
 if(tab==='campaigns'){
  campaignList=d.campaigns||[];
  return mgmtCard('Nueva campaña · Solo Administrador',
   isAdmin()?mgmtField('campName','Nombre','Inventario anual 2026')
   +'<div class="vis-field"><label for="campKind">Tipo</label><select class="vis-control" id="campKind"><option value="micro">Microrecuento</option><option value="annual">Inventario anual</option></select></div>'
   +mgmtButton('Crear campaña en borrador','newCampaign()',true):small('Solo el administrador abre o cierra campañas.'))
   +mgmtCard('Campañas existentes',empty(d.campaigns.map(function(x){return row(x.name,x.kind+' · '+x.status+' · '+ftime(x.created_at))
    +(isAdmin()&&x.status!=='closed'?mgmtButton(x.status==='draft'?'Abrir campaña: '+x.name:'Cerrar campaña: '+x.name,'setCampaign(\''+x.id+'\',\''+(x.status==='draft'?'active':'closed')+'\')'):'')
    +(x.status!=='draft'?mgmtButton('Descargar informe (CSV · Excel): '+x.name,'exportCampaignReport(\''+x.id+'\')'):'')
    +(isAdmin()?'<button class="vis-button-secondary management-danger" onclick="INVENTA_MGMT.deleteCampaign(\''+safe(x.id)+'\')">Eliminar campaña: '+safe(x.name)+'</button>':'');})));
 }
 if(tab==='users'){
  return mgmtCard('Usuarios y permisos',
  small('Todos empiezan como Operario. Solo un Administrador puede cambiar roles o activar/desactivar usuarios.')
  +empty(d.profiles.map(function(u){return '<div class="management-row"><b>'+safe(u.display_name||short(u.user_id))+'</b><div class="vis-help">'+safe(u.user_id)+'</div>'+small((u.email||'')+' · '+(u.email_confirmed?'Correo confirmado':'Correo pendiente de confirmar'))
   +'<select class="vis-control" aria-label="Rol del usuario" id="role_'+safe(u.user_id)+'"><option value="operator" '+(u.role==='operator'?'selected':'')+'>Operario</option><option value="supervisor" '+(u.role==='supervisor'?'selected':'')+'>Supervisor</option><option value="admin" '+(u.role==='admin'?'selected':'')+'>Administrador</option></select>'
   +'<label class="management-check"><input type="checkbox" id="enabled_'+safe(u.user_id)+'" '+(u.enabled?'checked':'')+'> Usuario habilitado</label>'
   +mgmtField('reason_'+u.user_id,'Motivo del cambio','Explica el alta o cambio de permisos')
   +mgmtButton('Guardar permisos','updateUser(\''+u.user_id+'\')',true)+'</div>'; })));
 }
 if(tab==='progress')return progressView(d);
 if(tab==='prepare')return prepareView(d);
 if(tab==='assignments')return segmentsView(d);
 if(tab==='incidents')return incidentsView(d);
 if(tab==='catalog')return catalogContent(d);
 if(tab==='snapshot'){
  return window.INVENTA_BC?window.INVENTA_BC.panel(d,isAdmin()):mgmtCard('Importador Excel BC','No se ha cargado el módulo Excel. Recarga la aplicación.');
 }
 if(tab==='movements'){
  return mgmtCard('Movimiento interno · No escribe en BC',mgmtSelect('moveCamp','Campaña abierta',d.campaigns,'id','name')
   +mgmtSelect('moveSource','Origen',d.locations,'code','code')+mgmtSelect('moveDestination','Destino',d.locations,'code','code')
   +mgmtSelect('moveProduct','Artículo',d.products,'code','description')
   +mgmtField('moveQty','Cantidad','1','number')+mgmtField('moveReason','Motivo','Reubicación')+mgmtButton('Registrar movimiento','newMovement()',true))
   +mgmtCard('Movimientos registrados',empty(d.movements.map(function(m){return row(m.source_location+' → '+m.destination_location,m.product_code+' · '+m.quantity+' · '+m.reason+' · '+ftime(m.created_at));})));
 }
 if(tab==='history'){
  return mgmtCard('Historial de operaciones',small('Auditoría de cambios; no editable desde la aplicación.')
   +empty(d.history.map(function(x){return row(x.relation_name+' · '+x.operation+' · '+x.record_id,(x.actor_id?short(x.actor_id):'Sistema')+' · '+ftime(x.created_at)+(x.after_row&&x.after_row.permission_reason?' · Motivo: '+x.after_row.permission_reason:'')+(x.relation_name==='profiles'&&x.before_row?' · '+x.before_row.role+'/'+x.before_row.enabled+' → '+x.after_row.role+'/'+x.after_row.enabled:''));})));
 }
 return '';
}
// Gestión de ubicaciones: primero pasillos A-T, luego ubicaciones y finalmente su contenido.
function locationAisle(l){
 var code=String(l.code||'').trim().toUpperCase();
 // RET, CADCAP, cámaras, racks y otras zonas no pertenecen a un pasillo A–T.
 return /^[A-T][0-9]{2,}[-_]/.test(code)?code.charAt(0):'OTROS';
}
function catalogCodeAction(fn,id,label,classes){
 return '<button type="button" class="'+(classes||'vis-button-secondary')+'" onclick="INVENTA_MGMT.'+fn+'('+safe(JSON.stringify(id))+')">'+label+'</button>';
}
function catalogMaintenance(){
 return '<details class="vis-card vis-accordion catalog-maintenance"><summary>Opciones de mantenimiento'+homeIcon('chevron-down')+'</summary>'
  +'<div class="catalog-maintenance-body"><h3>Crear artículo</h3>'
  +mgmtField('prodCode','Código','PRD000123')+mgmtField('prodDesc','Descripción','Nombre')+mgmtField('prodUnit','Unidad','UD')
  +mgmtButton('Guardar artículo','newProduct()',true)+'</div></details>';
}
function catalogContent(d){
 var locs=d.locations||[],letters='ABCDEFGHIJKLMNOPQRST'.split('');
 if(catalogView==='aisles'){
  var byAisle=new Map(letters.map(function(letter){return [letter,0];}));
  locs.forEach(function(l){var a=locationAisle(l);if(byAisle.has(a))byAisle.set(a,byAisle.get(a)+1);});
  var other=locs.filter(function(l){return !byAisle.has(locationAisle(l));});
  return mgmtHeading('UBICACIONES','Selecciona un pasillo','De la A a la T. Después podrás consultar sus ubicaciones.')
   +'<div class="catalog-aisles">'+letters.map(function(letter){
    return '<button type="button" class="vis-button-secondary catalog-aisle" onclick="INVENTA_MGMT.openCatalogAisle(\''+letter+'\')">'
     +'<b>'+letter+'</b><small>'+byAisle.get(letter)+' ubic.</small></button>';
   }).join('')+'</div>'
   +(other.length?catalogCodeAction('openCatalogAisle','OTROS','Otras ubicaciones ('+other.length+')','vis-button-secondary catalog-full'):'')
   +catalogMaintenance();
 }
 if(catalogView==='locations'){
  var inAisle=locs.filter(function(l){return catalogAisle==='OTROS'?!letters.includes(locationAisle(l)):locationAisle(l)===catalogAisle;});
  return mgmtHeading('UBICACIONES','Pasillo '+catalogAisle,inAisle.length+' ubicaciones registradas')
   +mgmtButton('← Todos los pasillos','backCatalog()')
   +'<div class="vis-field"><label for="catalogSearch">Buscar ubicación</label>'
   +'<input id="catalogSearch" class="vis-control" placeholder="Código o descripción" oninput="INVENTA_MGMT.filterCatalogLocations(this.value)"></div>'
   +'<div id="catalogLocationList" class="vis-stack">'+(inAisle.length?inAisle.map(function(l){
    return '<button type="button" class="vis-list-item catalog-location" data-catalog-location="'+safe((l.code+' '+(l.description||'')).toLowerCase())+'" '
      +'onclick="INVENTA_MGMT.openCatalogLocation('+safe(JSON.stringify(l.code))+')"><span class="vis-list-copy"><strong>'+safe(l.code)+'</strong>'
      +'<small>'+safe(l.description||l.zone||'')+'</small></span><span class="vis-list-chevron"><svg class="vis-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><use href="#vis-icon-chevron-right"/></svg></span></button>';
   }).join(''):'<div class="vis-card"><p class="vis-help">Este pasillo aún no tiene ubicaciones registradas.</p></div>')+'</div>'
   +'<details class="vis-card vis-accordion catalog-maintenance"><summary>Añadir ubicación'+homeIcon('chevron-down')+'</summary><div class="catalog-maintenance-body">'
   +mgmtField('locCode','Código','Ejemplo: '+(catalogAisle==='OTROS'?'K':'A')+'00-P01')
   +(catalogAisle==='OTROS'?mgmtField('locAisle','Pasillo','Por ejemplo U o Z')
    :'<input type="hidden" id="locAisle" value="'+safe(catalogAisle)+'">')
   +mgmtField('locZone','Zona','Opcional')+mgmtField('locDescription','Descripción','Opcional')
   +mgmtButton('Guardar nueva ubicación','newLocation()',true)+'</div></details>';
 }
 var location=locs.find(function(l){return l.code===catalogLocation;});
 var fixed=d.fixed||[],stocks=d.stock||[],pmap=new Map((d.products||[]).map(function(p){return [p.code,p];}));
 var byProduct=new Map();
 function add(code){
  if(!byProduct.has(code))byProduct.set(code,{code:code,total:0,fixed:false,priority:99});
  return byProduct.get(code);
 }
 fixed.forEach(function(f){var x=add(f.product_code);x.fixed=true;x.priority=Math.min(x.priority,f.priority||1);});
  stocks.forEach(function(s){
   var q=Number(s.quantity);
   if(!Number.isFinite(q)||q===0)return;
   var x=add(s.product_code);x.total+=q;
  });
  var entries=[...byProduct.values()].sort(function(a,b){return (Number(b.fixed)-Number(a.fixed))||(a.priority-b.priority)||a.code.localeCompare(b.code,'es',{numeric:true});});
  var display=entries.length?entries.map(function(e){
  var p=pmap.get(e.code)||{},name=p.description||'Artículo sin descripción',unit=p.unit||'UD';
  return '<div class="catalog-product'+(e.fixed?' catalog-fixed-shade':'')+'"><div><b>'+safe(e.code)+'</b><small>'+safe(name)+'</small>'
   +'</div><div class="catalog-product-right"><b>'+e.total.toLocaleString('es-ES')+' '+safe(unit)+'</b>'
   +(e.total<0?'<span class="vis-chip management-warning">STOCK NEGATIVO BC</span>':'')
   +(e.fixed&&e.total===0?'<span class="vis-chip management-warning">'+(d.hasImport?'SIN STOCK':'SIN DATOS BC')+'</span>':'')
   +(isAdmin()?'<button type="button" class="vis-button-secondary" onclick="INVENTA_MGMT.toggleCatalogFixed('+safe(JSON.stringify(e.code))+','+(e.fixed?'true':'false')+')">'+(e.fixed?'Desmarcar posición':'Marcar posición fija')+'</button>':'')
   +'</div></div>';
 }).join(''):'<p class="vis-empty">No hay artículos ni posiciones fijas registrados aquí.</p>';
 return mgmtHeading('PASILLO '+catalogAisle,'Ubicación '+catalogLocation,location?(location.description||location.zone||''):'')
  +mgmtButton('← Volver al pasillo '+catalogAisle,'backCatalog()')
  +mgmtCard('Artículos en esta ubicación',small(d.hasImport?'Existencias de la última importación BC.':'Todavía no hay existencias BC importadas.')
    +'<div class="catalog-product-list">'+display+'</div>')
  +(isAdmin()?'<details class="vis-card vis-accordion catalog-maintenance"><summary>Marcar posición fija de otro artículo'+homeIcon('chevron-down')+'</summary><div class="catalog-maintenance-body">'
  +small('Permite fijar artículos sin existencias. La asignación persiste al actualizar el Excel BC.')
  +mgmtField('fixedProd','Código del artículo','PRD000123')
  +'<input type="hidden" id="fixedLoc" value="'+safe(catalogLocation)+'">'
  +'<input type="hidden" id="fixedPriority" value="1">'
  +mgmtButton('Guardar posición fija','newFixed()',true)+'</div></details>':'');
}
function filterCatalogLocations(query){
 var term=String(query||'').trim().toLowerCase();
 if(typeof document==='undefined')return;
 document.querySelectorAll('[data-catalog-location]').forEach(function(node){
  node.hidden=!node.getAttribute('data-catalog-location').includes(term);
 });
}
function openCatalogAisle(aisle){
 if(section!=='catalog'||!check())return;
 if(aisle!=='OTROS'&&!/^[A-T]$/.test(aisle))return;
 catalogAisle=aisle;catalogLocation='';catalogView='locations';notice='';render();
}
function openCatalogLocation(code){
 if(section!=='catalog'||!check())return;
 catalogLocation=String(code);catalogView='detail';notice='';render();
}
function backCatalog(){
 if(section!=='catalog'||!check())return;
 if(catalogView==='detail'){catalogView='locations';catalogLocation='';}
 else{catalogView='aisles';catalogAisle='';}
 notice='';render();
}
async function render(){
 var serial=++renderSerial;
 try{await loadProfile();}catch(e){if(serial===renderSerial)show(mgmtCard('Sin conexión verificada','<div class="management-title"><span class="management-dot management-dot--error" role="img" aria-label="Sin conexión verificada"></span>'+small(e.message)+'</div>'));return;}
 if(serial!==renderSerial)return;
 if(!check())return;
 var s=section;
 show(shell(mgmtCard('Cargando información…',small('Consultando datos autorizados.'))));
 try{
 var d=await dataFor(s);if(serial!==renderSerial||s!==section||!check())return;
 show(shell(contentFor(s,d)));
 }catch(e){if(serial===renderSerial)show(shell(mgmtCard('No se pudo cargar',small(e.message)+(e.kind==='session_expired'?mgmtButton('Volver a entrar','reLogin()',true):mgmtButton('Reintentar','render()')))));}
}
function open(s){if(!check())return;section=s;if(s==='catalog'){catalogView='aisles';catalogAisle='';catalogLocation='';}notice='';render();}
function reLogin(){session=null;profile=null;localStorage.removeItem(STORE);notice='';if(typeof go==='function')go('manager-login');}
async function mutate(action,message){
 if(pending)return;pending=true;notice='';
 try{await loadProfile();if(!check())return;var result=await action();notice=(typeof message==='function'?message(result):message)||'Guardado correctamente.';await render();}
 catch(e){notice='No se ha podido guardar: '+e.message+(e.kind==='session_expired'?' Pulsa «Volver a entrar».':'');await render();}
 finally{pending=false;}
}
function required(v,what){if(!v)throw Error('Falta '+what);return v;}
function qty(v){var n=Number(String(v).replace(',','.'));if(!Number.isFinite(n)||n<0)throw Error('Cantidad incorrecta');return n;}
function uuid(){return crypto.randomUUID();}
function newCampaign(){if(!isAdmin())return;mutate(function(){return api('campaigns','', 'POST',{name:required(val('campName'),'nombre'),kind:val('campKind'),status:'draft',created_by:getId()});},'Campaña creada en borrador.');}
/* 0.33.0 · Eliminar campaña (CP000-045): solo Administración. El servidor (inventa.delete_campaign) comprueba
   el rol y que la confirmación sea exactamente el nombre; borra todo lo que depende de la campaña y deja una fila resumen. */
var campaignList=[];
var DELETED_LABELS={counts:'recuentos',assignments:'asignaciones',segments:'tramos',segment_locations:'ubicaciones de tramo',movements:'movimientos',stock_snapshot:'líneas de teórico',incidents:'incidencias'};
function deletedSummary(r){var d=r&&r.deleted||{};return 'Campaña «'+(r&&r.name||'')+'» eliminada: '+Object.keys(DELETED_LABELS).map(function(k){return Number(d[k]||0)+' '+DELETED_LABELS[k];}).join(', ')+'.';}
function deleteCampaign(id){
 if(!isAdmin())return false;
 var c=campaignList.find(function(x){return x.id===id;});if(!c)return false;
 var typed=typeof prompt==='function'?prompt('Eliminar la campaña «'+c.name+'»'+(c.status==='active'?' (ACTIVA)':'')+'.\n\nSe borrarán para siempre la campaña y todos sus recuentos, asignaciones, tramos, movimientos, teórico e incidencias. No se puede deshacer.\n\nEscribe el nombre exacto de la campaña para confirmar:',''):null;
 if(typed===null)return false;
 if(typed!==c.name){notice='No se ha eliminado: el nombre escrito no coincide exactamente con «'+c.name+'».';render();return false;}
 return mutate(async function(){var r=await api('rpc/delete_campaign','','POST',{p_campaign:id,p_confirm:typed});return Array.isArray(r)?r[0]:r;},deletedSummary);
}
function setCampaign(id,status){if(!isAdmin())return;if(!confirm('¿Confirmar cambio de campaña a '+status+'?'))return;mutate(function(){var body={status:status};if(status==='active')body.starts_at=new Date().toISOString();if(status==='closed')body.closed_at=new Date().toISOString();return api('campaigns','id=eq.'+id,'PATCH',body);},'Estado de campaña actualizado.');}
function updateAssignment(id){mutate(function(){return api('assignments','id=eq.'+id,'PATCH',{status:val('assStatus_'+id)});},'Estado de asignación actualizado.');}
/* ── Fase B · Tramos: rango de ubicaciones asignado en un paso a una o dos personas.
   El servidor (RPC preview_segment/assign_segment/reassign_segment/release_segment/list_segments)
   valida permisos, formato, solapes y versión; aquí solo se recogen datos y se muestran avisos. */
var SEG_STATUS={pending:'Pendiente',in_progress:'En curso',completed:'Contada',review:'En revisión'};
function hasField(id){return !!(typeof document!=='undefined'&&document.getElementById&&document.getElementById(id));}
function readSegForm(){
 if(hasField('segCampaign'))segState.campaign=val('segCampaign');
 if(hasField('segCycle'))segState.cycle=val('segCycle')==='2'?'2':'1';
 if(hasField('segFrom'))segState.from=val('segFrom');
 if(hasField('segTo'))segState.to=val('segTo');
 if(hasField('segOp'))segState.op=val('segOp');
 if(hasField('segPartner'))segState.partner=val('segPartner');
}
function segKey(){return [segState.campaign,segState.cycle,segState.from.toUpperCase(),segState.to.toUpperCase()].join('|');}
/* Identificador de orden (idea de F2 CP012): se reutiliza si hay que reintentar, para no duplicar. */
function newMutationId(){return crypto.randomUUID();}
/* ── 0.35.2 · Sin campaña activa: pasos guiados para empezar un inventario ──
   1 · Crear campaña (borrador) → 2 · Activarla → 3 · Asignar tramos. Cada paso se marca por el estado real.
   Crear y activar es solo de Administración (RLS); Supervisión ve los pasos y quién los hace. */
function startSteps(d){
 var cs=d.campaigns||[],act=curr(cs),draft=cs.find(function(c){return c.status==='draft';});
 if(act&&d.activeHasSegments!==false)return '';
 var admin=isAdmin(),steps=[
  {done:!!(act||draft),title:'Crear la campaña',text:draft&&!act?'Borrador listo: «'+draft.name+'».':admin?'Con «Preparar inventario» se crea, se abre y se reparten los tramos en un solo paso.':'Lo hace Administración.',tab:admin&&!draft?'prepare':'campaigns',go:admin&&!draft?'Preparar inventario':'Ir a Campañas'},
  {done:!!act,title:'Activarla',text:act?'Activa: «'+act.name+'».':admin?'En «Campañas», pulsa «Abrir campaña: …» en el borrador.':'Lo hace Administración.',tab:'campaigns',go:'Ir a Campañas'},
  {done:false,title:'Asignar tramos',text:act?'Reparte las ubicaciones entre las personas en «Tramos».':'Cuando la campaña esté activa.',tab:'assignments',go:'Ir a Tramos'}];
 var next=steps.findIndex(function(s){return !s.done;});
 return (admin||act?'<section class="vis-card real-quick"><h2>Contar un pasillo</h2><p class="vis-help">Lo más rápido: elige el pasillo y empieza a contar.</p><button type="button" class="vis-button-primary" onclick="INVENTA_MGMT.goCount()">Empezar a contar</button></section>':'')+'<section class="vis-card start-steps" aria-label="Empezar un inventario"><h2>'+safe(act?'La campaña activa aún no tiene tramos':'No hay campaña activa')+'</h2><p class="vis-help">Los operarios no ven nada en «Mis recuentos» hasta completar estos pasos.</p><ol class="start-steps-list">'
  +steps.map(function(s,i){var cur=i===next;return '<li class="start-step'+(s.done?' start-step--done':cur?' start-step--current':'')+'"><span class="start-step-num" aria-hidden="true">'+(s.done?'✓':i+1)+'</span><span class="start-step-copy"><b>'+safe(s.title)+(s.done?' · hecho':'')+'</b><small>'+safe(s.text)+'</small></span>'
   +(cur&&(admin||s.tab==='assignments'||act)?'<button type="button" class="vis-button-'+(cur?'primary':'secondary')+' start-step-go" onclick="INVENTA_MGMT.open(\''+s.tab+'\')">'+safe(s.go)+'</button>':'')+'</li>';}).join('')+'</ol></section>';
}
/* ── 0.36.0 · Preparar inventario (solo Administración) ──
   Crea la campaña, la abre y asigna todos los tramos en un paso, con el reparto que calcula INVENTA_PLAN
   (mismo orden y mismas reglas que el servidor; comprobado en el laboratorio). Usa las funciones existentes:
   POST/PATCH campaigns (RLS: solo Administración) y preview_segment/assign_segment. Sin cambios en Supabase. */
var prepState={name:'',kind:'annual',aisles:null,people:[],pairs:{}};
async function prepareData(){
 if(!isAdmin())throw Error('Preparar inventario es solo para Administración.');
 var r=await Promise.all([api('campaigns','select=id,name,status&status=eq.active&limit=1'),allConsultRows('locations','select=code,enabled&order=code'),
  api('profiles','select=user_id,display_name,role,enabled&enabled=eq.true&order=display_name&limit=500')]);
 var aisles=window.INVENTA_PLAN.aisles(r[1]);
 if(!prepState.aisles){prepState.aisles={};aisles.forEach(function(a){if(a.key!=='OTROS')prepState.aisles[a.key]=true;});}
 return {active:r[0][0]||null,locations:r[1],aisles:aisles,profiles:r[2]};
}
function prepName(id,d){var p=(d.profiles||[]).find(function(x){return x.user_id===id;});return p?(p.display_name||'Sin nombre'):'—';}
function prepSection(n,title,body,done){return '<section class="vis-card prep-section"><h3><span class="prep-num'+(done?' prep-num--done':'')+'" aria-hidden="true">'+(done?'✓':n)+'</span>'+safe(title)+'</h3><div class="vis-stack">'+body+'</div></section>';}
function prepPlan(d){return window.INVENTA_PLAN.plan({locations:d.locations,aisles:prepState.aisles,people:prepState.people,pairs:prepState.pairs});}
function prepareView(d){
 if(d.active)return mgmtCard('Preparar inventario','<div class="vis-empty">'+safe('Ya hay una campaña activa («'+d.active.name+'»). Ciérrala en «Campañas» antes de preparar otra: solo puede haber una abierta.')+'</div>'+mgmtButton('Ir a Campañas',"open('campaigns')",true));
 var plan=prepPlan(d),sel=prepState.people,name=prepState.name.trim();
 var s1='<div class="vis-field"><label for="prepName">Nombre</label><input class="vis-control" id="prepName" autocomplete="off" placeholder="Inventario anual 2026" value="'+safe(prepState.name)+'" oninput="INVENTA_MGMT.prepName(this.value)"></div>'
  +'<div class="progress-filters">'+pChip('Inventario anual',"prepKind('annual')",prepState.kind==='annual')+pChip('Microrecuento',"prepKind('micro')",prepState.kind==='micro')+'</div>';
 var s2='<div class="progress-filters">'+d.aisles.map(function(a){return pChip((a.key==='OTROS'?'Otras':a.key)+' · '+a.count,"prepAisle('"+safe(a.key)+"')",!!prepState.aisles[a.key]);}).join('')+'</div>'+small(plan.total+' ubicaciones habilitadas en los pasillos elegidos.');
 var people=(d.profiles||[]).filter(function(p){return p.role!=='admin'||sel.indexOf(p.user_id)>=0;});
 var s3='<div class="progress-filters">'+people.map(function(p){return pChip(p.display_name||'Sin nombre',"prepPerson('"+safe(p.user_id)+"')",sel.indexOf(p.user_id)>=0);}).join('')+'</div>'
  +(sel.length>1?sel.map(function(id){var other=sel.filter(function(x){return x!==id;}),of=Object.keys(prepState.pairs).find(function(k){return prepState.pairs[k]===id;});
   if(of)return '<p class="vis-help prep-pair">'+safe(prepName(id,d)+': en pareja con '+prepName(of,d)+'.')+'</p>';
   return '<div class="vis-field prep-pair"><label for="prepPair_'+safe(id)+'">'+safe('Pareja de '+prepName(id,d))+'</label><select class="vis-control" id="prepPair_'+safe(id)+'" onchange="INVENTA_MGMT.prepPair(\''+safe(id)+'\',this.value)"><option value="">Sin pareja</option>'+other.map(function(o){return '<option value="'+safe(o)+'"'+(prepState.pairs[id]===o?' selected':'')+'>'+safe(prepName(o,d))+'</option>';}).join('')+'</select></div>';}).join(''):'')
  +small(sel.length?plan.groups.length+(plan.groups.length===1?' grupo':' grupos')+' (cada pareja cuenta como uno).':'Elige quién va a contar.');
 var s4=plan.segments.length?plan.perGroup.map(function(g){
   var who=prepName(g.operator,d)+(g.partner?' + '+prepName(g.partner,d):''),cut=g.segments.some(function(s){return s.cutsAisle;});
   return '<div class="vis-card prep-group"><span class="prep-group-copy"><strong>'+safe(who)+'</strong><small>'+safe(g.segments.map(function(s){return s.from===s.to?s.from:s.from+' → '+s.to;}).join(' · '))+'</small>'+(cut?pBadge('small','Corta un pasillo'):'')+'</span><span class="progress-item-num"><b>'+g.count+'</b><small>ubic.</small></span></div>';}).join('')
  +small(plan.segments.length+(plan.segments.length===1?' tramo':' tramos')+' en orden de recorrido, lo más parecidos posible. Cada pasillo va en su propio tramo y se corta donde hay una ubicación que no se cuenta.')
  :'<div class="vis-empty">Elige pasillos y personas para ver el reparto.</div>';
 var ready=name&&plan.segments.length;
 return mgmtCard('Preparar inventario','<p class="vis-help">Crea la campaña, la abre y reparte los tramos en un solo paso. Los cambios se pueden hacer después en «Tramos».</p>'
  +prepSection(1,'Campaña',s1,!!name)+prepSection(2,'Qué contar',s2,plan.total>0)+prepSection(3,'Quién cuenta',s3,plan.groups.length>0)+prepSection(4,'Reparto',s4,false)
  +'<div class="vis-card prep-summary"><b>Al pulsar «Abrir inventario»</b><ol><li>'+safe('Se crea «'+(name||'…')+'».')+'</li><li>Se abre (pasa a activa).</li><li>'+safe('Se asignan los '+plan.segments.length+' tramos.')+'</li></ol><small>Si falla algún tramo, la campaña queda abierta y se indica cuál falta para asignarlo en «Tramos».</small></div>'
  +'<button type="button" class="vis-button-primary"'+(ready?'':' disabled')+' onclick="INVENTA_MGMT.prepRun()">'+safe(ready?'Abrir inventario y asignar '+plan.segments.length+(plan.segments.length===1?' tramo':' tramos'):'Completa nombre, pasillos y personas')+'</button>');
}
function prepNameSet(v){prepState.name=String(v==null?'':v).slice(0,120);}
function prepKind(k){prepState.kind=k==='micro'?'micro':'annual';return render();}
function prepAisle(k){prepState.aisles=prepState.aisles||{};prepState.aisles[k]=!prepState.aisles[k];return render();}
function prepPerson(id){var i=prepState.people.indexOf(id);if(i>=0){prepState.people.splice(i,1);delete prepState.pairs[id];Object.keys(prepState.pairs).forEach(function(k){if(prepState.pairs[k]===id)delete prepState.pairs[k];});}else prepState.people.push(id);return render();}
function prepPair(id,partner){
 Object.keys(prepState.pairs).forEach(function(k){if(k===id||prepState.pairs[k]===id||(partner&&(k===partner||prepState.pairs[k]===partner)))delete prepState.pairs[k];});
 if(partner&&partner!==id)prepState.pairs[id]=partner;return render();
}
async function prepRun(){
 if(!isAdmin())return false;
 var name=prepState.name.trim(),d,plan;
 try{d=await prepareData();}catch(e){notice='No se ha podido guardar: '+e.message;return render();}
 if(d.active){notice='No se ha podido guardar: ya hay una campaña activa («'+d.active.name+'»).';return render();}
 plan=prepPlan(d);
 if(!name){notice='No se ha podido guardar: escribe el nombre de la campaña.';return render();}
 if(!plan.segments.length){notice='No se ha podido guardar: elige pasillos y personas.';return render();}
 if(typeof confirm==='function'&&!confirm('¿Crear y abrir «'+name+'» y asignar '+plan.segments.length+' tramos ('+plan.total+' ubicaciones)?'))return false;
 var created=null,done=0,failed=[];
 return mutate(async function(){
  var c=await api('campaigns','','POST',{name:name,kind:prepState.kind,status:'draft',created_by:getId()});created=Array.isArray(c)?c[0]:c;
  if(!created||!created.id)throw Error('El servidor no devolvió la campaña creada.');
  try{await api('campaigns','id=eq.'+encodeURIComponent(created.id),'PATCH',{status:'active',starts_at:new Date().toISOString()});}
  catch(e){throw Error('Campaña «'+name+'» creada en borrador, pero no se pudo abrir: '+e.message+'. Ábrela en «Campañas».');}
  for(var i=0;i<plan.segments.length;i++){var s=plan.segments[i];
   try{var pv=await api('rpc/preview_segment','','POST',{p_campaign:created.id,p_from:s.from,p_to:s.to,p_cycle:1});
    if(!pv||Number(pv.total)!==s.count)throw Error('el servidor calcula '+(pv&&pv.total)+' ubicaciones y el reparto '+s.count);
    await api('rpc/assign_segment','','POST',{p_mutation_id:newMutationId(),p_campaign:created.id,p_from:s.from,p_to:s.to,p_cycle:1,p_operator:s.operator,p_partner:s.partner||null,p_fingerprint:pv.fingerprint});done++;}
   catch(e){failed.push((s.from===s.to?s.from:s.from+'→'+s.to)+': '+e.message);}
  }
  prepState={name:'',kind:'annual',aisles:null,people:[],pairs:{}};progressInvalidate();
 },function(){return 'Inventario «'+name+'» abierto: '+done+' de '+plan.segments.length+' tramos asignados ('+plan.total+' ubicaciones).'+(failed.length?' Faltan por asignar en «Tramos»: '+failed.join(' · '):'');});
}
/* ── 0.40.0 · Recuento sencillo ── Elegir pasillo y contar. Si hay una campaña activa se añade el pasillo a ella;
   si no, se crea y se abre sola. Mismas funciones y permisos del servidor que «Preparar inventario». */
async function quickData(){
 if(!isManager())throw Error('Solo Supervisión o Administración.');
 var r=await Promise.all([allConsultRows('locations','select=code,enabled&order=code'),api('profiles','select=user_id,display_name,role,enabled&enabled=eq.true&order=display_name&limit=500'),api('bc_import_current','select=updated_at&limit=1').catch(function(){return null;})]);
 return {aisles:window.INVENTA_PLAN.aisles(r[0]).filter(function(a){return a.key!=='OTROS';}),people:r[1],importedAt:Array.isArray(r[2])?(r[2][0]&&r[2][0].updated_at||''):null};
}
function quickName(){var d=new Date();return 'Recuento '+d.toLocaleDateString('es-ES')+' '+d.toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'});}
async function quickStart(aisle,person){
 if(pending)throw Error('Espera a que termine la operación en curso.');
 pending=true;
 try{
  await loadProfile();if(!isManager())throw Error('Solo Supervisión o Administración puede empezar un recuento.');
  var act=await api('campaigns','select=id,name,status&status=eq.active&limit=1'),camp=act[0]||null,sel={};sel[aisle]=true;
  if(!camp&&!isAdmin())throw Error('Solo Administración puede empezar un recuento nuevo.');
  var plan=window.INVENTA_PLAN.plan({locations:await allConsultRows('locations','select=code,enabled&order=code'),aisles:sel,people:[person||getId()],pairs:{}});
  if(!plan.segments.length)throw Error('El pasillo '+aisle+' no tiene ubicaciones que contar.');
  if(!camp){
   var c=await api('campaigns','','POST',{name:quickName(),kind:'micro',status:'draft',created_by:getId()});camp=Array.isArray(c)?c[0]:c;
   if(!camp||!camp.id)throw Error('El servidor no devolvió el recuento creado.');
   await api('campaigns','id=eq.'+encodeURIComponent(camp.id),'PATCH',{status:'active',starts_at:new Date().toISOString()});
  }
  var ready=[],i,s,pv;
  for(i=0;i<plan.segments.length;i++){s=plan.segments[i];
   pv=await api('rpc/preview_segment','','POST',{p_campaign:camp.id,p_from:s.from,p_to:s.to,p_cycle:1});
   if(pv&&pv.conflicts&&Number(pv.conflicts.count)>0)throw Error('el pasillo '+aisle+' ya lo tiene '+((pv.conflicts.items||[])[0]||{}).people+' en este recuento.');
   if(!pv||Number(pv.total)!==s.count)throw Error('Las ubicaciones han cambiado; vuelve a intentarlo.');
   ready.push({s:s,fingerprint:pv.fingerprint});}
  for(i=0;i<ready.length;i++){s=ready[i].s;
   await api('rpc/assign_segment','','POST',{p_mutation_id:newMutationId(),p_campaign:camp.id,p_from:s.from,p_to:s.to,p_cycle:1,p_operator:s.operator,p_partner:null,p_fingerprint:ready[i].fingerprint});}
  progressInvalidate();return {campaign:camp,total:plan.total};
 }finally{pending=false;}
}
/* 0.41.0 · Stock teórico de una ubicación (lotes sumados) y su fecha; solo Administración. */
async function readTheory(campaign,location,source){
 if(!isAdmin())throw Error('Solo Administración ve el stock teórico al contar.');
 var q='&location_code=eq.'+encodeURIComponent(location)+'&limit=1000&offset=0',rows,at='';
 if(source==='campaign')rows=await api('stock_snapshot','select=product_code,quantity,imported_at&campaign_id=eq.'+encodeURIComponent(campaign)+q);
 else{
  var cur=await api('bc_import_current','select=import_id,updated_at&limit=1');if(!cur||!cur[0])return null;
  at=cur[0].updated_at;rows=await api('bc_import_lines','select=product_code,quantity&import_id=eq.'+encodeURIComponent(cur[0].import_id)+q);
 }
 if(!Array.isArray(rows))throw Error('Respuesta no válida.');
 var by={};rows.forEach(function(r){by[r.product_code]=Math.round(((by[r.product_code]||0)+Number(r.quantity||0))*1000)/1000;if(!at&&r.imported_at)at=r.imported_at;});
 return {by:by,at:at};
}
function openResults(){section='progress';progressState.force=true;progressState.view='diffs';progressState.filter='all';notice='';go('management');}
function finishCount(){
 var c=progressState.cache&&progressState.cache.campaign,t=progressState.cache&&progressState.cache.data.result.totals;
 if(!isAdmin()||!c||c.status!=='active')return false;
 var here=window.INVENTA_REAL&&window.INVENTA_REAL.pending?window.INVENTA_REAL.pending():0;
 if(here){notice='No se ha podido guardar: quedan '+here+' recuentos en este móvil sin enviar. Entra en «Hacer inventario» y sincroniza.';return render();}
 var left=t.locations-t.counted;
 if(!confirm('¿Terminar «'+c.name+'»?'+(left?'\n\nQuedan '+left+(left===1?' ubicación':' ubicaciones')+' sin terminar.':'')+'\n\nYa no se podrá contar más en él. Las diferencias seguirán aquí.'))return false;
 return mutate(async function(){await api('campaigns','id=eq.'+encodeURIComponent(c.id),'PATCH',{status:'closed',closed_at:new Date().toISOString()});progressInvalidate();},'Recuento terminado. Business Central no se ha modificado.');
}
function noCampaignCard(title,text){return mgmtCard(title,'<div class="vis-empty">'+safe(text)+'</div>'+mgmtButton('Ir a Campañas',"open('campaigns')",true));}
/* ── 0.34.0 · Avance y diferencias (solo Supervisión y Administración) ──
   Lee lo que RLS ya permite a Supervisión (importación BC vigente, recuentos, asignaciones, tramos, perfiles),
   calcula en el navegador con INVENTA_DIFF y manda ubicaciones a 2º recuento con preview_segment/assign_segment
   (ciclo 2, una ubicación por tramo; el servidor impide que lo haga quien contó el primero). Sin cambios en Supabase. */
var progressState={view:'diffs',filter:'big',aisle:'',location:'',selected:{},op:'',cache:null,force:false,adjustAll:false};
var PROGRESS_TTL=60000;
function progressInvalidate(){progressState.cache=null;}
async function progressData(){
 var camps=await api('campaigns','select=id,name,status&status=eq.active&limit=1'),camp=camps[0];
 /* 0.40.0 · Sin recuento activo se ve el último terminado. */
 if(!camp)camp=(await api('campaigns','select=id,name,status,closed_at&status=eq.closed&order=closed_at.desc.nullslast&limit=1'))[0];
 if(camp&&camp.status==='closed'&&!camp.closed_at)camp=null;
 if(!camp){progressState.cache=null;return {campaign:null};}
 var c=progressState.cache;
 if(c&&c.campaign.id===camp.id&&!progressState.force&&Date.now()-c.at<PROGRESS_TTL)return c.data;
 progressState.force=false;
 var q='campaign_id=eq.'+encodeURIComponent(camp.id);
 var cur=await api('bc_import_current','select=import_id,updated_at&limit=1'),imp=cur[0]&&cur[0].import_id;
 var r=await Promise.all([
  imp?fetchAll('bc_import_lines','select=location_code,product_code,description,unit,quantity&import_id=eq.'+encodeURIComponent(imp)+'&order=location_code,product_code'):Promise.resolve([]),
  fetchAll('counts','select=id,location_code,product_code,quantity,actor_id,cycle,previous_id,created_at&'+q+'&order=created_at'),
  fetchAll('assignments','select=location_code&'+q+'&active=eq.true&order=location_code'),
  api('segments','select=id&'+q+'&cycle=eq.2&status=eq.active&limit=1000'),
  api('profiles','select=user_id,display_name,role,enabled&enabled=eq.true&order=display_name&limit=500'),
  api('incidents','select=location_code&'+q+'&status=neq.resolved&limit=1000').catch(function(){return [];})]);
 var ids=(r[3]||[]).map(function(x){return x.id;}),second=[],incLocs={};(r[5]||[]).forEach(function(x){if(x.location_code)incLocs[x.location_code]=(incLocs[x.location_code]||0)+1;});
 if(ids.length)second=(await fetchAll('segment_locations','select=location_code&segment_id=in.('+ids.map(encodeURIComponent).join(',')+')')).map(function(x){return x.location_code;});
 var result=window.INVENTA_DIFF.compute({bcLines:r[0],counts:r[1],assignments:r[2],secondLocations:second,profiles:r[4]});
 var data={campaign:camp,result:result,profiles:r[4],importedAt:cur[0]&&cur[0].updated_at,noImport:!imp,incidents:incLocs};
 result.locations.forEach(function(l){l.incidents=incLocs[l.code]||0;});result.diffs.forEach(function(x){x.incidents=incLocs[x.location_code]||0;});
 progressState.cache={campaign:camp,at:Date.now(),data:data};
 return data;
}
var DIFF_KIND={big:'Grande',small:'Pequeña',ok:'Cuadra',pend:'Pendiente'};
function pfmt(n){return n===null||n===undefined?'—':(Math.round(Number(n)*1000)/1000).toLocaleString('es-ES');}
function signed(n){return (n>0?'+':'')+pfmt(n);}
function pBadge(kind,text){return '<span class="progress-badge progress-badge--'+kind+'">'+safe(text||DIFF_KIND[kind]||kind)+'</span>';}
function pBar(total,ok,small,big,part){
 function w(n){return total?(100*n/total).toFixed(2):0;}
 return '<div class="progress-bar" role="img" aria-label="'+safe(ok+' cuadran, '+small+' con diferencia pequeña, '+big+' con diferencia grande'+(part?', '+part+' en curso':'')+' de '+total)+'"><span class="progress-bar--ok" style="width:'+w(ok)+'%"></span><span class="progress-bar--small" style="width:'+w(small)+'%"></span><span class="progress-bar--big" style="width:'+w(big)+'%"></span><span class="progress-bar--part" style="width:'+w(part||0)+'%"></span></div>';
}
function pChip(label,fn,on){return '<button type="button" class="progress-chip'+(on?' progress-chip--on':'')+'" aria-pressed="'+(on?'true':'false')+'" onclick="INVENTA_MGMT.'+fn+'">'+safe(label)+'</button>';}
function pKpi(value,label,kind){return '<div class="vis-card progress-kpi'+(kind?' progress-kpi--'+kind:'')+'"><strong>'+safe(value)+'</strong><span>'+safe(label)+'</span></div>';}
function progressView(d){
 if(!d.campaign)return noCampaignCard('Avance y diferencias','No hay ninguna campaña activa. Crea o abre una en «Campañas» para ver el avance.');
 var r=d.result,t=r.totals,v=progressState.view;
 var head='<div class="progress-head"><div><b>'+safe(d.campaign.name)+'</b><div class="vis-help">'+safe((d.noImport?'Sin importación de BC: no se pueden calcular diferencias.':'BC importado '+ftime(d.importedAt))+' · Solo Supervisión y Administración ven las cantidades de BC.')+'</div></div>'
  +'<button type="button" class="vis-icon-button vis-icon-button--outline" aria-label="Actualizar" title="Actualizar" onclick="INVENTA_MGMT.progressRefresh()">'+homeIcon('refresh-cw')+'</button></div>'
  +'<div class="progress-kpis">'+pKpi(t.percent+' %','Avance · '+t.counted+' de '+t.locations,'nav')+pKpi(t.big,'Diferencias grandes','big')+pKpi(t.small,'Diferencias pequeñas','small')+pKpi(t.ok,'Cuadran','ok')+'</div>'
  +'<div class="progress-tabs">'+pChip('Diferencias',"progressView('diffs')",v==='diffs')+pChip('Por pasillo',"progressView('aisles')",v==='aisles')+pChip('Por persona',"progressView('people')",v==='people')+pChip('Descolocados · '+progressMis(d).groups.length,"progressView('misplaced')",v==='misplaced')+pChip('Ajustes BC',"progressView('adjust')",v==='adjust')+'</div>';
 var body=v==='adjust'?progressAdjust(d):v==='misplaced'?progressMisplaced(d):v==='aisles'?progressAisles(d):v==='people'?progressPeople(d):progressDiffs(d);
 var closed=d.campaign.status==='closed',stale=closed&&d.importedAt&&Date.parse(d.importedAt)>Date.parse(d.campaign.closed_at);
 var state=closed?'<div class="vis-notice" role="note">Recuento terminado el '+safe(ftime(d.campaign.closed_at))+'.'+(stale?' Después se cargó otro Excel de BC: las diferencias se comparan con ese y pueden no ser válidas.':'')+'</div>':'';
 return mgmtCard('Avance y diferencias',state+head+body+(!closed&&isAdmin()?mgmtButton('Terminar recuento','finishCount()',true):''));
}
function diffItem(x,selectable,inLocation){
 var key=x.location_code,sel=!inLocation&&!!progressState.selected[key],extra=(x.label?pBadge('big',x.label):'')+(x.inSecond?pBadge('nav','En 2º recuento'):'')+(x.incidents?pBadge('small','Incidencia abierta'):'');
 var box=selectable&&!x.inSecond?'<input type="checkbox" class="progress-check" aria-label="'+safe('Elegir '+x.location_code+' para 2º recuento')+'"'+(sel?' checked':'')+' onchange="INVENTA_MGMT.progressToggle(\''+safe(key)+'\')">':'';
 return '<label class="vis-card progress-item progress-item--'+x.kind+(sel?' progress-item--sel':'')+'">'+box
  +'<span class="progress-item-copy">'+(inLocation?(x.label?'<span class="progress-item-top">'+pBadge('big',x.label)+'</span>':''):'<span class="progress-item-top"><strong>'+safe(x.location_code)+'</strong>'+extra+'</span>')+'<span class="progress-item-desc">'+safe(x.description||x.product_code)+'</span><small>'+safe(x.product_code+(x.unit?' · '+x.unit:'')+(x.actor?' · '+x.actor:'')+(x.cycle===2?' · 2º recuento':''))+'</small></span>'
  +'<span class="progress-item-num"><b>'+safe(signed(x.diff))+'</b><small>'+safe('BC '+pfmt(x.bc==null?0:x.bc)+' · '+pfmt(x.counted))+'</small></span></label>';
}
function progressSendCard(d,locs){
 if(d.campaign.status==='closed')return mgmtButton('Descargar diferencias (CSV · Excel)',"exportCampaignReport('"+safe(d.campaign.id)+"')");
 var n=locs.length;
 return '<div class="vis-card progress-send"><div class="vis-field"><label for="progressOp">Persona para el 2º recuento</label><select class="vis-control" id="progressOp" onchange="INVENTA_MGMT.progressPerson(this.value)">'+segPeople({profiles:d.profiles},progressState.op)+'</select></div>'
  +'<p class="vis-help">Debe ser alguien que no participó en el primer recuento de esas ubicaciones; el servidor lo comprueba.</p>'
  +'<button type="button" class="vis-button-primary"'+(n?'':' disabled')+' onclick="INVENTA_MGMT.progressSend()">'+homeIcon('refresh-cw')+' '+safe(n?'Mandar '+n+(n===1?' ubicación':' ubicaciones')+' a 2º recuento':'Elige ubicaciones para el 2º recuento')+'</button>'
  +mgmtButton('Descargar diferencias (CSV · Excel)',"exportCampaignReport('"+safe(d.campaign.id)+"')")+'</div>';
}
function progressSelected(){return Object.keys(progressState.selected).filter(function(k){return progressState.selected[k];});}
function progressDiffs(d){
 var r=d.result,f=progressState.filter,a=progressState.aisle;
 var list=r.diffs.filter(function(x){return (f==='all'||x.kind===f)&&(!a||x.aisle===a);});
 var aisles='<option value="">Todos los pasillos</option>'+r.aisles.map(function(x){return '<option value="'+safe(x.key)+'"'+(x.key===a?' selected':'')+'>'+safe(x.key==='OTROS'?'Otras ubicaciones':'Pasillo '+x.key)+'</option>';}).join('');
 var big=r.diffs.filter(function(x){return x.kind==='big';}).length,small=r.diffs.length-big;
 return '<div class="progress-filters">'+pChip('Grandes · '+big,"progressFilter('big')",f==='big')+pChip('Pequeñas · '+small,"progressFilter('small')",f==='small')+pChip('Todas · '+r.diffs.length,"progressFilter('all')",f==='all')
  +'<select class="vis-control progress-aisle" aria-label="Pasillo" onchange="INVENTA_MGMT.progressAisle(this.value)">'+aisles+'</select></div>'
  +'<p class="vis-help">Grande: más de '+r.options.bigUnits+' unidades o más del '+Math.round(r.options.bigRatio*100)+' % de lo que dice BC, o un artículo que no estaba en BC.</p>'
  +(list.length?list.slice(0,200).map(function(x){return diffItem(x,true);}).join('')+(list.length>200?small_('Se muestran las 200 primeras de '+list.length+'. Filtra por pasillo o descarga el informe.'):''):'<div class="vis-empty">'+safe(r.diffs.length?'No hay diferencias con este filtro.':'Todavía no hay diferencias: lo contado cuadra con BC o aún no se ha contado.')+'</div>')
  +progressSendCard(d,progressSelected());
}
function small_(t){return small(t);}
var STATE_TXT={ok:'Contada',part:'En curso',pend:'Pendiente'};
function progressAisles(d){
 var r=d.result;
 if(progressState.location){
  var l=r.locations.find(function(x){return x.code===progressState.location;});
  if(!l){progressState.location='';}
  else{
   var sel=progressSelected().filter(function(k){return k===l.code;});
   return mgmtButton('← Volver a '+(l.aisle==='OTROS'?'otras ubicaciones':'pasillo '+l.aisle),"progressLocation('')")
    +'<div class="progress-loc"><h3>'+safe(l.code)+'</h3>'+pBadge(l.state==='ok'?'ok':l.state==='part'?'nav':'pend',STATE_TXT[l.state])+(l.worst?pBadge(l.worst):'')+(l.inSecond?pBadge('nav','En 2º recuento'):'')+(l.incidents?pBadge('small',l.incidents===1?'1 incidencia abierta':l.incidents+' incidencias abiertas'):'')+'</div>'
    +(l.lines.length?l.lines.map(function(x){return x.kind==='pend'?'<div class="vis-card progress-item progress-item--pend"><span class="progress-item-copy"><strong>'+safe(x.description||x.product_code)+'</strong><small>'+safe(x.product_code+' · BC '+pfmt(x.bc)+' · sin contar')+'</small></span></div>':diffItem(Object.assign({location_code:l.code,aisle:l.aisle,inSecond:l.inSecond},x),false,true);}).join(''):'<div class="vis-empty">Sin artículos en BC ni recuentos.</div>')
    +(l.inSecond||l.state==='pend'?'':'<button type="button" class="vis-button-secondary" onclick="INVENTA_MGMT.progressPick(\''+safe(l.code)+'\')">'+safe(progressState.selected[l.code]?'Quitar de la selección para 2º recuento':'Elegir para 2º recuento')+'</button>')
    +progressSendCard(d,progressSelected());
  }
 }
 if(progressState.aisle){
  var locs=r.locations.filter(function(x){return x.aisle===progressState.aisle;}),done=locs.filter(function(x){return x.state==='ok';}).length;
  return mgmtButton('← Volver a los pasillos',"progressAisle('')")+'<h3>'+safe((progressState.aisle==='OTROS'?'Otras ubicaciones':'Pasillo '+progressState.aisle)+' · '+done+' de '+locs.length+' contadas')+'</h3>'
   +locs.map(function(l){return '<button type="button" class="vis-list-item" onclick="INVENTA_MGMT.progressLocation(\''+safe(l.code)+'\')"><span class="vis-list-icon">'+homeIcon(l.state==='ok'?'circle-check':'map-pin')+'</span><span class="vis-list-copy"><strong>'+safe(l.code)+'</strong><small>'+pBadge(l.state==='ok'?'ok':l.state==='part'?'nav':'pend',STATE_TXT[l.state])+(l.worst&&l.worst!=='ok'?' '+pBadge(l.worst):'')+(l.inSecond?' '+pBadge('nav','En 2º recuento'):'')+(l.incidents?' '+pBadge('small',l.incidents===1?'1 incidencia':l.incidents+' incidencias'):'')+'</small></span><span class="vis-list-chevron">'+homeIcon('chevron-right')+'</span></button>';}).join('');
 }
 return '<div class="progress-legend">'+pBadge('ok','Cuadra')+pBadge('small','Pequeña')+pBadge('big','Grande')+pBadge('nav','En curso')+'</div>'
  +r.aisles.map(function(a){var note=a.big?pBadge('big',a.big+(a.big===1?' grande':' grandes')):a.small?pBadge('small',a.small+(a.small===1?' pequeña':' pequeñas')):a.counted||a.part?pBadge('ok','Cuadra'):pBadge('pend','Sin empezar');
   return '<button type="button" class="vis-list-item progress-aisle-row" onclick="INVENTA_MGMT.progressAisle(\''+safe(a.key)+'\')"><span class="vis-list-icon">'+safe(a.key==='OTROS'?'…':a.key)+'</span><span class="vis-list-copy"><strong>'+safe(a.key==='OTROS'?'Otras ubicaciones':'Pasillo '+a.key)+'</strong><small>'+safe(a.counted+' de '+a.total+' contadas')+' · '+note+'</small>'+pBar(a.total,a.ok,a.small,a.big,0)+'</span><span class="vis-list-chevron">'+homeIcon('chevron-right')+'</span></button>';}).join('');
}
/* 0.39.0 · Descolocados (maqueta A): el mismo artículo falta en una ubicación y sobra en otra. Se propone un
   traspaso de ubicación en BC en vez de dos ajustes; se puede elegir el grupo entero para 2º recuento. */
function progressMis(d){return d.misplaced||(d.misplaced=window.INVENTA_DIFF.misplaced(d.result));}
function misFree(d,g){return g.locations.filter(function(c){var l=d.result.locations.find(function(x){return x.code===c;});return l&&!l.inSecond;});}
function misSide(o,seen){var k='mis-loc mis-loc--'+(o.diff<0?'short':'extra');
 if(seen[o.location_code])return '<span class="'+k+' mis-loc--again"><b>'+safe(o.location_code)+'</b><small>misma ubicación</small></span>'; // no repetir la diferencia: parecería el doble
 seen[o.location_code]=true;return '<span class="'+k+'"><b>'+safe(o.location_code)+'</b><small>'+safe((o.bc===null?'No en BC':'BC '+pfmt(o.bc))+' · '+pfmt(o.counted))+'</small><b class="mis-num">'+safe(signed(o.diff))+'</b></span>';}
function progressMisplaced(d){
 var m=progressMis(d);
 var help='<p class="vis-help">Mismo artículo: falta en una ubicación y sobra en otra (solo ubicaciones terminadas). En BC se hace un traspaso de ubicación en vez de dos ajustes.</p>';
 if(!m.groups.length)return help+'<div class="vis-empty">No hay descolocados: ninguna falta se compensa con una sobra del mismo artículo.</div>';
 return help+m.groups.map(function(g){
  var free=misFree(d,g),picked=free.length&&free.every(function(c){return progressState.selected[c];});
  var seen={},rows=g.transfers.map(function(t){var s=g.short.find(function(o){return o.location_code===t.from;}),e=g.extra.find(function(o){return o.location_code===t.to;});
   return '<div class="mis-row">'+misSide(s,seen)+'<span class="mis-arrow">Traspaso<br><b>'+safe(pfmt(t.qty))+' →</b></span>'+misSide(e,seen)+'</div>';}).join('');
  var rest=g.rest.map(function(r){return '<small class="mis-rest">'+safe('Queda un ajuste real de '+signed(r.adjust)+' en '+r.location_code+'.')+'</small>';}).join('');
  var btn=free.length?'<button type="button" class="vis-button-secondary" onclick="INVENTA_MGMT.misPick(\''+safe(g.product_code)+'\')">'+safe(picked?'Quitar de la selección para 2º recuento':'Elegir '+(free.length===1?'la ubicación':'las '+free.length+' ubicaciones')+' para 2º recuento')+'</button>':'<small class="mis-rest">Ya están en 2º recuento.</small>';
  return '<div class="vis-card mis-card"><div class="mis-head"><span><strong>'+safe(g.product_code)+'</strong> '+safe(g.description?'· '+g.description:'')+'</span>'+pBadge(g.net===0?'ok':'small','Neto '+(g.net===0?'0':signed(g.net)))+'</div>'+rows+rest+btn+'</div>';
 }).join('')+progressSendCard(d,progressSelected());
}
function misPick(p){
 var d=progressState.cache&&progressState.cache.data;if(!d||!d.result)return false;
 var g=progressMis(d).groups.find(function(x){return x.product_code===p;});if(!g)return false;
 var free=misFree(d,g),on=!free.every(function(c){return progressState.selected[c];});
 free.forEach(function(c){if(on)progressState.selected[c]=true;else delete progressState.selected[c];});
 return render();
}
function progressPeople(d){
 var p=d.result.people;
 return p.length?p.map(function(x){return row(x.name,x.articles+(x.articles===1?' artículo':' artículos')+' en '+x.locations+(x.locations===1?' ubicación':' ubicaciones')+' · último '+ftime(x.last));}).join(''):'<div class="vis-empty">Todavía nadie ha contado en esta campaña.</div>';
}
/* ── 0.35.0 · Lista de ajustes para BC (se introducen a mano; INVENTA no toca BC) ──
   El marcado «introducido en BC» se guarda solo en este dispositivo, por campaña y usuario. La clave incluye la
   cantidad contada: si un 2º recuento la cambia, la línea vuelve a pendiente. */
function adjustKey(){return 'inventa-adjust-done-v1:'+(progressState.cache&&progressState.cache.campaign.id||'')+':'+(getId()||'');}
function adjustDone(){try{var x=JSON.parse(localStorage.getItem(adjustKey())||'{}');return x&&typeof x==='object'&&!Array.isArray(x)?x:{};}catch(e){return {};}}
function adjustSave(m){try{localStorage.setItem(adjustKey(),JSON.stringify(m));return true;}catch(e){notice='No se pudo guardar la marca en este dispositivo.';return false;}}
function adjustItem(r,done){
 return '<label class="vis-card progress-item adjust-item'+(done?' adjust-item--done':'')+'"><input type="checkbox" class="progress-check"'+(done?' checked':'')+' aria-label="'+safe('Introducido en BC: '+r.location_code+' '+r.product_code)+'" onchange="INVENTA_MGMT.adjustToggle(\''+safe(r.key)+'\')">'
  +'<span class="progress-item-copy"><span class="progress-item-top"><strong>'+safe(r.location_code)+'</strong>'+(r.label?pBadge('big',r.label):'')+(r.kind==='big'&&r.cycle!==2&&!r.inSecond?pBadge('small','Sin 2º recuento'):'')+'</span><span class="progress-item-desc">'+safe(r.description||r.product_code)+'</span><small>'+safe(r.product_code+(r.unit?' · '+r.unit:''))+'</small></span>'
  +'<span class="progress-item-num"><b>'+safe(signed(r.adjust))+'</b><small>'+safe((r.bc===null?'No en BC':'BC '+pfmt(r.bc))+' → '+pfmt(r.counted))+'</small></span></label>';
}
function transferItem(t,done){
 return '<label class="vis-card progress-item adjust-item adjust-item--transfer'+(done?' adjust-item--done':'')+'"><input type="checkbox" class="progress-check"'+(done?' checked':'')+' aria-label="'+safe('Traspaso introducido en BC: '+t.product_code+' de '+t.from+' a '+t.to)+'" onchange="INVENTA_MGMT.adjustToggle(\''+safe(t.key)+'\')">'
  +'<span class="progress-item-copy"><span class="progress-item-top"><strong>'+safe(t.from+' → '+t.to)+'</strong>'+pBadge('nav','Traspaso')+'</span><span class="progress-item-desc">'+safe(t.description||t.product_code)+'</span><small>'+safe(t.product_code+(t.unit?' · '+t.unit:''))+'</small></span>'
  +'<span class="progress-item-num"><b>'+safe(pfmt(t.qty))+'</b><small>a traspasar</small></span></label>';
}
function progressAdjust(d){
 var a=window.INVENTA_DIFF.adjustments(d.result),done=adjustDone(),all=a.transfers.concat(a.lines,a.notInBc);
 var n=all.filter(function(r){return done[r.key];}).length,show=progressState.adjustAll;
 var w=a.warnings,warns=[];
 if(w.pending||w.part)warns.push((w.pending+w.part)+(w.pending+w.part===1?' ubicación sin terminar':' ubicaciones sin terminar')+': sus ajustes pueden cambiar.');
 if(w.bigNoSecond)warns.push(w.bigNoSecond+(w.bigNoSecond===1?' diferencia grande sin 2º recuento':' diferencias grandes sin 2º recuento')+'.');
 if(a.notInBc.length)warns.push(a.notInBc.length+(a.notInBc.length===1?' artículo contado que no estaba en BC: hay que crear la línea en BC.':' artículos contados que no estaban en BC: hay que crear la línea en BC.'));
 function listT(rows){var r=rows.filter(function(x){return show||!done[x.key];});return r.length?r.map(function(x){return transferItem(x,!!done[x.key]);}).join(''):'<div class="vis-empty">Todo introducido.</div>';}
 function list(rows){var r=rows.filter(function(x){return show||!done[x.key];});return r.length?r.map(function(x){return adjustItem(x,!!done[x.key]);}).join(''):'<div class="vis-empty">'+(rows.length?'Todo introducido.':'No hay líneas.')+'</div>';}
 return '<p class="vis-help">INVENTA no modifica Business Central: esta lista es para introducir los ajustes a mano. La marca «introducido» se guarda solo en este dispositivo.</p>'
  +(warns.length?'<div class="vis-notice adjust-warn" role="note"><b>Antes de ajustar</b><ul>'+warns.map(function(t){return '<li>'+safe(t)+'</li>';}).join('')+'</ul></div>':'')
  +'<div class="progress-head"><div><b>'+safe(n+' de '+all.length+' introducidos en BC')+'</b>'+pBar(all.length,n,0,0,0)+'</div></div>'
  +'<div class="progress-filters">'+pChip('Pendientes · '+(all.length-n),'adjustShow(false)',!show)+pChip('Todos · '+all.length,'adjustShow(true)',show)+'</div>'
  +'<div class="progress-filters">'+mgmtButton('Imprimir lista','adjustPrint()')+mgmtButton('Descargar (CSV · Excel)','adjustDownload()')+'</div>'
  +(all.length?(a.transfers.length?'<h3>Traspasos de ubicación ('+a.transfers.length+')</h3>'+listT(a.transfers):'')+'<h3>Ajustes de cantidad ('+a.lines.length+')</h3>'+list(a.lines)+(a.notInBc.length?'<h3>No estaban en BC ('+a.notInBc.length+')</h3>'+list(a.notInBc):''):'<div class="vis-empty">No hay ajustes: todo lo contado coincide con BC.</div>');
}
function adjustToggle(key){var m=adjustDone();if(m[key])delete m[key];else m[key]=new Date().toISOString();adjustSave(m);return render();}
function adjustShow(all){progressState.adjustAll=!!all;return render();}
function adjustRows(){
 var d=progressState.cache&&progressState.cache.data;if(!d||!d.result)return null;
 var a=window.INVENTA_DIFF.adjustments(d.result),done=adjustDone();
 return {campaign:d.campaign,rows:a.transfers.map(function(t){return [t.from,t.product_code,t.description,t.unit,'','',num(t.qty),'','',done[t.key]?'Sí':'','Traspaso',t.to];})
  .concat(a.lines.concat(a.notInBc).map(function(r){return [r.location_code,r.product_code,r.description,r.unit,r.bc===null?'No en BC':num(r.bc),num(r.counted),num(r.adjust),r.kind==='big'?'Grande':'Pequeña',r.cycle===2?'2º':'1º',done[r.key]?'Sí':'','Ajuste',''];}))};
}
var ADJUST_HEAD=['Ubicación','Artículo','Descripción','Unidad','BC','Contado','Ajuste','Diferencia','Recuento','Introducido en BC','Tipo','Hacia ubicación'];
function adjustDownload(){
 var x=adjustRows();if(!x||!isManager())return false;
 var url=URL.createObjectURL(new Blob([csvSafe([ADJUST_HEAD].concat(x.rows))],{type:'text/csv;charset=utf-8'}));
 var a=document.createElement('a');a.href=url;a.download='INVENTA_ajustes_BC_'+String(x.campaign.name||'campaña').replace(/[^0-9A-Za-zÀ-ÿ_-]+/g,'_').slice(0,40)+'_'+new Date().toISOString().slice(0,10)+'.csv';
 document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url);},10000);
 notice='Lista de ajustes descargada: '+x.rows.length+(x.rows.length===1?' línea.':' líneas.');return render();
}
function adjustPrint(){
 var x=adjustRows();if(!x||!isManager())return false;
 var w=window.open('','_blank');
 if(!w){notice='Permite las ventanas emergentes para imprimir o utiliza Descargar.';return render();}
 var esc=function(v){return safe(v==null?'':v);};
 var body=x.rows.map(function(r){return '<tr><td>'+esc(r[10]==='Traspaso'?r[0]+' → '+r[11]:r[0])+'</td><td>'+esc(r[10])+'</td><td>'+esc(r[1])+'</td><td>'+esc(r[2])+'</td><td class="n">'+esc(r[4])+'</td><td class="n">'+esc(r[5])+'</td><td class="n"><b>'+esc(r[6])+'</b></td><td class="c">'+(r[9]?'✓':'☐')+'</td></tr>';}).join('');
 w.document.open();w.document.write('<!doctype html><html lang="es"><head><meta charset="utf-8"><title>INVENTA · Ajustes para BC</title><style>body{font-family:Arial,sans-serif;margin:20px;color:#203047;font-size:12px}h1{font-size:18px;margin:0 0 4px}table{border-collapse:collapse;width:100%}th,td{padding:6px;border:1px solid #c9d5e2;text-align:left;vertical-align:top}th{background:#edf3f9}td.n{text-align:right;white-space:nowrap}td.c{text-align:center;font-size:16px}tr{break-inside:avoid}small{color:#64748b}</style></head><body><h1>Ajustes para introducir en BC · '+esc(x.campaign.name)+'</h1><p>'+esc(new Date().toLocaleString('es-ES'))+' · '+x.rows.length+' líneas · INVENTA no modifica BC.</p><table><thead><tr><th>Ubicación</th><th>Tipo</th><th>Artículo</th><th>Descripción</th><th>BC</th><th>Contado</th><th>Ajuste / Traspaso</th><th>Hecho</th></tr></thead><tbody>'+body+'</tbody></table><script>window.print()<\/script></body></html>');w.document.close();
 return true;
}
function progressSetView(v){progressState.view=v;progressState.location='';return render();}
function progressFilter(f){progressState.filter=f;return render();}
function progressAisleSet(a){progressState.aisle=a||'';progressState.location='';return render();}
function progressLocation(code){progressState.location=code||'';return render();}
function progressToggle(code){progressState.selected[code]=!progressState.selected[code];return render();}
function progressPick(code){return progressToggle(code);}
function progressPerson(id){progressState.op=id||'';}
function progressRefresh(){progressState.force=true;return render();}
async function progressSend(){
 if(!isManager())return false;
 var c=progressState.cache&&progressState.cache.campaign,locs=progressSelected(),op=progressState.op;
 if(!c){notice='No se ha podido guardar: no hay campaña activa.';return render();}
 if(!locs.length){notice='No se ha podido guardar: elige al menos una ubicación.';return render();}
 if(!op){notice='No se ha podido guardar: elige la persona para el 2º recuento.';return render();}
 if(typeof confirm==='function'&&!confirm('¿Mandar '+locs.length+(locs.length===1?' ubicación':' ubicaciones')+' a 2º recuento ('+locs.join(', ')+')?'))return false;
 var done=[],failed=[];
 return mutate(async function(){
  for(var i=0;i<locs.length;i++){
   var loc=locs[i];
   try{
    var pv=await api('rpc/preview_segment','','POST',{p_campaign:c.id,p_from:loc,p_to:loc,p_cycle:2});
    await api('rpc/assign_segment','','POST',{p_mutation_id:newMutationId(),p_campaign:c.id,p_from:loc,p_to:loc,p_cycle:2,p_operator:op,p_partner:null,p_fingerprint:pv&&pv.fingerprint});
    done.push(loc);delete progressState.selected[loc];
   }catch(e){failed.push(loc+': '+e.message);}
  }
  progressState.force=true;
  if(!done.length)throw Error('Ninguna ubicación enviada. '+failed.join(' · '));
 },function(){return done.length+(done.length===1?' ubicación mandada':' ubicaciones mandadas')+' a 2º recuento ('+done.join(', ')+').'+(failed.length?' No se mandaron: '+failed.join(' · '):'');});
}
/* 0.38.0 · Bandeja de avisos (maqueta A): contadores por estado, filtros por motivo y pasillo y hoja «Resolver».
   Solo cambia columnas que ya existen en inventa.incidents (status, resolution, assigned_to, resolved_by, resolved_at);
   la política incidents_manager_update permite actualizar solo a Supervisión y Administración. */
var incState={status:'open',category:'',aisle:'',sel:'',note:'',op:''},incData=null;
var INC_CAT={difference:'Diferencia',missing:'No encontrado',movement:'Movimiento',barcode:'Código ilegible',location:'Ubicación',other:'Otro'};
var INC_ST={open:'Abiertos',review:'En revisión',resolved:'Resueltos'};
function incAisle(code){if(!code)return 'Sin ubicación';var D=window.INVENTA_DIFF;return D&&D.aisleOf?D.aisleOf(code):String(code).charAt(0).toUpperCase();}
function incBoard(list,st){
 st=st||incState;list=Array.isArray(list)?list:[];
 var counts={open:0,review:0,resolved:0},cats={},aisles={};
 list.forEach(function(x){if(counts[x.status]!==undefined)counts[x.status]++;cats[x.category]=1;aisles[incAisle(x.location_code)]=1;});
 var rows=list.filter(function(x){return x.status===st.status&&(!st.category||x.category===st.category)&&(!st.aisle||incAisle(x.location_code)===st.aisle);});
 rows.sort(function(a,b){var ka=st.status==='resolved'?(a.resolved_at||a.created_at):a.created_at,kb=st.status==='resolved'?(b.resolved_at||b.created_at):b.created_at;return String(kb).localeCompare(String(ka));});
 return {counts:counts,rows:rows,categories:Object.keys(cats).sort(),aisles:Object.keys(aisles).sort()};
}
function incNames(d){var n={};(d.profiles||[]).forEach(function(p){n[p.user_id]=p.display_name||'Sin nombre';});return n;}
function incTitle(x){return (x.location_code||'Sin ubicación')+(x.product_code?' · '+x.product_code:'');}
function incBadge(x){return pBadge(x.category==='difference'||x.category==='missing'?'small':x.category==='other'?'pend':'nav',INC_CAT[x.category]||x.category);}
function incidentsView(d){
 incData=d;var b=incBoard(d.incidents,incState),names=incNames(d);
 var chips='<div class="progress-tabs" role="group" aria-label="Estado de los avisos">'+['open','review','resolved'].map(function(k){var on=incState.status===k;return '<button type="button" class="progress-chip'+(on?' progress-chip--on':'')+'" aria-pressed="'+(on?'true':'false')+'" onclick="INVENTA_MGMT.incStatus(\''+k+'\')">'+safe(INC_ST[k]+' · '+b.counts[k])+'</button>';}).join('')+'</div>';
 var filters='<div class="progress-filters inc-filters">'
  +segSelect('incCatFilter','Motivo','<option value="">Todos</option>'+b.categories.map(function(c){return '<option value="'+safe(c)+'"'+(c===incState.category?' selected':'')+'>'+safe(INC_CAT[c]||c)+'</option>';}).join(''),' onchange="INVENTA_MGMT.incFilter(\'category\',this.value)"')
  +segSelect('incAisleFilter','Pasillo','<option value="">Todos</option>'+b.aisles.map(function(a){return '<option value="'+safe(a)+'"'+(a===incState.aisle?' selected':'')+'>'+safe(a)+'</option>';}).join(''),' onchange="INVENTA_MGMT.incFilter(\'aisle\',this.value)"')+'</div>';
 var list=b.rows.length?b.rows.map(function(x){
  return '<button type="button" class="vis-card inc-item" onclick="INVENTA_MGMT.incOpen(\''+safe(x.id)+'\')"><span class="progress-item-top">'+incBadge(x)+'<small>'+safe(ftime(x.status==='resolved'?(x.resolved_at||x.created_at):x.created_at))+'</small></span>'
   +'<strong>'+safe(incTitle(x))+'</strong><small>'+safe('«'+(x.description||'')+'» — '+(names[x.reported_by]||'Sin nombre'))+'</small>'
   +(x.resolution?'<small class="inc-reply">'+safe('Nota: «'+x.resolution+'»')+'</small>':'')+'</button>';}).join(''):'<div class="vis-empty">'+safe(d.incidents.length?'No hay avisos con estos filtros.':'Todavía no hay avisos.')+'</div>';
 var manual='<details class="vis-card inc-manual"><summary>Registrar un aviso a mano</summary><div class="vis-stack">'+mgmtSelect('incCamp','Campaña',d.campaigns,'id','name')
   +mgmtSelect('incLoc','Ubicación',d.locations,'code','code')
   +'<div class="vis-field"><label for="incType">Tipo</label><select class="vis-control" id="incType"><option value="difference">Diferencia</option><option value="missing">No encontrado</option><option value="movement">Movimiento</option><option value="barcode">Código</option><option value="location">Ubicación</option><option value="other">Otro</option></select></div>'
   +mgmtField('incDesc','Descripción','Explica el problema')
   +mgmtButton('Guardar aviso','newIncident()',true)+'</div></details>';
 return '<section class="vis-card inc-board"><div class="vis-title"><h2>Bandeja de avisos</h2><p>'+safe(d.campaign?'Campaña «'+d.campaign.name+'»':'Sin campaña activa · avisos recientes de todas las campañas')+'</p></div>'+chips+filters+'</section>'
  +'<div class="vis-stack inc-list" aria-live="polite">'+list+'</div>'+manual+incSheet(d,names);
}
function incFind(){return incData&&(incData.incidents||[]).find(function(x){return x.id===incState.sel;})||null;}
function incSheet(d,names){
 var x=incFind();if(!x)return '';
 var can2=!!(d.campaign&&x.location_code&&x.campaign_id===d.campaign.id&&x.status!=='resolved');
 var people=(d.profiles||[]).filter(function(p){return p.enabled!==false;});
 var body=x.status==='resolved'
  ?'<p class="inc-reply">'+safe('Resuelto '+ftime(x.resolved_at)+' por '+(names[x.resolved_by]||'Sin nombre')+': «'+(x.resolution||'')+'»')+'</p>'
  :'<div class="vis-field"><label for="incNote">Nota para el operario</label><textarea class="vis-control" id="incNote" rows="3" maxlength="300" oninput="INVENTA_MGMT.incNote(this.value)">'+safe(incState.note)+'</textarea></div>'
   +'<div class="inc-actions">'+(x.status==='open'?'<button type="button" class="vis-button-secondary" onclick="INVENTA_MGMT.incReview()">En revisión</button>':'')+'<button type="button" class="vis-button-primary" onclick="INVENTA_MGMT.incResolve()">Resolver</button></div>'
   +(can2?'<details class="inc-second"><summary>Enviar la ubicación a 2º recuento</summary><div class="vis-stack">'+segSelect('incOp','Persona para el 2º recuento',segPeople({profiles:people},incState.op),' onchange="INVENTA_MGMT.incOp(this.value)"')
    +'<button type="button" class="vis-button-secondary" onclick="INVENTA_MGMT.incSecond()">'+safe('Mandar '+x.location_code+' a 2º recuento')+'</button></div></details>':'');
 return '<div class="real-sheet-backdrop" onclick="INVENTA_MGMT.incClose()"></div><section class="real-sheet" role="dialog" aria-modal="true" aria-labelledby="incSheetTitle">'
  +'<div class="real-sheet-head"><div><p class="vis-help">'+safe((INC_CAT[x.category]||x.category)+' · '+ftime(x.created_at)+' · '+(names[x.reported_by]||'Sin nombre'))+'</p><h2 id="incSheetTitle">'+safe(incTitle(x))+'</h2></div><button type="button" class="vis-icon-button vis-icon-button--outline" aria-label="Cerrar" onclick="INVENTA_MGMT.incClose()">'+homeIcon('x')+'</button></div>'
  +'<p class="inc-desc">'+safe('«'+(x.description||'')+'»')+'</p>'+body+'</section>';
}
function incStatus(k){if(!INC_ST[k])return false;incState.status=k;incState.sel='';return render();}
function incFilter(k,v){if(k!=='category'&&k!=='aisle')return false;incState[k]=String(v||'');return render();}
function incOpen(id){incState.sel=String(id||'');var x=incFind();incState.note=x&&x.resolution||'';incState.op='';return render();}
function incClose(){incState.sel='';incState.note='';return render();}
function incNoteText(){return String(incState.note||'').trim().replace(/\s+/g,' ').slice(0,300);}
function incPatch(x,body){return api('incidents','id=eq.'+encodeURIComponent(x.id),'PATCH',body);}
function incReview(){
 if(!isManager())return false;var x=incFind();if(!x)return false;
 var body={status:'review',assigned_to:getId()},note=incNoteText();if(note)body.resolution=note;
 return mutate(async function(){await incPatch(x,body);incState.sel='';incState.note='';},'Aviso de '+incTitle(x)+' en revisión.');
}
function incResolve(){
 if(!isManager())return false;var x=incFind();if(!x)return false;var note=incNoteText();
 if(note.length<3){notice='No se ha podido guardar: escribe una nota para el operario (al menos 3 caracteres).';return render();}
 return mutate(async function(){await incPatch(x,{status:'resolved',resolution:note,resolved_by:getId(),resolved_at:new Date().toISOString()});incState.sel='';incState.note='';},'Aviso de '+incTitle(x)+' resuelto. El operario verá la nota en «Mis avisos».');
}
function incSecond(){
 if(!isManager())return false;var x=incFind(),c=incData&&incData.campaign,op=incState.op;if(!x)return false;
 if(!c||x.campaign_id!==c.id||!x.location_code){notice='No se ha podido guardar: el aviso no es de la campaña activa.';return render();}
 if(!op){notice='No se ha podido guardar: elige la persona para el 2º recuento.';return render();}
 if(typeof confirm==='function'&&!confirm('¿Mandar '+x.location_code+' a 2º recuento?'))return false;
 var loc=x.location_code,note=incNoteText()||'Ubicación enviada a 2º recuento.';
 return mutate(async function(){
  var pv=await api('rpc/preview_segment','','POST',{p_campaign:c.id,p_from:loc,p_to:loc,p_cycle:2});
  await api('rpc/assign_segment','','POST',{p_mutation_id:newMutationId(),p_campaign:c.id,p_from:loc,p_to:loc,p_cycle:2,p_operator:op,p_partner:null,p_fingerprint:pv&&pv.fingerprint});
  progressState.force=true;
  await incPatch(x,{status:'review',assigned_to:getId(),resolution:note});
  incState.sel='';incState.note='';incState.op='';
 },loc+' mandada a 2º recuento; el aviso queda en revisión.');
}
function cycleLabel(c){return Number(c)===2?'Segundo recuento':'Primer recuento';}
function segPeople(d,selected,blank){return (blank?'<option value="">'+safe(blank)+'</option>':'<option value="">Seleccionar…</option>')+d.profiles.map(function(p){return '<option value="'+safe(p.user_id)+'"'+(p.user_id===selected?' selected':'')+'>'+safe(p.display_name||'Sin nombre')+'</option>';}).join('');}
function segSelect(id,label,inner,extra){return '<div class="vis-field"><label for="'+id+'">'+safe(label)+'</label><select class="vis-control" id="'+id+'"'+(extra||'')+'>'+inner+'</select></div>';}
function segInput(id,label,value,placeholder){return '<div class="vis-field"><label for="'+id+'">'+safe(label)+'</label><input class="vis-control" id="'+id+'" list="segLocations" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="'+safe(placeholder)+'" value="'+safe(value)+'"></div>';}
function segPercent(s){return s.total?Math.round(s.counted*100/s.total):0;}
function segmentPreviewCard(){
 var pv=segState.preview;if(!pv||pv.key!==segKey())return '';
 var p=pv.result||{},ex=p.excluded_format||{count:0,codes:[]},cf=p.conflicts||{count:0,items:[]},sample=p.sample||[];
 var body=row(cycleLabel(p.cycle)+' · '+(p.total||0)+' ubicaciones',p.total?'De '+p.first+' a '+p.last:'No hay ubicaciones habilitadas en ese rango')
  +(Number(p.cycle)===2?small('Recuento ciego: no pueden hacerlo quienes participaron en el primero, y no verán sus cantidades.'):'')
  +(sample.length?small('Orden de recorrido: '+sample.join(', ')+(p.total>sample.length?'…':'')):'');
 if(ex.count)body+='<p class="vis-help management-warning" role="note">'+safe(ex.count+(ex.count===1?' con otro formato queda fuera: ':' con otro formato quedan fuera: ')+ex.codes.join(', ')+(ex.count>ex.codes.length?'…':''))+'</p>';
 var nf=p.without_first_count||{count:0,codes:[]};
 if(nf.count)body+='<p class="vis-help management-warning" role="note">'+safe(nf.count+(nf.count===1?' sin primer recuento queda fuera: ':' sin primer recuento quedan fuera: ')+nf.codes.join(', ')+(nf.count>nf.codes.length?'…':''))+'</p>';
 if(p.disabled)body+='<p class="vis-help management-warning" role="note">'+safe(p.disabled+(p.disabled===1?' deshabilitada queda fuera.':' deshabilitadas quedan fuera.'))+'</p>';
 if(cf.count)body+='<div class="vis-notice management-error" role="alert">'+safe(cf.count+' ubicaciones ya están asignadas en este recuento: '+cf.items.slice(0,8).map(function(c){return c.location_code+' ('+c.people+')';}).join(', ')+(cf.count>8?'…':'')+'. Ajusta el rango, o libera o reasigna ese tramo antes.')+'</div>';
 var ok=p.total>0&&!cf.count;
 return mgmtCard('Vista previa del tramo',body+(ok?mgmtButton('Asignar tramo ('+p.total+' ubicaciones)','confirmSegment()',true):'')+mgmtButton('Descartar vista previa','discardSegmentPreview()'));
}
function segmentRow(d,s){
 var active=s.status==='active',pct=segPercent(s);
 var people=(s.operator_name||'Sin nombre')+(s.partner_name?' + '+s.partner_name:'');
 var html='<div class="management-row segment-row'+(active?'':' segment-row--released')+'"><div class="management-between"><div><b>'+safe(s.from_code+' → '+s.to_code)+'</b><div class="vis-help">'+safe(cycleLabel(s.cycle)+' · '+people)+'</div></div><span class="management-campaign-state'+(active?' management-campaign-state--active':'')+'">'+(active?'Activo':'Liberado')+'</span></div>'
  +'<progress class="segment-progress" max="'+safe(s.total)+'" value="'+safe(s.counted)+'" aria-label="'+safe('Avance de '+s.from_code+' a '+s.to_code)+'"></progress>'
  +small(s.counted+' de '+s.total+' ubicaciones con algún recuento ('+pct+' %)'+(active?'':' · liberado '+ftime(s.released_at)))
  +(s.last_change_reason?small('Último cambio: '+s.last_change_reason):'');
 var act=segState.action&&segState.action.id===s.id?segState.action.kind:'';
 if(active&&act==='reassign')html+=segSelect('segOp_'+s.id,'Persona 1',segPeople(d,s.operator_id))+segSelect('segPartner_'+s.id,'Persona 2 (pareja, opcional)',segPeople(d,s.partner_id||'','Sin pareja'))
  +mgmtField('segReason_'+s.id,'Motivo del cambio','Ej.: cambio de turno')+mgmtButton('Guardar reasignación',"reassignSegment('"+s.id+"')",true)+mgmtButton('Cancelar',"segmentAction('','')");
 else if(active&&act==='release')html+=small('Las personas dejarán de poder contar en este tramo. Lo ya contado se conserva.')
  +mgmtField('segReason_'+s.id,'Motivo','Ej.: partir en dos tramos')+mgmtButton('Liberar tramo',"releaseSegment('"+s.id+"')",true)+mgmtButton('Cancelar',"segmentAction('','')");
 else if(active)html+='<div class="management-between">'+mgmtButton('Reasignar',"segmentAction('"+s.id+"','reassign')")+mgmtButton('Liberar',"segmentAction('"+s.id+"','release')")+'</div>';
 return html+'</div>';
}
function segmentsView(d){
 if(!d.campaigns.length)return noCampaignCard('Tramos','No hay campañas abiertas. Crea una campaña antes de asignar tramos.');
 var form=segSelect('segCampaign','Campaña',d.campaigns.map(function(c){return '<option value="'+safe(c.id)+'"'+(c.id===segState.campaign?' selected':'')+'>'+safe(c.name+(c.status==='active'?' · activa':' · borrador'))+'</option>';}).join(''),' onchange="INVENTA_MGMT.segmentCampaign()"')
  +segSelect('segCycle','Recuento','<option value="1"'+(segState.cycle!=='2'?' selected':'')+'>Primer recuento</option><option value="2"'+(segState.cycle==='2'?' selected':'')+'>Segundo recuento (ciego, otras personas)</option>',' onchange="INVENTA_MGMT.segmentCampaign()"')
  +'<datalist id="segLocations">'+d.locations.map(function(l){return '<option value="'+safe(l.code)+'"></option>';}).join('')+'</datalist>'
  +'<div class="management-between">'+segInput('segFrom','Desde',segState.from,'K00-P01')+segInput('segTo','Hasta',segState.to,'K09-P08')+'</div>'
  +segSelect('segOp','Persona 1',segPeople(d,segState.op))
  +segSelect('segPartner','Persona 2 (pareja, opcional)',segPeople(d,segState.partner,'Sin pareja'))
  +mgmtButton('Ver ubicaciones del tramo','previewSegment()',true);
 var activeSegs=d.segments.filter(function(s){return s.status==='active';}),released=d.segments.filter(function(s){return s.status!=='active';});
 var html=mgmtCard('Asignar un tramo',small('Se incluyen todas las ubicaciones habilitadas entre «Desde» y «Hasta», en orden natural. Una ubicación solo puede estar en un tramo activo por campaña.')+form)
  +segmentPreviewCard()
  +mgmtCard('Tramos activos ('+activeSegs.length+')',empty(activeSegs.map(function(s){return segmentRow(d,s);}),'Todavía no hay tramos en esta campaña.'));
 if(released.length)html+=mgmtCard('Tramos liberados ('+released.length+')',released.map(function(s){return segmentRow(d,s);}).join(''));
 if(d.loose.length)html+=mgmtCard('Asignaciones anteriores sin tramo ('+d.loose.length+')',small('Creadas con el sistema anterior, ubicación a ubicación. Siguen permitiendo contar y bloquean esas ubicaciones para nuevos tramos.')
  +d.loose.map(function(a){var who=d.profiles.find(function(p){return p.user_id===a.operator_id;});return row(a.location_code+' · '+(who?who.display_name:short(a.operator_id)),(SEG_STATUS[a.status]||a.status)+' · '+ftime(a.created_at))
   +'<select class="vis-control" aria-label="Estado de asignación" id="assStatus_'+a.id+'">'+Object.keys(SEG_STATUS).map(function(k){return '<option value="'+k+'"'+(k===a.status?' selected':'')+'>'+SEG_STATUS[k]+'</option>';}).join('')+'</select>'+mgmtButton('Actualizar estado',"updateAssignment('"+a.id+"')");}).join(''));
 return html;
}
function segmentCampaign(){readSegForm();segState.preview=null;segState.action=null;return render();}
async function previewSegment(){
 if(pending)return;readSegForm();
 if(!segState.campaign||!segState.from||!segState.to){notice='No se ha podido guardar: indica campaña, «Desde» y «Hasta».';return render();}
 pending=true;notice='';
 try{var r=await api('rpc/preview_segment','', 'POST',{p_campaign:segState.campaign,p_from:segState.from,p_to:segState.to,p_cycle:Number(segState.cycle)});segState.preview={key:segKey(),result:r||{},mutationId:newMutationId()};}
 catch(e){segState.preview=null;notice='No se ha podido guardar: '+e.message;}
 finally{pending=false;}
 await render();
}
function discardSegmentPreview(){readSegForm();segState.preview=null;return render();}
function confirmSegment(){
 readSegForm();var pv=segState.preview;
 if(!pv||pv.key!==segKey()){segState.preview=null;notice='No se ha podido guardar: el rango ha cambiado; vuelve a ver las ubicaciones del tramo.';return render();}
 if(!segState.op){notice='No se ha podido guardar: elige la persona 1.';return render();}
 if(segState.partner&&segState.partner===segState.op){notice='No se ha podido guardar: la pareja debe ser otra persona.';return render();}
 var p=pv.result;
 return mutate(async function(){
  await api('rpc/assign_segment','', 'POST',{p_mutation_id:pv.mutationId,p_campaign:segState.campaign,p_from:segState.from,p_to:segState.to,p_cycle:Number(segState.cycle),p_operator:segState.op,p_partner:segState.partner||null,p_fingerprint:p.fingerprint});
  segState.preview=null;segState.from='';segState.to='';segState.op='';segState.partner='';
 },'Tramo asignado: '+p.total+' ubicaciones de '+p.first+' a '+p.last+'.');
}
function segmentAction(id,kind){readSegForm();segState.action=id?{id:id,kind:kind,mutationId:newMutationId()}:null;return render();}
function segActionId(id){if(!segState.action||segState.action.id!==id)segState.action={id:id,kind:'',mutationId:newMutationId()};return segState.action.mutationId;}
function findSegment(id){var s=segState.list.find(function(x){return x.id===id;});if(!s)throw Error('El tramo ya no está en la lista. Recarga.');return s;}
function reassignSegment(id){
 var op=val('segOp_'+id),partner=val('segPartner_'+id),reason=val('segReason_'+id);readSegForm();
 return mutate(async function(){
  var s=findSegment(id);
  if(!op)throw Error('Elige la persona 1.');
  if(partner&&partner===op)throw Error('La pareja debe ser otra persona.');
  if(reason.length<5)throw Error('Explica el motivo con al menos cinco caracteres.');
  await api('rpc/reassign_segment','', 'POST',{p_mutation_id:segActionId(id),p_segment:id,p_operator:op,p_partner:partner||null,p_reason:reason,p_version:s.version});
  segState.action=null;
 },'Tramo reasignado. Las personas anteriores ya no pueden contar en él.');
}
function releaseSegment(id){
 var reason=val('segReason_'+id);readSegForm();
 return mutate(async function(){
  var s=findSegment(id);
  if(reason.length<5)throw Error('Explica el motivo con al menos cinco caracteres.');
  await api('rpc/release_segment','', 'POST',{p_mutation_id:segActionId(id),p_segment:id,p_reason:reason,p_version:s.version});
  segState.action=null;
 },'Tramo liberado. Lo ya contado se conserva.');
}
function newIncident(){mutate(function(){return api('incidents','', 'POST',{campaign_id:val('incCamp')||null,location_code:val('incLoc')||null,category:val('incType'),description:required(val('incDesc'),'descripción'),reported_by:getId()});},'Incidencia registrada.');}
function resolveIncident(id){var resolution=val('incResolution_'+id);if(resolution.length<5){notice='Explica la solución con al menos cinco caracteres.';render();return;}mutate(function(){return api('incidents','id=eq.'+id,'PATCH',{status:'resolved',resolution:resolution,resolved_by:getId(),resolved_at:new Date().toISOString()});},'Incidencia resuelta con historial.');}
function newLocation(){mutate(function(){return api('locations','', 'POST',{code:required(val('locCode'),'código').toUpperCase(),aisle:required(val('locAisle'),'pasillo').toUpperCase(),zone:val('locZone'),description:val('locDescription')});},'Ubicación creada.');}
function newProduct(){mutate(function(){return api('products','', 'POST',{code:required(val('prodCode'),'código').toUpperCase(),description:required(val('prodDesc'),'descripción'),unit:val('prodUnit')||'UD'});},'Artículo creado.');}
function newFixed(){
 if(!isAdmin())return;
 mutate(async function(){
  var product=required(val('fixedProd'),'artículo').toUpperCase(),location=required(val('fixedLoc'),'ubicación').toUpperCase();
  await api('fixed_positions','','POST',{product_code:product,location_code:location,priority:1});
 },'Posición fija registrada. Se mantiene aunque el stock BC sea cero.');
}
async function changeFixedPosition(product,location,alreadyFixed){
 if(pending)throw Error('Espera a que termine la operación anterior.');
 if(!isAdmin())throw Error('Solo Administración puede modificar posiciones fijas.');
 var sentence=alreadyFixed?'¿Desmarcar la posición fija de '+product+' en '+location+'?':'¿Marcar '+product+' como posición fija en '+location+'?';
 if(!confirm(sentence))return false;
 pending=true;
 try{
  await loadProfile();
  if(!isAdmin())throw Error('Se requiere una cuenta de Administrador activa.');
  var filter='product_code=eq.'+encodeURIComponent(product)+'&location_code=eq.'+encodeURIComponent(location);
  if(alreadyFixed){
   var deleted=await api('fixed_positions',filter,'DELETE');
   if(!Array.isArray(deleted)||!deleted.length)throw Error('La posición ya se había desmarcado. Recarga los datos.');
  }else{
   await api('fixed_positions','','POST',{product_code:product,location_code:location,priority:1});
  }
  return true;
 }finally{pending=false;}
}
function toggleCatalogFixed(product,alreadyFixed){
 if(!isAdmin()||section!=='catalog'||catalogView!=='detail')return;
 var location=catalogLocation;
 changeFixedPosition(product,location,alreadyFixed).then(function(changed){
  if(changed){notice='Posición '+(alreadyFixed?'desmarcada':'marcada')+' y sincronizada en Supabase.';render();}
 }).catch(function(e){notice='No se pudo cambiar la posición fija: '+e.message;render();});
}
function filterFixedReport(value){
 if(section!=='fixed'||!isAdmin())return;
 var term=String(value||'').trim().toLocaleLowerCase('es');
 var matched=fixedReportRows.filter(function(r){
  return [r.product_code,r.product_description,r.location_code,r.aisle]
   .some(function(v){return String(v||'').toLocaleLowerCase('es').includes(term);});
 });
 var rendered=matched.slice(0,100).map(function(r){
  var units=Number(r.stock_quantity||0).toLocaleString('es-ES',{maximumFractionDigits:3});
  return '<div class="vis-card fixed-report-row">'
   +'<div class="management-between"><div><b>'+safe(r.location_code)+'</b><small class="vis-help">'+safe(r.aisle||'')+'</small></div>'
   +'<div class="management-right"><b>'+safe(units)+' '+safe(r.unit||'UD')+'</b><small class="vis-help">Stock calculado BC</small></div></div>'
   +'<p><b>'+safe(r.product_code)+'</b> · '+safe(r.product_description)+'</p>'
   +'<small class="vis-help">Asignada: '+safe(ftime(r.assigned_at))+'</small></div>';
 }).join('');
 var box=document.getElementById('fixedReportList');
 if(box)box.innerHTML=rendered||'<div class="vis-notice">No se han encontrado posiciones.</div>';
 var info=document.getElementById('fixedReportCount');
 if(info)info.textContent='Mostrando '+Math.min(100,matched.length)+' de '+matched.length+' asignaciones filtradas';
}
function makeFixedCSV(rows){
 var cols=['Código artículo','Descripción','Ubicación','Pasillo','Prioridad','Stock calculado BC','Unidad','Fecha de asignación'];
 var values=rows.map(function(r){
  return [r.product_code,r.product_description,r.location_code,r.aisle,r.priority,r.stock_quantity,r.unit,ftime(r.assigned_at)];
 });
 return '\uFEFF'+[cols].concat(values).map(function(row){
  return row.map(function(v){
   var value=String(v===null||v===undefined?'':v);
   // Evita que Excel ejecute fórmulas procedentes de descripciones o códigos.
   if(/^\s*[=+@]/.test(value)||(/^\s*-/.test(value)&&!/^\s*-\d+(?:\.\d+)?\s*$/.test(value)))value="'"+value;
   return '"'+value.replace(/"/g,'""')+'"';
  }).join(';');
 }).join('\r\n');
}
/* 0.32.4 · Informe de campaña para Supervisión (CSV que abre Excel). Se genera en el navegador con lo que
   Supervisión ya puede leer (RLS): teórico BC, recuentos vigentes por ciclo, diferencias e incidencias abiertas.
   No cambia nada en el servidor y el operario nunca llega a esta pantalla. */
async function fetchAll(table,params){
 var out=[],page=1000;
 for(var off=0;;off+=page){var rows=await api(table,params+'&limit='+page+'&offset='+off);out=out.concat(rows||[]);if(!rows||rows.length<page)break;if(off>200000)throw Error('Demasiados registros para un informe en el móvil.');}
 return out;
}
function csvSafe(rows){
 return '\uFEFF'+rows.map(function(row){return row.map(function(v){
  var value=String(v===null||v===undefined?'':v);
  if(/^\s*[=+@]/.test(value)||(/^\s*-/.test(value)&&!/^\s*-\d+(?:\.\d+)?\s*$/.test(value)))value="'"+value;
  return '"'+value.replace(/"/g,'""')+'"';}).join(';');}).join('\r\n');
}
function num(v){return v===null||v===undefined||v===''?'':String(Number(v)).replace('.',',');}
function campaignReportRows(data){
 var names={};(data.profiles||[]).forEach(function(p){names[p.user_id]=p.display_name||'Sin nombre';});
 var replaced={};(data.counts||[]).forEach(function(c){if(c.previous_id)replaced[c.previous_id]=true;});
 var keys={},order=[];
 // 0.35.1 · INVENTA no gestiona lotes: una línea por ubicación y artículo; las líneas de BC del mismo artículo se suman.
 function key(loc,prod){var k=loc+'\u0001'+prod;if(!keys[k]){keys[k]={location_code:loc,product_code:prod,description:'',stock:null,c1:null,c2:null};order.push(k);}return keys[k];}
 (data.stock||[]).forEach(function(s){var r=key(s.location_code,s.product_code);r.stock=Math.round(((r.stock===null?0:Number(r.stock))+Number(s.quantity||0))*1000)/1000;r.description=s.products&&s.products.description||r.description;});
 (data.counts||[]).filter(function(c){return !replaced[c.id];}).sort(function(a,b){return String(a.created_at).localeCompare(String(b.created_at));}).forEach(function(c){
  var r=key(c.location_code,c.product_code);r.description=r.description||(c.products&&c.products.description)||'';
  if(Number(c.cycle)===2)r.c2=c;else r.c1=c;});
 var open={};(data.incidents||[]).forEach(function(i){if(i.status!=='resolved'){var k=(i.location_code||'')+'\u0001'+(i.product_code||'');open[k]=(open[k]||0)+1;}});
 order.sort(function(a,b){var x=keys[a],y=keys[b];return x.location_code.localeCompare(y.location_code,'es',{numeric:true})||x.product_code.localeCompare(y.product_code);});
 function diff(c,stock){return c?num(Number(c.quantity)-Number(stock||0)):'';}
 function result(c,stock){if(!c)return stock===null?'':'Sin contar';if(c.check_result==='difference_confirmed')return 'Diferencia confirmada';return Number(c.quantity)===Number(stock||0)?'Coincide':'Diferencia';}
 var head=['Ubicación','Artículo','Descripción','Teórico BC','Primer recuento','Diferencia 1º','Resultado 1º','Contado por (1º)','Pareja (1º)','Fecha 1º','Segundo recuento','Diferencia 2º','Contado por (2º)','Incidencias abiertas'];
 return [head].concat(order.map(function(k){var r=keys[k],a=r.c1,b=r.c2;return [r.location_code,r.product_code,r.description,num(r.stock),
  a?num(a.quantity):'',diff(a,r.stock),result(a,r.stock),a?names[a.actor_id]||'':'',a&&a.partner_id?names[a.partner_id]||'':'',a?ftime(a.created_at):'',
  b?num(b.quantity):'',diff(b,r.stock),b?names[b.actor_id]||'':'',open[r.location_code+'\u0001'+r.product_code]||''];}));
}
async function exportCampaignReport(id){
 if(!isManager()||!id)return;
 notice='Preparando el informe…';await render();
 try{
  var c='campaign_id=eq.'+encodeURIComponent(id);
  var res=await Promise.all([api('campaigns','select=name&id=eq.'+encodeURIComponent(id)),
   fetchAll('stock_snapshot','select=location_code,product_code,lot,quantity,products(description)&'+c+'&order=location_code,product_code,lot'),
   fetchAll('counts','select=*,products(description)&'+c+'&order=created_at'),
   fetchAll('incidents','select=location_code,product_code,status&'+c),
   fetchAll('profiles','select=user_id,display_name')]);
  var stock=res[1];
  // 0.32.6 · Sin teórico propio de la campaña, se usa la importación BC vigente (como la lista del operario).
  if(!stock.length){var cur=await api('bc_import_current','select=import_id');
   if(cur[0]&&cur[0].import_id)stock=(await fetchAll('bc_import_lines','select=location_code,product_code,lot,quantity,description&import_id=eq.'+encodeURIComponent(cur[0].import_id)+'&order=location_code,product_code,lot')).map(function(l){return {location_code:l.location_code,product_code:l.product_code,lot:l.lot,quantity:l.quantity,products:{description:l.description}};});}
  var rows=campaignReportRows({stock:stock,counts:res[2],incidents:res[3],profiles:res[4]});
  var name=(res[0][0]&&res[0][0].name||'campaña').replace(/[^0-9A-Za-zÀ-ÿ_-]+/g,'_').slice(0,40);
  var url=URL.createObjectURL(new Blob([csvSafe(rows)],{type:'text/csv;charset=utf-8'}));
  var a=document.createElement('a');a.href=url;a.download='INVENTA_informe_'+name+'_'+new Date().toISOString().slice(0,10)+'.csv';
  document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url);},10000);
  notice='Informe descargado: '+(rows.length-1)+' líneas.';
 }catch(e){notice='No se pudo preparar el informe: '+e.message;}
 await render();
}
function exportFixedReport(){
 if(!isAdmin()||section!=='fixed')return;
 var csv=makeFixedCSV(fixedReportRows);
 var url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
 var a=document.createElement('a');a.href=url;a.download='INVENTA_posiciones_fijas_'+new Date().toISOString().slice(0,10)+'.csv';
 document.body.appendChild(a);a.click();a.remove();
 setTimeout(function(){URL.revokeObjectURL(url);},10000);
}
function printFixedReport(){
 if(!isAdmin()||section!=='fixed')return;
 var w=window.open('','_blank');
 if(!w){notice='Permite las ventanas emergentes para imprimir o utiliza Descargar CSV.';render();return;}
 var rows=fixedReportRows.map(function(r){return '<tr><td>'+safe(r.location_code)+'</td><td>'+safe(r.product_code)+'</td><td>'+safe(r.product_description)+'</td><td>'+safe(r.stock_quantity)+' '+safe(r.unit)+'</td></tr>';}).join('');
 w.document.open();w.document.write('<!doctype html><html lang="es"><head><meta charset="utf-8"><title>INVENTA · Posiciones fijas</title><style>body{font-family:Arial,sans-serif;margin:25px;color:#203047}table{border-collapse:collapse;width:100%}th,td{padding:8px;border:1px solid #d4dfe9;text-align:left}th{background:#edf3f9}tr{break-inside:avoid}small{color:#64748b}@media print{button{display:none}}</style></head><body><h1>INVENTA · Informe de posiciones fijas</h1><small>Generado: '+safe(ftime(new Date().toISOString()))+' · Total: '+fixedReportRows.length+' asignaciones</small><table><thead><tr><th>Ubicación</th><th>Artículo</th><th>Descripción</th><th>Stock BC</th></tr></thead><tbody>'+rows+'</tbody></table><button onclick="window.print()">Imprimir / Guardar PDF</button></body></html>');w.document.close();
}

function newSnapshot(){mutate(function(){return api('stock_snapshot','', 'POST',{campaign_id:required(val('snapCamp'),'campaña'),location_code:required(val('snapLoc'),'ubicación'),product_code:required(val('snapProd'),'artículo'),lot:'',quantity:qty(val('snapQty')),source:'BC'});},'Existencias importadas sin modificar BC.');}
function parseCSV(text){var rows=[],row=[],part='',quote=false;for(var i=0;i<text.length;i++){var c=text[i];if(c==='"'){if(quote&&text[i+1]==='"'){part+='"';i++;}else quote=!quote;}else if(c===';'&&!quote){row.push(part.trim());part='';}else if((c==='\n'||c==='\r')&&!quote){if(c==='\r'&&text[i+1]==='\n')i++;row.push(part.trim());part='';if(row.some(Boolean))rows.push(row);row=[];}else part+=c;}if(quote)throw Error('Comillas sin cerrar en CSV');row.push(part.trim());if(row.some(Boolean))rows.push(row);return rows;}
async function importCSV(){
 if(!isManager())return;var input=document.getElementById('snapFile'),file=input&&input.files&&input.files[0];
 var campaign=val('snapCamp');if(!file||!campaign){notice='Selecciona campaña y archivo CSV.';render();return;}
 try{var raw=await file.text(),rows=parseCSV(raw);if(!rows.length)throw Error('Archivo sin filas.');
 var normalize=function(s){return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,'');};
 var keys=rows.shift().map(normalize),find=function(names){var i=keys.findIndex(function(k){return names.includes(k);});if(i<0)throw Error('Falta columna: '+names[0]);return i;};
 var iLoc=find(['ubicacion','location','locationcode']),iProd=find(['articulo','producto','productcode']),iLot=find(['lote','lot']),iQty=find(['cantidad','quantity','stock']);
 if(rows.length>10000)throw Error('Máximo 10.000 líneas por archivo.');
 var values=rows.map(function(r){return {campaign_id:campaign,location_code:required(r[iLoc],'ubicación'),product_code:required(r[iProd],'artículo'),lot:r[iLot]||'',quantity:qty(r[iQty]),source:'BC'};});
 var uniqueness=new Set(values.map(function(v){return [v.location_code,v.product_code,v.lot].join('|');}));
 if(uniqueness.size!==values.length)throw Error('El CSV contiene duplicados de ubicación, artículo y lote.');
 if(!confirm('Importar '+values.length+' líneas de stock teórico. No modifica BC. ¿Continuar?'))return;
 await mutate(async function(){for(var start=0;start<values.length;start+=100)await api('stock_snapshot','', 'POST',values.slice(start,start+100));},'Importadas '+values.length+' líneas a la campaña.');
 }catch(e){notice='Error CSV: '+e.message;render();}
}
function newMovement(){mutate(function(){return api('movements','', 'POST',{campaign_id:required(val('moveCamp'),'campaña abierta'),source_location:required(val('moveSource'),'origen'),destination_location:required(val('moveDestination'),'destino'),product_code:required(val('moveProduct'),'artículo'),lot:'',quantity:qty(val('moveQty')),reason:required(val('moveReason'),'motivo'),actor_id:getId(),client_mutation_id:uuid()});},'Movimiento interno registrado sin escribir en BC.');}
function updateUser(id){if(!isAdmin())return;if(id===getId()&&(!document.getElementById('enabled_'+id).checked||val('role_'+id)!=='admin')){notice='Para evitar bloquear el único administrador, no puedes quitarte el rol ni desactivar tu propia cuenta desde esta pantalla.';render();return;}mutate(function(){var reason=val('reason_'+id);if(reason.length<5)throw Error('Explica el motivo con al menos cinco caracteres.');return api('profiles','user_id=eq.'+id+'&version=eq.'+permissionVersions[id],'PATCH',{role:val('role_'+id),enabled:document.getElementById('enabled_'+id).checked,permission_reason:reason}).then(function(rows){if(!rows.length)throw Error('El perfil cambió en otro dispositivo. Recarga y revisa los permisos.');});},'Permisos actualizados y registrados.');}
var apiObject={readTheory:readTheory,quickData:quickData,quickStart:quickStart,openResults:openResults,finishCount:finishCount,goCount:function(){go('home');window.INVENTA_REAL.open();},misPick:misPick,incStatus:incStatus,incFilter:incFilter,incOpen:incOpen,incClose:incClose,incNote:function(v){incState.note=String(v==null?'':v);},incOp:function(v){incState.op=String(v||'');},incReview:incReview,incResolve:incResolve,incSecond:incSecond,incBoard:incBoard,incState:function(){return incState;},prepName:prepNameSet,prepKind:prepKind,prepAisle:prepAisle,prepPerson:prepPerson,prepPair:prepPair,prepRun:prepRun,prepState:function(){return prepState;},adjustToggle:adjustToggle,adjustShow:adjustShow,adjustDownload:adjustDownload,adjustPrint:adjustPrint,progressView:progressSetView,progressFilter:progressFilter,progressAisle:progressAisleSet,progressLocation:progressLocation,progressToggle:progressToggle,progressPick:progressPick,progressPerson:progressPerson,progressRefresh:progressRefresh,progressSend:progressSend,progressState:function(){return progressState;},deleteCampaign:deleteCampaign,deletedSummary:deletedSummary,exportCampaignReport:exportCampaignReport,campaignReportRows:campaignReportRows,csvSafe:csvSafe,reLogin:reLogin,clearError:clearError,refreshBCStatus:refreshBCStatus,isSaving:function(){return pending;},changeFixedPosition:changeFixedPosition,toggleCatalogFixed:toggleCatalogFixed,filterFixedReport:filterFixedReport,exportFixedReport:exportFixedReport,printFixedReport:printFixedReport,cancelView:function(){renderSerial++;},isAuthenticated:function(){return !!(session&&profile&&profile.enabled);},openCounts:function(){window.INVENTA_REAL.open();},realApi:api,refreshProfile:loadProfile,getUserId:getId,openCatalogAisle:openCatalogAisle,openCatalogLocation:openCatalogLocation,backCatalog:backCatalog,filterCatalogLocations:filterCatalogLocations,readConsultData:readConsultData,isManager:isManager,isAdmin:isAdmin,signIn:signIn,register:register,forgotPassword:forgotPassword,savePassword:savePassword,cancelRecovery:cancelRecovery,startRecovery:startRecovery,readRecoveryLink:readRecoveryLink,logout:logout,renderLogin:renderLogin,render:render,open:open,newCampaign:newCampaign,setCampaign:setCampaign,segmentCampaign:segmentCampaign,previewSegment:previewSegment,discardSegmentPreview:discardSegmentPreview,confirmSegment:confirmSegment,segmentAction:segmentAction,reassignSegment:reassignSegment,releaseSegment:releaseSegment,updateAssignment:updateAssignment,newIncident:newIncident,resolveIncident:resolveIncident,newLocation:newLocation,newProduct:newProduct,newFixed:newFixed,newSnapshot:newSnapshot,importCSV:importCSV,newMovement:newMovement,updateUser:updateUser};
Object.defineProperty(apiObject,'profile',{get:function(){return profile;}});
window.INVENTA_MGMT=apiObject;
window.addEventListener('storage',function(e){if(e.key===STORE){session=null;profile=null;renderSerial++;restore().then(function(){if(typeof go==='function')go('home');});}});
window.addEventListener('DOMContentLoaded',function(){startRecovery().then(function(r){if(r){if(typeof go==='function')go('manager-login');return;}return restore().then(function(){if(typeof screen!=='undefined'&&screen==='home'&&typeof render==='function')window.render&&window.render();});}).catch(function(){});});
})();
