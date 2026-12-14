// Categorías del hogar, copiadas de la estructura del Excel de presupuesto (2026_PRESUPUESTO_PERSONAL).
// presupuesto = €/mes inicial: tu previsión del Excel si la había; si no, la media real ene–ago; 0 = gasto puntual (sin semáforo).
// diario = entra en el "te quedan esta semana".
import { norm } from './util.js';

export const GRUPOS = [
  { id: 'ing', nombre: 'Ingresos', signo: +1 },
  { id: 'fij', nombre: 'Gastos fijos', signo: -1 },
  { id: 'var', nombre: 'Gastos variables', signo: -1 },
  { id: 'dis', nombre: 'Gastos discrecionales', signo: -1 },
  { id: 'inv', nombre: 'Inversión', signo: -1 },
  { id: 'neu', nombre: 'No cuentan (traspasos, préstamos, compras puntuales)', signo: 0 },
];
export const GRUPO = Object.fromEntries(GRUPOS.map(g => [g.id, g]));
export const esGasto = g => g === 'fij' || g === 'var' || g === 'dis';

const c = (id, nombre, g, emoji, presupuesto = 0, diario = false) => ({ id, nombre, g, emoji, presupuesto, diario });
export const CATEGORIAS = [
  c('salarios', 'Salarios', 'ing', '💶', 3628),
  c('rentas', 'Rentas', 'ing', '🏘️'),
  c('otros_ing', 'Otros ingresos', 'ing', '💰'),

  c('piso', 'Hipoteca / alquiler', 'fij', '🏠', 450),
  c('colegio', 'Colegio Doctor Azúa', 'fij', '🏫', 247),
  c('luz', 'Luz', 'fij', '💡', 100),
  c('agua', 'Agua y basuras', 'fij', '🚰', 21),
  c('calefaccion', 'Calefacción', 'fij', '🔥', 18),
  c('comunidad', 'Comunidad casa', 'fij', '🏢', 89),
  c('garaje', 'Comunidad garaje', 'fij', '🅿️', 55),
  c('telecom', 'Telecomunicaciones', 'fij', '📱', 21),
  c('prest_inv', 'Préstamo inversión', 'fij', '🏦', 268),
  c('prest_disc', 'Préstamo discrecional', 'fij', '🏦'),
  c('seg_coche', 'Seguro coche', 'fij', '🛡️', 25),
  c('seg_hogar', 'Seguro hogar', 'fij', '🛡️', 17),
  c('seg_vmp', 'Seguro patinete', 'fij', '🛴'),
  c('irpf', 'IRPF', 'fij', '🧾'),
  c('ibi', 'IBI', 'fij', '🧾'),
  c('ivtm', 'Impuesto circulación', 'fij', '🧾'),
  c('gestor', 'Gestor', 'fij', '📑'),
  c('entrenador', 'Cuota entrenador', 'fij', '⚽'),
  c('comisiones', 'Comisiones banco', 'fij', '🏧'),

  c('comida', 'Comida (súper)', 'var', '🛒', 800, true),
  c('combustible', 'Combustible', 'var', '⛽', 60, true),
  c('transporte', 'Transporte público', 'var', '🚌', 7, true),
  c('farmacia', 'Farmacia', 'var', '💊', 31),
  c('optica', 'Óptica', 'var', '👓'),
  c('peluqueria', 'Peluquería', 'var', '💇', 22),
  c('belleza', 'Belleza', 'var', '💅', 13),
  c('dentista', 'Dentista', 'var', '🦷'),
  c('salud_otros', 'Fisio y psicólogo', 'var', '🩺'),
  c('rep_hogar', 'Reparación / mejora hogar', 'var', '🔧'),
  c('rep_coche', 'Reparación coche', 'var', '🔩'),
  c('socios_stc', 'Socios STC', 'var', '⚽'),
  c('extraescolares', 'Campus / extraescolares', 'var', '🤸'),
  c('imp_extra', 'Impuestos extraordinarios', 'var', '🧾'),
  c('gasto_efectivo', 'Gastos en efectivo (sin detallar)', 'var', '💵'),
  c('otros', 'Otros gastos', 'var', '🧾'),

  c('restaurantes', 'Restaurantes y bares', 'dis', '🍽️', 162, true),
  c('ropa', 'Ropa', 'dis', '👕', 80, true),
  c('regalos', 'Regalos y consumo', 'dis', '🎁', 197, true),
  c('ocio_pablo', 'Ocio Pablo', 'dis', '🎮', 28, true),
  c('ocio_magda', 'Ocio Magda', 'dis', '🎨', 11, true),
  c('ocio_mellis', 'Ocio Mellis', 'dis', '🧸', 4, true),
  c('eventos', 'Eventos familiares', 'dis', '🎉'),
  c('campamentos', 'Campamentos verano', 'dis', '🏕️'),
  c('hoteles', 'Viajes: alojamiento', 'dis', '🧳'),
  c('viaje_desp', 'Viajes: desplazamiento', 'dis', '🚗'),
  c('viaje_comida', 'Viajes: comidas', 'dis', '🍝'),
  c('entrenamiento', 'Entrenamiento personal', 'dis', '🏋️'),
  c('dazn', 'DAZN', 'dis', '📺', 15),
  c('netflix', 'Netflix', 'dis', '📺', 9),
  c('disney', 'Disney+', 'dis', '📺', 9),
  c('prime', 'Prime', 'dis', '📦', 4),
  c('spotify', 'Spotify', 'dis', '🎵'),
  c('ia', 'IA / Google Play', 'dis', '🤖', 22),
  c('apps', 'Apps', 'dis', '📲'),

  c('trade_republic', 'Trade Republic', 'inv', '🏦'),
  c('xtb', 'XTB (acciones)', 'inv', '📈'),
  c('etfs', 'ETFs', 'inv', '📈'),
  c('kraken', 'Kraken', 'inv', '🪙'),
  c('coinex', 'CoinEx (cerrada)', 'inv', '🪙'),
  c('hyperliquid', 'Hyperliquid', 'inv', '🪙'),
  c('criptan', 'Criptan', 'inv', '🪙'),
  c('airdrops', 'Airdrops', 'inv', '🪂'),
  c('inv_otros', 'Otras inversiones', 'inv', '📊'),

  c('traspaso', 'Traspasos', 'neu', '🔁'),
  c('prestamo_rec', 'Préstamos recibidos / cancelados', 'neu', '🏦'),
  c('compra_puntual', 'Compras puntuales (coche…)', 'neu', '🚙'),
  c('efectivo', 'Retirada de efectivo (del banco a la cartera)', 'neu', '🏧'),
];
export const CAT = Object.fromEntries(CATEGORIAS.map(x => [x.id, x]));
export const grupoDe = id => (CAT[id] || CAT.otros).g;
export const emojiCat = id => (CAT[id] || CAT.otros).emoji;
export const nombreCat = id => (CAT[id] || { nombre: 'Sin categoría' }).nombre;

