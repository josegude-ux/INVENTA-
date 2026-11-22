-- INVENTA 0.32.2 RECUENTO CIEGO · LAB ONLY · datos ficticios.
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
-- submit con orden nueva; devuelve el estado.
create function lab.sub(loc text,prod text,lot text,q numeric) returns jsonb language sql as $$
 select inventa.submit_count(gen_random_uuid(),'00000000-0000-4000-8000-00000000ca01',loc,prod,lot,q) $$;
create function lab.assign(c uuid,f text,t text,cy smallint,op uuid,pa uuid) returns uuid language plpgsql as $$
declare p jsonb; begin
 p=inventa.preview_segment(c,f,t,cy);
 return (inventa.assign_segment(gen_random_uuid(),c,f,t,cy,op,pa,p->>'fingerprint')->>'segment_id')::uuid;
end $$;
grant execute on all functions in schema lab to authenticated,anon;

-- Datos ficticios: teórico BC de la campaña de laboratorio.
insert into inventa.products(code,description,unit) values ('ART-LAB-2','Artículo ficticio con lote','CJ'),('ART-LAB-3','Artículo ficticio no esperado','UD');
update inventa.campaigns set status='active',starts_at=now() where id='00000000-0000-4000-8000-00000000ca01';
insert into inventa.stock_snapshot(campaign_id,location_code,product_code,lot,quantity) values
 ('00000000-0000-4000-8000-00000000ca01','K00-P01','ART-LAB-1','',10),
 ('00000000-0000-4000-8000-00000000ca01','K00-P01','ART-LAB-2','L1',5),
 ('00000000-0000-4000-8000-00000000ca01','K00-P02','ART-LAB-1','',0);

-- Tramo K00-P01..K00-P03 para Operario Uno + Operario Dos (pareja).
select lab.as_user('00000000-0000-4000-8000-0000000000b1'); set role authenticated;
select lab.ok(lab.assign('00000000-0000-4000-8000-00000000ca01','K00-P01','K00-P03',1::smallint,'00000000-0000-4000-8000-0000000000c1','00000000-0000-4000-8000-0000000000c2') is not null,'tramo en pareja asignado');
reset role;

-- ── 1. Lista de la ubicación (R1/R2) ──
select lab.as_user('00000000-0000-4000-8000-0000000000c3'); set role authenticated;
select lab.fails($q$select inventa.location_articles('00000000-0000-4000-8000-00000000ca01','K00-P01')$q$,'No tienes asignada','sin asignación no se ve la lista');
select lab.fails($q$select lab.sub('K00-P01','ART-LAB-1','',10)$q$,'No tienes asignada','sin asignación no se registra');
reset role;
select lab.as_user('00000000-0000-4000-8000-0000000000c1'); set role authenticated;
do $$ declare r jsonb; begin
 r=inventa.location_articles('00000000-0000-4000-8000-00000000ca01','K00-P01');
 perform lab.ok(jsonb_array_length(r->'articles')=2 and (r->>'cycle')::int=1,'la lista trae los 2 artículos/lotes esperados, ciclo 1');
 perform lab.ok(r::text !~ 'quantity' and r::text !~ '"10"|: 10|: 5\b','la lista no trae cantidades');
 perform lab.ok(r->'articles'->1->>'lot'='L1' and r->'articles'->1->>'unit'='CJ' and r->'articles'->1->>'description'<>'','código, descripción, unidad y lote');
 perform lab.ok(not (r->'articles'->0->>'counted')::boolean,'aún sin contar');
end $$;
select lab.ok((select count(*) from inventa.stock_snapshot)=0,'el Operario sigue sin leer el teórico');
select lab.fails($q$insert into inventa.counts(campaign_id,location_code,product_code,lot,quantity,actor_id,client_mutation_id) values('00000000-0000-4000-8000-00000000ca01','K00-P01','ART-LAB-1','',10,'00000000-0000-4000-8000-0000000000c1',gen_random_uuid())$q$,'permission denied','no se puede insertar un recuento por la puerta de atrás');
select lab.fails($q$select inventa.location_articles('00000000-0000-4000-8000-00000000ca01','K05-P01')$q$,'No tienes asignada','ubicación fuera del tramo rechazada');

