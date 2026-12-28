# Registro de cambios · VISURA INVENTA

## 0.41.0 · 2026-12-28 · Stock teórico para Administración (pedido por Jose)

- Al entrar en una ubicación y al contar un artículo, **Administración** ve su stock teórico (lotes sumados) y la fecha del Excel. Operarios y Supervisión siguen contando a ciegas en esta pantalla.
- Los operarios tampoco pueden pedirlo al servidor: las tablas ya estaban protegidas. **Sin cambios en Supabase.**

## 0.40.0 · 2026-12-28 · Recuento sencillo (pedido por Jose)

- **Hacer inventario → «¿Qué pasillo vas a contar?»** (Administración; Supervisión si ya hay un recuento abierto): se toca la letra, se confirma y se empieza a contar. Crea y abre la campaña y asigna el pasillo sola; si hay una activa, la aprovecha. Con más cuentas habilitadas permite encargarlo a otra persona. Muestra la fecha del stock de BC y avisa si falta o tiene más de un día.
- **Contar:** la casilla de cantidad va arriba y basta con escribir y guardar; «+ Sumar» es opcional. En cajas, packs y barriles se piden unidades enteras y el palé tiene 3 datos.
- **Un artículo con varios lotes sale una sola vez.** Los recuentos se leen por páginas, no solo los 100 últimos.
- **«Ver diferencias y terminar»** y botón «Terminar recuento»; al terminar, el último recuento sigue visible, con aviso si después se carga otro Excel de BC.
- **Sin cambios en Supabase.** Pruebas: `tests/recuento-sencillo.test.cjs`.

## 0.39.0 · 2026-12-02 · PROGRAMADO (rama lab/100-descolocados-20261202, línea 100)

- **Avance y diferencias → chip «Descolocados · N»** (maqueta A aprobada), solo Supervisión y Administración.
  - Agrupa por artículo lo que falta en unas ubicaciones y sobra en otras (incluida una sobra que no estaba en BC). Solo cuenta ubicaciones terminadas.
  - Empareja faltas y sobras de mayor a menor cantidad: lo emparejado es un **traspaso**; lo que no se empareja sigue siendo **ajuste** («Queda un ajuste real de −1 en B02-P01»).
  - Cada tarjeta muestra BC, contado y diferencia de cada ubicación, la cantidad a traspasar y el neto, y permite elegir todas sus ubicaciones para 2º recuento con el envío de siempre (una ubicación por tramo, ciclo 2).
- **Ajustes BC:** nueva sección «Traspasos de ubicación» antes de «Ajustes de cantidad», con marca «introducido» (solo en el dispositivo). Las líneas emparejadas dejan de salir como ajuste o se reducen a lo que queda; si una parte pasa a traspaso, la marca de esa línea vuelve a pendiente.
- **CSV:** dos columnas nuevas al final, «Tipo» (Traspaso / Ajuste) y «Hacia ubicación». La impresión añade la columna «Tipo» y muestra «origen → destino».
- **Sin cambios en Supabase**, sin lotes y sin tocar BC.
- **Pruebas:** nueva `tests/descolocados.test.cjs` (8); actualizado el título de sección en `tests/avance-diferencias.test.cjs`.

## 0.38.0 · 2026-12-01 · PROGRAMADO (rama lab/100-bandeja-avisos-20261201, línea 100)

- **Gestión → «Avisos»** (antes «Incidencias»), solo Supervisión y Administración (maqueta A aprobada).
  - **Bandeja:** contadores Abiertos / En revisión / Resueltos, filtros por motivo y por pasillo y tarjetas con ubicación, artículo, aviso, quién lo envió y hora. Con campaña activa solo muestra sus avisos; sin campaña, los recientes de todas.
  - **Hoja «Resolver»:** nota para el operario, «En revisión» (asigna el aviso a quien lo revisa) y «Resolver» (exige nota; guarda quién y cuándo). Si el servidor lo rechaza, se dice y la hoja sigue abierta.
  - **Enviar la ubicación a 2º recuento** desde el aviso: tramo de ciclo 2 de una ubicación (`preview_segment`/`assign_segment`), con persona habilitada obligatoria y confirmación; el aviso pasa a «En revisión».
  - «Registrar un aviso a mano» queda en un desplegable al final.
