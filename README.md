# Finanzas del hogar

App web para llevar las cuentas de casa entre dos personas, con todo en común. Lee el extracto de Laboral Kutxa y usa las mismas categorías y presupuestos que el Excel `2026_PRESUPUESTO_PERSONAL`.

**Dirección:** https://pablozgz7betis-creator.github.io/finanzas/

## Qué hace (v0.2)
- **Dos capas:**
  - **Ahorro real del mes** = ingresos − gastos (fijos + variables + discrecionales). La inversión y los traspasos no cuentan como gasto.
  - **Te quedan esta semana:** presupuesto del día a día (súper, bares, ropa, regalos, ocio, combustible) menos lo gastado en esas categorías.
- **Mes:** ingresos, gastos, ahorro, inversión y tasa de ahorro, con un semáforo por categoría frente al presupuesto.
- **Importar el PDF de «Movimientos de cuenta» de Laboral Kutxa:**
  - Se lee en el propio dispositivo con pdf.js, sin subir el archivo a ningún sitio.
  - Comprueba línea a línea que los saldos encadenan, así que no se pierde ningún movimiento.
  - No duplica nada si se importa dos veces el mismo periodo.
  - Clasifica con reglas sacadas de tus movimientos de 2026.
  - Marca para revisar lo que no sabe clasificar (sobre todo los Bizums).
- **Reembolsos:** un abono en una categoría de gasto (un Bizum de vuelta) resta de esa categoría.
- **Mes contable:** la nómina del Ayuntamiento que llega a partir del día 20 cuenta para el mes siguiente. Se puede configurar, y cada movimiento se puede cambiar a mano.
- **Aprende:** al corregir una categoría y marcar «Aplicar a todos», guarda la regla y recoloca los movimientos que ya existen.
- **Hogar compartido:** los dos entráis con Google y lo veis todo igual.

## Bloque 2 · patrimonio (v0.4)
- **Plataformas:**
  - Laboral Kutxa: el saldo sale del último extracto importado.
  - Trade Republic, Kraken, Hyperliquid y XTB: con sus activos.
- **Activos:**
  - Cripto: cantidad, con precio en vivo de CoinGecko cada vez que se abre la app.
  - Acciones y ETFs: cantidad y ticker de Yahoo. El precio lo actualiza varias veces al día, en días laborables, la Action `.github/workflows/precios.yml`, que escribe `precios.json`. La misma tarea guarda en `indice.json` los cierres diarios de un ETF mundial (VWCE) para compararlo con la cartera.
  - Efectivo u otros: importe en euros.
- **Deudas:** pendiente a una fecha, cuota, TAE y el texto del recibo para detectar los pagos en el banco. La app calcula la amortización, los intereses que quedan y cuándo terminas.
- **Rentabilidad frente a la deuda:** la TIR de todo lo que tienes fuera del banco (desde la primera foto) comparada con la TAE media de tus deudas.
- **Asignación:** el reparto de lo invertido frente al objetivo (30 % TradFi, 60 % cripto, 10 % materias primas). El efectivo va aparte, medido en meses de gastos cubiertos y en avance del fondo de emergencia.
- **Balance mes a mes:** arranca con abril–agosto del Excel. El mes en curso se guarda solo y al cambiar de mes queda fijo. Cualquier mes se puede corregir a mano.
- **Flujo de caja (Evolución → Flujo):** datos reales hasta hoy y proyección con la media de los 3 últimos meses, frente a los objetivos del Excel (945 €/mes en total y 545 €/mes líquido).

## Estructura
| Archivo | Qué hace |
|---|---|
| `js/categorias.js` | Grupos, categorías, presupuestos iniciales y reglas del banco |
| `js/importador.js` | Lectura del PDF de Laboral Kutxa |
| `js/calc.js` | Cálculos mensuales, semanales e historial |
| `js/graficos.js` | Gráficas SVG con ejes (barras, líneas y filas) |
| `js/store.js` | Datos: modo local o Firebase |
| `js/patrimonio.js` | Plataformas, precios, deudas, TIR, asignación, fotos y flujo |
| `js/app.js` | Interfaz |
| `tools/precios.mjs` | Script de la Action que actualiza `precios.json` |
| `js/config.js` | Configuración de Firebase (no es secreta) |
| `firestore.rules` | Reglas de seguridad: pegar en Firebase |
| `vendor/pdfjs/` | pdf.js 6.2.108 (Apache-2.0) |

## Puesta en marcha (una vez)
1. **GitHub Pages:** en Settings → Pages, elige *Deploy from a branch*, rama `main` y carpeta `/ (root)`.
2. **Reglas de Firestore:** en Firebase, entra en Firestore Database → Reglas, pega `firestore.rules` y pulsa Publicar.
3. **Dominio autorizado:** en Authentication → Configuración → Dominios autorizados, comprueba que está `pablozgz7betis-creator.github.io`.
4. **Primer acceso:** abre la app, entra con Google en Ajustes e importa el PDF.
5. **Invitar a tu pareja:** en Ajustes → Hogar, copia el código y mándaselo. Ella entra con su cuenta y lo pega en «Unirme a un hogar».
