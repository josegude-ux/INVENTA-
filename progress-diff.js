/* INVENTA 0.34.0 (0.39.0: descolocados) · Avance y diferencias (solo Supervisión y Administración).
   Cálculo puro, sin red ni DOM: recibe lo que Supervisión ya puede leer (importación BC vigente, recuentos,
   asignaciones, tramos de 2º recuento y perfiles) y devuelve avance por pasillo, diferencias y resumen por persona.
   Diferencia grande: más de 5 unidades o más del 10 % de lo que dice BC (o artículo que no estaba en BC). */
(function(root,factory){
 var api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.INVENTA_DIFF=api;
})(typeof window!=='undefined'?window:null,function(){
'use strict';
var DEFAULTS={bigUnits:5,bigRatio:0.10};
function aisleOf(code){var c=String(code||'').trim().toUpperCase();return /^[A-T][0-9]{2,}[-_]/.test(c)?c.charAt(0):'OTROS';}
function round3(n){return Math.round(Number(n)*1000)/1000;}
function natural(a,b){return String(a).localeCompare(String(b),'es',{numeric:true});}
/* Clasifica una línea contada frente a BC. bc null = el artículo no estaba en BC en esa ubicación. */
function classify(bc,counted,opts){
 opts=opts||DEFAULTS;
 var c=Number(counted),b=bc==null?null:Number(bc);
 if(b===null)return {kind:c===0?'ok':'big',diff:round3(c),label:c===0?'':'No estaba en BC'};
 var d=round3(c-b);
 if(d===0)return {kind:'ok',diff:0,label:''};
 var big=Math.abs(d)>opts.bigUnits||(b>0?Math.abs(d)/b>opts.bigRatio:true);
 return {kind:big?'big':'small',diff:d,label:c===0&&b>0?'No encontrado':''};
}
/* Recuento vigente por ubicación y artículo: el más reciente no corregido, con prioridad al ciclo 2. */
function currentCounts(counts){
 var replaced={};(counts||[]).forEach(function(c){if(c.previous_id)replaced[c.previous_id]=true;});
 var best={};
 (counts||[]).filter(function(c){return !replaced[c.id];}).forEach(function(c){
  var k=c.location_code+'\u0001'+c.product_code,o=best[k],cy=Number(c.cycle)||1;
  if(!o||cy>(Number(o.cycle)||1)||(cy===(Number(o.cycle)||1)&&String(c.created_at)>String(o.created_at)))best[k]=c;
 });
 return best;
}
var RANK={big:3,small:2,ok:1};
function compute(data,opts){
 opts=Object.assign({},DEFAULTS,opts||{});
 data=data||{};
 var names={};(data.profiles||[]).forEach(function(p){names[p.user_id]=p.display_name||'Sin nombre';});
 var bcBy={},desc={};
 (data.bcLines||[]).forEach(function(l){
  var loc=l.location_code,p=l.product_code;if(!loc||!p)return;
  bcBy[loc]=bcBy[loc]||{};
  bcBy[loc][p]=round3((bcBy[loc][p]||0)+Number(l.quantity||0)); // INVENTA no gestiona lotes: varias líneas de BC del mismo artículo y ubicación se suman
  if(!desc[p])desc[p]={description:l.description||'',unit:l.unit||''};
 });
 var cur=currentCounts(data.counts),countBy={};
 Object.keys(cur).forEach(function(k){var c=cur[k];countBy[c.location_code]=countBy[c.location_code]||{};countBy[c.location_code][c.product_code]=c;});
 var assigned=(data.assignments||[]).map(function(a){return a.location_code;});
 var universe={};
 (assigned.length?assigned:Object.keys(bcBy)).forEach(function(l){universe[l]=true;});
 Object.keys(countBy).forEach(function(l){universe[l]=true;});
 var c2={};(data.secondLocations||[]).forEach(function(l){c2[l]=true;});
 var locations=Object.keys(universe).sort(natural).map(function(code){
  var bc=bcBy[code]||{},cn=countBy[code]||{},products=Object.keys(bc).concat(Object.keys(cn).filter(function(p){return !(p in bc);}));
  var lines=products.sort(natural).map(function(p){
   var c=cn[p],b=p in bc?bc[p]:null,info=desc[p]||{};
   var line={product_code:p,description:info.description||(c&&c.products&&c.products.description)||'',unit:info.unit||'',bc:b,counted:c?Number(c.quantity):null,actor:c?names[c.actor_id]||'':'',cycle:c?Number(c.cycle)||1:null,at:c?c.created_at:null,kind:'pend',diff:null,label:''};
   if(c){var k=classify(b,c.quantity,opts);line.kind=k.kind;line.diff=k.diff;line.label=k.label;}
   return line;
  });
  var bcList=Object.keys(bc),countedBc=bcList.filter(function(p){return cn[p];}).length,anyCount=Object.keys(cn).length>0;
  var state=bcList.length?(countedBc===bcList.length?'ok':countedBc||anyCount?'part':'pend'):(anyCount?'ok':'pend');
  var worst=lines.reduce(function(w,l){return (RANK[l.kind]||0)>(RANK[w]||0)?l.kind:w;},'');
  return {code:code,aisle:aisleOf(code),state:state,worst:worst==='pend'?'':worst,inSecond:!!c2[code],lines:lines};
 });
 var totals={locations:locations.length,counted:0,part:0,pend:0,ok:0,small:0,big:0,inSecond:0};
 locations.forEach(function(l){totals[l.state==='ok'?'counted':l.state]++;if(l.inSecond)totals.inSecond++;
  l.lines.forEach(function(x){if(x.kind==='ok'||x.kind==='small'||x.kind==='big')totals[x.kind]++;});});
 totals.percent=totals.locations?Math.round(100*totals.counted/totals.locations):0;
 var aisleMap={},aisles=[];
 locations.forEach(function(l){var a=aisleMap[l.aisle];if(!a){a=aisleMap[l.aisle]={key:l.aisle,total:0,counted:0,part:0,ok:0,small:0,big:0};aisles.push(a);}
  a.total++;if(l.state==='ok')a.counted++;else if(l.state==='part')a.part++;
  if(l.state!=='pend'){if(l.worst==='big')a.big++;else if(l.worst==='small')a.small++;else a.ok++;}});
 aisles.sort(function(x,y){return (x.key==='OTROS')-(y.key==='OTROS')||natural(x.key,y.key);});
 var diffs=[];
 locations.forEach(function(l){l.lines.forEach(function(x){if(x.kind==='big'||x.kind==='small')diffs.push(Object.assign({location_code:l.code,aisle:l.aisle,inSecond:l.inSecond},x));});});
 diffs.sort(function(a,b){return RANK[b.kind]-RANK[a.kind]||Math.abs(b.diff)-Math.abs(a.diff)||natural(a.location_code,b.location_code);});
 var people={};
 Object.keys(cur).forEach(function(k){var c=cur[k],p=people[c.actor_id];if(!p)p=people[c.actor_id]={id:c.actor_id,name:names[c.actor_id]||'Sin nombre',articles:0,locs:{},last:null};
  p.articles++;p.locs[c.location_code]=true;if(!p.last||String(c.created_at)>p.last)p.last=c.created_at;});
 var peopleList=Object.keys(people).map(function(id){var p=people[id];return {id:p.id,name:p.name,articles:p.articles,locations:Object.keys(p.locs).length,last:p.last};}).sort(function(a,b){return b.articles-a.articles||natural(a.name,b.name);});
 return {totals:totals,aisles:aisles,locations:locations,diffs:diffs,people:peopleList,options:opts};
}
/* 0.39.0 · Descolocados: el mismo artículo falta en unas ubicaciones y sobra en otras. Solo se usan ubicaciones
   terminadas (state 'ok'). Se emparejan faltas y sobras de mayor a menor cantidad (empate: orden natural de ubicación):
   lo emparejado es un traspaso de ubicación y lo que no se empareja sigue siendo ajuste. Una sobra puede ser un
   artículo que no estaba en BC en esa ubicación. Sin lotes. */
function misplaced(result){
 var by={},order=[];
 (result&&result.locations||[]).forEach(function(l){if(l.state!=='ok')return;l.lines.forEach(function(x){
  if(x.counted===null||x.diff===null||!x.diff)return;
  var g=by[x.product_code];if(!g){g=by[x.product_code]={product_code:x.product_code,description:x.description||'',unit:x.unit||'',short:[],extra:[]};order.push(x.product_code);}
  if(!g.description&&x.description)g.description=x.description;
  (x.diff<0?g.short:g.extra).push({location_code:l.code,aisle:l.aisle,qty:Math.abs(x.diff),diff:x.diff,bc:x.bc,counted:x.counted,inSecond:l.inSecond,cycle:x.cycle,left:Math.abs(x.diff)});
 });});
 function ord(a,b){return b.qty-a.qty||natural(a.location_code,b.location_code);}
 var groups=[],transfers=[],used={};
 order.sort(natural).forEach(function(p){
  var g=by[p];if(!g.short.length||!g.extra.length)return;
  g.short.sort(ord);g.extra.sort(ord);
  var t=[],i=0,j=0;
  while(i<g.short.length&&j<g.extra.length){
   var s=g.short[i],e=g.extra[j],q=round3(Math.min(s.left,e.left));
   t.push({product_code:p,description:g.description,unit:g.unit,from:s.location_code,to:e.location_code,qty:q,fromInSecond:s.inSecond,toInSecond:e.inSecond,key:'T|'+p+'|'+s.location_code+'|'+e.location_code+'|'+q});
   used[s.location_code+'\u0001'+p]=round3((used[s.location_code+'\u0001'+p]||0)+q);used[e.location_code+'\u0001'+p]=round3((used[e.location_code+'\u0001'+p]||0)+q);
   s.left=round3(s.left-q);e.left=round3(e.left-q);if(!s.left)i++;if(!e.left)j++;
  }
  var all=g.short.concat(g.extra),rest=all.filter(function(o){return o.left>0;}).map(function(o){return {location_code:o.location_code,adjust:o.diff<0?-o.left:o.left};});
  groups.push({product_code:p,description:g.description,unit:g.unit,net:round3(all.reduce(function(n,o){return n+o.diff;},0)),short:g.short,extra:g.extra,transfers:t,rest:rest,
   locations:all.map(function(o){return o.location_code;}).sort(natural)});
  transfers=transfers.concat(t);
 });
 return {groups:groups,transfers:transfers,used:used};
}
/* 0.35.0 · Lista de ajustes para introducir a mano en BC: solo líneas contadas cuya cantidad no coincide,
   en orden de ubicación; las que no estaban en BC van aparte (en BC hay que crear la línea). Sin lotes. */
function adjustments(result){
 var lines=[],notInBc=[],m=misplaced(result);
 result.locations.forEach(function(l){l.lines.forEach(function(x){
  if(x.counted===null||x.diff===null||x.diff===0)return;
  var moved=m.used[l.code+'\u0001'+x.product_code]||0,adj=moved?round3(x.diff-(x.diff<0?-moved:moved)):x.diff;
  if(!adj)return; // 0.39.0 · todo lo que falta o sobra aquí se explica con un traspaso
  var row={location_code:l.code,aisle:l.aisle,product_code:x.product_code,description:x.description,unit:x.unit,bc:x.bc,counted:x.counted,adjust:adj,diff:x.diff,transferred:moved,kind:x.kind,label:x.label,cycle:x.cycle,actor:x.actor,inSecond:l.inSecond};
  row.key=row.location_code+'|'+row.product_code+'|'+row.counted+(moved?'|r'+adj:'');
  (x.bc===null?notInBc:lines).push(row);
 });});
 var warn={pending:0,part:0,bigNoSecond:0};
 result.locations.forEach(function(l){if(l.state==='pend')warn.pending++;else if(l.state==='part')warn.part++;});
 lines.concat(notInBc).forEach(function(r){if(r.kind==='big'&&r.cycle!==2&&!r.inSecond)warn.bigNoSecond++;});
 return {lines:lines,notInBc:notInBc,transfers:m.transfers,warnings:warn};
}
return {misplaced:misplaced,adjustments:adjustments,compute:compute,classify:classify,currentCounts:currentCounts,aisleOf:aisleOf,DEFAULTS:DEFAULTS};
});
