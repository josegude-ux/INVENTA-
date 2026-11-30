#!/usr/bin/env bash
# INVENTA 0.32.5 REFERENCIAS DE UBICACIÓN · LAB ONLY · PostgreSQL desechable (nunca Supabase).
# Uso: PGDATABASE=inventa_tramos_test bash tests/referencias-lab/run.sh   (base recién creada y vacía)
set -euo pipefail
[ "${PGDATABASE:-}" = "inventa_tramos_test" ] || { echo "LAB ONLY: PGDATABASE debe ser inventa_tramos_test"; exit 1; }
ROOT=$(cd "$(dirname "$0")/../.." && pwd); LAB="$ROOT/tests/referencias-lab"
run(){ echo "▶ $1"; psql -X -q -v ON_ERROR_STOP=1 -f "$1"; }
mig(){ echo "▶ $1"; psql -X -q -1 -v ON_ERROR_STOP=1 -f "$1"; }
run "$ROOT/tests/tramos-lab/000_supabase_stub.sql"
for m in 20261118004914_visura_acceso_comun 20261118005010_inventa_estructura_unificada \
         20261118005120_inventa_bc_posiciones_f2k 20261118005136_inventa_compat_moventa_app_access \
         20261118083051_inventa_retirada_f2 20261118221403_inventa_tramos; do
 mig "$ROOT/supabase/visura-unificado/$m.sql"
done
mig "$ROOT/supabase/visura-unificado/20261130102022_inventa_referencias_ubicacion.sql"
mig "$ROOT/supabase/visura-unificado-pendiente/20261130140000_inventa_referencias_bc_actual.sql"
run "$ROOT/tests/tramos-lab/010_fixtures.sql"
run "$LAB/010_referencias_tests.sql" 2>&1 | grep -E 'OK:|FALLO|ERROR|REFERENCIAS|▶'
run "$LAB/015_bc_actual_tests.sql" 2>&1 | grep -E 'OK:|FALLO|ERROR|REFERENCIAS|▶'
bash "$LAB/020_reversion.sh"
echo "REFERENCIAS LAB COMPLETO"