- **«Mis avisos» del operario:** primero los resueltos, con la nota de Supervisión resaltada; después en revisión, abiertos y los pendientes de enviar. La hoja de aviso dice «Supervisión lo verá en «Avisos»».
- **Sin cambios en Supabase:** comprobada solo la estructura (CP100-072). `inventa.incidents` ya tenía estado, nota, quién/cuándo resolvió y asignado, y la política `incidents_manager_update` solo deja actualizar a Supervisión y Administración.
- **Pruebas:** nueva `tests/bandeja-avisos.test.cjs` (10).

## 0.37.0 · 2026-12-01 · PROGRAMADO (rama lab/100-incidencias-recuento-20261201, línea 100)

- **Avisar de una incidencia desde el recuento** (maqueta A aprobada, con la lista «Mis avisos» de la B).
  - **Dónde:** en la ficha de la ubicación y en el recuento de cada artículo; desde el recuento, el aviso lleva ese artículo.
  - **Hoja rápida:** se abre desde abajo con 6 motivos: ubicación inaccesible, producto dañado, código ilegible, artículos mezclados, no encuentro el artículo y otro motivo (este exige nota). Se puede indicar el artículo o «toda la ubicación» y añadir una nota.
  - **Envío:** cada aviso se guarda con la categoría que acepta el servidor (`location`, `other`, `barcode`, `difference`, `missing`), a nombre de quien avisa.
- **Funciona sin conexión y sin duplicados:**
  - Los avisos van a una cola propia en el móvil y se envían al sincronizar, después de los recuentos.
  - La tabla no tiene clave antiduplicados. Por eso, antes de reenviar un aviso que ya se intentó, la app busca uno propio idéntico creado desde que se puso en cola; si lo encuentra, no lo duplica.
  - Si el servidor lo rechaza de forma definitiva, el aviso sale de la cola y se informa con un mensaje que ya no se pierde al recargar.
  - El relevo no se hace mientras queden avisos sin enviar.
- **«Mis avisos en [ubicación]»:** muestra los avisos enviados y los que siguen pendientes en el móvil, con su estado (Pendiente de enviar, Abierta, En revisión, Resuelta) y la respuesta de Supervisión. La tarjeta de la ubicación indica «N avisos abiertos».
- **Avance y diferencias:** las ubicaciones con incidencias abiertas aparecen marcadas (solo lectura).
- **Sin cambios en Supabase:** comprobada solo la estructura. El operario ya podía dar de alta incidencias a su nombre y ver las suyas, y Supervisión verlas y resolverlas todas.
- **Pruebas:** nueva `tests/incidencias-recuento.test.cjs` (8). Interfaz 349/349.

## 0.36.0 · 2026-12-01 · PROGRAMADO (rama lab/100-preparar-inventario-20261201, línea 100)

- **Gestión → «Preparar inventario»**, solo para Administración (maqueta B aprobada, todo en una pantalla). En cuatro secciones: Campaña (nombre y tipo), Qué contar (pasillos, con cuántas ubicaciones habilitadas tiene cada uno), Quién cuenta (personas y parejas opcionales) y el **reparto** calculado. Un único botón «Abrir inventario y asignar N tramos» crea la campaña en borrador, la abre y asigna los tramos con `preview_segment`/`assign_segment`, comprobando que el servidor calcula las mismas ubicaciones.
  - Si no se puede abrir la campaña, lo dice y no asigna tramos.
  - Si falla algún tramo, la campaña queda abierta y se indica cuál falta, para asignarlo en «Tramos».
  - Si ya hay una campaña activa no deja preparar otra.
- **Reparto (`prepare-plan.js`, INVENTA_PLAN, cálculo puro):**
  - Usa la misma clave de orden y las mismas reglas que el servidor: dentro de un rango solo entran ubicaciones habilitadas del mismo formato.
  - Cada pasillo va en su propio tramo y se corta donde hay una ubicación que no se cuenta.
  - Cuotas equilibradas: cada pareja cuenta como un grupo y las cantidades difieren como mucho en 1.
  - Avisa cuando un tramo «corta un pasillo».
- **Resumen:** en los pasos guiados, el paso 1 lleva a Administración a «Preparar inventario».
- Sin cambios en Supabase.
- **Pruebas:**
  - Laboratorio `tests/preparar-lab` en PostgreSQL desechable, con pasillo no elegido, ubicación deshabilitada, otro formato y pareja. Asigna seguidos los 9 tramos del reparto y en cada uno coincide la huella de ubicaciones con el servidor (184 ubicaciones, ninguna repetida). Repetir un tramo lo rechaza el servidor.
  - Paso nuevo en la CI con PostgreSQL 17.
  - Interfaz: nueva `tests/preparar-inventario.test.cjs` (8). El recuento de scripts publicados pasa a 9. Total 341/341.

