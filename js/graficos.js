// Gráficas SVG con los valores de los dos ejes. Al tocar (o pasar el ratón) se lee el dato exacto: ver .hit / data-t en app.js.
import { esc, fmt, estaOculto } from './util.js';

const W = 340, CH = 6.1, DER = 8, ARR = 16, ABJ = 18;     // ancho del dibujo, ancho de un carácter del eje y márgenes
const eje = v => estaOculto() ? '•••' : Math.round(v).toLocaleString('es-ES', { useGrouping: 'always' });

// valores redondos que cubren [mn, mx]
export function marcas(mn, mx, n = 4) {
  const bruto = Math.max((mx - mn) / n, 1), p = 10 ** Math.floor(Math.log10(bruto));
  const paso = [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= bruto - 1e-9 && (x >= 5 || Number.isInteger(x)));
  const out = [];
  for (let i = Math.floor(mn / paso + 1e-9); i <= Math.ceil(mx / paso - 1e-9); i++) out.push(i * paso);
  if (out.length < 2) out.push(out[0] + paso);
  return out;
}
function marco(mn, mx, alto, etqs, enCentro, ticks) {
  const ys = marcas(mn, mx, alto < 130 ? 3 : 4), y0 = ys[0], y1 = ys[ys.length - 1];
  const izq = Math.max(...ys.map(v => eje(v).length), 2) * CH + 7, n = etqs.length;
  const X = i => enCentro ? izq + (i + 0.5) * (W - izq - DER) / n : izq + 3 + i * (W - izq - DER - 3) / Math.max(1, n - 1);
  const Y = v => ARR + (y1 - v) / (y1 - y0) * (alto - ARR - ABJ);
  let g = `<text x="${izq - 5}" y="8" text-anchor="end">€</text>` + ys.map(v => `<line x1="${izq}" x2="${W - DER}" y1="${Y(v)}" y2="${Y(v)}" class="${v === 0 ? 'cero' : 'rej'}"/><text x="${izq - 5}" y="${Y(v) + 3.5}" text-anchor="end">${eje(v)}</text>`).join('');
  // eje X: las etiquetas que quepan, contando desde la última
  const ancho = Math.max(...etqs.map(e => e.length), 1) * CH + 5, paso = Math.max(1, Math.ceil(ancho / (Math.abs(X(1) - X(0)) || W)));
  etqs.forEach((e, i) => {
    if (ticks ? !ticks.includes(i) : (n - 1 - i) % paso) return;
    const w = e.length * CH / 2, x = X(i), an = x + w > W ? 'end' : x - w < 0 ? 'start' : 'middle';
    g += `<text x="${an === 'end' ? W : an === 'start' ? 0 : x}" y="${alto - 4}" text-anchor="${an}">${esc(e)}</text>`;
  });
  return { X, Y, izq, y0, y1, g, slot: (W - izq - DER) / n };
}
const zonas = (n, M, alto, textos, enCentro) => textos.map((t, i) => {
  const an = enCentro ? M.slot : (W - M.izq - DER) / Math.max(1, n - 1);
  return t ? `<rect class="hit" x="${M.X(i) - an / 2}" y="0" width="${an}" height="${alto}" data-t="${esc(t)}"/>` : '';
}).join('');
const svg = (alto, titulo, dentro) => `<svg class="graf" viewBox="0 0 ${W} ${alto}" width="100%" role="img" aria-label="${esc(titulo)}">${dentro}</svg>`;

