// Importación del extracto de Laboral Kutxa (PDF "Movimientos de cuenta").
// Se lee en el propio navegador con pdf.js (copiado en vendor/): el PDF no sale del dispositivo.
import { clasificar } from './categorias.js';
import { mesContable } from './calc.js';
import { norm, r2 } from './util.js';

let pdfjs = null;
async function cargarPdfjs() {
  if (pdfjs) return pdfjs;
  pdfjs = await import('../vendor/pdfjs/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  return pdfjs;
}

// PDF -> líneas de texto en orden de lectura (agrupando por altura y separando columnas con dos espacios)
export async function lineasPDF(datos) {
  const lib = await cargarPdfjs();
  const doc = await lib.getDocument({ data: datos }).promise;
  const out = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const filas = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const x = it.transform[4], y = it.transform[5], w = it.width || 0;
      let f = filas.find(r => Math.abs(r.y - y) < 3);
      if (!f) { f = { y, items: [] }; filas.push(f); }
      f.items.push({ x, w, s: it.str });
    }
    filas.sort((a, b) => b.y - a.y);
    for (const f of filas) {
      f.items.sort((a, b) => a.x - b.x);
      let linea = '', fin = null;
      for (const it of f.items) {
        if (fin !== null) linea += (it.x - fin > 6 ? '   ' : (it.x - fin > 1 ? ' ' : ''));
        linea += it.s; fin = it.x + it.w;
      }
      out.push(linea.replace(/\s+$/, ''));
    }
  }
  return out;
}

const num = s => Number(s.replace(/\./g, '').replace(',', '.'));
const isoDe = d => `${d.slice(6, 10)}-${d.slice(3, 5)}-${d.slice(0, 2)}`;
const FILA = /^\s*(\d{2}\/\d{2}\/\d{4})\s+(.+?)\s{2,}(-?[\d.]+,\d{2}) ?€\s+(-?[\d.]+,\d{2}) ?€\s*$/;
const VALOR = /^\s*Valor (\d{2}\/\d{2}\/\d{4})\s*$/;

