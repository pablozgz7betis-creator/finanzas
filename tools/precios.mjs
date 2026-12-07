// Actualiza precios.json con el último precio (en EUR) de los tickers de bolsa que la app publica en Firestore
// (colección pública "publico": solo símbolos, sin cantidades). Lo ejecuta .github/workflows/precios.yml.
import { readFile, writeFile } from 'node:fs/promises';

const PROYECTO = 'finanzas-8a4b0';
const UA = { 'User-Agent': 'Mozilla/5.0 (finanzas-precios)' };

async function tickers() {
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${PROYECTO}/databases/(default)/documents/publico?pageSize=100`);
  if (!r.ok) throw new Error('Firestore ' + r.status + ' ' + await r.text());
  const j = await r.json();
  const set = new Set();
  for (const d of j.documents || []) for (const v of d.fields?.tickers?.arrayValue?.values || []) if (v.stringValue) set.add(v.stringValue.trim().toUpperCase());
  return [...set];
}
async function yahoo(sym) {
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=5d&interval=1d`, { headers: UA });
  if (!r.ok) throw new Error(`${sym}: HTTP ${r.status}`);
  const m = (await r.json()).chart?.result?.[0]?.meta;
  if (!m || m.regularMarketPrice == null) throw new Error(`${sym}: sin precio`);
  return { precio: m.regularMarketPrice, moneda: m.currency, nombre: m.shortName || m.longName || sym, mercado: m.exchangeName };
}

const lista = await tickers();
console.log('Tickers:', lista.join(', ') || '(ninguno)');
let previo = { precios: {} };
try { previo = JSON.parse(await readFile('precios.json', 'utf8')); } catch (e) { }
const fx = { EUR: 1 };
const necesita = async moneda => {
  const base = moneda === 'GBp' ? 'GBP' : moneda;
  if (fx[base] == null) { const q = await yahoo(`EUR${base}=X`); fx[base] = q.precio; }   // unidades de "base" por 1 EUR
  return fx[base] * (moneda === 'GBp' ? 100 : 1);
};
const precios = { ...previo.precios };
for (const t of lista) {
  try {
    const q = await yahoo(t);
    const div = await necesita(q.moneda);
    precios[t] = { eur: Math.round(q.precio / div * 10000) / 10000, precio: q.precio, moneda: q.moneda, nombre: q.nombre, mercado: q.mercado, ts: new Date().toISOString() };
    console.log(`${t}: ${q.precio} ${q.moneda} -> ${precios[t].eur} EUR`);
  } catch (e) { console.warn('No se pudo', t, e.message); }
}
await writeFile('precios.json', JSON.stringify({ ts: new Date().toISOString(), precios }, null, 1) + '\n');