// datos: [{l, v, v2?, cur?, t?}] · color fijo o, si no se da, verde/rojo según el signo · v2 = segunda barra al lado, en color2
export function barrasSVG(datos, { alto = 170, titulo = '', color = null, color2 = null, ticks = null } = {}) {
  const vs = datos.flatMap(d => color2 ? [d.v, d.v2] : [d.v]), M = marco(Math.min(0, ...vs), Math.max(0, ...vs), alto, datos.map(d => d.l), true, ticks);
  const an = Math.min(24, Math.max(2, M.slot * (color2 ? 0.38 : 0.72))), z = M.Y(0);
  const una = (v, x, c, cur) => {
    if (Math.abs(v) < 0.005) return '';
    const h = Math.max(1.5, Math.abs(M.Y(v) - z)), r = Math.min(4, an / 2, h), s = v >= 0 ? -1 : 1, y = z + s * h;
    return `<path d="M${x},${z}V${y - s * r}Q${x},${y} ${x + r},${y}H${x + an - r}Q${x + an},${y} ${x + an},${y - s * r}V${z}Z" fill="${c || (v >= 0 ? 'var(--green)' : 'var(--red)')}"${cur ? ' fill-opacity=".5"' : ''}/>`;
  };
  const b = datos.map((d, i) => color2 ? una(d.v, M.X(i) - an - 0.75, color, d.cur) + una(d.v2, M.X(i) + 0.75, color2, d.cur) : una(d.v, M.X(i) - an / 2, color, d.cur)).join('');
  return svg(alto, titulo, M.g + b + zonas(datos.length, M, alto, datos.map(d => d.t || `${d.l}: ${fmt(d.v)}`), true));
}
// etqs: textos del eje X · series: [{nombre, v:[número|null], color, dash?, fino?}] · hoy: índice con línea vertical
export function lineasSVG(etqs, series, { alto = 160, titulo = '', ticks = null, desdeCero = false, area = false, hoy = -1, largas = null } = {}) {
  const vs = series.flatMap(s => s.v).filter(v => v != null); if (!vs.length) return '';
  let mn = Math.min(...vs), mx = Math.max(...vs);
  if (desdeCero || (mn > 0 && mn < mx * 0.5)) mn = Math.min(0, mn);
  if (mx < 0 && mx > mn * 0.5) mx = 0;
  if (mn === mx) { mn -= 50; mx += 50; }
  const M = marco(mn, mx, alto, etqs, false, ticks);
  let g = M.g;
  if (hoy >= 0) g += `<line x1="${M.X(hoy)}" x2="${M.X(hoy)}" y1="${ARR}" y2="${alto - ABJ}" class="hoy"/><text x="${M.X(hoy)}" y="8" text-anchor="${hoy > etqs.length - 3 ? 'end' : 'middle'}">hoy</text>`;
  for (const s of series) {
    const ps = s.v.map((v, i) => v == null ? null : [M.X(i), M.Y(v)]).filter(Boolean); if (!ps.length) continue;
    const pts = ps.map(p => p.map(n => n.toFixed(1)).join(',')).join(' ');
    if (area && !s.dash && M.y0 <= 0 && M.y1 >= 0) g += `<polygon points="${ps[0][0]},${M.Y(0)} ${pts} ${ps[ps.length - 1][0]},${M.Y(0)}" fill="${s.color}" fill-opacity=".1"/>`;
    g += `<polyline points="${pts}" fill="none" stroke="${s.color}" stroke-width="${s.dash || s.fina ? 1.6 : 2.4}" stroke-linejoin="round" stroke-linecap="round"${s.dash ? ` stroke-dasharray="${s.dash}"` : ''}/>`;
    if (!s.dash && s.v.slice(s.v.findIndex(v => v != null)).some((v, i, a) => v == null && a.slice(i).some(x => x != null))) g += ps.slice(0, -1).map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="2.5" fill="${s.color}"/>`).join('');     // faltan meses en medio: marcar los que son datos
    if (!s.dash) g += `<circle cx="${ps[ps.length - 1][0]}" cy="${ps[ps.length - 1][1]}" r="4" fill="${s.color}" stroke="var(--card)" stroke-width="2"/>`;
  }
  const txt = etqs.map((e, i) => { const l = series.filter(s => s.v[i] != null).map(s => series.length > 1 ? `${s.nombre}: ${fmt(s.v[i])}` : fmt(s.v[i])); return l.length ? `${(largas || etqs)[i]}\n${l.join('\n')}` : ''; });
  return svg(alto, titulo, g + zonas(etqs.length, M, alto, txt, false));
}
// Dos barras horizontales con la misma escala en €: filas = [{nombre, partes: [{nombre, v, color}]}]
export function filasSVG(filas, { titulo = '' } = {}) {
  const mx = Math.max(1, ...filas.map(f => f.partes.reduce((s, p) => s + p.v, 0))), ts = marcas(0, mx, 4), tope = ts[ts.length - 1];
  const izq = Math.max(...filas.map(f => f.nombre.length)) * CH + 8, alto = filas.length * 30 + 22, X = v => izq + v / tope * (W - izq - 16);
  let g = ts.map(v => `<line x1="${X(v)}" x2="${X(v)}" y1="2" y2="${alto - 18}" class="${v ? 'rej' : 'cero'}"/><text x="${X(v)}" y="${alto - 4}" text-anchor="middle">${eje(v)}</text>`).join('');
  filas.forEach((f, j) => {
    let a = 0; const y = 6 + j * 30;
    g += `<text x="${izq - 6}" y="${y + 14}" text-anchor="end">${esc(f.nombre)}</text>`;
    for (const p of f.partes) if (p.v > 0) {
      const x0 = X(a), x1 = X(a + p.v); a += p.v;
      g += `<rect x="${x0 + 1}" y="${y}" width="${Math.max(1, x1 - x0 - 2)}" height="20" rx="3" fill="${p.color}"/><rect class="hit" x="${x0}" y="${y - 4}" width="${x1 - x0}" height="28" data-t="${esc(`${p.nombre}\n${fmt(p.v)}`)}"/>`;
    }
  });
  return svg(alto, titulo, g);
}

// Línea pequeña sin ejes para resúmenes
export function chispaSVG(vs, color = 'var(--acc)') {
  const v = vs.filter(x => x != null); if (v.length < 2) return '';
  const mn = Math.min(...v), mx = Math.max(...v), X = i => 4 + i * 102 / (v.length - 1), Y = y => 34 - (y - mn) / (mx - mn || 1) * 28;
  return `<svg class="chispa" viewBox="0 0 112 40" width="112" height="40" aria-hidden="true"><polyline points="${v.map((y, i) => `${X(i)},${Y(y)}`).join(' ')}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${X(v.length - 1)}" cy="${Y(v[v.length - 1])}" r="3.5" fill="${color}"/></svg>`;
}
// Barras horizontales de porcentajes con el cero común: filas = [{nombre, v (0,067 = 6,7 %), color, texto}]
export function barrasPct(filas) {
  const pos = Math.max(0, ...filas.map(f => f.v)), neg = Math.max(0, ...filas.map(f => -f.v)), tot = pos + neg || 1, cero = neg / tot * 100;
  return `<div class="bpct">${filas.map(f => `<span>${esc(f.nombre)}</span><b>${esc(f.texto)}</b><div><u style="left:${cero}%"></u><i style="left:${f.v < 0 ? cero - -f.v / tot * 100 : cero}%;width:${Math.max(0.8, Math.abs(f.v) / tot * 100)}%;background:${f.color}"></i></div>`).join('')}</div>`;
}
