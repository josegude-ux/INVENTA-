-- INVENTA 0.32.2 · Recuento ciego (línea 100). Encargo CP000-015, R1–R4. Alcance aprobado el 21/11/2026.
-- PIEZA COMPARTIDA (Supabase unificado, esquema inventa): NO APLICAR sin decisión de 000 y «AUTORIZO».
-- Probada solo en PostgreSQL desechable (tests/recuento-ciego-lab). Reversión: reversion_recuento_ciego.sql.
--
-- Qué cambia:
--  · inventa.location_articles(campaña, ubicación): artículos y lotes que BC espera en la ubicación,
--    sin cantidades, solo para quien la tiene asignada (o Supervisión).
--  · inventa.submit_count(...): única vía para registrar recuentos. Compara en el servidor con el stock BC
--    y responde solo «saved», «recount» o «difference». Nunca devuelve la cantidad teórica ni si sobra o falta.
--  · Máximo 2 comprobaciones por campaña, ubicación, artículo, lote y ciclo: la segunda siempre se guarda
--    (si no coincide, como diferencia confirmada con incidencia «difference» para Supervisión).
--  · inventa.count_checks: cada comprobación queda registrada y auditada (sin cantidad teórica).
--  · Se retira el INSERT directo en inventa.counts a las cuentas autenticadas.

-- 1. Resultado de la comprobación en cada recuento guardado (los anteriores quedan con null).
alter table inventa.counts
 add column check_result text check (check_result in ('match','difference_confirmed')),
 add column expected boolean,
 add column attempt smallint check (attempt between 1 and 2);

-- 2. Registro de comprobaciones (idempotente por identificador de orden).
create table inventa.count_checks (
 id uuid primary key default gen_random_uuid(),
 client_mutation_id uuid not null unique,
 campaign_id uuid not null references inventa.campaigns(id),
 location_code text not null references inventa.locations(code),
 product_code text not null references inventa.products(code),
 lot text not null default '',
 cycle smallint not null,
 attempt smallint not null check (attempt between 1 and 2),
 matched boolean not null,
 expected boolean not null,
 quantity numeric(16,3) not null check (quantity>=0),
 actor_id uuid not null references inventa.profiles(user_id),
 count_id uuid references inventa.counts(id),
 incident_id uuid references inventa.incidents(id),
 result jsonb not null,
 created_at timestamptz not null default now()
);
create index count_checks_key on inventa.count_checks(campaign_id,location_code,product_code,lot,cycle);
alter table inventa.count_checks enable row level security;
create policy count_checks_manager_read on inventa.count_checks for select to authenticated
 using ((select inventa_internal.is_manager()));
grant select on inventa.count_checks to authenticated;
create trigger audit_count_checks after insert on inventa.count_checks
 for each row execute function inventa_internal.record_audit();

-- 3. Nadie registra recuentos por la puerta de atrás: solo submit_count (SECURITY DEFINER).
revoke insert on inventa.counts from authenticated;
drop policy if exists counts_insert on inventa.counts;

-- 4. Ciclo de quien cuenta (misma regla que counts_set_cycle).
create or replace function inventa_internal.actor_cycle(p_campaign uuid,p_location text,p_actor uuid)
returns smallint language sql stable security definer set search_path='' as $$
 select coalesce((select sg.cycle from inventa.assignments a join inventa.segments sg on sg.id=a.segment_id
   where a.campaign_id=p_campaign and a.location_code=p_location and a.operator_id=p_actor and a.active limit 1),1::smallint);
$$;
revoke all on function inventa_internal.actor_cycle(uuid,text,uuid) from public,anon,authenticated;

-- 5. Permiso: campaña activa y (Supervisión o asignación activa de esa ubicación).
create or replace function inventa_internal.require_count_access(p_campaign uuid,p_location text) returns void
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not inventa_internal.is_enabled() then raise exception 'Cuenta no habilitada'; end if;
 if not exists(select 1 from inventa.campaigns where id=p_campaign and status='active') then
  raise exception 'La campaña no está activa'; end if;
 if not inventa_internal.is_manager() and not exists(select 1 from inventa.assignments a
   where a.campaign_id=p_campaign and a.location_code=p_location and a.operator_id=auth.uid() and a.active) then
  raise exception 'No tienes asignada esa ubicación'; end if;
end; $$;
revoke all on function inventa_internal.require_count_access(uuid,text) from public,anon,authenticated;

