-- INVENTA 0.33.0 · Eliminar una campaña de inventario con todo lo que depende de ella.
-- Decisión 000: CP000-045 (aprobada tal como se propuso; se permite borrar la campaña activa;
-- no se guardan las filas borradas, solo una fila resumen en inventa.audit_events).
-- Seguridad: SECURITY DEFINER con search_path fijo; solo Administración (inventa_internal.is_admin());
-- EXECUTE revocado a PUBLIC y anon, concedido solo a authenticated.
-- Si p_confirm no es exactamente el nombre de la campaña, no se borra nada.
-- No toca bc_import_*, products, locations, barcodes, fixed_positions ni segment_actions (registro sin FK a campañas).
create or replace function inventa.delete_campaign(p_campaign uuid, p_confirm text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
 c inventa.campaigns;
 n_assignments int; n_segment_locations int; n_segments int; n_counts int; n_movements int; n_snapshot int; n_incidents int;
 summary jsonb;
begin
 if auth.uid() is null or not inventa_internal.is_admin() then
  raise exception 'Solo Administración puede eliminar campañas' using errcode = '42501';
 end if;
 select * into c from inventa.campaigns where id = p_campaign for update;
 if not found then
  raise exception 'La campaña no existe' using errcode = 'P0002';
 end if;
 if p_confirm is null or p_confirm <> c.name then
  raise exception 'Confirmación incorrecta: escribe exactamente el nombre de la campaña' using errcode = '22023';
 end if;

 -- Orden fijado por 000: assignments y segment_locations, segments, counts, movements, stock_snapshot, incidents, campaigns.
 delete from inventa.assignments where campaign_id = p_campaign;
 get diagnostics n_assignments = row_count;
 delete from inventa.segment_locations
  where campaign_id = p_campaign
     or segment_id in (select s.id from inventa.segments s where s.campaign_id = p_campaign);
 get diagnostics n_segment_locations = row_count;
 delete from inventa.segments where campaign_id = p_campaign;
 get diagnostics n_segments = row_count;
 delete from inventa.counts where campaign_id = p_campaign;
 get diagnostics n_counts = row_count;
 delete from inventa.movements where campaign_id = p_campaign;
 get diagnostics n_movements = row_count;
 delete from inventa.stock_snapshot where campaign_id = p_campaign;
 get diagnostics n_snapshot = row_count;
 delete from inventa.incidents where campaign_id = p_campaign;
 get diagnostics n_incidents = row_count;
 delete from inventa.campaigns where id = p_campaign;

 summary = jsonb_build_object(
  'campaign_id', c.id, 'name', c.name, 'status', c.status, 'kind', c.kind,
  'deleted', jsonb_build_object(
   'assignments', n_assignments, 'segment_locations', n_segment_locations, 'segments', n_segments,
   'counts', n_counts, 'movements', n_movements, 'stock_snapshot', n_snapshot, 'incidents', n_incidents, 'campaigns', 1));
 insert into inventa.audit_events(actor_id, relation_name, record_id, operation, before_row, after_row)
 values (auth.uid(), 'inventa.campaigns', c.id::text, 'DELETE_CAMPAIGN',
         jsonb_build_object('name', c.name, 'status', c.status, 'kind', c.kind, 'created_at', c.created_at), summary);
 return summary;
end;
$$;

revoke execute on function inventa.delete_campaign(uuid, text) from public, anon;
grant execute on function inventa.delete_campaign(uuid, text) to authenticated;
comment on function inventa.delete_campaign(uuid, text) is
 'INVENTA 0.33.0 · CP000-045 · Solo Administración. Borra la campaña y sus asignaciones, tramos, recuentos, movimientos, teórico e incidencias. Deja una fila resumen en audit_events.';
