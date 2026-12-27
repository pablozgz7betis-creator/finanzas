// Utilidades: fechas (siempre locales, formato ISO yyyy-mm-dd), dinero y texto.

export const pad = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
export const hoyIso = () => iso(new Date());
export const addDias = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const addMeses = (d, n) => new Date(d.getFullYear(), d.getMonth() + n, 1);
export const lunes = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); return addDias(x, -((x.getDay() + 6) % 7)); };
export const primeroMes = d => new Date(d.getFullYear(), d.getMonth(), 1);
export const ym = s => String(s).slice(0, 7);

export const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const MESL = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const DIA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
export const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;

export function etiquetaSemana(mon) {
  const dom = addDias(mon, 6);
  return mon.getMonth() === dom.getMonth()
    ? `${mon.getDate()}–${dom.getDate()} ${MES[dom.getMonth()]}`
    : `${mon.getDate()} ${MES[mon.getMonth()]} – ${dom.getDate()} ${MES[dom.getMonth()]}`;
}
export const etiquetaMes = d => `${cap(MESL[d.getMonth()])} ${d.getFullYear()}`;
export const etiquetaDia = s => { const d = parse(s); return `${cap(DIA[d.getDay()])} ${d.getDate()} ${MES[d.getMonth()]}`; };

// Dinero: se guarda en euros con 2 decimales; las sumas se redondean para evitar 0,1+0,2.
export const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
const FMT = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', useGrouping: 'always' });
const FMT0 = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, useGrouping: 'always' });
// Modo privado: oculta todas las cantidades en € (el botón del ojo de la cabecera)
let oculto = false;
export const setOculto = v => { oculto = !!v; };
export const estaOculto = () => oculto;
export const fmt = n => oculto ? '•••• €' : FMT.format(r2(n));
export const fmt0 = n => oculto ? '•••• €' : FMT0.format(Math.round(n));
// Acepta "12,5", "12.5", "1.234,56", "1,234.56", "-3"
export function leerImporte(txt) {
  let s = String(txt ?? '').replace(/[€\s]/g, '');
  if (!s) return NaN;
  const c = s.lastIndexOf(','), p = s.lastIndexOf('.');
  if (c > p) s = s.replace(/\./g, '').replace(',', '.');
  else if (p > c && c >= 0) s = s.replace(/,/g, '');
  return r2(parseFloat(s));
}

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
