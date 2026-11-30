#!/usr/bin/env bash
# INVENTA 0.36.0 PREPARAR INVENTARIO · LAB ONLY · PostgreSQL desechable (nunca Supabase).
# Asigna seguidos todos los tramos del reparto calculado por prepare-plan.js y comprueba que el servidor
# forma exactamente los mismos tramos (mismas ubicaciones, una a una).
set -euo pipefail
[ "${PGDATABASE:-}" = "inventa_tramos_test" ] || { echo "LAB ONLY: PGDATABASE debe ser inventa_tramos_test"; exit 1; }
ROOT=$(cd "$(dirname "$0")/../.." && pwd); LAB="$ROOT/tests/preparar-lab"
run(){ psql -X -q -v ON_ERROR_STOP=1 -f "$1"; }
mig(){ psql -X -q -1 -v ON_ERROR_STOP=1 -f "$1"; }
run "$ROOT/tests/tramos-lab/000_supabase_stub.sql"
for m in 20261118004914_visura_acceso_comun 20261118005010_inventa_estructura_unificada 20261118005120_inventa_bc_posiciones_f2k \
         20261118005136_inventa_compat_moventa_app_access 20261118083051_inventa_retirada_f2 20261118221403_inventa_tramos \
         20261130102022_inventa_referencias_ubicacion 20261130134651_inventa_referencias_bc_actual 20261130171303_inventa_borrar_campana; do
 mig "$ROOT/supabase/visura-unificado/$m.sql"
done
run "$ROOT/tests/tramos-lab/010_fixtures.sql"
run "$LAB/010_datos.sql"
psql -X -qAt -c "select json_agg(json_build_object('code',code,'enabled',enabled)) from inventa.locations" > /tmp/preparar-locations.json
node "$LAB/gen.cjs" < /tmp/preparar-locations.json > /tmp/preparar-tests.sql
psql -X -q -v ON_ERROR_STOP=1 -f /tmp/preparar-tests.sql 2>&1 | sed 's/^psql:[^ ]* NOTICE:  //' | grep -E 'OK:|FALLO|ERROR'
echo "PREPARAR INVENTARIO LAB: OK"