## 0.35.2 · 2026-11-30 · PROGRAMADO (rama lab/100-sin-campana-20261130, línea 100)

- **Mis recuentos sin trabajo.** En lugar de una lista vacía, el operario ve un aviso claro con el botón «Actualizar». Hay dos casos:
  - **No hay ningún inventario abierto:** «Cuando Supervisión abra el inventario y te asigne un tramo, aparecerá aquí».
  - **Hay un inventario abierto, pero esta cuenta no tiene ubicaciones:** indica qué campaña es y que pida un tramo a Supervisión.

  También avisa si quedan recuentos en el móvil pendientes de enviar o rechazados. Para saber si hay campaña activa, la app lee solo la campaña activa, que es lo único que RLS deja ver al operario.
- **Resumen de Gestión: pasos guiados** cuando no hay campaña activa o cuando la activa no tiene tramos.
  - Los pasos son: 1 · Crear la campaña → 2 · Abrirla → 3 · Asignar tramos. Cada uno se marca como hecho según el estado real y el paso actual tiene un botón que lleva a la pestaña.
  - Supervisión ve que crear y abrir la campaña lo hace Administración, y en esos pasos no tiene botón.
- **Avance y diferencias y Tramos sin campaña:** aviso con el botón «Ir a Campañas».
- Sin cambios en Supabase.
- **Pruebas:** nueva `tests/sin-campana.test.cjs` (9). Interfaz 333/333.

## 0.35.1 · 2026-11-30 · PROGRAMADO (rama lab/100-sin-lotes-20261130, línea 100)

- **Sin lotes en toda la app.** Se retiran los restos de lotes de versiones anteriores:
  - **Informe de campaña:** desaparece la columna «Lote» y queda una línea por ubicación y artículo. Si BC trae varias líneas del mismo artículo y ubicación, se suman. Esto corrige además un descuadre: un recuento sin lote ya no aparece como «Sin contar» junto a la línea de BC con lote.
  - **Movimientos:** desaparece el campo «Lote». El movimiento se envía con el lote vacío.
  - **Posiciones fijas y ubicaciones:** desaparece el detalle «Lotes: …». Solo se muestra el total.
  - **Existencias BC (alta manual):** se envía con el lote vacío.
- La zona de demostración antigua (inventa07) no se toca.
- Sin cambios en Supabase: la columna `lot` sigue en las tablas con su valor por defecto vacío.
- Pruebas: el informe pasa a tener 14 columnas. Hay 2 pruebas nuevas: una de suma de líneas de BC y otra que comprueba que no queda ningún campo de lote en Gestión. Interfaz 324/324.

## 0.35.0 · 2026-11-30 · PROGRAMADO (rama lab/100-lista-ajustes-20261130, línea 100)

- **Gestión → Avance y diferencias → «Ajustes BC»:** lista para introducir los ajustes **a mano** en Business Central. INVENTA no modifica BC.
  - **Qué incluye:** solo las líneas contadas cuya cantidad no coincide con BC, en orden de ubicación, con BC → contado y el **ajuste** que hay que introducir (por ejemplo, −24). Los artículos que no estaban en BC van en un grupo aparte, porque en BC hay que crear la línea.
  - **Avisos:** ubicaciones sin terminar, diferencias grandes sin 2º recuento y artículos que no estaban en BC.
  - **Marca «Introducido en BC»:** se guarda solo en este dispositivo, por campaña y usuario, y no se escribe nada en el servidor. Hay contador «N de M introducidos» y filtros Pendientes / Todos. Si un 2º recuento cambia la cantidad, la línea vuelve a pendiente.
  - **Imprimir:** tabla con casilla «Hecho».
  - **Descargar (CSV · Excel).**
- **Sin lotes:** INVENTA no gestiona lotes. Varias líneas de BC del mismo artículo y ubicación se suman en una sola cantidad, y la lista no muestra lotes.
- Sin cambios en Supabase.
- Pruebas: 3 nuevas en `tests/avance-diferencias.test.cjs`, que comprueban también que no aparece «lote» ni en pantalla, ni en el CSV, ni en la impresión. Interfaz 322/322.

## 0.34.0 · 2026-11-30 · PROGRAMADO (rama lab/100-avance-diferencias-20261130, línea 100)

