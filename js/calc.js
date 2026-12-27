// Cálculos del hogar.
// Importes con signo, como en el banco: cargo < 0, abono > 0.
//  - Gasto de una categoría = −(suma de sus importes): un abono en una categoría de gasto (Bizum de vuelta) es un reembolso que lo reduce.
//  - Ahorro real del mes = ingresos − gastos (fijos + variables + discrecionales). La inversión y los traspasos no son gasto.
//  - Liquidez del mes = ahorro − inversión neta.
// Cada movimiento cuenta en su "mes contable" (m.mes) si lo tiene; si no, en el de su fecha.
import { CAT, CATEGORIAS, GRUPOS, grupoDe, esGasto } from './categorias.js';
import { iso, parse, addDias, lunes, ym, r2, hoyIso, MES, MESL, cap, etiquetaSemana } from './util.js';

export const mesDe = m => m.mes || ym(m.fecha);
export const sigMes = k => { const [y, m] = k.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; };
export const antMes = k => { const [y, m] = k.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };
export const etiquetaMesK = k => { const [y, m] = k.split('-').map(Number); return `${cap(MESL[m - 1])} ${y}`; };

export function crearCalc(S) {
  const aj = S.aj;
  const porMes = new Map();      // 'yyyy-mm' -> {cats:{id: suma con signo}, movs:[]}
  for (const m of S.movs) {
    const k = mesDe(m);
    const x = porMes.get(k) || { cats: {}, movs: [] };
    x.cats[m.categoria] = r2((x.cats[m.categoria] || 0) + m.importe);
    x.movs.push(m);
    porMes.set(k, x);
  }
  const ordenar = l => l.sort((a, b) => b.fecha.localeCompare(a.fecha) || (b.ts || 0) - (a.ts || 0));

  // valor "natural" de una categoría: ingresos en positivo, gastos/inversión en positivo cuando sale dinero
  const valorCat = (id, suma) => { const g = grupoDe(id); return g === 'ing' || g === 'neu' ? suma : -suma; };

  function mes(k) {
    const x = porMes.get(k) || { cats: {}, movs: [] };
    const g = Object.fromEntries(GRUPOS.map(gr => [gr.id, 0]));
    const cats = {};
    for (const [id, s] of Object.entries(x.cats)) { const v = r2(valorCat(id, s)); cats[id] = v; g[grupoDe(id)] = r2(g[grupoDe(id)] + v); }
    const ingresos = g.ing, gastos = r2(g.fij + g.var + g.dis), ahorro = r2(ingresos - gastos), inversion = g.inv;
    const pres = id => Number(aj.presupuestos?.[id]) || 0;
    const presGrupo = Object.fromEntries(GRUPOS.map(gr => [gr.id, r2(CATEGORIAS.filter(c => c.g === gr.id).reduce((s, c) => s + pres(c.id), 0))]));
    return { k, cats, grupos: g, ingresos, gastos, ahorro, inversion, liquidez: r2(ahorro - inversion),
      tasa: ingresos > 0 ? ahorro / ingresos : null, movs: ordenar([...x.movs]), pres, presGrupo, revisar: x.movs.filter(m => m.revisar).length };
  }

  const meses = () => [...porMes.keys()].sort();
  function historialMeses() {
    const ks = meses(); if (!ks.length) return [];
    const out = []; let acc = r2(aj.saldoInicial || 0);
    for (let k = ks[0]; k <= ym(hoyIso()); k = sigMes(k)) {
      const x = mes(k); acc = r2(acc + x.ahorro);
      const [y, m] = k.split('-').map(Number);
      out.push({ ...x, acc, label: MES[m - 1], long: etiquetaMesK(k), enCurso: k === ym(hoyIso()) });
    }
    return out;
  }
  function historialAnios() {
    const map = new Map();
    for (const p of historialMeses()) {
      const y = p.k.slice(0, 4), a = map.get(y) || { key: y, label: y, long: y, ingresos: 0, gastos: 0, ahorro: 0, inversion: 0 };
      a.ingresos = r2(a.ingresos + p.ingresos); a.gastos = r2(a.gastos + p.gastos); a.ahorro = r2(a.ahorro + p.ahorro); a.inversion = r2(a.inversion + p.inversion);
      a.enCurso = y === hoyIso().slice(0, 4); map.set(y, a);
    }
    return [...map.values()];
  }

  // ---- capa semanal: gasto del día a día ----
  const esDiario = id => !!aj.diario?.[id];
  const semanalDef = () => Math.round(CATEGORIAS.filter(c => esDiario(c.id)).reduce((s, c) => s + (Number(aj.presupuestos?.[c.id]) || 0), 0) * 12 / 52);
  const presSemanal = () => aj.semanal != null && aj.semanal !== '' ? Number(aj.semanal) : semanalDef();
  function semana(mon) {
    const desde = iso(mon), hasta = iso(addDias(mon, 7));
    const movs = ordenar(S.movs.filter(m => m.fecha >= desde && m.fecha < hasta));
    let g = 0; const cats = {};
    movs.forEach(m => { if (esDiario(m.categoria)) { g -= m.importe; cats[m.categoria] = r2((cats[m.categoria] || 0) - m.importe); } });
    const p = presSemanal();
    return { desde, etiqueta: etiquetaSemana(mon), movs, gastado: r2(g), presupuesto: p, quedan: r2(p - g), cats };
  }
  function historialSemanas(n = 26) {
    const out = []; let d = lunes(new Date());
    const banco = S.movs.reduce((a, m) => m.origen === 'banco' && m.fecha > a ? m.fecha : a, '');
    for (let i = 0; i < n; i++, d = addDias(d, -7)) { const s = semana(d); out.unshift({ ...s, val: s.quedan, label: `${d.getDate()} ${MES[d.getMonth()]}`, long: s.etiqueta + ' ' + d.getFullYear(), enCurso: i === 0, sinDatos: !!banco && s.desde > banco && !s.gastado }); }
    const primera = S.movs.reduce((a, m) => m.fecha < a ? m.fecha : a, hoyIso());
    return out.filter(s => s.desde >= iso(lunes(parse(primera))));
  }

  // ---- ritmo del mes: gasto acumulado día a día frente a la media de los 3 meses completos anteriores ----
  const diasDe = k => { const [y, m] = k.split('-').map(Number); return new Date(y, m, 0).getDate(); };
  function gastoAcumulado(k) {
    const n = diasDe(k), d = Array(n).fill(0), hoy = hoyIso(); let ult = 0;
    for (const m of (porMes.get(k)?.movs || [])) if (esGasto(grupoDe(m.categoria))) {
      const f = k === ym(hoy) && m.fecha > hoy ? hoy : m.fecha;      // cargo del fin de semana con fecha del lunes: cuenta ya
      const i = f < `${k}-01` ? 0 : f.slice(0, 7) > k ? n - 1 : Number(f.slice(8, 10)) - 1;
      d[i] -= m.importe; ult = Math.max(ult, i + 1);
    }
    let a = 0; return { acc: d.map(v => a = r2(a + v)), ult };
  }
  function ritmo() {
    const hoy = hoyIso(), k = ym(hoy), n = diasDe(k);
    const f = S.movs.reduce((a, m) => m.origen === 'banco' && m.fecha > a ? m.fecha : a, ''), banco = f > hoy ? hoy : f;
    const act = gastoAcumulado(k);
    const corte = !banco ? Number(hoy.slice(8)) : ym(banco) === k ? Number(banco.slice(8)) : 0;     // hasta qué día hay datos del banco
    const ant = []; for (let q = antMes(k), j = 0; j < 3; j++, q = antMes(q)) if (porMes.get(q)?.movs.length && (!banco || banco >= `${q}-26`)) ant.push(gastoAcumulado(q).acc);
    const media = ant.length ? Array.from({ length: n }, (_, i) => r2(ant.reduce((s, a) => s + a[Math.min(i, a.length - 1)], 0) / ant.length)) : null;
    // la línea acaba donde acaba el extracto: después solo habría lo apuntado a mano y saldría plana
    return { k, n, banco, corte, nMeses: ant.length, media, actual: act.acc.map((v, i) => i < corte ? v : null) };
  }

  return { ritmo, mes, meses, historialMeses, historialAnios, semana, historialSemanas, presSemanal, semanalDef, esDiario, valorCat };
}

// Mes contable automático para un movimiento importado
export function mesContable(concepto, fecha, reglas, norm) {
  const n = norm(concepto), dia = Number(fecha.slice(8, 10));
  for (const r of reglas || []) if (r.texto && n.includes(norm(r.texto)) && dia >= (Number(r.desde) || 1)) return sigMes(ym(fecha));
  return undefined;
}
