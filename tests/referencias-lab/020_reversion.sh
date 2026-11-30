#!/usr/bin/env bash
set -euo pipefail
[ "${PGDATABASE:-}" = "inventa_tramos_test" ] || exit 1
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
psql -X -q -v ON_ERROR_STOP=1 -f "$ROOT/supabase/visura-unificado-pendiente/reversion_referencias_bc_actual.sql" >/dev/null && echo "OK: reversión 0.32.6 → 0.32.5 aplicada"
[ "$(psql -X -qAt -c "select pg_get_functiondef('inventa.location_articles(uuid,text)'::regprocedure) ~ 'bc_import_lines'")" = "f" ] && echo "OK: vuelve la función de la 0.32.5"
psql -X -q -v ON_ERROR_STOP=1 -f "$ROOT/supabase/visura-unificado-pendiente/reversion_referencias_ubicacion.sql" >/dev/null && echo "OK: reversión aplicada"
[ "$(psql -X -qAt -c "select count(*) from pg_proc where proname in ('location_articles','require_count_access','actor_cycle')")" = "0" ] && echo "OK: funciones retiradas"
[ "$(psql -X -qAt -c "select has_table_privilege('authenticated','inventa.counts','INSERT')")" = "t" ] && echo "OK: el registro de recuentos sigue intacto"
echo "REVERSIÓN REFERENCIAS: COMPLETA"