- **Gestión → «Avance y diferencias»**, pestaña nueva solo para Supervisión y Administración, según las maquetas aprobadas: la lista de diferencias como vista principal y el avance por pasillo como pestaña.
  - **Indicadores:** avance (% de ubicaciones contadas), diferencias grandes, diferencias pequeñas y artículos que cuadran.
  - **Diferencias:** filtros Grandes / Pequeñas / Todas y por pasillo. Aparecen ordenadas por gravedad, con BC, lo contado, la diferencia, quién contó y las marcas «No encontrado» y «No estaba en BC».
  - **Por pasillo:** barra con lo que cuadra, las diferencias pequeñas y las grandes; se puede bajar a la ubicación con sus artículos (también los pendientes).
  - **Por persona:** artículos y ubicaciones contados por cada persona y su último recuento.
  - **Mandar a 2º recuento:** se eligen ubicaciones y una persona y la app crea un tramo de ciclo 2 por cada ubicación con `preview_segment`/`assign_segment`. El servidor impide que lo haga quien hizo el primer recuento. Si rechaza alguna ubicación, la app la indica y la deja elegida.
  - **«Descargar diferencias (CSV · Excel)»:** usa el informe de campaña que ya existía.
- **Umbral de diferencia grande:** más de 5 unidades o más del 10 % de lo que dice BC. También cuenta como grande un artículo que no estaba en BC. Un 10 % exacto es diferencia pequeña.
- **Qué recuento se toma:** el vigente, es decir, el más reciente sin corregir, con prioridad para el 2º recuento. Si BC tiene varios lotes del mismo artículo en una ubicación, se suman.
- **Estado de la ubicación:** se calcula con el mismo criterio que usa el operario en la 0.32.9.
- **Cálculo aparte:** está en el nuevo `progress-diff.js` (INVENTA_DIFF), sin red ni DOM, para poder probarlo solo. Los datos se guardan 60 s y el botón «Actualizar» vuelve a leer.
- **Sin cambios en Supabase:** Supervisión ya podía leer la importación BC vigente, los recuentos, las asignaciones, los tramos y los perfiles; solo se ha comprobado la estructura. La app del operario sigue sin leer BC.
- **Pruebas:** nueva `tests/avance-diferencias.test.cjs` (8). El recuento de scripts publicados pasa a 8. Interfaz 319/319.

## 0.33.0 · 2026-11-30 · PUBLICADA (rama lab/100-borrar-campana-20261130, línea 100)

- **Eliminar campaña (decisión 000 CP000-045).** En Gestión → Campañas, Administración ve en cada campaña, también en la activa, el botón «Eliminar campaña». La app avisa de lo que se borra y pide escribir el nombre exacto. Si no coincide, no llama al servidor. Al terminar muestra el resumen de filas borradas.
- **Nueva función en el servidor** `inventa.delete_campaign(p_campaign, p_confirm)`:
  - Seguridad: SECURITY DEFINER con `search_path` fijo. Comprueba `inventa_internal.is_admin()`. EXECUTE revocado a PUBLIC y anon y concedido solo a authenticated.
  - Si la confirmación no es exactamente el nombre de la campaña, no borra nada.
  - Orden de borrado: assignments y segment_locations, segments, counts, movements, stock_snapshot, incidents y, por último, campaigns.
  - Registro: deja una fila resumen en `audit_events` (`DELETE_CAMPAIGN`) y no guarda las filas borradas.
  - No toca la importación de BC, el catálogo, las ubicaciones, las posiciones fijas ni `segment_actions`, que no tiene clave foránea a campañas.
- **Migración aplicada** en el unificado el 30/11/2026 con AUTORIZO, versión `20261130171303`: `supabase/visura-unificado/20261130171303_inventa_borrar_campana.sql` (MD5 cce4c317…). Huella de la función efb5a376… (igual que en el laboratorio). Reversión: `visura-unificado-pendiente/reversion_borrar_campana.sql`.
- **Pruebas:**
  - Laboratorio `tests/borrar-campana-lab` en PostgreSQL desechable: 29 comprobaciones OK más la reversión. Cubren anon, Operario, Supervisor, Administrador deshabilitado y sesión sin usuario; confirmación incorrecta (mayúsculas, espacio, vacía); campaña activa y cerrada; otra campaña intacta; auditoría.
  - Añadido el paso correspondiente a la CI con PostgreSQL 17.
  - Interfaz: nueva `tests/borrar-campana.test.cjs` (6). Total 311/311.

## 0.32.10 · 2026-11-30 · PROGRAMADO (rama lab/100-sueltas-primero-20261130, línea 100)