// Reglas para los conceptos del banco (Laboral Kutxa). La primera que encaja gana.
// [regex sobre el concepto normalizado, condición sobre el importe con signo (opcional), categoría]
const abs = x => Math.abs(x);
const R = [
  [/honda cr-v|traf\. de: enrique|3334632660/, null, 'compra_puntual'],
  [/formaliz\.|cancelac\./, null, 'prestamo_rec'],
  [/3193 \/ zaragoza/, null, 'comida'],                                     // supermercado DIA
  [/^nomina|nomina de|traf\. de: club deportivo stadium/, null, 'salarios'],
  [/devoluciones tributarias|recaud\.100|pago de impuestos aeat/, null, 'irpf'],
  [/^piso$/, null, 'piso'],
  [/ceip doctor azua|apa doctor azua/, null, 'colegio'],
  [/seguro coche/, null, 'seg_coche'], [/seguro hogar/, null, 'seg_hogar'], [/seguro patinete/, null, 'seg_vmp'],
  [/energia xxi/, null, 'luz'],
  [/ecociudad/, null, 'agua'],
  [/rbo ayto zaragoza/, x => abs(x) > 50, 'ivtm'], [/rbo ayto zaragoza/, null, 'agua'],
  [/cp garaje centro 4/, null, 'garaje'],
  [/rbo centro 4/, x => abs(x) === 17.84, 'calefaccion'],
  [/rbo centro 4/, null, 'comunidad'],                                      // derramas y otros: revisar el recibo
  [/comite entrenadores/, null, 'entrenador'],
  [/digi spain|movistar|vodafone|orange|pepephone/, null, 'telecom'],
  [/^prestamo 333/, null, 'prest_inv'], [/cetelem/, null, 'prest_disc'],
  [/cuota servicio alertas|comision/, null, 'comisiones'],
  [/rgro\.tjta\.cajero|reintegro/, null, 'efectivo'],
  [/iberoptica|optica/, null, 'optica'], [/farma|fcia /, null, 'farmacia'],
  [/peluqueria/, null, 'peluqueria'], [/nails factory|estetica/, null, 'belleza'],
  [/fisioterapia|psicolog/, null, 'salud_otros'], [/dentist|dental/, null, 'dentista'],
  [/ikea|leroy|bricomart|bricodepot/, null, 'rep_hogar'],
  [/estacion itv|taller|neumatic/, null, 'rep_coche'],
  [/repsol|waylet|^e\.?s\.? |e1274|gasoleo|gasolina|8263 benicarlo|as la ribera|ballenoil|plenoil/, null, 'combustible'],
  [/tranvia|taxi|uber|autobus|movilidad mmd|zity|parking|^ora |app est\.regulado/, null, 'transporte'],
  [/fundacion canonica stadium/, null, 'socios_stc'],
  [/club dep st casablanca|atletismo alierta|dorsal escolar|deportes play sport/, null, 'extraescolares'],
  [/avaibook/, null, 'campamentos'],
  [/hotel|hostal|parador|villa de calpe|booking|airbnb/, null, 'hoteles'],
  [/calpe|cala moraig/, null, 'viaje_comida'],
  [/dazn/, null, 'dazn'], [/disney/, null, 'disney'], [/amazon prime/, null, 'prime'], [/netf/, null, 'netflix'],
  [/spotify/, null, 'spotify'], [/google play/, null, 'ia'],
  [/primark|lefties|\bzara\b|zara\.com|shein|mango|\bh m$|springfield|newyorker|women secret|megacalzado|vinted|decathlon|gymshark|privalia|kiabi/, null, 'ropa'],
  [/alcampo|mercadona|eroski|carref|^dia |guissona|simply|spar |super ?bazar|fruta|fresque|sultani|panaderia|panderia|frutolandia|eco ?casablanca|martin martin|supermercado|family cash|rosa crema|chocolas|el rincon|lidl|aldi/, null, 'comida'],
  [/just eat|glovo|bar |rest|rtte |cafeteria|kebab|cerveceria|taberna|sushi|vermut|pizza|bodegon|montaditos|cafe|meraki|ginos|amorino|llao|tartine|papa arruga|iberica stadium|seminario|jauja|tarba|selvatik|templo|esquini|ambigu|la santa|don g|sidreria|picoteo|cena|eboca|vending|shingari|decima hostelera|destileria|encina|athletico|japibar|latas|bebidas|torreta|coliseo|pedro cerbuna|mama cristina|la barriga/, null, 'restaurantes'],
  [/cines|eventos aragon|formigal|^gta$|singularu|indigo audiorama|club tiro|club futbol|decimo|entrada$/, null, 'ocio_pablo?'],
  [/amazon|amzn|aliexpress|regalo|cumpleanos|floristeria|libreria|papeleria|copisteria|equipa|hello kitty|visto bueno|carmen yolanda|maria amparo|patricia olaria|dolaka|registro|temu/, null, 'regalos'],
  [/trade republic/, null, 'trade_republic'],
  [/^xtb|xtb s\.a\./, null, 'xtb'], [/^kraken|psd2 payment/, null, 'kraken'], [/finseven/, null, 'coinex'],
  [/^trader$|^prueba$/, null, 'inv_otros'],
];

// Devuelve {categoria, revisar}. `aprendidas` = reglas del hogar (concepto normalizado -> categoría),
// con prioridad: "concepto|importe" > "concepto" > reglas fijas.
export function clasificar(concepto, importe, aprendidas = {}) {
  const n = norm(concepto);
  const kImp = n + '|' + Math.abs(importe).toFixed(2);
  if (aprendidas[kImp]) return { categoria: aprendidas[kImp], revisar: false };
  if (aprendidas[n]) return { categoria: aprendidas[n], revisar: false };
  for (const [re, cond, cat] of R) if (re.test(n) && (!cond || cond(importe))) return { categoria: cat.replace('?', ''), revisar: cat.endsWith('?') };
  // sin regla: los cargos van a "Otros gastos"; los abonos pequeños son reembolsos (Bizum) a repartir
  return { categoria: importe > 0 && importe >= 300 ? 'otros_ing' : 'otros', revisar: true };
}

// Mes contable: nóminas que llegan a final de mes cuentan para el siguiente.
export const MES_SIGUIENTE_DEF = [{ texto: 'nomina de: ayuntamiento', desde: 20 }];
