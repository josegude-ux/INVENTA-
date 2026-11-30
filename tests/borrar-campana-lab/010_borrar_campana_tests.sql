-- INVENTA 0.33.0 · inventa.delete_campaign · LAB ONLY · PostgreSQL desechable · datos ficticios.
\set ON_ERROR_STOP 1
do $$ begin if current_database()<>'inventa_tramos_test' then raise exception 'LAB ONLY'; end if; end $$;
create schema lab; grant usage on schema lab to authenticated,anon;
create function lab.ok(cond boolean,msg text) returns void language plpgsql as $$
begin if cond is not true then raise exception 'FALLO: %',msg; end if; raise notice 'OK: %',msg; end $$;
create function lab.fails(stmt text,pattern text,msg text) returns void language plpgsql as $$
begin
 begin execute stmt; exception when others then
  if sqlerrm ~* pattern then raise notice 'OK: % (%)',msg,sqlerrm; return; end if;
  raise exception 'FALLO: % → error inesperado: %',msg,sqlerrm; end;
 raise exception 'FALLO: % → no dio error',msg;
end $$;
create function lab.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub',u,false) $$;
create function lab.assign(c uuid,f text,t text,cy smallint,op uuid,pa uuid) returns uuid language plpgsql as $$
declare p jsonb; begin
 p=inventa.preview_segment(c,f,t,cy);
 return (inventa.assign_segment(gen_random_uuid(),c,f,t,cy,op,pa,p->>'fingerprint')->>'segment_id')::uuid;
end $$;
-- Recuento de filas de una campaña en todas las tablas dependientes (sin RLS: como propietario).
create function lab.rows(c uuid) returns jsonb language sql security definer set search_path='' as $$
 select jsonb_build_object(
  'assignments',(select count(*) from inventa.assignments where campaign_id=c),
  'segment_locations',(select count(*) from inventa.segment_locations where campaign_id=c),
  'segments',(select count(*) from inventa.segments where campaign_id=c),
  'counts',(select count(*) from inventa.counts where campaign_id=c),
  'movements',(select count(*) from inventa.movements where campaign_id=c),
  'stock_snapshot',(select count(*) from inventa.stock_snapshot where campaign_id=c),
  'incidents',(select count(*) from inventa.incidents where campaign_id=c),
  'campaigns',(select count(*) from inventa.campaigns where id=c)) $$;
grant execute on all functions in schema lab to authenticated,anon;

-- ── Datos ficticios: ca01 activa con tramo, recuentos (con corrección), movimiento, teórico e incidencia; ca02 cerrada con teórico ──
insert into inventa.products(code,description,unit) values ('ART-LAB-2','Artículo ficticio dos','CJ');
update inventa.campaigns set status='active',starts_at=now() where id='00000000-0000-4000-8000-00000000ca01';
insert into inventa.stock_snapshot(campaign_id,location_code,product_code,lot,quantity) values
 ('00000000-0000-4000-8000-00000000ca01','K00-P01','ART-LAB-1','',10),('00000000-0000-4000-8000-00000000ca01','K00-P02','ART-LAB-2','',20),
 ('00000000-0000-4000-8000-00000000ca02','K00-P01','ART-LAB-1','',9);
select lab.as_user('00000000-0000-4000-8000-0000000000b1'); set role authenticated;
select lab.ok(lab.assign('00000000-0000-4000-8000-00000000ca01','K00-P01','K00-P03',1::smallint,'00000000-0000-4000-8000-0000000000c1',null) is not null,'tramo K00-P01..K00-P03 para Operario Uno');
reset role;
insert into inventa.counts(id,campaign_id,location_code,product_code,quantity,actor_id,client_mutation_id) values
 ('00000000-0000-4000-8000-0000000c0001','00000000-0000-4000-8000-00000000ca01','K00-P01','ART-LAB-1',7,'00000000-0000-4000-8000-0000000000c1',gen_random_uuid());
