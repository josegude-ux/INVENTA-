'use strict';
// INVENTA 0.36.0 · Genera el SQL de la prueba: calcula el reparto con prepare-plan.js (lo mismo que la app)
// a partir de las ubicaciones reales de la base de laboratorio y asigna cada tramo como lo haría la app.
const P=require('../../prepare-plan.js');
const locations=JSON.parse(require('fs').readFileSync(0,'utf8'));
const C='00000000-0000-4000-8000-00000000ca05';
const U=n=>'00000000-0000-4000-8000-0000000000'+n;
const plan=P.plan({locations,aisles:{A:true,B:true,C:true,E:true,K:true},people:[U('c1'),U('c2'),U('c3'),U('c4')],pairs:{[U('c3')]:U('c4')}});
const out=[];
out.push(`select lab.ok(${plan.total}=(select count(*) from inventa.locations where enabled and substr(code,1,1) in ('A','B','C','E','K') and code ~ '^[A-T][0-9]{2,}[-_]'),'el plan cubre todas las ubicaciones habilitadas de los pasillos elegidos (${plan.total})');`);
out.push(`select lab.ok(${plan.groups.length}=3,'3 grupos: Uno, Dos y la pareja Tres + Cuatro');`);
out.push(`select lab.ok(${Math.max(...plan.perGroup.map(g=>g.count))}-${Math.min(...plan.perGroup.map(g=>g.count))}<=1,'reparto equilibrado: ${plan.perGroup.map(g=>g.count).join('/')}');`);
out.push(`select lab.ok(${plan.segments.length}>=4,'${plan.segments.length} tramos (cortes donde aparece una ubicación no elegida o cambia el formato)');`);
out.push(`select lab.as_user('${U('b1')}'); set role authenticated;`);
plan.segments.forEach((s,i)=>{
 out.push(`do $$ declare p jsonb; r jsonb; begin
 p=inventa.preview_segment('${C}','${s.from}','${s.to}',1::smallint);
 if (p->>'total')::int<>${s.count} then raise exception 'FALLO: tramo ${i+1} ${s.from}→${s.to}: el servidor cuenta % y el plan ${s.count}',p->>'total'; end if;
 if p->>'first'<>'${s.from}' or p->>'last'<>'${s.to}' then raise exception 'FALLO: tramo ${i+1} extremos distintos'; end if;
 if p->>'fingerprint'<>md5('1'||chr(30)||array_to_string(array[${s.codes.map(c=>"'"+c+"'").join(',')}]::text[],chr(31))) then raise exception 'FALLO: tramo ${i+1}: las ubicaciones no coinciden una a una con el plan'; end if;
 r=inventa.assign_segment(gen_random_uuid(),'${C}','${s.from}','${s.to}',1::smallint,'${s.operator}',${s.partner?"'"+s.partner+"'":'null'},p->>'fingerprint');
 raise notice 'OK: tramo % · % → % · % ubicaciones (%)',${i+1},'${s.from}','${s.to}',${s.count},'${s.partner?'pareja':'individual'}';
end $$;`);
});
out.push('reset role;');
out.push(`select lab.ok((select count(*) from inventa.segments where campaign_id='${C}' and status='active')=${plan.segments.length},'el servidor tiene los ${plan.segments.length} tramos activos');`);
out.push(`select lab.ok((select count(*) from inventa.segment_locations where campaign_id='${C}' and active)=${plan.total},'${plan.total} ubicaciones asignadas, ninguna repetida ni fuera del plan');`);
out.push(`select lab.ok((select count(*) from inventa.segment_locations where campaign_id='${C}' and active and location_code like 'D%')=0,'el pasillo D (no elegido) queda fuera aunque esté entre C y E');`);
out.push(`select lab.ok((select count(*) from inventa.segment_locations where campaign_id='${C}' and active and location_code='A02-P03')=0,'la deshabilitada queda fuera');`);
out.push(`select lab.ok((select count(*) from inventa.segment_locations where campaign_id='${C}' and active and location_code='A01-P02-X')=1,'la de otro formato del pasillo A se cuenta, en su propio tramo');`);
out.push(`select lab.as_user('${U('b1')}'); set role authenticated;`);
out.push(`do $$ declare p jsonb; begin p=inventa.preview_segment('${C}','${plan.segments[0].from}','${plan.segments[0].to}',1::smallint);
 begin perform inventa.assign_segment(gen_random_uuid(),'${C}','${plan.segments[0].from}','${plan.segments[0].to}',1::smallint,'${U('c1')}',null,p->>'fingerprint');
  raise exception 'FALLO: repetir un tramo no dio error';
 exception when others then if sqlerrm ~ 'FALLO' then raise; end if; raise notice 'OK: repetir el primer tramo lo rechaza el servidor (%)',left(sqlerrm,80); end; end $$;`);
out.push('reset role;');
console.log(out.join('\n'));
console.error('Plan: '+plan.segments.map(s=>s.from+'→'+s.to+'('+s.count+')').join(' | '));