-- ── 2. Coincide a la primera ──
do $$ declare r jsonb; m uuid=gen_random_uuid(); r2 jsonb; begin
 r=inventa.submit_count(m,'00000000-0000-4000-8000-00000000ca01','K00-P01','ART-LAB-1','',10,'[{"type":"units","quantity":10}]');
 perform lab.ok(r->>'status'='saved' and (r->>'attempt')::int=1 and (r->>'expected')::boolean,'coincide: se guarda a la primera');
 perform lab.ok((select check_result='match' and partner_id='00000000-0000-4000-8000-0000000000c2' and cycle=1 from inventa.counts where client_mutation_id=m),'guardado como coincidente, con la pareja fijada por el servidor');
 r2=inventa.submit_count(m,'00000000-0000-4000-8000-00000000ca01','K00-P01','ART-LAB-1','',10,'[]');
 perform lab.ok(r2=r and (select count(*) from inventa.counts where client_mutation_id=m)=1,'reintento de la misma orden: misma respuesta, sin duplicar');
 perform lab.fails(format($q$select inventa.submit_count(%L,'00000000-0000-4000-8000-00000000ca01','K00-P01','ART-LAB-1','',11)$q$,m),'ya se usó con otros datos','misma orden con otra cantidad se rechaza');
end $$;

-- ── 3. No coincide → volver a contar → diferencia confirmada (R3/R4) ──
do $$ declare r jsonb; begin
 r=lab.sub('K00-P01','ART-LAB-2','L1',4);
 perform lab.ok(r->>'status'='recount' and (r->>'attempt')::int=1,'no coincide: pide volver a contar');
 perform lab.ok((select array_agg(k order by k) from jsonb_object_keys(r) k)=array['attempt','cycle','expected','status'],'la respuesta solo trae estado, intento, ciclo y si se esperaba');
 perform lab.ok(r::text !~ '5','la respuesta no revela la cantidad teórica');
 perform lab.ok((select count(*) from inventa.counts where product_code='ART-LAB-2')=0,'el primer intento fallido no crea recuento');
end $$;
reset role;
select lab.as_user('00000000-0000-4000-8000-0000000000c2'); set role authenticated;
do $$ declare r jsonb; begin
 r=lab.sub('K00-P01','ART-LAB-2','L1',6);
 perform lab.ok(r->>'status'='difference' and (r->>'attempt')::int=2,'segundo intento (la pareja) que no coincide: diferencia confirmada');
 perform lab.ok((select check_result='difference_confirmed' and quantity=6 from inventa.counts where product_code='ART-LAB-2'),'se guarda la segunda cantidad marcada como diferencia');
 perform lab.ok((select count(*) from inventa.incidents where category='difference' and location_code='K00-P01' and product_code='ART-LAB-2' and description ~ 'lote L1')=1,'incidencia «difference» para Supervisión');
 perform lab.ok((select description from inventa.incidents where product_code='ART-LAB-2') !~ '\m5\M|\m6\M','la incidencia no lleva cantidades');
 r=lab.sub('K00-P01','ART-LAB-2','L1',5);
 perform lab.ok(r->>'status'='saved' and (r->>'attempt')::int=2,'tras 2 comprobaciones ya no hay más pistas: se guarda tal cual');
end $$;
select lab.ok((select count(*) from inventa.count_checks)=0,'el Operario no lee las comprobaciones');
reset role;