- **Recuento: primero las unidades sueltas**, que es lo habitual. Los **palés completos pasan a un desplegable opcional**, «Palés completos (opcional)», cerrado por defecto, porque no todas las ubicaciones tienen palés completos.
- El desplegable se abre solo si ese artículo ya se contó con palés en este móvil, y se queda abierto mientras se usa. Los datos del palé recordados siguen igual.
- Petición del usuario durante la comprobación en el móvil de la 0.32.9. Sin cambios en Supabase.
- Pruebas: 2 nuevas en `tests/otro-articulo.test.cjs`. Interfaz 305/305.

## 0.32.9 · 2026-11-30 · PROGRAMADO (rama lab/100-cerrar-ubicacion-20261130, línea 100)

- **«Los pendientes no están (0)»:** en la ficha de la ubicación, tras confirmar (lista los códigos), guarda un recuento 0 por cada artículo de la lista que aún no está contado, con el apunte `not_found` para distinguirlo de un 0 escrito a mano. No toca los ya contados. Va a la cola como cualquier recuento y funciona sin conexión.
- **Estado real de la ubicación:** «Contada» solo cuando están contados todos sus artículos, «En curso» si falta alguno y «Pendiente» si no tiene ninguno. Se aplica a las tarjetas y al avance del pasillo. Si este móvil aún no ha leído la lista de artículos, se usa lo que dice el servidor.
- **Paso a la siguiente:** al completar una ubicación (guardando el último artículo o con el botón de 0), la app abre la siguiente ubicación pendiente del recorrido y avisa: «K00-P02 completa · ahora K00-P03». En la última, lo indica.
- Lo guardado queda marcado como contado en la ficha aunque la lectura de recuentos del servidor (los últimos 100) no lo traiga. La lista de artículos se copia al leerla.
- «Otro artículo»: el texto de la tarjeta ya habla del catálogo.
- Sin cambios en Supabase. Pruebas: nueva `tests/cerrar-ubicacion.test.cjs` (8). Interfaz 303/303.

## 0.32.8 · 2026-11-30 · PROGRAMADO (rama lab/100-otro-articulo-20261130, línea 100)

- **«Otro artículo» busca en el catálogo:** sustituye a la ventana del navegador. Se busca por código, descripción o código de barras (consultas `products` y `barcodes`, solo lectura, 20 resultados como máximo) o se escanea el artículo (escáner en modo `realart`). Solo se puede contar un artículo que exista en el catálogo; sin conexión no se puede contar otro artículo. El texto de búsqueda se limpia para que no altere el filtro del servidor.
- **La cola aparta los rechazos permanentes:** si el servidor rechaza un recuento por un artículo o dato inexistente o no válido (`23503`, `23514`, `22P02`), ese recuento sale de la cola, se guarda en «Rechazados por el servidor» con el motivo y el resto sigue enviándose. Nunca se borra solo: el usuario lo descarta tras confirmarlo. Mientras haya rechazados, no se hace el relevo. Los errores pasajeros, como no tener conexión, siguen en la cola como antes.
- **Datos del palé recordados por artículo:** cajas/base, alturas y uds/caja del último palé añadido se guardan solo en este móvil. Al volver a ese artículo aparecen ya rellenos y solo hay que escribir los palés.
- Comprobado en el servidor, solo estructura: cualquier cuenta habilitada puede leer el catálogo (`products_read`), y los 2070 artículos de la importación BC vigente existen en `products`. Sin cambios en Supabase.
- Corrección: tras sincronizar ya no se pierde el aviso de recuentos rechazados.
- Pruebas: nueva `tests/otro-articulo.test.cjs` (9) y se adapta `recuento-consulta`. Interfaz 295/295.

## 0.32.7 · 2026-11-30 · PROGRAMADO (rama lab/100-recuento-consulta-20261130, línea 100)

- **Mis recuentos sigue el mismo recorrido y estilo que la consulta:** pasillos → ubicaciones del pasillo → ficha de la ubicación con sus artículos como tarjetas → recuento del artículo. Cada nivel indica qué está contado y qué está pendiente, y tiene «Volver». «Mi tramo» lleva a la siguiente ubicación pendiente.
- **Sin lote:** desaparece el campo y el lote no se muestra. Los recuentos nuevos se guardan sin lote; una corrección conserva el lote del original, porque el servidor lo exige.
- **Calculadora de palés por apuntes:** con palés × cajas/base × alturas × uds/caja, «+ Añadir» crea un apunte (los datos del palé se conservan para el siguiente). Las sueltas se añaden aparte (0 es válido). Cada apunte se puede quitar. El total grande y el botón fijo «Guardar N UNIDAD» muestran lo que se guarda: un único recuento con todos los apuntes en `entries`.
- Al contar un artículo que ya contaste, se pide el motivo y se guarda como corrección del original.
- «Escanear ubicación» con la cámara (modo `real` del escáner) y buscador con Intro abren la ficha. Solo se abren ubicaciones asignadas.
- Sin cambios en Supabase. Sigue sin pedir existencias de BC.
- Pruebas: nueva `tests/recuento-consulta.test.cjs` (11); se adaptan `mi-tramo` y `mejoras-0324`; se retira `referencias-ubicacion` (la sustituye la nueva). Interfaz 286/286. `inventa08-architecture-v1.test.mjs` ya fallaba antes de este cambio (igual en main).

