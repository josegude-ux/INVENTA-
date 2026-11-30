/* INVENTA 0.36.0 · Preparar inventario: cálculo del reparto en tramos (puro, sin red ni DOM).
   Reproduce cómo el servidor forma un tramo (inventa_internal.segment_plan): orden por la clave «natural»
   location_sort_key (números con ceros a la izquierda hasta 12, texto en mayúsculas, comparación por bytes)
   y, dentro de un rango Desde–Hasta, solo entran las ubicaciones HABILITADAS con el MISMO FORMATO
   (location_shape: dígitos → #). Por eso un tramo nunca puede saltar por encima de una ubicación habilitada
   del mismo formato que no se quiere contar: ahí se corta. */
(function(root,factory){
 var api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.INVENTA_PLAN=api;
})(typeof window!=='undefined'?window:null,function(){
'use strict';
function sortKey(code){
 return (String(code==null?'':code).match(/[0-9]+|[^0-9]+/g)||[]).map(function(t){
  if(/^[0-9]+$/.test(t)){var n=t.replace(/^0+/,'')||'0';return n.length>=12?n:('000000000000'+n).slice(-12);}
  return t.toUpperCase();
 }).join('');
}
function shape(code){return String(code==null?'':code).toUpperCase().replace(/[0-9]+/g,'#');}
function cmp(a,b){var x=sortKey(a),y=sortKey(b);return x<y?-1:x>y?1:(a<b?-1:a>b?1:0);}
function aisleOf(code){var c=String(code||'').trim().toUpperCase();return /^[A-T][0-9]{2,}[-_]/.test(c)?c.charAt(0):'OTROS';}
/* Pasillos disponibles (solo ubicaciones habilitadas), con su número de ubicaciones. */
function aisles(locations){
 var m={};(locations||[]).forEach(function(l){if(l.enabled===false)return;var a=aisleOf(l.code);m[a]=(m[a]||0)+1;});
 return Object.keys(m).sort(function(a,b){return (a==='OTROS')-(b==='OTROS')||(a<b?-1:a>b?1:0);}).map(function(k){return {key:k,count:m[k]};});
}
/* Grupos que cuentan: cada persona elegida, o una pareja (cuenta como un solo grupo). */
function groups(people,pairs){
 var used={},out=[];
 (people||[]).forEach(function(id){
  if(used[id])return;used[id]=true;
  var p=pairs&&pairs[id];
  if(p&&p!==id&&people.indexOf(p)>=0&&!used[p]){used[p]=true;out.push({operator:id,partner:p});}
  else out.push({operator:id,partner:null});
 });
 return out;
}
/* Tramos contiguos: por formato, las habilitadas en orden; un tramo se corta donde aparece una habilitada no elegida. */
function runs(locations,selectedAisles){
 var byShape={};
 (locations||[]).filter(function(l){return l.enabled!==false;}).forEach(function(l){(byShape[shape(l.code)]=byShape[shape(l.code)]||[]).push(l.code);});
 var out=[];
 Object.keys(byShape).forEach(function(s){
  var list=byShape[s].sort(cmp),cur=null;
  list.forEach(function(code){
   if(selectedAisles[aisleOf(code)]){if(!cur){cur=[];out.push(cur);}cur.push(code);}else cur=null;
  });
 });
 return out.sort(function(a,b){return cmp(a[0],b[0]);});
}
/* Reparto equilibrado: cuota por grupo (las primeras reciben una más si no es exacto), recorriendo en orden. */
function plan(input){
 var rs=runs(input.locations,input.aisles||{}),gs=groups(input.people||[],input.pairs||{});
 var total=rs.reduce(function(s,r){return s+r.length;},0);
 if(!gs.length||!total)return {total:total,groups:gs,segments:[],perGroup:[]};
 var base=Math.floor(total/gs.length),extra=total%gs.length;
 var quotas=gs.map(function(_,i){return base+(i<extra?1:0);});
 var segments=[],g=0,left=quotas[0];
 rs.forEach(function(run){
  var i=0;
  while(i<run.length){
   while(left===0&&g<gs.length-1){g++;left=quotas[g];}
   var take=Math.min(left||run.length-i,run.length-i);
   var codes=run.slice(i,i+take);
   segments.push({group:g,operator:gs[g].operator,partner:gs[g].partner,from:codes[0],to:codes[codes.length-1],count:codes.length,codes:codes});
   i+=take;left-=take;
  }
 });
 // Aviso «corta un pasillo»: el tramo termina dentro de un pasillo que sigue en el tramo de otro grupo.
 segments.forEach(function(s,i){var n=segments[i+1];s.cutsAisle=!!(n&&n.group!==s.group&&aisleOf(n.from)===aisleOf(s.to)&&aisleOf(s.to)!=='OTROS');});
 var perGroup=gs.map(function(gr,i){var ss=segments.filter(function(s){return s.group===i;});return {operator:gr.operator,partner:gr.partner,count:ss.reduce(function(t,s){return t+s.count;},0),segments:ss};});
 return {total:total,groups:gs,segments:segments,perGroup:perGroup};
}
return {plan:plan,runs:runs,groups:groups,aisles:aisles,sortKey:sortKey,shape:shape,aisleOf:aisleOf,cmp:cmp};
});