-- 6. Lista de la ubicación (R1/R2): artículos y lotes esperados, sin cantidades.
create or replace function inventa.location_articles(p_campaign uuid,p_location text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v_cycle smallint;
begin
 perform inventa_internal.require_count_access(p_campaign,p_location);
 v_cycle=inventa_internal.actor_cycle(p_campaign,p_location,auth.uid());
 return jsonb_build_object('cycle',v_cycle,'articles',coalesce((
  select jsonb_agg(jsonb_build_object('product_code',s.product_code,'description',p.description,'unit',p.unit,'lot',s.lot,
    'counted',exists(select 1 from inventa.counts c where c.campaign_id=s.campaign_id and c.location_code=s.location_code
      and c.product_code=s.product_code and c.lot=s.lot and c.cycle=v_cycle))
    order by s.product_code,s.lot)
  from inventa.stock_snapshot s join inventa.products p on p.code=s.product_code
  where s.campaign_id=p_campaign and s.location_code=p_location),'[]'::jsonb));
end; $$;

-- 7. Registrar con comprobación ciega (R3/R4).
create or replace function inventa.submit_count(p_mutation_id uuid,p_campaign uuid,p_location text,p_product text,
 p_lot text,p_quantity numeric,p_entries jsonb default '[]'::jsonb,p_previous uuid default null,p_reason text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_prior inventa.count_checks; v_cycle smallint; v_attempt smallint; v_expected boolean; v_stock numeric;
 v_matched boolean; v_count uuid; v_incident uuid; v_result jsonb; v_lot text=coalesce(p_lot,''); v_prev inventa.counts;
begin
 if p_mutation_id is null then raise exception 'Falta el identificador de orden'; end if;
 -- Reintento de la misma orden: misma respuesta, sin repetir nada.
 select * into v_prior from inventa.count_checks where client_mutation_id=p_mutation_id;
 if found then
  if v_prior.actor_id<>auth.uid() or v_prior.campaign_id<>p_campaign or v_prior.location_code<>p_location
     or v_prior.product_code<>p_product or v_prior.lot<>v_lot or v_prior.quantity<>p_quantity then
   raise exception 'El identificador de orden ya se usó con otros datos'; end if;
  return v_prior.result;
 end if;
 perform inventa_internal.require_count_access(p_campaign,p_location);
 if p_quantity is null or p_quantity<0 or p_quantity<>round(p_quantity,3) then raise exception 'Cantidad no válida'; end if;
 if not exists(select 1 from inventa.products where code=p_product) then raise exception 'El artículo no existe en el catálogo'; end if;
 if p_previous is not null then
  select * into v_prev from inventa.counts where id=p_previous;
  if not found or (v_prev.actor_id<>auth.uid() and not inventa_internal.is_manager()) then
   raise exception 'Solo puedes corregir un recuento propio'; end if;
 end if;
 -- Una sola comprobación a la vez por clave (pareja en dos móviles, reintentos simultáneos).
 perform pg_advisory_xact_lock(hashtextextended(p_campaign::text||'|'||p_location||'|'||p_product||'|'||v_lot,0));
 select * into v_prior from inventa.count_checks where client_mutation_id=p_mutation_id;
 if found then return v_prior.result; end if;

 v_cycle=inventa_internal.actor_cycle(p_campaign,p_location,auth.uid());
 select quantity into v_stock from inventa.stock_snapshot
  where campaign_id=p_campaign and location_code=p_location and product_code=p_product and lot=v_lot;
 v_expected=found; v_stock=coalesce(v_stock,0);
 select count(*)+1 into v_attempt from inventa.count_checks
  where campaign_id=p_campaign and location_code=p_location and product_code=p_product and lot=v_lot and cycle=v_cycle;
 v_attempt=least(v_attempt,2);
 v_matched=(p_quantity=v_stock);

 if v_matched or v_attempt>=2 then
  insert into inventa.counts(campaign_id,location_code,product_code,lot,quantity,actor_id,previous_id,correction_reason,
    client_mutation_id,entries,check_result,expected,attempt)
  values(p_campaign,p_location,p_product,v_lot,p_quantity,auth.uid(),p_previous,p_reason,p_mutation_id,
    coalesce(p_entries,'[]'::jsonb),case when v_matched then 'match' else 'difference_confirmed' end,v_expected,v_attempt)
  returning id into v_count;
  if not v_matched then
   insert into inventa.incidents(campaign_id,location_code,product_code,category,description,reported_by)
   values(p_campaign,p_location,p_product,'difference',
    format('Diferencia confirmada tras volver a contar · %s · ciclo %s%s%s',p_location,v_cycle,
     case when v_lot<>'' then ' · lote '||v_lot else '' end,case when v_expected then '' else ' · artículo no esperado' end),
    auth.uid())
   returning id into v_incident;
  end if;
  v_result=jsonb_build_object('status',case when v_matched then 'saved' else 'difference' end,'count_id',v_count,
   'attempt',v_attempt,'cycle',v_cycle,'expected',v_expected);
 else
  v_result=jsonb_build_object('status','recount','attempt',v_attempt,'cycle',v_cycle,'expected',v_expected);
 end if;
 insert into inventa.count_checks(client_mutation_id,campaign_id,location_code,product_code,lot,cycle,attempt,matched,
   expected,quantity,actor_id,count_id,incident_id,result)
 values(p_mutation_id,p_campaign,p_location,p_product,v_lot,v_cycle,v_attempt,v_matched,v_expected,p_quantity,auth.uid(),
   v_count,v_incident,v_result);
 return v_result;
end; $$;

revoke all on function inventa.location_articles(uuid,text) from public,anon;
revoke all on function inventa.submit_count(uuid,uuid,text,text,text,numeric,jsonb,uuid,text) from public,anon;
grant execute on function inventa.location_articles(uuid,text) to authenticated;
grant execute on function inventa.submit_count(uuid,uuid,text,text,text,numeric,jsonb,uuid,text) to authenticated;
