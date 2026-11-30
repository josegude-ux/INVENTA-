-- PROPUESTA PARA 000 · NO APLICAR SIN DECISIÓN DE 000 Y «AUTORIZO».
-- Reversión de 20261130134651_inventa_referencias_bc_actual.sql (aplicada el 30/11/2026): vuelve a la función de la 0.32.5 (solo stock_snapshot).
begin;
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
commit;
