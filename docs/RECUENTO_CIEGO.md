# Recuento ciego · INVENTA 0.32.2

Línea 100 · rama `lab/100-recuento-ciego-20261121` · PROGRAMADO (sin push). Encargo CP000-015, R1–R4; alcance aprobado el 21/11/2026.

## Qué ve el operario
1. Al elegir una ubicación asignada, **Artículos esperados**: código, descripción, unidad y lote que BC espera allí, **nunca cantidades** (`inventa.location_articles`, por GET). Lo ya contado en su ciclo se marca «✓ contado».
2. Pulsa el artículo, cuenta y guarda. Si encuentra uno que no está en la lista, lo escribe; la búsqueda del catálogo sugiere códigos.
3. El servidor compara con BC (`inventa.submit_count`) y responde solo:
   - **saved** → «Envíos confirmados por el servidor.»
   - **recount** → «No coincide…: vuelve a contar» y el apunte pasa a la tarjeta **Revisar**.
   - **difference** → se guarda como **diferencia confirmada** y se crea una incidencia `difference` para Supervisión (Gestión → Incidencias).
4. Nunca se dice la cantidad teórica ni si sobra o falta. Máximo **2 comprobaciones** por campaña, ubicación, artículo, lote y ciclo: la segunda siempre se guarda.
5. Sin conexión, el apunte espera en la cola del móvil y se compara al sincronizar.

## Servidor (pieza compartida: decide 000, con «AUTORIZO»)
- Migración: `supabase/visura-unificado-pendiente/20261121230000_inventa_recuento_ciego.sql`. Reversión: `reversion_recuento_ciego.sql` (se bloquea si ya hay comprobaciones).
- Retira el INSERT directo en `inventa.counts` a las cuentas autenticadas: **la app 0.32.3 publicada dejaría de poder registrar recuentos** en cuanto se aplique. Hay que aplicar la migración y publicar la 0.32.2 en la misma ventana.
- Nuevos: `inventa.count_checks` (auditada; solo la lee Supervisión) y las columnas `check_result`, `expected` y `attempt` en `inventa.counts`.

## Pruebas
- `tests/recuento-ciego-lab/run.sh` (PostgreSQL desechable): lista sin cantidades, permisos, puerta de atrás cerrada, coincide, idempotencia, no coincide → recontar → diferencia con incidencia, artículo no esperado, catálogo, correcciones ajenas, ciclo 2 independiente, campaña cerrada, envíos simultáneos de la pareja y reversión.
- `tests/recuento-ciego.test.cjs`: interfaz con Supabase simulado.
- El laboratorio de tramos (`tests/tramos-lab`) no aplica esta migración, porque sus pruebas registran recuentos por INSERT directo, como en la 0.32.3.
