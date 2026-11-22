#!/usr/bin/env bash
# INVENTA 0.32.2 RECUENTO CIEGO · LAB ONLY · PostgreSQL desechable (nunca Supabase).
# Uso: PGDATABASE=inventa_tramos_test bash tests/recuento-ciego-lab/run.sh   (base recién creada y vacía)
set -euo pipefail
[ "${PGDATABASE:-}" = "inventa_tramos_test" ] || { echo "LAB ONLY: PGDATABASE debe ser inventa_tramos_test"; exit 1; }
ROOT=$(cd "$(dirname "$0")/../.." && pwd); LAB="$ROOT/tests/recuento-ciego-lab"
run(){ echo "▶ $1"; psql -X -q -v ON_ERROR_STOP=1 -f "$1"; }
mig(){ echo "▶ $1"; psql -X -q -1 -v ON_ERROR_STOP=1 -f "$1"; }
run "$ROOT/tests/tramos-lab/000_supabase_stub.sql"
for m in 20261118004914_visura_acceso_comun 20261118005010_inventa_estructura_unificada \
         20261118005120_inventa_bc_posiciones_f2k 20261118005136_inventa_compat_moventa_app_access \
         20261118083051_inventa_retirada_f2 20261118221403_inventa_tramos; do
 mig "$ROOT/supabase/visura-unificado/$m.sql"
done
mig "$ROOT/supabase/visura-unificado-pendiente/20261121230000_inventa_recuento_ciego.sql"
run "$ROOT/tests/tramos-lab/010_fixtures.sql"
run "$LAB/010_recuento_ciego_tests.sql" 2>&1 | grep -E 'OK:|FALLO|ERROR|RECUENTO CIEGO|▶'
bash "$LAB/020_concurrencia.sh"
bash "$LAB/030_reversion.sh"
echo "RECUENTO CIEGO LAB COMPLETO"
