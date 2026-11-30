-- INVENTA 0.32.5 · referencias de la ubicación sin existencias · LAB ONLY · datos ficticios.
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
create function lab.arts(loc text) returns jsonb language sql as $$ select inventa.location_articles('00000000-0000-4000-8000-00000000ca01',loc) $$;
create function lab.assign(c uuid,f text,t text,cy smallint,op uuid,pa uuid) returns uuid language plpgsql as $$
declare p jsonb; begin
 p=inventa.preview_segment(c,f,t,cy);
 return (inventa.assign_segment(gen_random_uuid(),c,f,t,cy,op,pa,p->>'fingerprint')->>'segment_id')::uuid;
end $$;
grant execute on all functions in schema lab to authenticated,anon;

insert into inventa.products(code,description,unit) values ('ART-LAB-2','Artículo ficticio con lote','CJ');
update inventa.campaigns set status='active',starts_at=now() where id='00000000-0000-4000-8000-00000000ca01';
insert into inventa.stock_snapshot(campaign_id,location_code,product_code,lot,quantity) values
 ('00000000-0000-4000-8000-00000000ca01','K00-P01','ART-LAB-1','',1234),
 ('00000000-0000-4000-8000-00000000ca01','K00-P01','ART-LAB-2','L1',5678),
 ('00000000-0000-4000-8000-00000000ca02','K00-P01','ART-LAB-2','L9',9);
select lab.as_user('00000000-0000-4000-8000-0000000000b1'); set role authenticated;
select lab.ok(lab.assign('00000000-0000-4000-8000-00000000ca01','K00-P01','K00-P02',1::smallint,'00000000-0000-4000-8000-0000000000c1',null) is not null,'tramo K00-P01..K00-P02 para Operario Uno');
reset role;

-- ── Lista de referencias ──
select lab.as_user('00000000-0000-4000-8000-0000000000c1'); set role authenticated;
do $$ declare r jsonb; begin
 r=lab.arts('K00-P01');
 perform lab.ok(jsonb_array_length(r->'articles')=2 and (r->>'cycle')::int=1,'2 referencias de la campaña activa, ciclo 1 (no mezcla otras campañas)');
 perform lab.ok(r::text !~ 'quantity' and r::text !~ '1234|5678','sin existencias de BC');
 perform lab.ok(r->'articles'->0->>'product_code'='ART-LAB-1' and r->'articles'->1->>'lot'='L1' and r->'articles'->1->>'unit'='CJ' and r->'articles'->1->>'description'='Artículo ficticio con lote','código, descripción, unidad y lote');
 perform lab.ok(not (r->'articles'->0->>'counted')::boolean,'aún sin contar');
 r=lab.arts('K00-P02');
 perform lab.ok(jsonb_array_length(r->'articles')=0,'ubicación sin referencias: lista vacía');
end $$;
select lab.ok((select count(*) from inventa.stock_snapshot)=0,'el Operario sigue sin poder leer la tabla de BC');
-- El registro actual NO cambia: INSERT directo como hasta ahora.
insert into inventa.counts(campaign_id,location_code,product_code,lot,quantity,actor_id,client_mutation_id)
 values('00000000-0000-4000-8000-00000000ca01','K00-P01','ART-LAB-2','L1',3,'00000000-0000-4000-8000-0000000000c1',gen_random_uuid());
select lab.ok((lab.arts('K00-P01')->'articles'->1->>'counted')::boolean,'registro como hasta ahora; la lista lo marca contado');
select lab.fails($q$select lab.arts('K05-P01')$q$,'No tienes asignada','ubicación no asignada rechazada');
reset role;
select lab.as_user('00000000-0000-4000-8000-0000000000c3'); set role authenticated;
select lab.fails($q$select lab.arts('K00-P01')$q$,'No tienes asignada','otro operario sin asignación rechazado');
reset role;
select lab.as_user('00000000-0000-4000-8000-0000000000b1'); set role authenticated;
select lab.ok(jsonb_array_length(lab.arts('K05-P01')->'articles')=0,'Supervisión puede consultar cualquier ubicación');
reset role;
select lab.as_user('00000000-0000-4000-8000-0000000000d1'); set role authenticated;
select lab.fails($q$select lab.arts('K00-P01')$q$,'no habilitada','cuenta deshabilitada rechazada');
reset role;
select lab.as_user(''); set role anon;
select lab.fails($q$select inventa.location_articles('00000000-0000-4000-8000-00000000ca01','K00-P01')$q$,'permission denied','sin sesión no hay acceso');
reset role;

-- ── Segundo recuento: «contado» se mira en su propio ciclo ──
select lab.as_user('00000000-0000-4000-8000-0000000000b1'); set role authenticated;
select lab.ok(lab.assign('00000000-0000-4000-8000-00000000ca01','K00-P01','K00-P01',2::smallint,'00000000-0000-4000-8000-0000000000c2',null) is not null,'segundo recuento asignado a Operario Dos');
reset role;
select lab.as_user('00000000-0000-4000-8000-0000000000c2'); set role authenticated;
do $$ declare r jsonb; begin
 r=lab.arts('K00-P01');
 perform lab.ok((r->>'cycle')::int=2 and not (r->'articles'->1->>'counted')::boolean,'ciclo 2: la referencia contada en el ciclo 1 aparece sin contar');
end $$;
reset role;
update inventa.campaigns set status='closed',closed_at=now() where id='00000000-0000-4000-8000-00000000ca01';
select lab.as_user('00000000-0000-4000-8000-0000000000c2'); set role authenticated;
select lab.fails($q$select lab.arts('K00-P01')$q$,'no está activa','campaña cerrada rechazada');
reset role;
do $$ begin raise notice 'REFERENCIAS: PRUEBAS SQL COMPLETAS'; end $$;
