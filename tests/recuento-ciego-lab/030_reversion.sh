#!/usr/bin/env bash
# Reversión: bloqueada con comprobaciones; en una base sin ellas, vuelve el INSERT directo (como 0.32.3).
set -euo pipefail
[ "${PGDATABASE:-}" = "inventa_tramos_test" ] || exit 1
ROOT=$(cd "$(dirname "$0")/../.." && pwd); REV="$ROOT/supabase/visura-unificado-pendiente/reversion_recuento_ciego.sql"
if psql -X -q -v ON_ERROR_STOP=1 -f "$REV" >/tmp/rev.log 2>&1; then echo "FALLO: la reversión debía bloquearse"; exit 1; fi
grep -q 'Reversión bloqueada' /tmp/rev.log && echo "OK: reversión bloqueada si hay comprobaciones"
[ "$(psql -X -qAt -c "select count(*) from information_schema.routines where routine_name='submit_count'")" = "1" ] && echo "OK: bloqueada sin cambiar nada"
psql -X -q -c "delete from inventa.audit_events where relation_name='count_checks'; update inventa.count_checks set count_id=null,incident_id=null; delete from inventa.count_checks;" >/dev/null
psql -X -q -v ON_ERROR_STOP=1 -f "$REV" >/dev/null && echo "OK: reversión aplicada sin comprobaciones"
[ "$(psql -X -qAt -c "select count(*) from pg_policies where tablename='counts' and policyname='counts_insert'")" = "1" ] && echo "OK: vuelve la política counts_insert"
[ "$(psql -X -qAt -c "select has_table_privilege('authenticated','inventa.counts','INSERT')")" = "t" ] && echo "OK: vuelve el INSERT directo de 0.32.3"
[ "$(psql -X -qAt -c "select count(*) from information_schema.columns where table_schema='inventa' and table_name='counts' and column_name in ('check_result','expected','attempt')")" = "0" ] && echo "OK: columnas nuevas retiradas"
echo "REVERSIÓN RECUENTO CIEGO: COMPLETA"
