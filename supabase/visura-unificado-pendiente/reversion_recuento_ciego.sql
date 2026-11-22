-- PROPUESTA PARA 000 · NO APLICAR SIN DECISIÓN DE 000 Y «AUTORIZO».
-- Reversión de 20261121230000_inventa_recuento_ciego.sql (INVENTA 0.32.2): vuelve al registro directo de 0.32.1/0.32.3.
-- Se niega si ya hay comprobaciones (habría que exportarlas antes a Drive y decidir).
begin;
do $$ begin
 if exists(select 1 from inventa.count_checks) then
  raise exception 'Reversión bloqueada: hay comprobaciones de recuento ciego. Exportar y decidir antes.';
 end if;
end $$;
drop function inventa.submit_count(uuid,uuid,text,text,text,numeric,jsonb,uuid,text);
drop function inventa.location_articles(uuid,text);
drop function inventa_internal.require_count_access(uuid,text);
drop function inventa_internal.actor_cycle(uuid,text,uuid);
drop table inventa.count_checks;
alter table inventa.counts drop column attempt, drop column expected, drop column check_result;
grant insert on inventa.counts to authenticated;
create policy counts_insert on inventa.counts for insert to authenticated with check (
 actor_id=(select auth.uid()) and (select inventa_internal.is_enabled())
 and exists(select 1 from inventa.campaigns c where c.id=campaign_id and c.status='active')
 and ( (select inventa_internal.is_manager()) or exists(select 1 from inventa.assignments a
   where a.campaign_id=counts.campaign_id and a.location_code=counts.location_code
   and a.operator_id=(select auth.uid()) and a.active) )
);
commit;
