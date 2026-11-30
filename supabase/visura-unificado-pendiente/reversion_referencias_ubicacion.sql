-- PROPUESTA PARA 000 · NO APLICAR SIN DECISIÓN DE 000 Y «AUTORIZO».
-- Reversión de 20261130102022_inventa_referencias_ubicacion.sql (aplicada en el unificado el 30/11/2026) (INVENTA 0.32.5). Solo borra funciones de lectura.
begin;
drop function if exists inventa.location_articles(uuid,text);
drop function if exists inventa_internal.require_count_access(uuid,text);
drop function if exists inventa_internal.actor_cycle(uuid,text,uuid);
commit;
