-- Reversión de 20261130171303_inventa_borrar_campana (INVENTA 0.33.0): retira la función.
-- No devuelve campañas ya eliminadas (el borrado no guarda las filas, decisión CP000-045).
drop function if exists inventa.delete_campaign(uuid, text);