insert into inventa.counts(campaign_id,location_code,product_code,quantity,actor_id,client_mutation_id,previous_id,correction_reason) values
 ('00000000-0000-4000-8000-00000000ca01','K00-P01','ART-LAB-1',8,'00000000-0000-4000-8000-0000000000c1',gen_random_uuid(),'00000000-0000-4000-8000-0000000c0001','recontado lab');
insert into inventa.movements(campaign_id,source_location,destination_location,product_code,quantity,reason,actor_id,client_mutation_id) values
 ('00000000-0000-4000-8000-00000000ca01','K00-P01','K00-P02','ART-LAB-1',1,'movimiento lab','00000000-0000-4000-8000-0000000000c1',gen_random_uuid());
insert into inventa.incidents(campaign_id,location_code,description,reported_by) values
 ('00000000-0000-4000-8000-00000000ca01','K00-P01','incidencia lab','00000000-0000-4000-8000-0000000000c1');
select lab.ok((lab.rows('00000000-0000-4000-8000-00000000ca01')->>'assignments')::int=3 and (lab.rows('00000000-0000-4000-8000-00000000ca01')->>'counts')::int=2,'datos de partida: 3 asignaciones del tramo y 2 recuentos (uno corrige al otro)');

-- ── Permisos ──
select lab.ok(not has_function_privilege('anon','inventa.delete_campaign(uuid,text)','EXECUTE'),'anon no tiene EXECUTE');
select lab.ok(not has_function_privilege('public','inventa.delete_campaign(uuid,text)','EXECUTE'),'PUBLIC no tiene EXECUTE');
select lab.ok(has_function_privilege('authenticated','inventa.delete_campaign(uuid,text)','EXECUTE'),'authenticated sí tiene EXECUTE');
select lab.ok((select prosecdef and 'search_path=""'=any(proconfig) from pg_proc where oid='inventa.delete_campaign(uuid,text)'::regprocedure),'SECURITY DEFINER con search_path fijo');
set role anon;
select lab.fails($$select inventa.delete_campaign('00000000-0000-4000-8000-00000000ca01','Campaña laboratorio')$$,'permission denied','anon: rechazado');
reset role;
select lab.as_user('00000000-0000-4000-8000-0000000000c1'); set role authenticated;
select lab.fails($$select inventa.delete_campaign('00000000-0000-4000-8000-00000000ca01','Campaña laboratorio')$$,'Solo Administración','Operario: rechazado');
select lab.fails($$delete from inventa.campaigns where id='00000000-0000-4000-8000-00000000ca01'$$,'permission denied','Operario: tampoco puede borrar la tabla directamente');
reset role;
select lab.as_user('00000000-0000-4000-8000-0000000000b1'); set role authenticated;
select lab.fails($$select inventa.delete_campaign('00000000-0000-4000-8000-00000000ca01','Campaña laboratorio')$$,'Solo Administración','Supervisor: rechazado');
reset role;
select lab.as_user(''); set role authenticated;
select lab.fails($$select inventa.delete_campaign('00000000-0000-4000-8000-00000000ca01','Campaña laboratorio')$$,'Solo Administración','authenticated sin usuario: rechazado');
reset role;
update inventa.profiles set role='admin',permission_reason='segundo admin de laboratorio' where user_id='00000000-0000-4000-8000-0000000000c4';
update inventa.profiles set enabled=false,permission_reason='baja de laboratorio' where user_id='00000000-0000-4000-8000-0000000000c4';
select lab.as_user('00000000-0000-4000-8000-0000000000c4'); set role authenticated;
select lab.fails($$select inventa.delete_campaign('00000000-0000-4000-8000-00000000ca01','Campaña laboratorio')$$,'Solo Administración','Administrador deshabilitado: rechazado');
reset role;
select lab.ok(lab.rows('00000000-0000-4000-8000-00000000ca01')->>'campaigns'='1','tras los rechazos no se ha borrado nada');

