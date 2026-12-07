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

// id estable para no duplicar al importar dos veces el mismo extracto
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
export const idBanco = m => `lk-${m.fecha}-${hash(m.fecha + '|' + m.concepto + '|' + m.importe + '|' + m.saldo)}`;

// Movimientos del banco -> movimientos de la app (clasificados), separando los que ya existían
export function prepararImport(movsBanco, S) {
  const existentes = new Set(S.movs.map(m => m.id));
  const nuevos = [], repetidos = [];
  for (const b of movsBanco) {
    const id = idBanco(b);
    if (existentes.has(id)) { repetidos.push(id); continue; }
    const { categoria, revisar } = clasificar(b.concepto, b.importe, S.aj.reglas);
    const mov = { id, fecha: b.fecha, concepto: b.concepto, importe: b.importe, saldo: b.saldo, categoria, origen: 'banco',
      creadoPor: S.usuario.uid, ts: Date.now() };
    const mes = mesContable(b.concepto, b.fecha, S.aj.mesSiguiente, norm);
    if (mes) mov.mes = mes;
    if (revisar) mov.revisar = true;
    nuevos.push(mov);
  }
  return { nuevos, repetidos };
}

export async function leerExtracto(file) {
  const datos = new Uint8Array(await file.arrayBuffer());
  return parsearLK(await lineasPDF(datos));
}
