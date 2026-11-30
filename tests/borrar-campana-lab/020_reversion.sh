#!/usr/bin/env bash
set -euo pipefail
[ "${PGDATABASE:-}" = "inventa_tramos_test" ] || exit 1
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
psql -X -q -v ON_ERROR_STOP=1 -f "$ROOT/supabase/visura-unificado-pendiente/reversion_borrar_campana.sql" >/dev/null && echo "OK: reversión aplicada"
[ "$(psql -X -qAt -c "select count(*) from pg_proc where proname='delete_campaign'")" = "0" ] && echo "OK: función retirada"
[ "$(psql -X -qAt -c "select has_table_privilege('authenticated','inventa.campaigns','DELETE')")" = "f" ] && echo "OK: sigue sin permiso de borrado directo"
echo "REVERSIÓN BORRAR CAMPAÑA: COMPLETA"