// Líneas -> movimientos. Comprueba que cada saldo = saldo anterior + importe.
export function parsearLK(lineas) {
  const movs = []; let ultimo = '';
  for (const l of lineas) {
    const m = l.match(FILA);
    if (m) { movs.push({ fecha: isoDe(m[1]), concepto: m[2].trim(), importe: num(m[3]), saldo: num(m[4]) }); ultimo = 'fila'; continue; }
    const v = l.match(VALOR);
    if (v && movs.length) { movs[movs.length - 1].valor = isoDe(v[1]); ultimo = 'valor'; continue; }
    const s = l.trim();
    // concepto partido en dos líneas ("NOMINA DE: AYUNTAMIENTO DE" / "ZARAGOZA")
    if (movs.length && (ultimo === 'fila' || ultimo === 'valor') && s && s.length < 40 && !/€|^\d{1,2}\/\d{1,2}\/\d{4}|^Fecha|^MOVIMIENTOS|^Fechas:|^Tipo:|^Cuenta/.test(s)) {
      movs[movs.length - 1].concepto += ' ' + s; ultimo = 'cont'; continue;
    }
    ultimo = '';
  }
  let saltos = 0;                         // el extracto va del más nuevo al más antiguo
  for (let i = 0; i + 1 < movs.length; i++) if (Math.abs(r2(movs[i + 1].saldo + movs[i].importe) - movs[i].saldo) > 0.005) saltos++;
  const cuenta = (lineas.find(l => /\(ES\d{2}/.test(l)) || '').trim();
  return { movs, saltos, cuenta };
}

// ---- identificación de movimientos (sin depender del saldo) ----
// El saldo de una línea puede cambiar entre extractos (el banco reordena los del mismo día o asienta un cargo
// pendiente), así que un movimiento se reconoce por fecha + importe + concepto, contando repeticiones
// (dos recibos iguales el mismo día son dos movimientos).
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
export const normConcepto = c => norm(c).replace(/pending\.?|pendiente/g, '').replace(/[^a-z0-9ñ]+/g, '');
export const claveMov = m => `${m.fecha}|${Number(m.importe).toFixed(2)}|${normConcepto(m.conceptoBanco || m.concepto)}`;
const tokens = c => new Set(norm(c).replace(/pending|pendiente/g, ' ').split(/[^a-z0-9ñ]+/).filter(t => t.length >= 3 && !['www', 'com', 'help', 'zaragoza', 'amsterdam', 'madrid'].includes(t)));
const esPendiente = c => /pending|pendiente/.test(norm(c));
const diasEntre = (a, b) => Math.abs((Date.parse(a) - Date.parse(b)) / 864e5);
// un cargo "PENDING" y su versión definitiva: mismo signo, ±6 días, importe parecido y algún nombre en común
export function pareceMismoCargo(p, d) {
  if (Math.sign(p.importe) !== Math.sign(d.importe) || diasEntre(p.fecha, d.fecha) > 6) return false;
  if (Math.abs(Math.abs(d.importe) - Math.abs(p.importe)) > Math.max(1, Math.abs(p.importe) * 0.3)) return false;
  const tp = tokens(p.conceptoBanco || p.concepto), td = tokens(d.conceptoBanco || d.concepto);
  return [...tp].some(t => td.has(t) || [...td].some(x => x.startsWith(t) || t.startsWith(x)));
}

// Movimientos del banco -> movimientos de la app, separando los que ya estaban
// ex = resultado de parsearLK (o solo la lista de movimientos)
export function prepararImport(ex, S) {
  const movsBanco = Array.isArray(ex) ? ex : ex.movs, saltos = Array.isArray(ex) ? 0 : ex.saltos;
  const banco = S.movs.filter(m => m.origen === 'banco');
  const yaHay = new Map();                       // clave -> cuántos hay ya guardados
  banco.forEach(m => { const k = claveMov(m); yaHay.set(k, (yaHay.get(k) || 0) + 1); });
  const enExtracto = new Map(), nuevos = [], repetidos = [], sustituyen = [];
  const pendientesUsados = new Set();
  const lote = Date.now();
  for (const b of movsBanco) {
    const k = claveMov(b), n = (enExtracto.get(k) || 0) + 1;
    enExtracto.set(k, n);
    if (n <= (yaHay.get(k) || 0)) { repetidos.push(k); continue; }
    // ¿es la versión definitiva de un cargo que entró como PENDING en un extracto anterior?
    const pend = !esPendiente(b.concepto) && banco.find(m => esPendiente(m.conceptoBanco || m.concepto) && !pendientesUsados.has(m.id) && pareceMismoCargo(m, b));
    const { categoria, revisar } = clasificar(b.concepto, b.importe, S.aj.reglas);
    const mov = { id: `lk-${b.fecha}-${hash(k + '#' + n)}`, fecha: b.fecha, concepto: b.concepto, conceptoBanco: b.concepto, importe: b.importe, saldo: b.saldo,
      categoria, origen: 'banco', creadoPor: S.usuario.uid, ts: lote, lote };
    const mes = mesContable(b.concepto, b.fecha, S.aj.mesSiguiente, norm);
    if (mes) mov.mes = mes;
    if (revisar) mov.revisar = true;
    if (pend) {                                   // hereda lo que ya habías corregido en el pendiente
      pendientesUsados.add(pend.id);
      if (!pend.revisar) { mov.categoria = pend.categoria; delete mov.revisar; if (pend.mes) mov.mes = pend.mes; }
      sustituyen.push(pend.id);
    }
    nuevos.push(mov);
  }
  // Movimientos de la app que caen dentro del periodo del extracto y ya no están en él: el banco los ha cambiado o quitado.
  const fechas = movsBanco.map(m => m.fecha).sort(), ini = fechas[0], fin = fechas[fechas.length - 1];
  const cont = new Map(), quitados = new Set(sustituyen); let sobran = [];
  if (!saltos) for (const m of [...banco].sort((a, b) => (a.ts || 0) - (b.ts || 0))) {
    if (m.fecha < ini || m.fecha > fin || quitados.has(m.id)) continue;
    const k = claveMov(m), n = (cont.get(k) || 0) + 1; cont.set(k, n);
    if (n > (enExtracto.get(k) || 0)) sobran.push(m);
  }
  // misma fecha e importe con otro texto: es el mismo movimiento con el concepto cambiado; se sustituye sin perder la categoría
  for (const v of nuevos) {
    const i = sobran.findIndex(m => m.fecha === v.fecha && Math.abs(m.importe - v.importe) < 0.005); if (i < 0) continue;
    const m = sobran[i]; sobran.splice(i, 1); sustituyen.push(m.id);
    if (!m.revisar) { v.categoria = m.categoria; delete v.revisar; if (m.mes) v.mes = m.mes; }
  }
  // saldo del banco: el de la primera línea (la más nueva), si el extracto no es más antiguo que el que ya había
  const ref = S.aj.banco, saldo = !saltos && movsBanco.length && (!ref || fin >= ref.fecha) && !banco.some(m => m.fecha > fin) ? { saldo: movsBanco[0].saldo, fecha: fin, ts: lote } : null;
  return { nuevos, repetidos, sustituyen, sobran, saldo };
}

// Duplicados ya guardados por importaciones anteriores (con la versión antigua, que dependía del saldo).
// Se agrupan por clave; dentro de una misma importación las repeticiones son legítimas, entre importaciones distintas no.
export function buscarDuplicados(S) {
  const banco = S.movs.filter(m => m.origen === 'banco');
  const loteDe = m => Math.floor((m.lote || m.ts || 0) / 600000);   // misma importación = mismos 10 minutos
  const grupos = new Map();
  banco.forEach(m => { const k = claveMov(m); if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(m); });
  const exactos = [];
  for (const [k, l] of grupos) {
    if (l.length < 2) continue;
    const porLote = new Map(); l.forEach(m => { const x = loteDe(m); porLote.set(x, (porLote.get(x) || 0) + 1); });
    const legitimos = Math.max(...porLote.values());
    if (l.length <= legitimos) continue;
    // se quedan los más antiguos (los que ya habías corregido); sobran los más nuevos
    const orden = [...l].sort((a, b) => loteDe(a) - loteDe(b) || (a.ts || 0) - (b.ts || 0));
    const quedan = orden.slice(0, legitimos), sobran = orden.slice(legitimos);
    sobran.forEach((m, i) => exactos.push({ borrar: m, queda: quedan[i % quedan.length] }));
  }
  // cargos PENDING que ya tienen su versión definitiva
  const pendientes = [];
  const usados = new Set(exactos.map(x => x.borrar.id));
  banco.filter(m => esPendiente(m.conceptoBanco || m.concepto) && !usados.has(m.id)).forEach(p => {
    const d = banco.find(m => m.id !== p.id && !esPendiente(m.conceptoBanco || m.concepto) && !usados.has(m.id) && pareceMismoCargo(p, m));
    if (d) { pendientes.push({ borrar: p, queda: d }); usados.add(p.id); }
  });
  return { exactos, pendientes };
}

export async function leerExtracto(file) {
  const datos = new Uint8Array(await file.arrayBuffer());
  return parsearLK(await lineasPDF(datos));
}
