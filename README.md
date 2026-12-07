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

## Estructura
| Archivo | Qué hace |
|---|---|
| `js/categorias.js` | Grupos, categorías, presupuestos iniciales y reglas del banco |
| `js/importador.js` | Lectura del PDF de Laboral Kutxa |
| `js/calc.js` | Cálculos mensuales, semanales e historial |
| `js/store.js` | Datos: modo local o Firebase |
| `js/app.js` | Interfaz |
| `js/config.js` | Configuración de Firebase (no es secreta) |
| `firestore.rules` | Reglas de seguridad: pegar en Firebase |
| `vendor/pdfjs/` | pdf.js 6.2.108 (Apache-2.0) |

## Puesta en marcha (una vez)
1. **GitHub Pages:** en Settings → Pages, elige *Deploy from a branch*, rama `main` y carpeta `/ (root)`.
2. **Reglas de Firestore:** en Firebase, entra en Firestore Database → Reglas, pega `firestore.rules` y pulsa Publicar.
3. **Dominio autorizado:** en Authentication → Configuración → Dominios autorizados, comprueba que está `pablozgz7betis-creator.github.io`.
4. **Primer acceso:** abre la app, entra con Google en Ajustes e importa el PDF.
5. **Invitar a tu pareja:** en Ajustes → Hogar, copia el código y mándaselo. Ella entra con su cuenta y lo pega en «Unirme a un hogar».
