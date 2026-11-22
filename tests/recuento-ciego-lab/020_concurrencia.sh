#!/usr/bin/env bash
# Dos móviles de la pareja envían a la vez el primer intento fallido de la misma clave:
# solo uno puede ser el intento 1; el otro debe ser el 2 (diferencia confirmada), nunca dos «recount».
set -euo pipefail
[ "${PGDATABASE:-}" = "inventa_tramos_test" ] || exit 1
q(){ psql -X -qAt -v ON_ERROR_STOP=1 -c "select set_config('request.jwt.claim.sub','$1',false)" -c "set role authenticated" -c "select pg_sleep(0.2), inventa.submit_count(gen_random_uuid(),'00000000-0000-4000-8000-00000000ca01','K00-P02','ART-LAB-1','',3)->>'status'" | tail -1; }
q 00000000-0000-4000-8000-0000000000c1 > /tmp/rc1.txt & q 00000000-0000-4000-8000-0000000000c2 > /tmp/rc2.txt & wait
r=$(cat /tmp/rc1.txt /tmp/rc2.txt | cut -d'|' -f2 | sort | tr '\n' ' ')
[ "$r" = "difference recount " ] && echo "OK: envíos simultáneos de la pareja: uno pide recontar y el otro confirma ($r)" || { echo "FALLO: concurrencia → $r"; exit 1; }
# Campaña cerrada: ya no se registra nada.
psql -X -q -c "update inventa.campaigns set status='closed',closed_at=now() where id='00000000-0000-4000-8000-00000000ca01'"
if psql -X -qAt -c "select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000c1',false)" -c "set role authenticated" -c "select inventa.submit_count(gen_random_uuid(),'00000000-0000-4000-8000-00000000ca01','K00-P01','ART-LAB-1','',10)" >/tmp/rc3.txt 2>&1; then echo "FALLO: campaña cerrada admitió un recuento"; exit 1; fi
grep -q 'no está activa' /tmp/rc3.txt && echo "OK: campaña cerrada rechazada"
