-- INVENTA 0.32.5 · Referencias de la ubicación (recuento ciego = sin existencias de BC). Línea 100.
-- PIEZA COMPARTIDA (Supabase unificado, esquema inventa): NO APLICAR sin decisión de 000 y «AUTORIZO».
-- Solo añade funciones de LECTURA. No cambia tablas, permisos ni el registro de recuentos actual.
-- Probada en PostgreSQL desechable (tests/referencias-lab). Reversión: reversion_referencias_ubicacion.sql.

-- Ciclo de quien cuenta (misma regla que counts_set_cycle de inventa_tramos).
create or replace function inventa_internal.actor_cycle(p_campaign uuid,p_location text,p_actor uuid)
returns smallint language sql stable security definer set search_path='' as $$
 select coalesce((select sg.cycle from inventa.assignments a join inventa.segments sg on sg.id=a.segment_id
   where a.campaign_id=p_campaign and a.location_code=p_location and a.operator_id=p_actor and a.active limit 1),1::smallint);
$$;
revoke all on function inventa_internal.actor_cycle(uuid,text,uuid) from public,anon,authenticated;

-- Permiso: cuenta habilitada, campaña activa y (Supervisión o asignación activa de esa ubicación).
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

-- Referencias que BC tiene en la ubicación: código, descripción, unidad y lote. NUNCA cantidades.
-- «counted» indica si ya hay recuento de esa referencia en el ciclo de quien consulta.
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
revoke all on function inventa.location_articles(uuid,text) from public,anon;
grant execute on function inventa.location_articles(uuid,text) to authenticated;
