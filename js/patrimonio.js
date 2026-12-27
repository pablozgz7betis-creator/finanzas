// Bloque 2: patrimonio. Plataformas, activos con cantidad y precio, pasivos con amortización, TIR, asignación,
// fotos mensuales del balance y flujo de caja proyectado. Todo se guarda en los ajustes del hogar (aj.*).
import { CAT, grupoDe } from './categorias.js';
import { ym, hoyIso, r2, norm, parse } from './util.js';
import { sigMes, antMes } from './calc.js';

export const PLATAFORMAS = [
  { id: 'lk', nombre: 'Laboral Kutxa', emoji: '🏦', banco: true, cats: [] },
  { id: 'cash', nombre: 'Efectivo en mano', emoji: '💵', cartera: true, cats: [] },
  { id: 'tr', nombre: 'Trade Republic', emoji: '🟢', cats: ['trade_republic'] },
  { id: 'kraken', nombre: 'Kraken', emoji: '🐙', cats: ['kraken'] },
  { id: 'hyperliquid', nombre: 'Hyperliquid', emoji: '💧', cats: ['hyperliquid'] },
  { id: 'xtb', nombre: 'XTB', emoji: '📈', cats: ['xtb', 'etfs'] },
];
export const PLAT = Object.fromEntries(PLATAFORMAS.map(p => [p.id, p]));
export const CLASES = [
  { id: 'efectivo', nombre: 'Efectivo' }, { id: 'fe', nombre: 'Fondo de emergencia' },
  { id: 'tradfi', nombre: 'TradFi (acciones, ETFs)' }, { id: 'cripto', nombre: 'Cripto' },
  { id: 'materias', nombre: 'Materias primas (oro, plata)' }, { id: 'inmob', nombre: 'Inmobiliario' },
];
export const CLASE = Object.fromEntries(CLASES.map(c => [c.id, c]));
// Reparto objetivo de lo INVERTIDO (el efectivo va aparte y se mide en meses de gastos cubiertos)
export const ASIG_DEF = { tradfi: 30, cripto: 60, materias: 10, inmob: 0 };
export const FE_DEF = { meses: 3 };   // meta = meses × gasto medio de los 3 últimos meses completos
export const FLUJO_DEF = { aporteInv: 400, objLiquido: 545, objTotal: 945 };

// Balance patrimonial del Excel (abr–ago 2026) como historial de partida
export const FOTOS_EXCEL = {
  '2026-04': { efectivo: 2300, cripto: 3500, tradfi: 200, fe: 0, materias: 0, inmob: 0, pasivos: 4596 },
  '2026-05': { efectivo: 4000, cripto: 3900, tradfi: 200, fe: 0, materias: 0, inmob: 0, pasivos: 4328.3 },
  '2026-06': { efectivo: 4200, cripto: 3900, tradfi: 200, fe: 0, materias: 0, inmob: 0, pasivos: 4060.6 },
  '2026-07': { efectivo: 2500, cripto: 4100, tradfi: 800, fe: 500, materias: 0, inmob: 0, pasivos: 3792.9 },
  '2026-08': { efectivo: 1700, cripto: 8400, tradfi: 1000, fe: 500, materias: 0, inmob: 0, pasivos: 3525.2 },
};
// Préstamo de inversión: son tres préstamos que se cobran juntos (133,85 + 67,37 + 66,48 = 267,70 €/mes)
export const PASIVOS_DEF = [
  { id: 'prest_inv', nombre: 'Préstamo inversión', cuota: 267.70, pendiente: 3525.20, aFecha: '2026-08-31', tae: 6.7, buscar: '3334628454, 3334628993, 3334629484' },
  { id: 'prest_1500', nombre: 'Préstamo 1.500 € (nov 2026)', cuota: 66.82, pendiente: 1500, aFecha: '2026-11-11', tae: 6.7, buscar: '3334632420' },
];
export const netoFoto = f => r2((f.efectivo || 0) + (f.fe || 0) + (f.cripto || 0) + (f.tradfi || 0) + (f.materias || 0) + (f.inmob || 0) - (f.pasivos || 0));

