# Referencias de la ubicación (recuento ciego) · INVENTA 0.32.5

Definición del usuario (30/11/2026): **recuento ciego = mostrar las referencias de cada ubicación, sin las existencias de BC.**

- **Operario:** en Mis recuentos, al elegir, buscar o escanear la ubicación, ve sus referencias según BC (código, descripción, unidad y lote), con «✓ contado» si ya hay recuento en su ciclo. Pulsar una referencia rellena el artículo y el lote. Puede escribir otra que no esté en la lista. El guardado es el de siempre.
- **Servidor:** `inventa.location_articles(campaña, ubicación)`, solo de lectura y SECURITY DEFINER. Responde solo a quien tiene la ubicación asignada en una campaña activa, o a Supervisión. Nunca devuelve cantidades. La tabla de BC sigue sin ser legible para el operario.
- **Migración APLICADA en el unificado** el 30/11/2026 con «AUTORIZO» (versión `20261130102022`): `supabase/visura-unificado/20261130102022_inventa_referencias_ubicacion.sql`. No cambia tablas, permisos ni el registro. Se puede aplicar antes o después de publicar la app: sin la función, la app muestra el aviso y deja escribir el artículo.
- **Pruebas:** `tests/referencias-lab/run.sh` (PostgreSQL desechable y CI con PostgreSQL 17) y `tests/referencias-ubicacion.test.cjs`.