## Sin cambio de versión · 2026-11-21 · guion de homologación de «Mi tramo» R2 (rama lab/100-homologacion-mi-tramo-20261118, línea 100)

- El guion apunta a la versión publicada 0.32.3 y a la migración aplicada `supabase/visura-unificado/20261118221403_inventa_tramos.sql`.
- Se añade la comprobación parcial R1–R5, ya hecha (solo lectura, CP100-023). Los pasos H02–H16 no cambian.
- Se fusiona el main actual en la rama. Nueva prueba `tests/homologacion-guion.test.cjs`. Pruebas: laboratorio de tramos 118 OK + ensayo H02–H16 + reversión 7/7 (PostgreSQL 16 desechable), interfaz 262/262.

## 0.32.6 · 2026-11-30 · PROGRAMADO (rama lab/100-referencias-bc-20261130, línea 100)

- **Corrección: la lista de referencias salía vacía en el entorno real.** En el unificado el BC se carga en `bc_import_lines` (importación vigente) y `stock_snapshot` está vacío. `inventa.location_articles` usa ahora el teórico propio de la campaña si lo hay y, si no, la **importación BC vigente**. Sigue sin devolver existencias. Si no hay ninguna importación, la app lo avisa.
- Al pulsar una ubicación de «Mi tramo» o buscarla, la pantalla baja hasta la lista de referencias.
- **Calculadora de palés completos:** el desplegable se llama así y debajo aparece el **total en vivo** (sueltas + palés × cajas/base × alturas × unidades/caja), igual que lo que se guarda.
- **Informe de campaña:** sin teórico propio usa también la importación BC vigente.
- Migración **aplicada** en el unificado el 30/11/2026 con AUTORIZO, versión `20261130134651`: `supabase/visura-unificado/20261130134651_inventa_referencias_bc_actual.sql` (solo lectura; sustituye la función). Huella de la función: df4eb549… (igual que en el laboratorio). Reversión: `reversion_referencias_bc_actual.sql`.
- Pruebas: referencias-lab 30 OK; interfaz 285/285.

## Sin cambio de versión · 2026-11-30 · registro de la migración de referencias aplicada (línea 100)

- `inventa_referencias_ubicacion` se aplicó en el Supabase unificado el 30/11/2026 con AUTORIZO, como versión `20261130102022`. El archivo pasa de `visura-unificado-pendiente/20261130110000_…` a `visura-unificado/20261130102022_inventa_referencias_ubicacion.sql`, con el mismo contenido (MD5 a10780a9…).
- La huella de las 3 funciones del servidor coincide con la del laboratorio (9a8629f5…). La app 0.32.5 no cambia.

## 0.32.5 · 2026-11-30 · PROGRAMADO (rama lab/100-referencias-ubicacion-20261130, línea 100)

- **Recuento ciego = referencias sin existencias** (definición del usuario, 30/11): al elegir, buscar o escanear una ubicación, Mis recuentos muestra las referencias que BC tiene en ella (código, descripción, unidad y lote) y marca las ya contadas en el ciclo. **Nunca muestra existencias.** Al pulsar una referencia se rellenan el artículo y el lote; se puede escribir otra que no esté en la lista.
- El registro de recuentos no cambia: no hay comparación ni límite de intentos.
- Migración pendiente de 000: `supabase/visura-unificado-pendiente/20261130110000_inventa_referencias_ubicacion.sql`. Solo añade funciones de lectura (`inventa.location_articles`) y no toca tablas ni permisos. Reversión: `reversion_referencias_ubicacion.sql`. Sin ella, la app avisa y deja escribir el artículo como hasta ahora.
- Sustituye en alcance a la PR #34 (comparación ciega con 2 intentos), que queda para cerrar o archivar.
- Pruebas: laboratorio `tests/referencias-lab` 19 OK en PostgreSQL desechable; interfaz 281/281 (6 nuevas).

