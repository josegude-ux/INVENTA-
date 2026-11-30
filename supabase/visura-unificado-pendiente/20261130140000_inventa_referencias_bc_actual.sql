-- INVENTA 0.32.6 · Las referencias de la ubicación salen también de la importación BC vigente. Línea 100.
-- Motivo (30/11/2026): en el unificado el BC se carga en inventa.bc_import_lines (importación vigente en
-- inventa.bc_import_current) y inventa.stock_snapshot está vacío, así que la lista de la 0.32.5 salía vacía.
-- Regla: si la campaña tiene teórico propio en stock_snapshot, se usa ese; si no, la importación BC vigente.
-- Solo LECTURA: sustituye la función inventa.location_articles. NUNCA devuelve cantidades.
-- PIEZA COMPARTIDA: NO APLICAR sin decisión de 000 y «AUTORIZO». Reversión: reversion_referencias_bc_actual.sql.
create or replace function inventa.location_articles(p_campaign uuid,p_location text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v_cycle smallint; v_source text;
begin
 perform inventa_internal.require_count_access(p_campaign,p_location);
 v_cycle=inventa_internal.actor_cycle(p_campaign,p_location,auth.uid());
 if exists(select 1 from inventa.stock_snapshot where campaign_id=p_campaign) then v_source='campaign';
 elsif exists(select 1 from inventa.bc_import_current) then v_source='bc_current';
 else v_source='none'; end if;
 return jsonb_build_object('cycle',v_cycle,'source',v_source,'articles',coalesce((
  select jsonb_agg(jsonb_build_object('product_code',r.product_code,'description',r.description,'unit',r.unit,'lot',r.lot,
    'counted',exists(select 1 from inventa.counts c where c.campaign_id=p_campaign and c.location_code=p_location
      and c.product_code=r.product_code and c.lot=r.lot and c.cycle=v_cycle))
    order by r.product_code,r.lot)
  from (
   select s.product_code,coalesce(p.description,'') description,coalesce(p.unit,'') unit,s.lot
   from inventa.stock_snapshot s left join inventa.products p on p.code=s.product_code
   where v_source='campaign' and s.campaign_id=p_campaign and s.location_code=p_location
   union
   select l.product_code,l.description,l.unit,l.lot
   from inventa.bc_import_lines l join inventa.bc_import_current cur on cur.import_id=l.import_id
   where v_source='bc_current' and l.location_code=p_location
  ) r),'[]'::jsonb));
end; $$;
revoke all on function inventa.location_articles(uuid,text) from public,anon;
grant execute on function inventa.location_articles(uuid,text) to authenticated;