-- ── Confirmación ──
select lab.as_user('00000000-0000-4000-8000-0000000000a1'); set role authenticated;
select lab.fails($$select inventa.delete_campaign('00000000-0000-4000-8000-00000000ca01','campaña laboratorio')$$,'Confirmación incorrecta','nombre con otra mayúscula: no borra');
select lab.fails($$select inventa.delete_campaign('00000000-0000-4000-8000-00000000ca01','Campaña laboratorio ')$$,'Confirmación incorrecta','nombre con espacio de más: no borra');
select lab.fails($$select inventa.delete_campaign('00000000-0000-4000-8000-00000000ca01',null)$$,'Confirmación incorrecta','sin confirmación: no borra');
select lab.fails($$select inventa.delete_campaign('00000000-0000-4000-8000-0000000000ff','x')$$,'no existe','campaña inexistente');
reset role;
select lab.ok(lab.rows('00000000-0000-4000-8000-00000000ca01')=jsonb_build_object('assignments',3,'segment_locations',3,'segments',1,'counts',2,'movements',1,'stock_snapshot',2,'incidents',1,'campaigns',1),'con confirmación incorrecta todo sigue igual');

-- ── Borrado de la campaña ACTIVA por Administración ──
select lab.as_user('00000000-0000-4000-8000-0000000000a1'); set role authenticated;
create temp table r as select inventa.delete_campaign('00000000-0000-4000-8000-00000000ca01','Campaña laboratorio') as s;
reset role;
select lab.ok((select s->'deleted' from r)=jsonb_build_object('assignments',3,'segment_locations',3,'segments',1,'counts',2,'movements',1,'stock_snapshot',2,'incidents',1,'campaigns',1),'el resumen cuenta exactamente lo borrado');
select lab.ok((select s->>'status' from r)='active','se permite borrar la campaña activa');
select lab.ok(lab.rows('00000000-0000-4000-8000-00000000ca01')=jsonb_build_object('assignments',0,'segment_locations',0,'segments',0,'counts',0,'movements',0,'stock_snapshot',0,'incidents',0,'campaigns',0),'no queda nada de la campaña');
select lab.ok(lab.rows('00000000-0000-4000-8000-00000000ca02')->>'campaigns'='1' and lab.rows('00000000-0000-4000-8000-00000000ca02')->>'stock_snapshot'='1','la otra campaña no se toca');
select lab.ok((select count(*) from inventa.products)=2 and (select count(*) from inventa.locations)>80 and (select count(*) from inventa.profiles)=7,'catálogo, ubicaciones y perfiles intactos');
select lab.ok((select count(*) from inventa.segment_actions)>=1,'segment_actions (registro sin FK a campañas) se conserva');
select lab.ok((select count(*) from inventa.audit_events where operation='DELETE_CAMPAIGN' and record_id='00000000-0000-4000-8000-00000000ca01' and actor_id='00000000-0000-4000-8000-0000000000a1')=1,'una fila resumen en audit_events con quién borró');
select lab.ok((select before_row->>'name'='Campaña laboratorio' and after_row->'deleted'->>'counts'='2' and after_row::text !~ 'ART-LAB|recontado' from inventa.audit_events where operation='DELETE_CAMPAIGN'),'el resumen no guarda las filas borradas');
select lab.ok((select count(*) from inventa.audit_events where operation='DELETE')=0,'no hay filas de auditoría por cada fila borrada');

-- ── Después del borrado se puede abrir otra campaña ──
insert into inventa.campaigns(id,name,kind,status,created_by) values ('00000000-0000-4000-8000-00000000ca03','Nueva lab','micro','draft','00000000-0000-4000-8000-0000000000a1');
update inventa.campaigns set status='active' where id='00000000-0000-4000-8000-00000000ca03';
select lab.ok((select status from inventa.campaigns where id='00000000-0000-4000-8000-00000000ca03')='active','se puede activar una campaña nueva');
-- ── Campaña cerrada también se puede borrar ──
select lab.as_user('00000000-0000-4000-8000-0000000000a1'); set role authenticated;
select lab.ok((inventa.delete_campaign('00000000-0000-4000-8000-00000000ca02','Campaña cerrada')->'deleted'->>'stock_snapshot')='1','borra también una campaña cerrada');
reset role;
\echo BORRAR CAMPAÑA LAB: OK