-- ── 4. Artículo no esperado, catálogo y correcciones ──
select lab.as_user('00000000-0000-4000-8000-0000000000c1'); set role authenticated;
do $$ declare r jsonb; begin
 r=lab.sub('K00-P02','ART-LAB-3','',0);
 perform lab.ok(r->>'status'='saved' and not (r->>'expected')::boolean,'artículo no esperado con 0: se guarda, marcado como no esperado');
 r=lab.sub('K00-P03','ART-LAB-3','',2);
 perform lab.ok(r->>'status'='recount','artículo no esperado con unidades: volver a contar');
 r=lab.sub('K00-P03','ART-LAB-3','',2);
 perform lab.ok(r->>'status'='difference' and (select count(*) from inventa.incidents where location_code='K00-P03' and description ~ 'no esperado')=1,'confirmado: diferencia con incidencia «artículo no esperado»');
 perform lab.ok((inventa.location_articles('00000000-0000-4000-8000-00000000ca01','K00-P01')->'articles'->0->>'counted')::boolean,'la lista marca como contado lo ya registrado');
end $$;
select lab.fails($q$select lab.sub('K00-P01','NO-EXISTE','',1)$q$,'no existe en el catálogo','artículo fuera del catálogo rechazado');
select lab.fails($q$select lab.sub('K00-P01','ART-LAB-1','',1.2345)$q$,'Cantidad no válida','más de 3 decimales rechazado');
reset role;
select set_config('lab.ajeno',(select id::text from inventa.counts where product_code='ART-LAB-2' and actor_id='00000000-0000-4000-8000-0000000000c2' order by created_at limit 1),false);
set role authenticated;
select lab.fails($q$select inventa.submit_count(gen_random_uuid(),'00000000-0000-4000-8000-00000000ca01','K00-P01','ART-LAB-2','L1',5,'[]',current_setting('lab.ajeno')::uuid,'recontado por error')$q$,'recuento propio','no se corrige el recuento de otra persona');
reset role;
select lab.as_user('00000000-0000-4000-8000-0000000000b1'); set role authenticated;
select lab.ok((select count(*) from inventa.count_checks)>=7 and (select count(*) from inventa.count_checks where not matched)>=4,'Supervisión ve todas las comprobaciones');
reset role;
select lab.ok((select count(*) from inventa.audit_events where relation_name='count_checks')=(select count(*) from inventa.count_checks),'cada comprobación queda en la auditoría');
select lab.ok(not exists(select 1 from inventa.count_checks c where c.result::text ~ '"quantity"'),'ninguna respuesta guardada lleva cantidades');

-- ── 5. Campaña cerrada y cuenta deshabilitada ──
select lab.as_user('00000000-0000-4000-8000-0000000000d1'); set role authenticated;
select lab.fails($q$select lab.sub('K00-P01','ART-LAB-1','',10)$q$,'no habilitada','cuenta deshabilitada rechazada');
reset role;
select lab.as_user(''); set role anon;
select lab.fails($q$select inventa.submit_count(gen_random_uuid(),'00000000-0000-4000-8000-00000000ca01','K00-P01','ART-LAB-1','',10)$q$,'permission denied','sin sesión no hay acceso');
reset role;

-- ── 6. Segundo recuento (ciclo 2): sus comprobaciones van aparte ──
select lab.as_user('00000000-0000-4000-8000-0000000000b1'); set role authenticated;
select lab.ok(lab.assign('00000000-0000-4000-8000-00000000ca01','K00-P01','K00-P01',2::smallint,'00000000-0000-4000-8000-0000000000c3',null) is not null,'segundo recuento ciego asignado a Operario Tres');
reset role;
select lab.as_user('00000000-0000-4000-8000-0000000000c3'); set role authenticated;
do $$ declare r jsonb; begin
 r=inventa.location_articles('00000000-0000-4000-8000-00000000ca01','K00-P01');
 perform lab.ok((r->>'cycle')::int=2 and not (r->'articles'->0->>'counted')::boolean,'en el ciclo 2 la lista empieza sin contar');
 r=lab.sub('K00-P01','ART-LAB-2','L1',4);
 perform lab.ok(r->>'status'='recount' and (r->>'cycle')::int=2 and (r->>'attempt')::int=1,'ciclo 2: primer intento propio (no hereda los del ciclo 1)');
end $$;
reset role;
do $$ begin raise notice 'RECUENTO CIEGO: PRUEBAS SQL COMPLETAS'; end $$;
