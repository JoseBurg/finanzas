# Pulso Financiero

Aplicación de finanzas personales en español con React, TypeScript, Tailwind, Recharts y Supabase. La demostración tiene datos ficticios y conserva los cambios en el navegador. Al iniciar sesión se abre un espacio de datos privado.

## Desarrollo

Usa Node.js 24.

```sh
npm ci
npm run dev
npm test
npm run build
```

## GitHub Pages y Supabase

La configuración de producción de este repositorio incluye la URL de Supabase y su clave publicable en `.env.production`. Para usar otro proyecto, crea `.env.local` con los campos de `.env.example`. En GitHub Actions puedes definir las variables de repositorio `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` para sustituirlas. La interfaz utiliza una clave publicable o `anon`. Las credenciales de administración se usan únicamente en el panel de Supabase.

1. Ejecuta los archivos de `supabase/migrations/` en orden en el SQL Editor del proyecto de Supabase. En una instalación existente, aplica solo las migraciones pendientes. `202612130001_optional_movement_fx.sql` habilita el registro de movimientos sin tasa.
2. En **Authentication → URL Configuration**, guarda la URL final de GitHub Pages con su ruta y barra final como **Site URL**.
3. En GitHub, selecciona **Settings → Pages → GitHub Actions** y ejecuta **Publicar en GitHub Pages**. El archivo de Vite usa rutas relativas y la app navega con enlaces con hash para que funcione en `/finanzas/`.
4. Abre la aplicación y entra a **Configuración → Iniciar sesión**. Si las confirmaciones de correo están habilitadas, el alta requiere abrir el enlace que envía Supabase. La disponibilidad de correos depende de la configuración de SMTP del proyecto.

Las tablas `pulso_*` usan RLS y claves foráneas por titular. `pulso_save` comprueba la versión de los datos y guarda en una transacción. Cada usuario empieza con las categorías iniciales.

## Criterios de cálculo

| Operación | Saldos | Estado de resultados |
| --- | --- | --- |
| Compra con tarjeta | Aumenta el saldo utilizado. | Reconoce el gasto. |
| Pago de tarjeta | Reduce el balance utilizado y el efectivo. | Sin efecto. |
| Transferencia a ahorro | Baja la cuenta origen y sube la de destino. | Sin efecto. |
| Cuota de deuda | Reduce el efectivo por la cuota y el pasivo por el capital. | Interés y cargos pagados. |
| Cobro de préstamo a terceros | Aumenta el efectivo y reduce la cuenta por cobrar por el capital devuelto. | Interés cobrado. |
| Variación de precio | Actualiza la valoración de la posición. | Sin efecto hasta su realización. |

- Los movimientos guardan importes en centavos en sus monedas originales. Una compra en USD puede guardarse sin tasa. Para convertir un resultado, Pulso usa la tasa de la operación o una tasa disponible para esa fecha. Los pagos y transferencias entre monedas conservan por separado el importe de origen y el recibido.
- La liquidez corriente usa los saldos de tarjeta y el capital proyectado de las deudas a 12 meses. La cobertura de gastos usa hasta tres meses cerrados. Los cocientes sin denominador se muestran con un guion.
- Las partidas fijas se generan al consultar el mes. Cada combinación regla-mes admite una única confirmación. La comparación de presupuesto incluye las cuotas completas y las asignaciones a ahorro. Esos importes tienen el efecto contable indicado arriba.
- Los intereses históricos de deuda se estiman sobre el saldo diario con base de 365 días. La tabla de amortización usa tasa anual dividida entre 12 y ajusta el capital restante en la última cuota.
- El ahorro de alto rendimiento usa el saldo de cierre diario. La proyección conserva el saldo vigente para los días restantes. El precio de mercado, la tasa de cambio y el interés efectivamente acreditado se registran manualmente.

- El resumen de **Inversiones y patrimonio** consolida las posiciones financieras y los bienes en la moneda elegida. Los vehículos, viviendas y otros activos también se incluyen en el patrimonio neto.
- **Editar** permite corregir los registros o eliminarlos. Eliminar una cuenta, deuda o préstamo quita también sus movimientos, reglas vinculadas y valoraciones. La confirmación muestra el alcance y la validación evita que otros saldos queden inconsistentes.
- Eliminar una regla conserva los movimientos confirmados. Eliminar un movimiento confirmado libera su partida para volver a registrarla.

- **Calendario** separa pagos y gastos, ingresos y transferencias. Las partidas fijas confirmadas se consultan en su fecha programada y quedan fuera del semáforo. Para tarjetas, el calendario estima el saldo por corte y aplica los pagos a los cortes más antiguos. El pendiente declarado al editar una tarjeta concilia la parte ya facturada del saldo, sin crear un movimiento. Las cuotas sin partida fija y los intereses por cobrar son proyecciones.

## Cotizaciones en USD

La función `pulso-quotes` de Supabase consulta Yahoo Finance para acciones y ETFs y Coinbase para criptomonedas. Despliega el código de `supabase/functions/pulso-quotes/` en el mismo proyecto que usa Pulso. La función valida la sesión con Supabase Auth y envía únicamente el tipo y el símbolo a los proveedores. Si usas otro dominio, ajusta sus orígenes permitidos.

Pulso consulta precios al abrir la app con una sesión activa y cada 15 minutos mientras la pestaña está visible. La opción **Actualizar precios** también permite consultar manualmente. Cada precio indica su fuente y fecha. Las valoraciones web se usan para la vista actual y las valoraciones manuales se conservan como respaldo e historial. Para usar solo precios manuales en una posición, desmarca **Actualizar precio desde la web** al editarla.

**Importar posiciones** permite registrar varias acciones y criptomonedas en USD. La vista de revisión conserva las cantidades decimales, deja en blanco los costos desconocidos y omite las coincidencias con el mismo intermediario.