// ---------------- precios ----------------
// Cripto: CoinGecko en vivo (sin clave). Bolsa: precios.json, que actualiza una GitHub Action desde Yahoo Finance.
const PKEY = 'finanzas-precios';
const VIGENCIA = 5 * 60e3;       // no se vuelve a pedir un precio con menos de 5 minutos
// cg/cgT: precio y hora de cada cripto · yf/yfTs: precios de bolsa y hora a la que se consultaron · err: último fallo de cada fuente
const VACIO = () => ({ cg: {}, cgT: {}, yf: {}, yfTs: null, idx: null, err: {} });
let precios = (() => { try { return { ...VACIO(), ...JSON.parse(localStorage.getItem(PKEY)), err: {} }; } catch (e) { return VACIO(); } })();
let yfPedido = 0, idxPedido = 0;
export const getPrecios = () => precios;
const idsCripto = activos => [...new Set(activos.filter(a => a.tipo === 'cripto' && a.cgId).map(a => a.cgId))];
// hora del precio de cripto más antiguo de los que tienes (null si falta alguno)
export function horaCripto(activos) {
  const ts = idsCripto(activos).map(id => precios.cgT[id] || 0);
  return ts.length && Math.min(...ts) > 0 ? Math.min(...ts) : null;
}
// ¿son recientes los precios de todas tus criptos? (para no guardar la foto del mes con precios viejos)
export const criptoAlDia = activos => idsCripto(activos).every(id => Date.now() - (precios.cgT[id] || 0) < 60 * 60e3);
// Pide solo lo que haga falta. Devuelve true si ha cambiado algo que haya que volver a pintar.
export async function actualizarPrecios(activos, forzar = false) {
  const ids = idsCripto(activos).filter(id => forzar || Date.now() - (precios.cgT[id] || 0) > VIGENCIA);
  const tareas = []; let cambio = false;
  if (ids.length) tareas.push((async () => {
    try {
      const r = await fetch(`https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(ids.join(','))}&vs_currencies=eur`);
      if (!r.ok) throw new Error(r.status === 429 ? 'demasiadas consultas seguidas' : 'error ' + r.status);
      const j = await r.json();
      for (const id of ids) if (j[id]?.eur != null) { precios.cg[id] = j[id].eur; precios.cgT[id] = Date.now(); }
      precios.err.cripto = null;
    } catch (e) { precios.err.cripto = e instanceof TypeError ? 'sin conexión o bloqueado por el navegador' : e.message; }
    cambio = true;
  })());
  if (forzar || Date.now() - yfPedido > VIGENCIA) tareas.push((async () => {
    try {
      const r = await fetch(`precios.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!r.ok) throw new Error('error ' + r.status);
      const j = await r.json();
      yfPedido = Date.now(); precios.err.bolsa = null;
      if (j?.precios && (j.ts || '') > (precios.yfTs || '')) { precios.yf = j.precios; precios.yfTs = j.ts; cambio = true; }
    } catch (e) { precios.err.bolsa = 'no se pudo leer'; }
  })());
  // histórico diario del ETF mundial (lo escribe la misma tarea de GitHub); cambia una vez al día
  if (forzar || Date.now() - idxPedido > 6 * 3600e3) tareas.push((async () => {
    try {
      const r = await fetch('indice.json', { cache: 'no-cache' }); if (!r.ok) return;
      const j = await r.json(); idxPedido = Date.now();
      if (j?.cierres && JSON.stringify(j) !== JSON.stringify(precios.idx)) { precios.idx = j; cambio = true; }
    } catch (e) { /* sin índice, la gráfica sale sin esa línea */ }
  })());
  await Promise.all(tareas);
  if (cambio) try { const { err, ...g } = precios; localStorage.setItem(PKEY, JSON.stringify(g)); } catch (e) { }
  return cambio;
}
export async function buscarCripto(q) {
  const r = await fetch(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(q)}`);
  if (!r.ok) throw new Error('CoinGecko no responde');
  return ((await r.json()).coins || []).slice(0, 8).map(c => ({ id: c.id, simbolo: c.symbol, nombre: c.name, rank: c.market_cap_rank }));
}
export function precioActivo(a) {
  if (a.tipo === 'cripto') return precios.cg[a.cgId] ?? (a.precioManual || null);
  if (a.tipo === 'bolsa') return precios.yf[a.ticker]?.eur ?? (a.precioManual || null);
  return null;
}
export function valorActivo(a) {
  if (a.tipo === 'efectivo' || a.tipo === 'manual') return r2(a.valor || 0);
  const p = precioActivo(a);
  return p == null ? null : r2((a.cantidad || 0) * p);
}
export const claseActivo = a => a.fe ? 'fe' : a.clase || (a.tipo === 'cripto' ? 'cripto' : a.tipo === 'bolsa' ? 'tradfi' : 'efectivo');

// ---------------- cálculos ----------------
export function crearPatrimonio(S, C) {
  const aj = S.aj;
  const activos = aj.activos || [];
  const pasivos = aj.pasivos || PASIVOS_DEF;

  // Saldo del banco al final de una fecha; sin fecha, el de ahora. El de ahora incluye los cargos con fecha contable futura:
  // en fin de semana el banco pone los del sábado y el domingo con fecha del lunes, pero ya los ha descontado.
  // Referencia: aj.banco, el saldo de la línea más nueva del último extracto importado (es el del banco, sin interpretar nada).
  // Para otras fechas se suman o restan los movimientos que hay entre medias.
  // El saldo guardado en cada movimiento no sirve por sí solo: si el banco mete o reordena cargos de un día que ya estaba
  // importado, esas líneas se quedan con el saldo antiguo.
  function saldoBanco(hasta = '9999-12-31') {
    const tope = f => f > hoyIso() ? hoyIso() : f;          // para enseñar: nunca una fecha futura
    const todos = S.movs.filter(m => m.origen === 'banco'), bm = todos.filter(m => m.fecha <= hasta);
    if (!bm.length) return null;
    const ult = bm.reduce((a, m) => m.fecha > a ? m.fecha : a, ''), ref = aj.banco;
    if (ref && ref.saldo != null) {
      let s = ref.saldo;
      for (const m of todos) if (m.fecha > ref.fecha && m.fecha <= hasta) s += m.importe; else if (m.fecha <= ref.fecha && m.fecha > hasta) s -= m.importe;
      return { saldo: r2(s), fecha: tope(hasta >= ref.fecha && ref.fecha > ult ? ref.fecha : ult) };
    }
    // sin referencia (extractos importados antes de guardarla)
    const cierre = l => { const previos = new Set(l.map(m => r2(m.saldo - m.importe))); return (l.find(m => !previos.has(r2(m.saldo))) || l[0]).saldo; };
    const lote = m => Math.floor((m.lote || m.ts || 0) / 600000), dia = bm.filter(m => m.fecha === ult && m.saldo != null);
    const nuevo = todos.reduce((a, m) => Math.max(a, lote(m)), 0), hayDespues = todos.some(m => m.fecha > ult);
    if (dia.length && dia.every(m => lote(m) === lote(dia[0])) && (hayDespues || lote(dia[0]) === nuevo)) return { saldo: cierre(dia), fecha: tope(ult) };
    // el último día mezcla extractos: se parte del saldo del primer día y se suman todos los movimientos
    const pri = bm.reduce((a, m) => m.fecha < a ? m.fecha : a, '9999'), dia0 = bm.filter(m => m.fecha === pri && m.saldo != null);
    if (!dia0.length) return dia.length ? { saldo: cierre(dia), fecha: tope(ult) } : null;
    return { saldo: r2(cierre(dia0) + bm.filter(m => m.fecha > pri).reduce((s, m) => s + m.importe, 0)), fecha: tope(ult) };
  }

  // Efectivo en mano (cartera): punto de partida que fijas al cuadrar + lo apuntado a mano (no pasa por el banco)
  // + las retiradas del cajero. Lo gastado en efectivo sin apuntar aparece al cuadrar.
  function cartera() {
    const base = aj.cartera || null;
    const desde = base?.fecha || '0000-00-00';
    let manual = 0, cajero = 0, n = 0;
    for (const m of S.movs) {
      if (m.origen === 'manual' || m.origen === 'recurrente') {
        // lo apuntado el mismo día del cuadre cuenta si se apuntó después de cuadrar
        if (base && (m.fecha < desde || (m.fecha === desde && (m.ts || 0) <= (base.ts || 0)))) continue;
        manual += m.importe; n++;
      } else if (m.origen === 'banco' && m.categoria === 'efectivo' && (!base || m.fecha > desde)) { cajero -= m.importe; n++; }
    }
    return { base, saldo: r2((base?.valor || 0) + manual + cajero), manual: r2(manual), cajero: r2(cajero), n };
  }

  function porPlataforma() {
    const banco = saldoBanco(), cart = cartera();
    return PLATAFORMAS.map(p => {
      const acts = activos.filter(a => a.plat === p.id).map(a => ({ ...a, valor: valorActivo(a), precio: precioActivo(a) }));
      let valor = r2(acts.reduce((s, a) => s + (a.valor || 0), 0));
      if (p.banco && banco) valor = r2(valor + banco.saldo);
      if (p.cartera) valor = r2(valor + cart.saldo);
      const sinPrecio = acts.filter(a => a.valor == null).length;
      // aportado neto desde el banco (todos los meses importados)
      const aportado = p.cats.length ? r2(-S.movs.filter(m => p.cats.includes(m.categoria)).reduce((s, m) => s + m.importe, 0)) : null;
      return { ...p, activos: acts, valor, sinPrecio, aportado, banco: p.banco ? banco : null, cart: p.cartera ? cart : null };
    });
  }

  function porClase() {
    const t = Object.fromEntries(CLASES.map(c => [c.id, 0]));
    const b = saldoBanco(); if (b) t.efectivo += b.saldo;
    t.efectivo = r2(t.efectivo + cartera().saldo);
    for (const a of activos) { const v = valorActivo(a); if (v != null) t[claseActivo(a)] = r2(t[claseActivo(a)] + v); }
    return t;
  }

  // ---- pasivos: amortización francesa con los pagos reales encontrados en el banco ----
  function estadoPasivo(p, hastaK = null) {
    // pagos encontrados en el banco: por el texto del recibo o, si no se ha puesto, por "PRESTAMO" + importe igual a la cuota
    const tokens = String(p.buscar || '').split(',').map(x => norm(x)).filter(Boolean);
    const esPago = m => tokens.length ? tokens.some(t => norm(m.concepto).includes(t))
      : (p.cuota > 0 && /prestamo|cuota|recibo prest/.test(norm(m.concepto)) && Math.abs(-m.importe - p.cuota) < 0.06);
    const pagos = {};
    for (const m of S.movs) if (m.importe < 0 && esPago(m)) pagos[ym(m.fecha)] = r2((pagos[ym(m.fecha)] || 0) - m.importe);
    const ultimoPagoBanco = Object.keys(pagos).sort().pop() || null;
    const i = p.tae ? Math.pow(1 + p.tae / 100, 1 / 12) - 1 : 0;
    let pend = Number(p.pendiente) || 0, intereses = 0, pagadaEn = null;
    const hoyK = ym(hoyIso()), limite = hastaK && hastaK < hoyK ? hastaK : hoyK;
    for (let k = sigMes(ym(p.aFecha)); k <= limite && pend > 0.005; k = sigMes(k)) {
      const pagado = (k > ym(p.aFecha) ? pagos[k] : undefined) ?? (k < hoyK && p.cuota ? p.cuota : 0);
      if (!pagado) continue;
      const int = pend * i; intereses += int; pend = Math.max(0, pend - (pagado - int));
      if (pend <= 0.005) pagadaEn = k;
    }
    // proyección hasta el final: último mes de pago (fin) e intereses que quedan
    let fin = pagadaEn, futuro = 0, meses = 0, sim = pend, nunca = false;
    if (p.cuota > 0 && sim > 0.005) {
      let k2 = pagos[hoyK] ? sigMes(hoyK) : hoyK;
      while (sim > 0.005 && meses < 600) {
        const int = sim * i; if (p.cuota <= int) { nunca = true; break; }
        futuro += int; sim -= (p.cuota - int); meses++; fin = k2; k2 = sigMes(k2);
      }
    }
    // incoherencia: según los datos ya estaría pagada, pero el banco la sigue cobrando después
    const incoherente = pagadaEn && ultimoPagoBanco && ultimoPagoBanco > pagadaEn ? ultimoPagoBanco : null;
    return { ...p, pendienteHoy: r2(pend), interesesPagados: r2(intereses), interesesFuturos: r2(futuro), mesesRestantes: meses,
      fin: nunca ? null : fin, nunca, _pagos: pagos, pagada: pend <= 0.005, pagadaEn, ultimoPagoBanco, incoherente, pagosDetectados: Object.keys(pagos).length,
      costeAnual: r2(pend * (p.tae || 0) / 100), sinTae: p.tae == null || p.tae === '' };
  }
  // deudas pendientes al final de un mes pasado (estimación con los pagos del banco o la cuota)
  // Para meses anteriores a la fecha del pendiente se reconstruye hacia atrás con los pagos del banco;
  // si no hay ningún pago de ese préstamo hasta ese mes, se entiende que aún no existía.
  function pendienteEn(p, k) {
    if (k >= ym(p.aFecha)) return estadoPasivo(p, k).pendienteHoy;
    const e = estadoPasivo(p), pagos = e._pagos || {};
    if (!Object.keys(pagos).some(m => m <= k)) return 0;
    const i = p.tae ? Math.pow(1 + p.tae / 100, 1 / 12) - 1 : 0;
    let pend = Number(p.pendiente) || 0;
    for (let m = antMes(ym(p.aFecha)); m > k; m = antMes(m)) pend = (pend + (pagos[m] ?? p.cuota ?? 0)) / (1 + i);
    return r2(pend);
  }
  const deudasEn = k => r2(pasivos.filter(p => !p.cerrado).reduce((s, p) => s + pendienteEn(p, k), 0));
  const estadoPasivos = () => pasivos.filter(p => !p.cerrado).map(estadoPasivo).filter(p => p.pendienteHoy > 0.005 || !p.fin);

  function resumen() {
    const cl = porClase(), ps = estadoPasivos();
    const totalPasivos = r2(ps.reduce((s, p) => s + p.pendienteHoy, 0));
    const activosTot = r2(Object.values(cl).reduce((s, v) => s + v, 0));
    return { clases: cl, pasivos: ps, totalPasivos, activos: activosTot, neto: r2(activosTot - totalPasivos) };
  }

  // gasto medio de los últimos 3 meses completos
  function gastoMedio() {
    let k = antMes(ym(hoyIso())), n = 0, s = 0;
    for (let j = 0; j < 3; j++, k = antMes(k)) { const x = C.mes(k); if (x.movs.length) { s += x.gastos; n++; } }
    return n ? r2(s / n) : 0;
  }

  function asignacion() {
    const cl = porClase(), obj = { ...ASIG_DEF, ...(aj.asignacion || {}) };
    const inv = r2(cl.tradfi + cl.cripto + cl.materias + cl.inmob);
    const filas = ['tradfi', 'cripto', 'materias', 'inmob'].map(id => {
      const pct = inv > 0 ? cl[id] / inv * 100 : 0, o = Number(obj[id]) || 0;
      return { id, nombre: CLASE[id].nombre, valor: cl[id], pct, obj: o, ajuste: r2(o / 100 * inv - cl[id]) };
    });
    const gm = gastoMedio(), fe = { ...FE_DEF, ...(aj.fe || {}) };
    return { inv, filas, sumaObj: filas.reduce((s, f) => s + f.obj, 0), efectivo: cl.efectivo, fe: cl.fe, feMeses: Number(fe.meses) || 3, feMeta: r2((Number(fe.meses) || 3) * gm),
      gastoMedio: gm, mesesCubiertos: gm > 0 ? (cl.efectivo + cl.fe) / gm : null };
  }

  // ---- TIR (rentabilidad anual por dinero) de todo lo que está fuera del banco ----
  function tir() {
    const fotos = aj.fotos || FOTOS_EXCEL;
    const ks = Object.keys(fotos).sort();
    if (!ks.length) return null;
    const k0 = ks[0], f0 = fotos[k0];
    const ini = r2((f0.cripto || 0) + (f0.tradfi || 0) + (f0.fe || 0) + (f0.materias || 0) + (f0.inmob || 0));
    const fechaIni = finMes(k0);
    const flujos = [{ t: fechaIni, v: -ini }];
    for (const m of S.movs) if (grupoDe(m.categoria) === 'inv' && m.fecha > fechaIni) flujos.push({ t: m.fecha, v: m.importe });
    const cl = porClase();
    const valorHoy = r2(cl.cripto + cl.tradfi + cl.fe + cl.materias + cl.inmob);
    flujos.push({ t: hoyIso(), v: valorHoy });
    const aportado = r2(-flujos.slice(0, -1).reduce((s, f) => s + f.v, 0));
    return { flujos, desde: k0, inicial: ini, aportado, valorHoy, ganancia: r2(valorHoy - aportado), tir: xirr(flujos), faltanPrecios: activos.some(a => valorActivo(a) == null) };
  }

  // ---- lo metido frente a lo que vale, mes a mes, y qué valdría lo mismo en un ETF mundial ----
  // Empieza en el primer balance guardado: lo que ya valía entonces cuenta como metido.
  function inversion() {
    const t = tir(); if (!t) return null;
    const fotos = aj.fotos || FOTOS_EXCEL, hoyK = ym(hoyIso()), eje = [];
    for (let k = t.desde; k <= hoyK; k = sigMes(k)) eje.push(k);
    const aport = t.flujos.slice(1, -1).map(f => ({ f: f.t, v: -f.v })).sort((a, b) => a.f.localeCompare(b.f));
    const hasta = k => k === hoyK ? hoyIso() : finMes(k);
    const metido = eje.map(k => r2(t.inicial + aport.filter(a => a.f <= hasta(k)).reduce((s, a) => s + a.v, 0)));
    const valor = eje.map(k => { if (k === hoyK) return activos.length ? t.valorHoy : null; const f = fotos[k]; return f ? r2((f.cripto || 0) + (f.tradfi || 0) + (f.fe || 0) + (f.materias || 0) + (f.inmob || 0)) : null; });
    let indice = null; const ds = precios.idx?.cierres ? Object.keys(precios.idx.cierres).sort() : [];
    if (ds.length && ds[0] <= finMes(t.desde)) {
      const cierre = f => { let c = null; for (const d of ds) { if (d > f) break; c = precios.idx.cierres[d]; } return c; };
      const serie = eje.map(k => r2(cierre(hasta(k)) * (t.inicial / cierre(finMes(t.desde)) + aport.filter(a => a.f <= hasta(k)).reduce((s, a) => s + a.v / cierre(a.f), 0))));
      const v = serie[serie.length - 1];
      indice = { nombre: precios.idx.nombre, serie, valorHoy: v, tir: xirr([...t.flujos.slice(0, -1), { t: hoyIso(), v }]) };
    }
    return { ...t, eje, metido, valor, indice, hayValor: activos.length > 0 };
  }

  return { inversion, cartera, deudasEn, saldoBanco, porPlataforma, porClase, estadoPasivo, estadoPasivos, resumen, asignacion, tir, gastoMedio };
}

export const finMes = k => { const [y, m] = k.split('-').map(Number); return `${k}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`; };

export function xirr(flujos) {
  if (flujos.length < 2 || !flujos.some(f => f.v > 0) || !flujos.some(f => f.v < 0)) return null;
  const t0 = parse(flujos[0].t).getTime();
  const anios = f => (parse(f.t).getTime() - t0) / (365.25 * 864e5);
  if (anios(flujos[flujos.length - 1]) < 1 / 12) return null;
  const vpn = r => flujos.reduce((s, f) => s + f.v / Math.pow(1 + r, anios(f)), 0);
  let lo = -0.99, hi = 10, flo = vpn(lo), fhi = vpn(hi);
  if (flo * fhi > 0) return null;
  for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2, fm = vpn(mid); if (Math.abs(fm) < 1e-7) return mid; if (flo * fm < 0) { hi = mid; } else { lo = mid; flo = fm; } }
  return (lo + hi) / 2;
}

// ---- foto automática del mes en curso (se va actualizando y queda fija al cambiar de mes) ----
export function fotoActual(P) {
  const r = P.resumen(), c = r.clases, b = P.saldoBanco();
  return { banco: b ? b.saldo : 0, bancoFecha: b ? b.fecha : null, efectivo: c.efectivo, fe: c.fe, cripto: c.cripto, tradfi: c.tradfi, materias: c.materias, inmob: c.inmob, pasivos: r.totalPasivos, origen: 'auto', ts: Date.now() };
}

// ---- flujo de caja: real hasta el mes en curso y proyección después ----
export function flujoAnual(S, C, anio) {
  const aj = S.aj, par = { ...FLUJO_DEF, ...(aj.flujo || {}) };
  const hoyK = ym(hoyIso());
  // media de los 3 últimos meses completos con datos
  let k = antMes(hoyK), n = 0, si = 0, sg = 0;
  for (let j = 0; j < 3; j++, k = antMes(k)) { const x = C.mes(k); if (x.movs.length) { si += x.ingresos; sg += x.gastos; n++; } }
  const medI = n ? si / n : 0, medG = n ? sg / n : 0;
  const filas = []; let accT = 0, accL = 0;
  for (let m = 1; m <= 12; m++) {
    const key = `${anio}-${String(m).padStart(2, '0')}`;
    let ing, gas, inv, real = key <= hoyK;
    if (real) { const x = C.mes(key); ing = x.ingresos; gas = x.gastos; inv = x.inversion; }
    else { ing = medI; gas = medG; inv = Number(par.aporteInv) || 0; }
    const flujo = r2(ing - gas), liq = r2(flujo - inv);
    accT = r2(accT + flujo); accL = r2(accL + liq);
    const objT = r2((Number(par.objTotal) || 0) * m), objL = r2((Number(par.objLiquido) || 0) * m);
    filas.push({ k: key, real, enCurso: key === hoyK, ingresos: r2(ing), gastos: r2(gas), flujo, inversion: r2(inv), liquidez: liq, accTotal: accT, objTotal: objT, desvTotal: r2(accT - objT), accLiq: accL, objLiq: objL, desvLiq: r2(accL - objL) });
  }
  return { filas, par, medI: r2(medI), medG: r2(medG) };
}

// ---- buscar acciones/ETFs por nombre (Twelve Data, búsqueda pública) y traducir al ticker de Yahoo ----
const SUFIJO = {
  XNAS: '', XNYS: '', ARCX: '', BATS: '', XASE: '', XNGS: '', XNMS: '', XNCM: '', OTCM: '', XOTC: '', PINX: '', OTC: '',
  XETR: '.DE', XFRA: '.F', XSTU: '.SG', XMUN: '.MU', XDUS: '.DU', XBER: '.BE', XHAM: '.HM',
  XMAD: '.MC', BMEX: '.MC', XAMS: '.AS', XPAR: '.PA', XBRU: '.BR', XLIS: '.LS', XMIL: '.MI', MTAA: '.MI', ETFP: '.MI',
  XLON: '.L', XSWX: '.SW', XVTX: '.SW', XSTO: '.ST', XCSE: '.CO', XHEL: '.HE', XOSL: '.OL', XWBO: '.VI', XDUB: '.IR',
  XTSE: '.TO', XHKG: '.HK', XTKS: '.T', XASX: '.AX', XWAR: '.WA', XPRA: '.PR',
};
const PREF = ['XMAD', 'BMEX', 'XETR', 'XNAS', 'XNYS', 'XAMS', 'XPAR', 'XMIL', 'XLON'];
export async function buscarBolsa(q) {
  const r = await fetch(`https://api.twelvedata.com/symbol_search?symbol=${encodeURIComponent(q)}&outputsize=30`);
  if (!r.ok) throw new Error('El buscador no responde');
  const j = await r.json();
  if (j.status === 'error') throw new Error(j.message || 'El buscador no responde');
  return (j.data || []).filter(x => /stock|etf|fund|common|depositary/i.test(x.instrument_type || 'stock'))
    .map(x => {
      const suf = SUFIJO[x.mic_code];
      let sym = String(x.symbol);
      if (x.mic_code === 'XHKG') sym = sym.padStart(4, '0');
      return { nombre: x.instrument_name, simbolo: x.symbol, bolsa: x.exchange, mic: x.mic_code, pais: x.country, moneda: x.currency, tipo: x.instrument_type,
        yahoo: suf == null ? null : (sym.replace(/\//g, '-') + suf) };
    })
    .sort((a, b) => (a.yahoo ? 0 : 1) - (b.yahoo ? 0 : 1) || (PREF.indexOf(a.mic) + 1 || 99) - (PREF.indexOf(b.mic) + 1 || 99))
    .slice(0, 12);
}