## 0.32.4 · 2026-11-30 · PROGRAMADO (rama lab/100-mejoras-0324-20261130, línea 100)

- **Informe de campaña (Supervisión):** en Gestión → Campañas, «Descargar informe (CSV · Excel)». Una línea por ubicación, artículo y lote con el teórico BC, el primer y el segundo recuento vigentes (las correcciones sustituyen al original), las diferencias, quién contó, la pareja y las incidencias abiertas. Se genera en el navegador, por páginas de 1000 filas, y neutraliza fórmulas. Sin cambios en el servidor.
- **Buscar o escanear ubicación (Mis recuentos):** campo nuevo que acepta lectores que escriben el código y pulsan Intro. Solo selecciona ubicaciones asignadas a la cuenta; si no lo está, lo dice. Mientras se escribe, elige solo si hay una única coincidencia.
- **Errores claros:** los errores técnicos («JWT expired», «permission denied», «Failed to fetch», claves duplicadas, función no disponible, 429 y 5xx) llegan en castellano y dicen qué hacer. Los mensajes del servidor ya escritos en castellano no se tocan.
- **Sesión caducada:** botón «Volver a entrar» en Gestión. En Mis recuentos se avisa de cuántos apuntes siguen guardados en el móvil.
- Pruebas: 275/275 (13 nuevas en tests/mejoras-0324.test.cjs). No necesita migración. Es independiente de la 0.32.2 (PR #34).

## 0.32.3 · 2026-11-21 · PROBADO LAB (rama lab/100-recuperar-contrasena-20261119, línea 100)

- Renumerada desde 0.32.2 por decisión del usuario (CP000-030): la 0.32.2 queda reservada al recuento ciego. Mismo contenido funcional.

- Acceso seguro: botón **He olvidado mi contraseña**. Supabase envía un enlace y, al abrirlo, INVENTA pide la contraseña nueva dos veces y deja a la persona dentro.
- El aviso es igual exista o no la cuenta. Los códigos del enlace se borran de la barra de direcciones y la contraseña nunca se guarda en el móvil.
- Mensajes en castellano para el enlace caducado, la contraseña repetida o débil, el límite de correos y la dirección no autorizada. Si fallan las credenciales, se indica cómo recuperarlas.
- Pendiente en Supabase (decide 000): añadir la dirección de INVENTA a Redirect URLs y configurar un servidor de correo propio (SMTP). Ver `docs/RECUPERAR_CONTRASENA.md`.
- Pruebas: 88/88 (16 nuevas) y recorrido en el navegador con Supabase simulado.
## Sin cambio de versión · 2026-11-18 · migración de tramos APLICADA en el Supabase unificado (línea 100)

- `inventa_tramos` aplicada en `oevetnszmfxeukcncwji` como versión `20261118221403`. Resuelve la incidencia CP100-012: la 0.32.1 publicada ya tiene su servidor.
- El archivo pasa de `supabase/visura-unificado-pendiente/` a `supabase/visura-unificado/20261118221403_inventa_tramos.sql`, idéntico (MD5 `b557dddca46e6c87e1ca16d57132a537`).
## Sin cambio de versión · 2026-11-18 · guion de homologación de «Mi tramo» (rama lab/100-homologacion-mi-tramo-20261118, línea 100)

- `docs/HOMOLOGACION_MI_TRAMO.md`: guion H01–H17 para el móvil (pareja, relevo, segundo recuento ciego, solapes, idempotencia, reasignación y cierre) con datos ficticios.
- `supabase/homologacion/ficticio_mi_tramo.sql`: 10 ubicaciones ZZH, 2 artículos ZZHOM, campaña en borrador y teórico ficticio. Se puede repetir sin duplicar y **se niega si hay otra campaña activa**, para no mezclarse con un inventario real.
- `tests/tramos-lab/050_ensayo_homologacion.sql`: ensayo de H02–H16 en PostgreSQL desechable (también en CI).
- Hallazgo: solo puede haber una campaña activa. En el unificado ya está activa la real, así que la homologación va al entorno LAB (D3).

## 0.32.1 · 2026-11-18 · PROBADO LAB (rama lab/100-pareja-20261118, línea 100)

- «Mi tramo» en Mis recuentos: tramo, recuento (primero o segundo ciego), pareja con nombres, avance «N de M», siguientes ubicaciones en orden de recorrido y preselección de la siguiente pendiente.
- Pareja: un móvil y un único recuento. Cada apunte queda a nombre de quien tiene la sesión abierta, y el servidor fija la pareja desde el tramo (el navegador no la envía ni puede falsearla).
- Relevo: solo si no quedan apuntes sin confirmar; entonces se cierra la sesión para que entre la otra persona. La cola del móvil nunca se borra.
- Servidor (migración pendiente): `inventa.my_segments()` (lectura por GET, sin cantidades) y pareja automática en `counts`.
- Pruebas: laboratorio 91 comprobaciones + concurrencia; reversión 7/7; interfaz 72/72.

## 0.32.0 · 2026-11-18 · PROBADO LAB (rama lab/100-tramos-unificado-20261118, línea 100)

- Tramos de la línea 100 (0.30.14, PR #27) trasladados a la unificación, según D2 de 000: esquema `inventa` / `inventa_internal`.
- Gestión almacén → Tramos: rango en un paso para una o dos personas, vista previa, sin solapes, segundo recuento ciego, idempotencia; reasignar y liberar con motivo y versión.
- El recuento real solo usa asignaciones activas.
- Migración **pendiente** en `supabase/visura-unificado-pendiente/` (no aplicada) y su reversión.
- Laboratorio: las 5 migraciones de la unificación + tramos, 84 comprobaciones + concurrencia; reversión 7/7. CI con PostgreSQL 17.

## Sin cambio de versión · 2026-11-18 · PROBADO LAB · CI «INVENTA checks» en verde (rama lab/100-ci-previos-20261118, línea 100)

- Se corrigen los 12 fallos previos de las pruebas; no cambia código de la aplicación, solo `tests/`.
- 9 fallaban porque los entornos de prueba no tenían `homeIcon`, que la app real define en `index.html`: se simula en los arneses.
- 2 comprobaban versiones fijas antiguas (`?v=0.30.5`): ahora se comprueba que cada script que carga `index.html` está en la caché del service worker con la misma versión, sea cual sea.
- 1 expresión de CSS admite el `;` final que añadió la fase A.
- Resultado: 51/51.

## Sin cambio de versión · 2026-11-18 · migraciones de la unificación

- `supabase/visura-unificado/`: las 5 migraciones ya aplicadas en el Supabase unificado (control-cargas-movil), incluida la retirada de F2. Sin datos personales; ver el README de la carpeta. La aplicación no cambia (sigue en 0.31.2).

## 0.31.2 · 2026-11-18 · PROGRAMADO (rama lab/000-unificacion-inventa-20261118)

- La importación de existencias BC ignora las líneas vacías del diario de Business Central (sin artículo, ubicación, descripción, lote ni unidad, y con stock 0), avisando con una advertencia. Antes bloqueaban toda la carga («Fila 2: … inválidos»).
- Cualquier fila con algún dato pero incompleta, o vacía con stock distinto de 0, sigue siendo un error.
- Prueba nueva con datos ficticios.

## 0.31.1 · 2026-11-18 · PROGRAMADO (rama lab/000-unificacion-inventa-20261118)

- Lectura de los Excel exportados directamente desde Business Central. BC genera el .xlsx con el espacio de nombres prefijado (`<x:workbook>`) y rutas absolutas (`/xl/...`), y ExcelJS fallaba con «undefined is not an object (evaluating 'e.sheets')».
- Nuevo `xlsx-normalize.js`: antes de leer, reescribe solo esos detalles del formato, sin tocar valores. Si el Excel ya es normal, lo deja intacto. Se usa en la importación de existencias BC y en la de posiciones fijas.
- Prueba nueva `tests/xlsx-normalize.test.cjs` con un Excel ficticio en formato BC.
- La prueba de scripts precargados pasa de 6 a 7 scripts.

## 0.31.0 · 2026-11-18 · PROGRAMADO (rama lab/000-unificacion-inventa-20261118)

- Conexión al proyecto Supabase unificado de VISURA (`oevetnszmfxeukcncwji`, control-cargas-movil) en lugar del proyecto INVENTA (`wlejxnpphysogrzcxjfh`).
- Todas las llamadas REST y RPC usan el esquema `inventa` (cabeceras `Accept-Profile` y `Content-Profile`).
- Nueva clave de sesión local `visura-inventa-auth-v2`: las sesiones del proyecto anterior no se reutilizan y el usuario vuelve a iniciar sesión.
- Caché del service worker `inventa-demo-v0310-01`.
- Sin cambios funcionales. El proyecto INVENTA original queda intacto como respaldo.

## 0.30.12

- Pulido visual de Gestión almacén (CP031).
