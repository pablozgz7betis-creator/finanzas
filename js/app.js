import { crearStore } from './store.js';
import { crearCalc, mesDe, sigMes, antMes, etiquetaMesK } from './calc.js';
import { CATEGORIAS, CAT, GRUPOS, GRUPO, grupoDe, emojiCat, nombreCat, clasificar, esGasto } from './categorias.js';
import { leerExtracto, prepararImport, buscarDuplicados } from './importador.js';
import { PLAT, CLASE, FOTOS_EXCEL, PASIVOS_DEF, netoFoto, finMes, getPrecios, actualizarPrecios, horaCripto, criptoAlDia, buscarCripto, buscarBolsa, claseActivo, crearPatrimonio, fotoActual, flujoAnual } from './patrimonio.js';
import { iso, parse, addDias, lunes, ym, hoyIso, fmt, fmt0, setOculto, estaOculto, r2, leerImporte, esc, norm, etiquetaDia, MES, MESL } from './util.js';

import { barrasSVG, lineasSVG, filasSVG, chispaSVG, barrasPct } from './graficos.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const S = crearStore();
let C = null;
let tab = 'inicio';
let curSem = iso(lunes(new Date()));
let curMes = ym(hoyIso());
let histModo = 'mes';
let lista = { q: '', mes: '', cat: '', rev: false, n: 150 };

// ---------------- utilidades de interfaz ----------------
let toastT;
function toast(t, ms = 2600) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => el.hidden = true, ms); }
const fallo = e => { console.error(e); toast('No se pudo guardar: ' + (e?.code || e?.message || e)); };
function confirmar(titulo, ok = 'Aceptar', detalle = '', peligro = false) {
  return new Promise(res => {
    const bg = document.createElement('div'); bg.className = 'sheet-bg';
    bg.innerHTML = `<div class="sheet"><div class="tit"><span>${esc(titulo)}</span></div>${detalle ? `<p class="small" style="margin:0 0 6px">${esc(detalle)}</p>` : ''}<div class="two"><button class="btn sec" data-r="0">Cancelar</button><button class="btn ${peligro ? 'danger' : ''}" data-r="1">${esc(ok)}</button></div></div>`;
    const fin = v => { bg.remove(); res(v); };
    bg.onclick = e => { const b = e.target.closest('[data-r]'); if (b) fin(b.dataset.r === '1'); else if (e.target === bg) fin(false); };
    document.body.appendChild(bg);
  });
}
const signo = v => (v > 0 ? '+' : v < 0 ? '−' : '') + fmt(Math.abs(v));

function verTab(t) {
  const dir = Math.sign(ORDEN.indexOf(t) - ORDEN.indexOf(tab));
  tab = t; sucio = false; quitarTip();
  document.querySelector('header').classList.toggle('fino', t !== 'inicio'); $('#mas').classList.remove('fuera');
  $$('[data-page]').forEach(p => p.hidden = p.dataset.page !== t);
  $$('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  pintar(); window.scrollTo(0, 0);
  if (dir && !matchMedia('(prefers-reduced-motion:reduce)').matches) $(`[data-page=${t}]`).animate([{ transform: `translateX(${dir * 46}px)`, opacity: .35 }, { transform: 'none', opacity: 1 }], { duration: 190, easing: 'ease-out' });
}
const ORDEN = $$('[data-tab]').map(b => b.dataset.tab);
let sucio = false;      // hay algo escrito sin guardar en la pestaña: deslizar no debe tirarlo
document.querySelector('main').addEventListener('input', e => { if (/^(ajustes|patri|historial)$/.test(e.target.closest('[data-page]')?.dataset.page || '')) sucio = true; });
document.querySelector('main').addEventListener('click', e => { if (e.target.closest('.btn')) sucio = false; });

// ---------------- deslizar entre pestañas ----------------
// Izquierda = siguiente, derecha = anterior. No actúa sobre tablas que se desplazan de lado, ventanas abiertas ni la barra de abajo.
{
  let ini = null;
  const pag = () => $(`[data-page=${tab}]`);
  const soltar = () => { if (ini?.h) { const p = pag(); p.style.transform = ''; p.style.opacity = ''; } ini = null; };
  document.addEventListener('touchstart', e => {
    soltar();
    if (e.touches.length !== 1 || !S.listo || e.target.closest('.sheet-bg,nav.tabs,.scroll,input[type=range]')) return;
    const t = e.touches[0]; ini = { x: t.clientX, y: t.clientY, t: Date.now(), h: false };
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (!ini) return;
    if (e.touches.length !== 1) return soltar();
    const dx = e.touches[0].clientX - ini.x, dy = e.touches[0].clientY - ini.y;
    if (!ini.h) {
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) { ini = null; return; }      // es desplazamiento vertical
      if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
      ini.h = true; quitarTip();
    }
    ini.dx = dx;
    const fin = !ORDEN[ORDEN.indexOf(tab) + (dx < 0 ? 1 : -1)];
    pag().style.transform = `translateX(${dx * (fin ? .12 : .45)}px)`; pag().style.opacity = fin ? '' : String(1 - Math.min(.5, Math.abs(dx) / 500));
  }, { passive: true });
  document.addEventListener('touchend', () => {
    if (!ini) return;
    const { h, dx = 0, t } = ini; soltar();
    if (!h || Math.abs(dx) < (Date.now() - t < 350 ? 45 : 90)) return;
    const sig = ORDEN[ORDEN.indexOf(tab) + (dx < 0 ? 1 : -1)]; if (!sig) return;
    if (sucio) return toast('Tienes cambios sin guardar en esta pestaña');
    document.activeElement?.blur?.(); verTab(sig);
  });
  document.addEventListener('touchcancel', soltar);
}

// ---------------- leer un dato de una gráfica (tocar o pasar el ratón) ----------------
let tip = null;
function quitarTip() { tip?.remove(); tip = null; $$('.hit.on').forEach(x => x.classList.remove('on')); }
function ponerTip(h) {
  quitarTip(); h.classList.add('on');
  const r = h.getBoundingClientRect(), g = h.closest('svg').getBoundingClientRect();
  tip = document.createElement('div'); tip.className = 'gtip'; tip.textContent = h.dataset.t; document.body.appendChild(tip);
  const w = tip.offsetWidth;
  tip.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.left + r.width / 2 - w / 2)) + 'px';
  tip.style.top = Math.max(6, g.top - tip.offsetHeight + 6) + 'px';
}
document.addEventListener('click', e => { const h = e.target.closest?.('.hit'); if (!h) quitarTip(); else if (h.classList.contains('on') && e.pointerType !== 'mouse') quitarTip(); else ponerTip(h); });
document.addEventListener('pointerover', e => { if (e.pointerType !== 'mouse') return; const h = e.target.closest?.('.hit'); if (h) ponerTip(h); else if (tip) quitarTip(); });
window.addEventListener('scroll', () => tip && quitarTip(), { passive: true });
// el botón + se aparta al bajar (para no tapar cifras) y vuelve al subir o al parar arriba
{ let y0 = 0; window.addEventListener('scroll', () => { const y = scrollY; if (Math.abs(y - y0) < 8 && y > 40) return; $('#mas').classList.toggle('fuera', y > y0 && y > 40); y0 = y; }, { passive: true }); }
$$('[data-tab]').forEach(b => b.onclick = () => verTab(b.dataset.tab));

// ---------------- selector de categoría ----------------
let catCb = null;
function elegirCategoria(actual, cb) {
  $('#catGrid').innerHTML = GRUPOS.map(g => `<h3>${esc(g.nombre)}</h3><div class="grid-cat">${CATEGORIAS.filter(c => c.g === g.id)
    .map(c => `<button data-c="${c.id}" class="${c.id === actual ? 'on' : ''}"><b>${c.emoji}</b>${esc(c.nombre)}</button>`).join('')}</div>`).join('');
  catCb = cb; $('#catBg').hidden = false;
  $('#catGrid').querySelector('.on')?.scrollIntoView({ block: 'center' });
}
$('#catGrid').onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; $('#catBg').hidden = true; catCb?.(b.dataset.c); };
$('#catX').onclick = () => $('#catBg').hidden = true;
$('#catBg').onclick = e => { if (e.target.id === 'catBg') $('#catBg').hidden = true; };

// ---------------- formulario (alta y edición) ----------------
function montarForm(root, { mov = null, alGuardar }) {
  const edit = !!mov, p = edit ? 'e_' : 'n_';
  root.innerHTML = `
  ${edit ? `<div class="tit"><span>${mov.origen === 'banco' ? 'Movimiento del banco' : 'Editar movimiento'}</span><button class="x" data-x aria-label="Cerrar">✕</button></div>` : ''}
  <div class="seg" data-f="tipo"><button class="gasto on" data-v="-1">− Gasto</button><button class="ingreso" data-v="1">+ Ingreso</button></div>
  <input class="amount" data-f="importe" inputmode="decimal" placeholder="0,00 €" autocomplete="off" aria-label="Importe">
  <label for="${p}concepto">Concepto</label>
  <input id="${p}concepto" data-f="concepto" list="conceptos" placeholder="DIA, gasolina, cena…" autocomplete="off">
  <label>Categoría</label>
  <button type="button" class="catbtn" data-f="catbtn"></button>
  <div class="two">
    <div><label for="${p}fecha">Fecha</label><input id="${p}fecha" data-f="fecha" type="date"></div>
    <div><label for="${p}mes">Cuenta en</label><select id="${p}mes" data-f="mes"></select></div>
  </div>
  ${edit ? `<label class="chk" data-f="todosBox"><input type="checkbox" data-f="todos"><span>Aplicar esta categoría a todos los «<b data-f="cnom"></b>» (también a los que vengan)</span></label>` : ''}
  ${edit ? '' : '<p class="small">Lo que apuntas a mano cuenta como efectivo (no pasa por el banco) y suma o resta en «Efectivo en mano» (Patrimonio).</p>'}
  <button class="btn" data-f="ok">${edit ? 'Guardar' : 'Añadir'}</button>
  ${edit ? `<button class="btn danger" data-f="borrar">Borrar</button>` : ''}`;
  const f = k => root.querySelector(`[data-f="${k}"]`);
  const st = { signo: -1, cat: null, manual: false };
  f('fecha').value = hoyIso();
  if (edit) {
    st.signo = mov.importe >= 0 ? 1 : -1; st.cat = mov.categoria; st.manual = true;
    f('importe').value = Math.abs(mov.importe).toFixed(2).replace('.', ',');
    f('concepto').value = mov.concepto || ''; f('fecha').value = mov.fecha;
    if (mov.origen === 'banco') { f('importe').disabled = true; f('fecha').disabled = true; f('tipo').hidden = true; }
  }
  const opcionesMes = () => {
    const k = ym(f('fecha').value || hoyIso()), actual = edit ? mesDe(mov) : k;
    f('mes').innerHTML = [antMes(k), k, sigMes(k)].map(x => `<option value="${x}" ${x === actual ? 'selected' : ''}>${esc(etiquetaMesK(x))}</option>`).join('');
  };
  const seg = v => f('tipo').querySelectorAll('button').forEach(b => b.classList.toggle('on', Number(b.dataset.v) === v));
  function pintarForm() {
    seg(st.signo);
    if (!st.manual) st.cat = clasificar(f('concepto').value, st.signo * (leerImporte(f('importe').value) || 1), S.aj.reglas).categoria;
    if (!st.manual && st.signo > 0 && esGasto(grupoDe(st.cat)) && !f('concepto').value.trim()) st.cat = 'otros_ing';
    f('catbtn').innerHTML = `<span class="e">${emojiCat(st.cat)}</span><span>${esc(nombreCat(st.cat))}<br><small style="color:var(--mut)">${esc(GRUPO[grupoDe(st.cat)].nombre)}</small></span>${st.manual ? '' : '<span class="auto">automática</span>'}`;
    if (edit) f('cnom').textContent = f('concepto').value;
  }
  f('tipo').onclick = e => { const b = e.target.closest('button'); if (!b) return; st.signo = Number(b.dataset.v); pintarForm(); };
  f('concepto').oninput = () => pintarForm();
  f('importe').oninput = () => { if (!st.manual) pintarForm(); };
  f('fecha').onchange = opcionesMes;
  f('catbtn').onclick = () => elegirCategoria(st.cat, c => { st.cat = c; st.manual = true; pintarForm(); });
  f('ok').onclick = async () => {
    const imp = leerImporte(f('importe').value);
    if (!(imp > 0) && !(edit && mov.origen === 'banco')) { toast('Pon un importe'); f('importe').focus(); return; }
    const fecha = f('fecha').value || hoyIso();
    const campos = {
      importe: edit && mov.origen === 'banco' ? mov.importe : r2(st.signo * imp),
      fecha, concepto: (f('concepto').value || '').trim() || nombreCat(st.cat), categoria: st.cat,
    };
    const mes = f('mes').value;
    campos.mes = mes !== ym(fecha) ? mes : null;
    f('ok').disabled = true;
    try { await alGuardar(campos, edit && f('todos')?.checked); } catch (e) { fallo(e); } finally { f('ok').disabled = false; }
  };
  opcionesMes(); pintarForm();
  return { f, reset() { f('importe').value = ''; f('concepto').value = ''; st.manual = false; st.signo = -1; pintarForm(); }, repintar: pintarForm };
}

let formAlta = null;
function montarAlta() {
  formAlta = montarForm($('#formCard'), {
    alGuardar: async campos => {
      if (!campos.mes) delete campos.mes;
      await S.add(S.nuevoMov(campos));
      formAlta.reset(); cerrarAlta();
      toast(`Apuntado: ${campos.concepto}, ${signo(campos.importe)}`);
    },
  });
}
const cerrarAlta = () => { $('#altaBg').hidden = true; };
$('#mas').onclick = () => {
  if (!S.listo) return;
  quitarTip();
  // sugerencias de concepto: las últimas usadas
  const vistos = new Set(), opts = [];
  [...S.movs].sort((a, b) => (b.ts || 0) - (a.ts || 0)).forEach(m => { const k = norm(m.concepto); if (k && !vistos.has(k) && opts.length < 80) { vistos.add(k); opts.push(m.concepto); } });
  let dl = $('#conceptos'); if (!dl) { dl = document.createElement('datalist'); dl.id = 'conceptos'; document.body.appendChild(dl); }
  dl.innerHTML = opts.map(o => `<option value="${esc(o)}">`).join('');
  if (!formAlta.f('importe').value) { formAlta.f('fecha').value = hoyIso(); formAlta.f('fecha').onchange(); }
  formAlta.repintar(); $('#altaBg').hidden = false; formAlta.f('importe').focus();
};
$('#altaBg').onclick = e => { if (e.target.id === 'altaBg' || e.target.closest('[data-x]')) cerrarAlta(); };

// ---------------- secciones plegables (Ajustes y algunas de Patrimonio y Evolución) ----------------
const abrirPleg = (sec, si) => { sec.classList.toggle('abierta', si); sec.querySelector('h2').setAttribute('aria-expanded', si); };
$$('[data-pleg]').forEach(sec => {
  const h = sec.querySelector('h2'); h.setAttribute('role', 'button'); h.tabIndex = 0; abrirPleg(sec, false);
  h.onclick = () => abrirPleg(sec, !sec.classList.contains('abierta'));
  h.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); h.onclick(); } };
});

function editar(m) {
  const sh = $('#editSheet');
  const fm = montarForm(sh, {
    mov: m,
    alGuardar: async (campos, todos) => {
      const patch = { ...campos, revisar: false };
      if (campos.mes === null) patch.mes = null;
      if (todos) {
        const k = norm(campos.concepto);
        await S.guardarAj({ reglas: { ...(S.aj.reglas || {}), [k]: campos.categoria } });
        const otros = S.movs.filter(x => x.id !== m.id && norm(x.concepto) === k && x.categoria !== campos.categoria);
        await S.updMany([{ id: m.id, patch }, ...otros.map(x => ({ id: x.id, patch: { categoria: campos.categoria, revisar: false } }))]);
        toast(otros.length ? `Guardado y aplicado a ${otros.length} más` : 'Guardado; se aplicará a los próximos');
      } else { await S.upd(m.id, patch); toast('Guardado'); }
      cerrarEdit();
    },
  });
  sh.querySelector('[data-x]').onclick = cerrarEdit;
  fm.f('borrar').onclick = async () => {
    if (!await confirmar('¿Borrar este movimiento?', 'Borrar', m.origen === 'banco' ? 'Si vuelves a importar este extracto, volverá a aparecer.' : '', true)) return;
    try {
      if (m.origen === 'recurrente') {
        const l = (S.aj.recurrentes || []).map(r => m.id.startsWith(`rec-${r.id}-`) ? { ...r, saltar: [...(r.saltar || []), mesDe(m)] } : r);
        await S.guardarAj({ recurrentes: l });
      }
      await S.del(m.id); cerrarEdit(); toast('Borrado');
    } catch (e) { fallo(e); }
  };
  $('#editBg').hidden = false;
}
const cerrarEdit = () => { $('#editBg').hidden = true; $('#editSheet').innerHTML = ''; };
$('#editBg').onclick = e => { if (e.target.id === 'editBg') cerrarEdit(); };

// ---------------- piezas comunes ----------------
function movLi(m) {
  const g = grupoDe(m.categoria);
  const extra = [nombreCat(m.categoria)];
  if (m.mes && m.mes !== ym(m.fecha)) extra.push('cuenta en ' + etiquetaMesK(m.mes).toLowerCase());
  if (m.origen === 'manual' && S.pareja()) extra.push(S.nombreDe(m.creadoPor));
  if (m.origen === 'recurrente') extra.push('recurrente');
  if (m.origen === 'manual' || m.origen === 'recurrente') extra.push('efectivo');
  if (esGasto(g) && m.importe > 0) extra.push('reembolso');
  const cls = m.importe > 0 ? 'i' : g === 'neu' ? 's' : 'g';
  return `<li data-id="${esc(m.id)}" class="${m.revisar ? 'rev' : ''}"><div class="e">${emojiCat(m.categoria)}</div><div class="t"><b>${esc(m.concepto)}</b><small>${esc(extra.join(' · '))}</small></div><div class="imp ${cls}">${signo(m.importe)}</div></li>`;
}
function listaPorDias(movs) {
  let dia = '', html = '';
  for (const m of movs) { if (m.fecha !== dia) { dia = m.fecha; html += `<li class="dia">${esc(etiquetaDia(dia))}</li>`; } html += movLi(m); }
  return html;
}
function enlazarMovs(ul) { ul.onclick = e => { const li = e.target.closest('li[data-id]'); if (!li) return; const m = S.movs.find(x => x.id === li.dataset.id); if (m) editar(m); }; }
['#sMovs', '#lMovs'].forEach(s => enlazarMovs($(s)));
const barra = (real, pres, ingreso = false, fijo = false) => {
  if (!(pres > 0)) return `<div class="b"><i class="neu" style="width:${real > 0 ? 100 : 0}%;opacity:.35"></i></div>`;
  const pct = real / pres, cls = ingreso ? 'neu' : pct > 1.0001 ? 'roj' : pct > 0.9 && !fijo ? 'amb' : '';
  return `<div class="b"><i class="${cls}" style="width:${Math.min(100, Math.max(0, pct * 100))}%"></i></div>`;
};

// ---------------- cabecera ----------------
function pintarCabecera() {
  const k = ym(hoyIso()), mm = C.mes(k);
  $('#ahLbl').textContent = `Ahorro real de ${etiquetaMesK(k).split(' ')[0].toLowerCase()}`;
  $('#ahMes').textContent = fmt(mm.ahorro);
  $('#ahMes').classList.toggle('neg', mm.ahorro < 0);
  $('#hIng').textContent = fmt0(mm.ingresos); $('#hGas').textContent = fmt0(mm.gastos);
  $('#progBar').style.width = (mm.ingresos > 0 ? Math.min(100, Math.max(0, mm.gastos / mm.ingresos * 100)) : (mm.gastos > 0 ? 100 : 0)) + '%';
  $('#prog').classList.toggle('over', mm.ahorro < 0);
  const y = k.slice(0, 4);
  $('#ahAnio').textContent = fmt(C.historialMeses().filter(p => p.k.startsWith(y)).reduce((a, p) => a + p.ahorro, 0));
  const nube = S.modo === 'nube';
  $('#syncDot').classList.toggle('on', nube);
  $('#syncTxt').textContent = nube ? 'Sincronizado' : 'En este dispositivo';
  $('#hdHola').textContent = nube ? `Hola, ${S.nombreDe(S.usuario.uid)}` : 'Finanzas';
  const nRev = S.movs.filter(m => m.revisar).length;
  $('#revisarBanner').hidden = !nRev || tab !== 'inicio';
  $('#nRev').hidden = !nRev; $('#nRev').textContent = nRev > 99 ? '99+' : nRev; $('#fRevN').textContent = nRev ? ` (${nRev})` : '';
  $('#revisarBanner').textContent = `🔎 ${nRev} movimiento${nRev === 1 ? '' : 's'} del banco por revisar: toca para clasificarlos`;
}
$('#revisarBanner').onclick = () => { lista = { ...lista, rev: true, mes: '', cat: '', q: '' }; verTab('movs'); };

// ---------------- inicio ----------------
function pintarRitmo() {
  const r = C.ritmo(), vacio = !r.media && !r.actual.some(v => v);
  $('#hdGraf').hidden = vacio; if (vacio) return;
  const i = r.corte - 1, val = i >= 0 ? r.actual[i] : null, med = r.media && i >= 0 ? r.media[i] : null;
  const col = val != null && med != null && val > med ? 'var(--red)' : 'var(--acc)';
  const mes = MESL[Number(r.k.slice(5)) - 1], dia = d => `${d} ${MES[Number(r.k.slice(5)) - 1]}`;
  const series = [{ nombre: 'Este mes', v: r.actual, color: col }];
  if (r.media) series.unshift({ nombre: 'Media', v: r.media, color: 'var(--mut)', dash: '4 3' });
  $('#hdSvg').innerHTML = lineasSVG(r.actual.map((_, d) => String(d + 1)), series, { alto: 114, desdeCero: true, ticks: [0, 4, 9, 14, 19, 24, r.n - 1], titulo: `Gasto acumulado de ${mes}`, largas: r.actual.map((_, d) => dia(d + 1)) });
  $('#hdLeg').innerHTML = `<span><i style="background:${col}"></i>Gasto de ${mes}</span>${r.media ? `<span><i class="raya"></i>${r.nMeses === 1 ? 'Mes anterior' : `Media ${r.nMeses} meses`}</span>` : ''}`;
  $('#hdNota').innerHTML = !r.corte ? `Todavía no hay extracto de ${mes}${r.media ? `; lo normal es acabar el mes en <b>${fmt0(r.media[r.n - 1])}</b>` : ''}.`
    : med != null ? `${r.banco ? `Hasta el ${dia(r.corte)} (último extracto)` : `A día ${r.corte}`} llevas <b>${fmt0(val)}</b>: ${Math.abs(val - med) < 1 ? 'lo mismo que' : `<b class="${val > med ? 'neg' : 'pos'}">${fmt0(Math.abs(val - med))} ${val > med ? 'más' : 'menos'}</b> que`} ${r.nMeses === 1 ? 'el mes anterior' : `la media de los ${r.nMeses} meses anteriores`} a esas alturas.`
      : r.banco ? `Datos del banco hasta el ${dia(r.corte)}.` : '';
}
const ultimoBanco = () => { const f = S.movs.reduce((a, m) => m.origen === 'banco' && m.fecha > a ? m.fecha : a, ''); return f > hoyIso() ? hoyIso() : f; };
function pintarInicio() {
  pintarRitmo();
  // semana
  const actual = iso(lunes(new Date())), s = C.semana(parse(curSem)), ban = ultimoBanco();
  $('#semLbl').innerHTML = `${esc(s.etiqueta)}${curSem === actual ? '<small>esta semana</small>' : ''}`;
  $('#next').disabled = curSem >= actual;
  $('#sBal').textContent = fmt0(Math.abs(s.quedan)); $('#sBal').className = s.quedan >= 0 ? 'pos' : 'neg';
  $('#sBalLbl').textContent = s.quedan < 0 ? 'te has pasado' : curSem === actual ? 'te quedan' : 'sobraron';
  $('#sBar').innerHTML = barra(s.gastado, s.presupuesto);
  $('#sTxt').textContent = `${fmt0(s.gastado)} gastados de ${fmt0(s.presupuesto)} para el día a día.${ban && ban < s.desde ? ' Sin extracto de esta semana: solo cuenta lo apuntado a mano.' : ''}`;
  const cats = Object.entries(s.cats).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]), max = cats[0]?.[1] || 1;
  $('#sCats').innerHTML = cats.map(([c, v]) => `<div class="cat"><span>${emojiCat(c)}</span><div>${esc(nombreCat(c))}<div class="bar"><i style="width:${v / max * 100}%"></i></div></div><b>${fmt(v)}</b></div>`).join('');
  $('#sDet').hidden = !s.movs.length; $('#sDetN').textContent = s.movs.length === 1 ? 'Ver el movimiento' : `Ver los ${s.movs.length} movimientos`;
  $('#sMovs').innerHTML = listaPorDias(s.movs);
  // patrimonio
  const r = P.resumen(), fotos = fotosDe(), hoyK = ym(hoyIso()), ks = Object.keys(fotos).filter(k => k < hoyK).sort(), ant = fotos[antMes(hoyK)];
  $('#iNeto').textContent = fmt0(r.neto); $('#iNeto').classList.toggle('neg', r.neto < 0);
  const d = ant ? r.neto - netoFoto(ant) : null;
  $('#iVar').innerHTML = d == null ? 'Activos menos deudas' : `<b class="${d >= 0 ? 'pos' : 'neg'}">${d >= 0 ? '+' : ''}${fmt0(d)}</b> desde final de ${MESL[Number(antMes(hoyK).slice(5)) - 1]}`;
  $('#iChispa').innerHTML = chispaSVG([...ks.map(k => netoFoto(fotos[k])), r.neto]);
  // extracto
  const dias = ban ? Math.round((Date.parse(hoyIso()) - Date.parse(ban)) / 864e5) : null;
  $('#iBanco').innerHTML = !ban ? 'Aún no has importado ningún extracto.' : `Banco al día hasta el <b>${esc(etiquetaDia(ban).toLowerCase())}</b>${dias > 0 ? `, hace ${dias} día${dias === 1 ? '' : 's'}` : ''}.`;
}
$('#iPatri').onclick = () => verTab('patri');
$('#iImport').onclick = () => $('#importFile').click();
// ojo: ocultar / mostrar todas las cantidades en € (se recuerda en este dispositivo)
function ponerOculto(v) {
  setOculto(v);
  document.documentElement.classList.toggle('oculto', v);
  $('#ojo').setAttribute('aria-label', v ? 'Mostrar cantidades' : 'Ocultar cantidades');
  $('#ojo').title = v ? 'Mostrar cantidades' : 'Ocultar cantidades';
  try { localStorage.setItem('finanzas-oculto', v ? '1' : '0'); } catch (e) { }
}
$('#ojo').onclick = () => { ponerOculto(!estaOculto()); pintar(); };
ponerOculto((() => { try { return localStorage.getItem('finanzas-oculto') === '1'; } catch (e) { return false; } })());

function ponerTema(t) {
  if (t === 'claro') document.documentElement.dataset.tema = 'claro'; else delete document.documentElement.dataset.tema;
  document.querySelector('meta[name=theme-color]').content = t === 'claro' ? '#eef4f1' : '#060c0a';
  try { localStorage.setItem('finanzas-tema', t); } catch (e) { }
  $$('#temas [data-tema]').forEach(b => b.classList.toggle('on', b.dataset.tema === t));
}
$('#temas').onclick = e => { const b = e.target.closest('[data-tema]'); if (b) ponerTema(b.dataset.tema); };
ponerTema((() => { try { return localStorage.getItem('finanzas-tema') || 'oscuro'; } catch (e) { return 'oscuro'; } })());
$('#prev').onclick = () => { curSem = iso(addDias(parse(curSem), -7)); pintar(); };
$('#next').onclick = () => { curSem = iso(addDias(parse(curSem), 7)); pintar(); };

// ---------------- mes ----------------
function pintarMes() {
  const x = C.mes(curMes), hoyK = ym(hoyIso());
  $('#mLbl').innerHTML = `${esc(etiquetaMesK(curMes))}${curMes === hoyK ? '<small>en curso</small>' : ''}`;
  $('#mNext').disabled = curMes >= hoyK;
  $('#mIng').textContent = fmt0(x.ingresos); $('#mGas').textContent = fmt0(x.gastos);
  $('#mAh').textContent = fmt0(x.ahorro); $('#mInv').textContent = fmt0(x.inversion);
  $('#mAhBox').className = 'stat ' + (x.ahorro >= 0 ? 'pos' : 'neg');
  $('#mAhLbl').textContent = x.ahorro >= 0 ? 'Ahorro' : 'Déficit';
  const partes = [];
  if (x.tasa != null) partes.push(`Tasa de ahorro ${Math.round(x.tasa * 100)} %`);
  partes.push(`liquidez tras invertir ${fmt(x.liquidez)}`);
  if (x.revisar) partes.push(`${x.revisar} por revisar`);
  $('#mResumen').textContent = partes.join(' · ');
  const abiertos = leerAbiertos();
  pintarAnillos(x);
  $('#mGrupos').innerHTML = GRUPOS.map(g => {
    const cats = CATEGORIAS.filter(c => c.g === g.id).map(c => ({ c, real: x.cats[c.id] || 0, pres: x.pres(c.id) }))
      .sort((a, b) => (Math.abs(b.real) > 0.004) - (Math.abs(a.real) > 0.004) || b.real - a.real || b.pres - a.pres);
    const real = x.grupos[g.id], pres = x.presGrupo[g.id];
    const ing = g.id === 'ing';
    const pasadas = ing || g.id === 'neu' ? [] : cats.filter(o => o.pres > 0 && o.real > o.pres * 1.0001).sort((a, b) => (b.real - b.pres) - (a.real - a.pres));
    return `<section class="grupo ${abiertos.includes(g.id) ? '' : 'plegado'}" data-g="${g.id}"><div class="gh" role="button" tabindex="0" aria-expanded="${abiertos.includes(g.id)}"><span class="gt"><i style="background:${COLOR_G[g.id]}"></i>${esc(g.nombre.split(' (')[0])}</span><span class="gv"><span class="num">${fmt0(real)}</span>${pres > 0 && g.id !== 'neu' ? ` <small>${ing ? 'previsto' : 'de'} ${fmt0(pres)}</small>` : ''}</span>
      ${g.id === 'neu' ? '<small class="gn">Traspasos, préstamos y compras puntuales</small>' : pres > 0 ? barra(real, pres, ing, g.id === 'fij') : ''}${pasadas.length ? `<small class="gn">Por encima de lo previsto: <b class="neg">${esc(pasadas.slice(0, 3).map(o => o.c.nombre).join(', '))}${pasadas.length > 3 ? ` y ${pasadas.length - 3} más` : ''}</b></small>` : ''}</div>
      ${cats.map(o => `<div class="crow ${Math.abs(o.real) > 0.004 ? '' : 'cero'}" data-c="${o.c.id}"><span>${o.c.emoji}</span><span class="n">${esc(o.c.nombre)}</span><span class="v">${fmt(o.real)}${o.pres > 0 ? `<small>${ing ? 'previsto' : 'de'} ${fmt0(o.pres)}</small>` : ''}</span>${g.id === 'neu' ? '' : barra(o.real, o.pres, ing, g.id === 'fij')}</div>`).join('')}</section>`;
  }).join('');
}
// Anillo interior: grupos. Anillo exterior: categorías de cada grupo (mismo color, más claro cuanto menos pesan).
let anilloModo = 'gastos';
const COLOR_G = { ing: 'var(--green)', neu: 'var(--mut)', fij: 'var(--blue)', var: 'var(--amber)', dis: 'var(--pink)', inv: 'var(--violet)' };
function arco(cx, cy, r0, r1, a0, a1) {
  const p = (r, a) => `${(cx + r * Math.sin(a)).toFixed(2)},${(cy - r * Math.cos(a)).toFixed(2)}`, g = a1 - a0 > Math.PI ? 1 : 0;
  if (a1 - a0 >= 2 * Math.PI - 1e-6) a1 = a0 + 2 * Math.PI - 1e-4;
  return `M${p(r1, a0)}A${r1},${r1} 0 ${g} 1 ${p(r1, a1)}L${p(r0, a1)}A${r0},${r0} 0 ${g} 0 ${p(r0, a0)}Z`;
}
function pintarAnillos(x) {
  const grupos = anilloModo === 'todo' ? ['fij', 'var', 'dis', 'inv'] : ['fij', 'var', 'dis'];
  const datos = grupos.map(g => ({ g, cats: CATEGORIAS.filter(c => c.g === g).map(c => ({ c, v: x.cats[c.id] || 0 })).filter(o => o.v > 0.004).sort((a, b) => b.v - a.v) }))
    .map(d => ({ ...d, v: d.cats.reduce((s, o) => s + o.v, 0) })).filter(d => d.v > 0);
  const total = datos.reduce((s, d) => s + d.v, 0);
  $$('#anSeg button').forEach(b => b.classList.toggle('on', b.dataset.an === anilloModo));
  if (!total) { $('#anillo').innerHTML = '<p class="empty">Sin gastos este mes.</p>'; $('#anLeyenda').innerHTML = ''; $('#topCard').hidden = true; $('#anTot').innerHTML = ''; $('#anPct').textContent = ''; return; }
  const C0 = 110, gap = 0.012; let a = 0, inner = '', outer = '';
  for (const d of datos) {
    const a1 = a + d.v / total * 2 * Math.PI;
    inner += `<path d="${arco(C0, C0, 50, 70, a + gap / 2, a1 - gap / 2)}" fill="${COLOR_G[d.g]}"><title>${esc(GRUPO[d.g].nombre)}: ${fmt(d.v)}</title></path>`;
    let b = a;
    d.cats.forEach((o, i) => {
      const b1 = b + o.v / total * 2 * Math.PI, op = Math.max(0.35, 0.95 - i * 0.12);
      if (b1 - b > 0.004) outer += `<path d="${arco(C0, C0, 74, 102, b + gap / 2, b1 - gap / 2)}" fill="${COLOR_G[d.g]}" fill-opacity="${op}" data-c="${o.c.id}" style="cursor:pointer"><title>${esc(o.c.nombre)}: ${fmt(o.v)}</title></path>`;
      b = b1;
    });
    a = a1;
  }
  // un reembolso mayor que lo gastado deja una categoría en negativo: no se puede dibujar, pero sí cuenta en el total
  const neto = r2(grupos.reduce((s, g) => s + x.grupos[g], 0)), dev = CATEGORIAS.filter(c => grupos.includes(c.g) && (x.cats[c.id] || 0) < -0.004);
  const pctIng = x.ingresos > 0 ? Math.round(neto / x.ingresos * 100) : null;
  $('#anTot').innerHTML = `<span>${anilloModo === 'todo' ? 'Gastos + inversión' : 'Gastos'}</span><b>${esc(fmt0(neto))}</b>${dev.length ? `<small>Ya descontados ${esc(fmt0(total - neto))} de reembolsos (${esc(dev.map(c => c.nombre).join(', '))})</small>` : ''}`;
  $('#anPct').textContent = pctIng != null ? `${pctIng} % de lo que ingresas` : '';
  $('#anillo').innerHTML = `<svg viewBox="0 0 220 220" width="220" height="220" role="img" aria-label="Reparto del gasto">${inner}${outer}</svg>`;
  const top = datos.flatMap(d => d.cats.map((o, i) => ({ ...o, g: d.g, op: Math.max(0.35, 0.95 - i * 0.12) }))).sort((p, q) => q.v - p.v).slice(0, 6);
  $('#topCard').hidden = false;
  $('#anLeyenda').innerHTML = top.map(o => `<li data-c="${o.c.id}" style="cursor:pointer"><span><i style="background:${COLOR_G[o.g]};opacity:${o.op}"></i>${o.c.emoji} ${esc(o.c.nombre)}</span><b>${fmt0(o.v)} <small>${Math.round(o.v / total * 100)} %</small></b></li>`).join('');
}
const irACat = id => { lista = { ...lista, mes: curMes, cat: id, rev: false, q: '', n: 150 }; verTab('movs'); };
$('#anillo').onclick = e => { const p = e.target.closest('[data-c]'); if (p) irACat(p.dataset.c); };
$('#anLeyenda').onclick = e => { const p = e.target.closest('[data-c]'); if (p) irACat(p.dataset.c); };
$('#anSeg').onclick = e => { const b = e.target.closest('[data-an]'); if (b) { anilloModo = b.dataset.an; pintar(); } };

const leerAbiertos = () => { try { return JSON.parse(localStorage.getItem('finanzas-abiertos')) || []; } catch (e) { return []; } };
$('#mGrupos').onkeydown = e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('.gh')) { e.preventDefault(); e.target.click(); } };
$('#mGrupos').onclick = e => {
  const gh = e.target.closest('.gh');
  if (gh) {
    const id = gh.parentElement.dataset.g, l = leerAbiertos(), i = l.indexOf(id); if (i >= 0) l.splice(i, 1); else l.push(id);
    try { localStorage.setItem('finanzas-abiertos', JSON.stringify(l)); } catch (err) { }
    gh.parentElement.classList.toggle('plegado', i >= 0); gh.setAttribute('aria-expanded', i < 0); return;
  }
  const r = e.target.closest('[data-c]'); if (!r) return; lista = { ...lista, mes: curMes, cat: r.dataset.c, rev: false, q: '', n: 150 }; verTab('movs'); };
$('#mPrev').onclick = () => { curMes = antMes(curMes); pintar(); };
$('#mNext').onclick = () => { curMes = sigMes(curMes); pintar(); };

// ---------------- movimientos ----------------
function pintarMovs() {
  const meses = [...new Set(S.movs.map(mesDe))].sort().reverse();
  $('#fMes').innerHTML = `<option value="">Todos los meses</option>` + meses.map(k => `<option value="${k}" ${k === lista.mes ? 'selected' : ''}>${esc(etiquetaMesK(k))}</option>`).join('');
  $('#fCat').innerHTML = `<option value="">Todas las categorías</option>` + GRUPOS.map(g => `<optgroup label="${esc(g.nombre)}">${CATEGORIAS.filter(c => c.g === g.id).map(c => `<option value="${c.id}" ${c.id === lista.cat ? 'selected' : ''}>${c.emoji} ${esc(c.nombre)}</option>`).join('')}</optgroup>`).join('');
  if (document.activeElement !== $('#q')) $('#q').value = lista.q;
  $('#fRev').checked = lista.rev;
  const q = norm(lista.q), qn = lista.q.replace(',', '.').trim();
  const l = S.movs.filter(m => (!lista.mes || mesDe(m) === lista.mes) && (!lista.cat || m.categoria === lista.cat) && (!lista.rev || m.revisar)
    && (!q || norm(m.concepto).includes(q) || (qn && String(Math.abs(m.importe)).startsWith(qn))))
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || (b.ts || 0) - (a.ts || 0));
  const suma = r2(l.reduce((a, m) => a + m.importe, 0));
  $('#fTotal').textContent = l.length ? `${l.length} movimiento${l.length === 1 ? '' : 's'} · suma ${signo(suma)}` : 'Nada que mostrar con estos filtros.';
  pintarGrafMovs(l);
  $('#lMovs').innerHTML = listaPorDias(l.slice(0, lista.n));
  $('#lMas').hidden = l.length <= lista.n;
}
// Gráfica de lo filtrado: por días si hay un mes elegido, por meses si no. Sin categoría elegida suma solo gastos.
function pintarGrafMovs(l) {
  const g = lista.cat ? grupoDe(lista.cat) : null, m = new Map();
  for (const x of l) if (g || esGasto(grupoDe(x.categoria))) {
    const k = !lista.mes ? mesDe(x) : x.fecha < `${lista.mes}-01` ? 1 : ym(x.fecha) > lista.mes ? 31 : Number(x.fecha.slice(8));
    m.set(k, r2((m.get(k) || 0) + C.valorCat(x.categoria, x.importe)));
  }
  const que = lista.cat ? nombreCat(lista.cat) : 'Gasto', hay = [...m.values()].some(v => Math.abs(v) > 0.004);
  $('#movGrafBox').hidden = !hay; if (!hay) return;
  let datos, ticks = null, nota;
  if (lista.mes) {
    const n = Number(finMes(lista.mes).slice(8)), ml = MES[Number(lista.mes.slice(5)) - 1]; if (m.has(31) && n < 31) { m.set(n, r2((m.get(n) || 0) + m.get(31))); m.delete(31); }
    datos = Array.from({ length: n }, (_, i) => ({ l: String(i + 1), v: m.get(i + 1) || 0, t: `${i + 1} ${ml}\n${fmt(m.get(i + 1) || 0)}` })); ticks = [0, 4, 9, 14, 19, 24, n - 1];
    $('#movGrafT').textContent = `${que} por día · ${etiquetaMesK(lista.mes)}`;
    const top = datos.reduce((a, d) => d.v > a.v ? d : a, datos[0]); nota = `Total ${fmt0(datos.reduce((s, d) => s + d.v, 0))} · el día de más, el ${top.l}, con ${fmt0(top.v)}.`;
  } else {
    const ks = [...m.keys()].sort(), hoyK = ym(hoyIso()), fin = ks[ks.length - 1] > hoyK ? ks[ks.length - 1] : hoyK, todos = []; for (let k = C.meses()[0]; k <= fin; k = sigMes(k)) todos.push(k);
    const v = todos.slice(-24), varios = v[0].slice(0, 4) !== v[v.length - 1].slice(0, 4);
    datos = v.map(k => ({ l: etqMes(k, varios), v: m.get(k) || 0, cur: k === hoyK, t: `${etiquetaMesK(k)}${k === hoyK ? ' (en curso)' : ''}\n${fmt(m.get(k) || 0)}` }));
    $('#movGrafT').textContent = `${que} por mes`;
    const comp = datos.filter(d => !d.cur); nota = comp.length ? `Media de los meses completos: ${fmt0(comp.reduce((s, d) => s + d.v, 0) / comp.length)}.` : '';
  }
  $('#movGraf').innerHTML = barrasSVG(datos, { alto: 150, color: g ? COLOR_G[g] || 'var(--acc)' : 'var(--red)', ticks, titulo: $('#movGrafT').textContent });
  $('#movGrafN').textContent = nota;
}
const etqMes = (k, conAnio) => MES[Number(k.slice(5)) - 1] + (conAnio ? ` ${k.slice(2, 4)}` : '');
let qT;
$('#q').oninput = () => { clearTimeout(qT); qT = setTimeout(() => { lista.q = $('#q').value; lista.n = 150; pintar(); }, 200); };
$('#fMes').onchange = () => { lista.mes = $('#fMes').value; lista.n = 150; pintar(); };
$('#fCat').onchange = () => { lista.cat = $('#fCat').value; lista.n = 150; pintar(); };
$('#fRev').onchange = () => { lista.rev = $('#fRev').checked; lista.n = 150; pintar(); };
$('#lMas').onclick = () => { lista.n += 300; pintar(); };

// ---------------- historial ----------------
function pintarHistorial() {
  const ps = histModo === 'mes' ? C.historialMeses() : histModo === 'año' ? C.historialAnios() : C.historialSemanas();
  const val = p => p.sinDatos ? 0 : histModo === 'semana' ? p.quedan : p.ahorro;      // semana sin extracto todavía: no es ahorro, es que faltan datos
  $('#histNota').textContent = histModo === 'semana' ? `Lo que sobró (o faltó) del presupuesto semanal del día a día: ${fmt0(C.presSemanal())}.` : 'Ahorro real = ingresos − gastos. La inversión y los traspasos no restan.';
  const vis = ps.slice(histModo === 'año' ? 0 : histModo === 'mes' ? -24 : -26), varios = histModo === 'mes' && vis.length && vis[0].k.slice(0, 4) !== vis[vis.length - 1].k.slice(0, 4);
  const doble = histModo !== 'semana' && ps.some(p => p.inversion);      // meses y años: ahorro y, al lado, inversión
  $('#lgInv').hidden = !doble;
  $('#bars').innerHTML = vis.length ? barrasSVG(vis.map(p => ({ l: histModo === 'mes' ? etqMes(p.k, varios) : p.label, v: val(p), v2: p.inversion || 0, cur: p.enCurso,
    t: `${p.long}${p.enCurso ? ' (en curso)' : ''}\n${p.sinDatos ? 'Sin extracto todavía' : doble ? `Ahorro: ${fmt(p.ahorro)}\nInversión: ${fmt(p.inversion)}` : fmt(val(p))}` })), { alto: 200, color2: doble ? COLOR_G.inv : null, titulo: histModo === 'semana' ? 'Sobrante del presupuesto semanal' : 'Ahorro real e inversión' })
    : '<p class="empty">Aún no hay datos: importa el extracto del banco en Ajustes.</p>';
  $('#plist').innerHTML = [...ps].reverse().map(p => {
    const v = val(p);
    const sub = p.sinDatos ? 'Sin extracto todavía' : histModo === 'semana' ? `Día a día ${fmt(p.gastado)}` : `Ingresos ${fmt0(p.ingresos)} · Gastos ${fmt0(p.gastos)} · Invertido ${fmt0(p.inversion)}`;
    return `<li><span>${esc(p.long)}${p.enCurso ? ' <span class="tag">en curso</span>' : ''}<br><small style="color:var(--mut)">${esc(sub)}</small></span>${p.sinDatos ? '<b>—</b>' : `<b class="${v >= 0 ? 'pos' : 'neg'}">${v >= 0 ? '+' : ''}${fmt(v)}</b>`}</li>`;
  }).join('');
  // en qué se ha ido lo ahorrado (meses completos)
  const c = doble ? C.historialMeses().filter(p => !p.enCurso) : [], a = c.reduce((s, p) => s + p.ahorro, 0), i = c.reduce((s, p) => s + p.inversion, 0);
  $('#lineaN').hidden = !c.length;
  if (c.length) {
    const u = c[c.length - 1], mismo = c[0].k.slice(0, 4) === u.k.slice(0, 4);
    $('#lineaN').innerHTML = `De ${esc(mismo ? MESL[Number(c[0].k.slice(5)) - 1] : c[0].long.toLowerCase())} a ${esc(MESL[Number(u.k.slice(5)) - 1])} de ${u.k.slice(0, 4)} has ahorrado <b>${fmt0(a)}</b> y has invertido <b>${fmt0(i)}</b>. ` + (i > a + 1 ? `Los <b class="neg">${fmt0(i - a)}</b> de más han salido de lo que ya había en la cuenta o de préstamos.` : a > 0 ? `Inviertes el ${Math.round(i / a * 100)} % de lo que ahorras.` : '');
  }
}
$('#histSeg').onclick = e => { const b = e.target.closest('[data-h]'); if (!b) return; histModo = b.dataset.h; $$('#histSeg button').forEach(x => x.classList.toggle('on', x === b)); pintar(); };

// ---------------- ajustes ----------------
function pintarUltimoBanco() {
  const bm = S.movs.filter(m => m.origen === 'banco');
  const el = $('#ultBanco');
  if (!bm.length) { el.hidden = true; return; }
  const ult = ultimoBanco();
  const f = ult.split('-').reverse().join('/');
  const dias = Math.round((Date.parse(hoyIso()) - Date.parse(ult)) / 864e5);
  el.hidden = false;
  el.innerHTML = `Último movimiento importado: <b>${esc(etiquetaDia(ult))} ${ult.slice(0, 4)}</b>${dias > 0 ? ` (hace ${dias} día${dias === 1 ? '' : 's'})` : ''}.<br>Saca el PDF <b>desde el ${f}</b>, ese día incluido: lo que se repita no se duplica.`;
}
function pintarPresupuesto() {
  const g = C.mes(ym(hoyIso())).presGrupo, ing = g.ing, usos = ['fij', 'var', 'dis', 'inv'].map(id => ({ id, nombre: GRUPO[id].nombre.replace('Gastos ', '').replace(/^./, c => c.toUpperCase()), v: g[id], color: COLOR_G[id] }));
  const suma = r2(usos.reduce((s, u) => s + u.v, 0)), libre = r2(ing - suma);
  $('#presGraf').innerHTML = filasSVG([{ nombre: 'Entra', partes: [{ nombre: 'Ingresos previstos', v: ing, color: 'var(--green)' }] }, { nombre: 'Sale', partes: usos }], { titulo: 'Presupuesto mensual: ingresos frente a gastos e inversión' });
  $('#presLeg').innerHTML = usos.filter(u => u.v > 0).map(u => `<span><i style="background:${u.color}"></i>${esc(u.nombre)} ${fmt0(u.v)}</span>`).join('');
  $('#presNota').innerHTML = !ing ? 'Pon los ingresos previstos en «Presupuestos mensuales» para ver si cuadra.' : libre >= 0 ? `De <b>${fmt0(ing)}</b> previstos quedan <b class="pos">${fmt0(libre)}</b> sin asignar.` : `Lo presupuestado supera en <b class="neg">${fmt0(-libre)}</b> a los ingresos previstos (<b>${fmt0(ing)}</b>).`;
}
function pintarAjustes() {
  pintarPresupuesto();
  pintarUltimoBanco();
  const nube = S.modo === 'nube', conf = S.nubeConfigurada() && !S.sinNube;
  $('#cuentaInfo').textContent = !conf ? 'Aquí no se puede conectar con la nube (vista previa): los datos se guardan solo en este navegador.'
    : nube ? `Has entrado como ${S.usuario.email}. Todo se guarda en la nube y se ve igual en todos vuestros dispositivos.`
      : 'Entra con Google para guardar en la nube y compartir con tu pareja. Lo que hayas apuntado en este dispositivo se sube la primera vez.';
  if (conf && !nube) abrirPleg($('#cuentaCard'), true);
  $('#login').hidden = !conf || nube; $('#logout').hidden = !nube;
  $('#hogarCard').hidden = !nube || !S.hogar;
  if (nube && S.hogar) {
    const pa = S.pareja();
    $('#hogarInfo').textContent = pa ? `Compartes hogar con ${pa.nombre}. Todo lo apuntado e importado lo veis los dos.` : 'Todavía estás solo en el hogar: invita a tu pareja con el código.';
    $('#invitarBox').hidden = !!pa;
    $('#hogarCodigo').textContent = S.hogar.id;
    if (document.activeElement !== $('#miNombre')) $('#miNombre').value = S.nombreDe(S.usuario.uid);
  }
  $('#semInfo').textContent = `Gasto de las categorías marcadas con ☀️ (súper, bares, ropa, regalos, ocio…). ${S.aj.semanal != null && S.aj.semanal !== '' ? 'Lo has fijado a mano.' : `Ahora se calcula solo: ${fmt0(C.semanalDef())} a la semana.`}`;
  if (document.activeElement !== $('#semanal')) $('#semanal').value = String(C.presSemanal()).replace('.', ',');
  if (!$('#presList').contains(document.activeElement)) {
    $('#presList').innerHTML = GRUPOS.filter(g => g.id !== 'neu').map(g => `<div class="presg">${esc(g.nombre)}</div>` + CATEGORIAS.filter(c => c.g === g.id).map(c =>
      `<div class="pres"><span>${c.emoji}</span><span>${esc(c.nombre)}</span><input data-p="${c.id}" inputmode="decimal" value="${String(S.aj.presupuestos?.[c.id] ?? 0).replace('.', ',')}"><button data-d="${c.id}" class="${S.aj.diario?.[c.id] ? 'on' : ''}" title="Cuenta en el día a día" aria-label="Día a día">☀️</button></div>`).join('')).join('');
  }
  if (!$('#msList').contains(document.activeElement)) pintarMs(S.aj.mesSiguiente || []);
  if (!$('#recList').contains(document.activeElement)) pintarRec(S.aj.recurrentes || []);
  const reglas = Object.entries(S.aj.reglas || {});
  $('#reglasCard').hidden = !reglas.length;
  $('#reglasList').innerHTML = reglas.map(([k, c]) => `<li><span>«${esc(k)}»<br><small style="color:var(--mut)">→ ${emojiCat(c)} ${esc(nombreCat(c))}</small></span><button class="btn inline sec" data-borra="${esc(k)}">Quitar</button></li>`).join('');
}
function pintarRec(l) {
  const cats = GRUPOS.map(g => `<optgroup label="${esc(g.nombre)}">${CATEGORIAS.filter(c => c.g === g.id).map(c => `<option value="${c.id}">${c.emoji} ${esc(c.nombre)}</option>`).join('')}</optgroup>`).join('');
  $('#recList').innerHTML = l.map((r, i) => `<div class="rec" data-i="${i}" data-id="${esc(r.id)}" data-saltar="${esc((r.saltar || []).join(','))}">
    <div class="r1"><input data-r="concepto" value="${esc(r.concepto)}" placeholder="Concepto"><input data-r="importe" inputmode="decimal" value="${String(r.importe ?? '').replace('.', ',')}" placeholder="−50 o 250"></div>
    <div class="r2"><select data-r="categoria">${cats}</select><input data-r="dia" inputmode="numeric" value="${r.dia || 1}" title="Día del mes"><input data-r="desde" type="month" value="${esc(r.desde || ym(hoyIso()))}" title="Desde"><button data-rx="${i}" aria-label="Quitar">✕</button></div></div>`).join('') || '<p class="small">No hay ninguno.</p>';
  $$('#recList .rec').forEach((row, i) => row.querySelector('[data-r="categoria"]').value = l[i].categoria || 'otros_ing');
}
const leerRec = () => $$('#recList .rec').map(row => {
  const v = k => row.querySelector(`[data-r="${k}"]`).value;
  return { id: row.dataset.id, concepto: v('concepto').trim(), importe: leerImporte(v('importe')), categoria: v('categoria'),
    dia: Math.min(28, Math.max(1, Number(v('dia')) || 1)), desde: v('desde') || ym(hoyIso()), saltar: row.dataset.saltar ? row.dataset.saltar.split(',') : [] };
});
$('#recList').onclick = e => { const b = e.target.closest('[data-rx]'); if (!b) return; const l = leerRec(); l.splice(Number(b.dataset.rx), 1); pintarRec(l); };
$('#recAdd').onclick = () => pintarRec([...leerRec(), { id: Date.now().toString(36), concepto: '', importe: '', categoria: 'otros_ing', dia: 1, desde: ym(hoyIso()) }]);
$('#recOk').onclick = async () => {
  const l = leerRec().filter(r => r.concepto && r.importe && !isNaN(r.importe));
  try { await S.guardarAj({ recurrentes: l }); toast('Recurrentes guardados'); generarRecurrentes(true); } catch (e) { fallo(e); }
};
// Apunta los recurrentes que falten hasta hoy. id fijo por mes: aunque abráis la app los dos a la vez, no se duplica.
let generando = false;
async function generarRecurrentes(forzar = false) {
  if (generando || !S.listo || (S.modo === 'nube' && !S.hogar?.miembros?.length)) return;
  const l = S.aj.recurrentes || []; if (!l.length) return;
  const hoy = hoyIso(), minK = `${new Date().getFullYear() - 1}-01`, ids = new Set(S.movs.map(m => m.id)), nuevos = [];
  for (const r of l) {
    for (let k = r.desde > minK ? r.desde : minK; k <= ym(hoy); k = sigMes(k)) {
      const fecha = `${k}-${String(r.dia).padStart(2, '0')}`, id = `rec-${r.id}-${k}`;
      if (fecha > hoy || ids.has(id) || (r.saltar || []).includes(k)) continue;
      nuevos.push({ id, fecha, concepto: r.concepto, importe: r.importe, categoria: r.categoria, origen: 'recurrente', creadoPor: S.usuario.uid, ts: Date.now() });
    }
  }
  if (!nuevos.length) return;
  generando = true;
  try { await S.addMany(nuevos); if (forzar) toast(`${nuevos.length} apuntes recurrentes añadidos`); } catch (e) { console.error(e); } finally { generando = false; }
}

function pintarMs(l) {
  $('#msList').innerHTML = l.map((r, i) => `<div class="ms"><input data-mt="${i}" value="${esc(r.texto)}" placeholder="Texto del concepto"><input data-md="${i}" inputmode="numeric" value="${r.desde}" placeholder="Día"><button data-mx="${i}" aria-label="Quitar">✕</button></div>`).join('');
}
const leerMs = () => $$('#msList .ms').map(row => ({ texto: row.querySelector('[data-mt]').value.trim(), desde: Number(row.querySelector('[data-md]').value) || 1 }));
$('#msList').onclick = e => { const b = e.target.closest('[data-mx]'); if (!b) return; const l = leerMs(); l.splice(Number(b.dataset.mx), 1); pintarMs(l); };
$('#msAdd').onclick = () => pintarMs([...leerMs(), { texto: '', desde: 25 }]);
$('#msOk').onclick = () => S.guardarAj({ mesSiguiente: leerMs().filter(r => r.texto) }).then(() => toast('Guardado (se aplica a lo que importes a partir de ahora)')).catch(fallo);
$('#presList').onclick = e => { const b = e.target.closest('[data-d]'); if (b) b.classList.toggle('on'); };
$('#presOk').onclick = () => {
  const presupuestos = {}, diario = {};
  $$('#presList [data-p]').forEach(i => { const v = leerImporte(i.value || '0'); presupuestos[i.dataset.p] = isNaN(v) ? 0 : v; });
  $$('#presList [data-d]').forEach(b => { if (b.classList.contains('on')) diario[b.dataset.d] = true; });
  S.guardarAj({ presupuestos, diario }).then(() => toast('Presupuestos guardados')).catch(fallo);
};
$('#semanalOk').onclick = () => { const v = leerImporte($('#semanal').value); if (!(v >= 0)) { toast('Importe no válido'); return; } S.guardarAj({ semanal: v }).then(() => toast('Guardado')).catch(fallo); };
$('#semanalAuto').onclick = () => S.guardarAj({ semanal: null }).then(() => toast('Cálculo automático')).catch(fallo);
$('#reglasList').onclick = async e => {
  const b = e.target.closest('[data-borra]'); if (!b) return;
  const r = { ...(S.aj.reglas || {}) }; delete r[b.dataset.borra];
  S.guardarAj({ reglas: r }).then(() => toast('Regla quitada')).catch(fallo);
};
$('#login').onclick = () => S.login().catch(e => toast('No se pudo entrar: ' + (e.code || e.message)));
$('#logout').onclick = async () => { if (await confirmar('¿Cerrar sesión en este dispositivo?', 'Cerrar sesión')) S.logout(); };
$('#miNombreOk').onclick = () => { const n = $('#miNombre').value.trim(); if (n) S.miNombre(n).then(() => toast('Nombre guardado')).catch(fallo); };
$('#copiarCodigo').onclick = () => navigator.clipboard?.writeText(S.hogar.id).then(() => toast('Código copiado'), () => toast('Cópialo a mano'));
$('#unir').onclick = async () => {
  const c = $('#unirCodigo').value.trim(); if (!c) return;
  if (!await confirmar('¿Unirte al hogar de tu pareja?', 'Unirme', 'Lo que tengas apuntado se copiará allí.')) return;
  try { await S.unirse(c); toast('¡Ya compartís hogar!'); } catch (e) { toast('No se pudo: comprueba el código (' + (e.code || e.message) + ')'); }
};

// importar extracto
$('#importBtn').onclick = () => $('#importFile').click();
$('#importFile').onchange = async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  toast('Leyendo el extracto…', 20000);
  try {
    const r = await leerExtracto(file);
    if (!r.movs.length) { toast('No he encontrado movimientos en ese PDF. ¿Es el de «Movimientos de cuenta» de Laboral Kutxa?', 6000); return; }
    const prep = prepararImport(r, S);
    $('#toast').hidden = true;
    mostrarImport(r, prep);
  } catch (err) { console.error(err); toast('No se pudo leer el PDF: ' + err.message, 6000); }
};
function mostrarImport(r, { nuevos, repetidos, sustituyen, sobran, saldo }) {
  const antes = P.saldoBanco(), hayAlgo = nuevos.length || saldo || sobran.length;
  const fechas = r.movs.map(m => m.fecha).sort();
  const porCat = {};
  nuevos.forEach(m => porCat[m.categoria] = (porCat[m.categoria] || 0) + 1);
  const top = Object.entries(porCat).sort((a, b) => b[1] - a[1]);
  const nRev = nuevos.filter(m => m.revisar).length, nMes = nuevos.filter(m => m.mes).length;
  $('#impSheet').innerHTML = `<div class="tit"><span>Extracto leído</span><button class="x" data-x aria-label="Cerrar">✕</button></div>
    <p class="small" style="margin:0">${esc(r.cuenta || 'Laboral Kutxa')}<br>Del ${esc(etiquetaDia(fechas[0]))} ${fechas[0].slice(0, 4)} al ${esc(etiquetaDia(fechas[fechas.length - 1]))} ${fechas[fechas.length - 1].slice(0, 4)}</p>
    <p class="small">${r.saltos ? `<span class="ko-txt">⚠️ El saldo no encadena en ${r.saltos} punto${r.saltos === 1 ? '' : 's'}: puede faltar alguna línea.</span>` : '<span class="ok-txt">✓ Saldo comprobado línea a línea: no falta ningún movimiento.</span>'}</p>
    <div class="imp-res stats"><div class="stat"><div class="v">${r.movs.length}</div><div class="l">Leídos</div></div><div class="stat pos"><div class="v">${nuevos.length}</div><div class="l">Nuevos</div></div><div class="stat"><div class="v">${repetidos.length}</div><div class="l">Ya estaban</div></div></div>
    ${saldo ? `<p class="small">Saldo del banco según el extracto: <b>${fmt(saldo.saldo)}</b>${antes && !nuevos.length && Math.abs(antes.saldo - saldo.saldo) > 0.005 ? ` (la app tenía ${fmt(antes.saldo)}; se corrige)` : ''}.</p>` : ''}
    ${sustituyen.length ? `<p class="small">${sustituyen.length === 1 ? 'Un cargo de un extracto anterior se sustituye por su versión definitiva' : `${sustituyen.length} cargos de extractos anteriores se sustituyen por su versión definitiva`}, con la categoría que le pusieras.</p>` : ''}
    ${sobran.length ? `<label class="chk"><input type="checkbox" id="impSobran" checked><span>Quitar ${sobran.length === 1 ? 'un movimiento que está' : `${sobran.length} movimientos que están`} en la app pero no en este extracto</span></label><ul class="plist">${sobran.slice(0, 10).map(m => `<li><span>${esc(etiquetaDia(m.fecha))} · ${esc(m.concepto)}</span><b>${signo(m.importe)}</b></li>`).join('')}${sobran.length > 10 ? `<li><span>y ${sobran.length - 10} más</span><b></b></li>` : ''}</ul>` : ''}
    ${nuevos.length ? `<p class="small">${nRev} quedarán marcados para revisar (sobre todo Bizums con nombre de persona).${nMes ? ` ${nMes} nóminas de final de mes contarán para el mes siguiente.` : ''}</p>` : ''}
    <ul class="plist">${top.slice(0, 12).map(([c, n]) => `<li><span>${emojiCat(c)} ${esc(nombreCat(c))}</span><b>${n}</b></li>`).join('')}${top.length > 12 ? `<li><span>y ${top.length - 12} categorías más</span><b></b></li>` : ''}</ul>
    <div class="two"><button class="btn sec" data-x>Cancelar</button><button class="btn" id="impOk" ${hayAlgo ? '' : 'disabled'}>${nuevos.length ? `Importar ${nuevos.length}` : 'Actualizar saldo'}</button></div>`;
  $('#impBg').hidden = false;
  $$('#impSheet [data-x]').forEach(b => b.onclick = () => $('#impBg').hidden = true);
  $('#impOk').onclick = async () => {
    $('#impOk').disabled = true; $('#impOk').textContent = 'Importando…';
    try {
      const fuera = [...sustituyen, ...($('#impSobran')?.checked ? sobran.map(m => m.id) : [])];
      if (nuevos.length) await S.addMany(nuevos);
      if (fuera.length) await S.delMany(fuera);
      if (saldo) await S.guardarAj({ banco: saldo });
      $('#impBg').hidden = true;
      toast(`${nuevos.length ? `${nuevos.length} movimientos importados. ` : ''}${saldo ? `Saldo del banco: ${fmt(saldo.saldo)}` : ''}`, 5000);
      curMes = ym(hoyIso()); verTab('mes');
    } catch (e) { fallo(e); $('#impOk').disabled = false; $('#impOk').textContent = 'Reintentar'; }
  };
}

// copia de seguridad
$('#exportar').onclick = () => {
  const datos = { app: 'finanzas', v: 2, fecha: new Date().toISOString(), aj: S.aj, movs: S.movs };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(datos)], { type: 'application/json' }));
  a.download = `finanzas-copia-${hoyIso()}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
$('#restaurarBtn').onclick = () => $('#restaurarFile').click();
$('#restaurarFile').onchange = async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  try {
    const d = JSON.parse(await file.text());
    if (d.app !== 'finanzas' || d.v !== 2 || !Array.isArray(d.movs)) throw new Error('no es una copia de esta versión de la app');
    if (!await confirmar('¿Recuperar esta copia?', 'Recuperar', `Copia del ${new Date(d.fecha).toLocaleString('es-ES')} con ${d.movs.length} movimientos. Se añaden y sustituyen los que tengan el mismo identificador; los ajustes se reemplazan.`)) return;
    await S.addMany(d.movs.map(m => ({ ...m })));
    if (d.aj) await S.guardarAj(d.aj);
    toast('Copia recuperada');
  } catch (err) { toast('No se pudo leer: ' + err.message, 5000); }
};
$('#dupBtn').onclick = () => {
  const { exactos, pendientes } = buscarDuplicados(S);
  if (!exactos.length && !pendientes.length) { toast('No hay movimientos duplicados'); return; }
  const fila = (x, i, marcado) => `<label class="dup"><input type="checkbox" data-dup="${i}" ${marcado ? 'checked' : ''}><span><b>${esc(x.borrar.concepto)}</b><small>${esc(etiquetaDia(x.borrar.fecha))} · ${signo(x.borrar.importe)}${x.borrar.revisar === false || !x.borrar.revisar ? '' : ' · sin revisar'} — se queda el ${x.queda.revisar ? 'otro' : 'que ya corregiste'}${x.queda.fecha !== x.borrar.fecha ? ` (${esc(etiquetaDia(x.queda.fecha))}, ${signo(x.queda.importe)})` : ''}</small></span></label>`;
  const todos = [...exactos, ...pendientes];
  const h = hoja(`<div class="tit"><span>Duplicados encontrados</span><button class="x" data-x aria-label="Cerrar">✕</button></div>
    ${exactos.length ? `<p class="small" style="margin-top:0">${exactos.length} movimiento${exactos.length === 1 ? '' : 's'} del banco repetido${exactos.length === 1 ? '' : 's'} por importar extractos que se solapan. Se borra la copia nueva y se queda la que ya tenías (con tus correcciones).</p>${exactos.map((x, i) => fila(x, i, true)).join('')}` : ''}
    ${pendientes.length ? `<p class="small">${pendientes.length} cargo${pendientes.length === 1 ? '' : 's'} «PENDING» que ya tiene${pendientes.length === 1 ? '' : 'n'} su versión definitiva. Revísalos: el importe puede variar un poco.</p>${pendientes.map((x, i) => fila(x, exactos.length + i, true)).join('')}` : ''}
    <button class="btn danger" id="dupOk">Borrar los marcados</button>`);
  h.el.querySelector('#dupOk').onclick = async () => {
    const sel = [...h.el.querySelectorAll('[data-dup]:checked')].map(c => todos[Number(c.dataset.dup)]);
    if (!sel.length) { h.cerrar(); return; }
    try {
      // si la copia que se borra era la que habías corregido, la categoría pasa a la que se queda
      const cambios = sel.filter(x => x.queda.revisar && !x.borrar.revisar).map(x => ({ id: x.queda.id, patch: { categoria: x.borrar.categoria, revisar: false, ...(x.borrar.mes ? { mes: x.borrar.mes } : {}) } }));
      if (cambios.length) await S.updMany(cambios);
      await S.delMany(sel.map(x => x.borrar.id));
      h.cerrar(); toast(`${sel.length} duplicado${sel.length === 1 ? '' : 's'} borrado${sel.length === 1 ? '' : 's'}`);
    } catch (e) { fallo(e); }
  };
};
$('#borrarTodo').onclick = async () => {
  if (!await confirmar(`¿Borrar los ${S.movs.length} movimientos?`, 'Borrar todo', 'No se puede deshacer. Guarda antes una copia si la quieres.', true)) return;
  try { await S.delMany(S.movs.map(m => m.id)); toast('Movimientos borrados'); } catch (e) { fallo(e); }
};

// ================= PATRIMONIO (bloque 2) =================
let P = null;
const fotosDe = () => S.aj.fotos || FOTOS_EXCEL;
const pasivosDe = () => S.aj.pasivos || PASIVOS_DEF;
const pct = (v, d = 1) => v == null ? '—' : (v * 100).toFixed(d).replace('.', ',') + ' %';
const fmtCant = n => (Number(n) || 0).toLocaleString('es-ES', { maximumFractionDigits: 8 });
function hoja(html) {
  const bg = document.createElement('div'); bg.className = 'sheet-bg';
  bg.innerHTML = `<div class="sheet">${html}</div>`;
  const cerrar = () => bg.remove();
  bg.onclick = e => { if (e.target === bg || e.target.closest('[data-x]')) cerrar(); };
  document.body.appendChild(bg);
  return { el: bg.querySelector('.sheet'), cerrar };
}

async function refrescarPrecios(forzar = false) {
  const cambio = await actualizarPrecios(S.aj.activos || [], forzar);
  // si estás escribiendo en una casilla no se repinta, para no borrarte lo escrito
  const escribiendo = /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName || '');
  if (cambio && (forzar || !escribiendo)) pintar();
}
// Revisión automática: al arrancar, cuando llegan tus activos de la nube, al volver a la app y cada minuto con ella
// abierta. actualizarPrecios solo consulta lo que tenga más de 5 minutos; tras un fallo se reintenta al minuto.
let preciosRevisados = 0, preciosClave = '';
function revisarPrecios() {
  if (!S.listo || document.hidden) return;
  const clave = (S.aj.activos || []).map(a => a.cgId || a.ticker || '').join('|');
  if (clave === preciosClave && Date.now() - preciosRevisados < 55e3) return;
  preciosClave = clave; preciosRevisados = Date.now();
  refrescarPrecios();
}
document.addEventListener('visibilitychange', revisarPrecios);
window.addEventListener('pageshow', revisarPrecios);
window.addEventListener('online', revisarPrecios);
setInterval(revisarPrecios, 60e3);
const horaCorta = t => { const d = new Date(t), h = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }); return iso(d) === hoyIso() ? h : `${d.getDate()} ${MES[d.getMonth()]}, ${h}`; };
function textoPrecios() {
  const acts = S.aj.activos || [], pr = getPrecios(), l = [];
  if (acts.some(a => a.tipo === 'cripto')) {
    const h = horaCripto(acts);
    l.push(`Cripto: ${h ? horaCorta(h) : 'sin precio de alguna moneda'}${pr.err.cripto ? ` (última consulta fallida: ${pr.err.cripto})` : ''}`);
  }
  if (acts.some(a => a.tipo === 'bolsa')) {
    const finde = [0, 6].includes(new Date().getDay());
    l.push(`Bolsa: ${pr.yfTs ? horaCorta(pr.yfTs) : 'sin precios todavía'}${finde ? ' (cerrada)' : ''}${pr.err.bolsa ? ` (última consulta fallida: ${pr.err.bolsa})` : ''}`);
  }
  return l.join(' · ');
}

let asigEdit = false;
function pintarPatrimonio() {
  const r = P.resumen();
  $('#pNeto').textContent = fmt(r.neto);
  $('#pNeto').style.color = r.neto < 0 ? 'var(--red)' : '';
  $('#pAct').textContent = fmt0(r.activos); $('#pPasT').textContent = fmt0(r.totalPasivos);
  const fotos = fotosDe(), ant = fotos[antMes(ym(hoyIso()))];
  if (ant) { const d = r2(r.neto - netoFoto(ant)); $('#pVar').textContent = (d >= 0 ? '+' : '') + fmt0(d); $('#pVar').parentElement.className = 'stat ' + (d >= 0 ? 'pos' : 'neg'); }
  else { $('#pVar').textContent = '—'; $('#pVar').parentElement.className = 'stat'; }
  const b = P.saldoBanco();
  $('#pPrecios').textContent = [b ? `Banco: ${etiquetaDia(b.fecha).toLowerCase()}` : 'Importa un extracto para tener el saldo del banco', textoPrecios()].filter(Boolean).join(' · ');

  $('#pPlats').innerHTML = P.porPlataforma().map(p => {
    const sub = p.cart ? (p.cart.base ? `Cuadrado el ${etiquetaDia(p.cart.base.fecha)} · toca para cuadrar` : 'Sin cuadrar todavía · toca para cuadrar') : p.banco ? (p.activos.length ? `Extracto ${fmt(p.banco.saldo)} + ${fmt(r2(p.valor - p.banco.saldo))} añadidos a mano` : `Saldo del extracto (${etiquetaDia(p.banco.fecha).toLowerCase()})`) : `${p.activos.length} activo${p.activos.length === 1 ? '' : 's'}${p.sinPrecio ? ` · ${p.sinPrecio} sin precio` : ''}`;
    return `<div class="plat" data-plat="${p.id}"><span class="e">${p.emoji}</span><span><b>${esc(p.nombre)}</b><br><small>${esc(sub)}${p.aportado ? ` · enviado desde el banco ${fmt0(p.aportado)}` : ''}</small></span><span class="v">${fmt(p.valor)}</span>${p.valor > 0 && r.activos > 0 ? `<div class="pb"><i style="width:${p.valor / r.activos * 100}%"></i></div>` : ''}</div>`;
  }).join('');

  // inversión: metido, valor y ETF mundial; rentabilidad frente al coste de la deuda
  const t = P.inversion(), conTae = r.pasivos.filter(p => !p.sinTae && p.pendienteHoy > 0);
  const deuda = r2(conTae.reduce((s, p) => s + p.pendienteHoy, 0));
  const taeMedia = deuda > 0 ? conTae.reduce((s, p) => s + p.pendienteHoy * p.tae, 0) / deuda / 100 : null;
  let html = '';
  if (t) {
    const varios = t.eje[0].slice(0, 4) !== t.eje[t.eje.length - 1].slice(0, 4), idx = t.indice, g = t.ganancia;
    html += `<div class="stats"><div class="stat"><div class="v">${fmt0(t.aportado)}</div><div class="l">Has metido</div></div><div class="stat"><div class="v">${t.hayValor ? fmt0(t.valorHoy) : '—'}</div><div class="l">Vale hoy</div></div><div class="stat ${!t.hayValor ? '' : g >= 0 ? 'pos' : 'neg'}"><div class="v">${t.hayValor ? (g >= 0 ? '+' : '') + fmt0(g) : '—'}</div><div class="l">${g >= 0 || !t.hayValor ? 'Ganas' : 'Pierdes'}</div></div></div>`;
    if (t.eje.length > 1) html += `<div class="legend"><span><i class="raya"></i>Metido</span><span><i style="background:var(--acc)"></i>Lo que vale</span>${idx ? '<span><i style="background:var(--blue)"></i>En un ETF mundial</span>' : ''}</div>`
      + lineasSVG(t.eje.map(k => etqMes(k, varios)), [{ nombre: 'Metido', v: t.metido, color: 'var(--mut)', dash: '4 3' }, ...(idx ? [{ nombre: 'ETF mundial', v: idx.serie, color: 'var(--blue)', fina: true }] : []), { nombre: 'Vale', v: t.valor, color: 'var(--acc)' }], { alto: 185, desdeCero: true, titulo: 'Inversión: metido frente a valor', largas: t.eje.map((k, i) => etiquetaMesK(k) + (i === t.eje.length - 1 ? ' (ahora)' : '')) });
    if (idx && t.hayValor) { const d = t.valorHoy - idx.valorHoy; html += `<p class="small">Tu cartera vale <b class="${d >= 0 ? 'pos' : 'neg'}">${fmt0(Math.abs(d))} ${d >= 0 ? 'más' : 'menos'}</b> que si hubieras metido lo mismo, los mismos días, en un ETF mundial.</p>`; }
    if (t.hayValor && t.tir != null) {
      const filas = [{ nombre: 'Tu cartera', v: t.tir, color: 'var(--acc)' }, ...(idx?.tir != null ? [{ nombre: 'ETF mundial', v: idx.tir, color: 'var(--blue)' }] : []), ...(taeMedia != null ? [{ nombre: 'Lo que cuesta tu deuda', v: taeMedia, color: 'var(--red)' }] : [])];
      html += `<h3 class="sub">Rentabilidad al año</h3>${barrasPct(filas.map(f => ({ ...f, texto: pct(f.v) })))}`;
      if (taeMedia != null) { const dif = t.tir - taeMedia; html += `<p class="small">La deuda te cuesta unos <b>${fmt0(deuda * taeMedia)} al año</b>. ${dif > 0.02 ? 'De momento la cartera rinde más que eso.' : dif > 0 ? 'La cartera rinde casi lo mismo, con mucho más riesgo que amortizar.' : `Ahora mismo amortizar gana: es un ${pct(taeMedia)} seguro.`}</p>`; }
    }
    html += `<details class="mas"><summary>Cómo se calcula</summary><p class="small">Cuenta todo lo que está fuera del banco, también el fondo de emergencia. Empieza en ${esc(etiquetaMesK(t.desde).toLowerCase())}, y los ${fmt0(t.inicial)} que ya valía entonces cuentan como metidos. Las aportaciones salen de los movimientos del banco.</p>${idx ? `<p class="small">ETF: ${esc(idx.nombre)}, con sus precios de cierre, sin comisiones ni impuestos.</p>` : ''}<p class="small">La rentabilidad al año es la TIR: tiene en cuenta cuándo metiste cada euro.${monthsBetween(t.desde, ym(hoyIso())) < 12 ? ' Con menos de un año de datos exagera hacia arriba y hacia abajo, y tan poco tiempo no distingue acierto de suerte.' : ''}</p></details>`;
    if (t.faltanPrecios) html += '<p class="small ko-txt">Falta el precio de algún activo: la cifra real es mayor.</p>';
  }
  if (r.pasivos.some(p => p.sinTae)) html += `<p class="small">Pon la TAE de tus deudas (en «Deudas», abajo) para compararla con lo que rinde la cartera.</p>`;
  $('#pInv').innerHTML = html || '<p class="small">Faltan datos.</p>';

  // asignación
  const a = P.asignacion(), meses = n => n.toFixed(1).replace('.', ',');
  const meta = (nombre, texto, p) => `<div class="meta"><span>${nombre}</span><b>${texto}</b><div class="pb"><i style="width:${Math.min(100, Math.max(0, p * 100))}%"></i></div></div>`;
  $('#pAsig').innerHTML = `<p class="small" style="margin-top:0">Reparto de lo invertido (${fmt0(a.inv)}). La marca es tu objetivo.</p>` +
    a.filas.map(f => `<div class="asig"><div class="n">${esc(f.nombre)}<small>${pct(f.pct / 100, 0)} de ${f.obj} %${Math.abs(f.ajuste) >= 50 ? ` · ${f.ajuste > 0 ? 'faltan' : 'sobran'} ${fmt0(Math.abs(f.ajuste))}` : ''}</small><div class="dbar"><i style="width:${Math.min(100, f.pct)}%"></i><u style="left:${Math.min(100, f.obj)}%"></u></div></div>${asigEdit ? `<input data-asig="${f.id}" inputmode="numeric" value="${f.obj}" aria-label="Objetivo de ${esc(f.nombre)} en %">` : `<b class="num">${fmt0(f.valor)}</b>`}</div>`).join('') +
    (a.sumaObj !== 100 ? `<p class="small ko-txt">Los objetivos suman ${a.sumaObj} %, deberían sumar 100 %.</p>` : '') +
    `<h3 class="sub">Colchón</h3>${meta('Fondo de emergencia', `${fmt0(a.fe)} de ${fmt0(a.feMeta)}`, a.feMeta ? a.fe / a.feMeta : 0)}${a.mesesCubiertos == null ? '' : meta('Fondo + efectivo', `${meses(a.mesesCubiertos)} de ${a.feMeses} meses de gasto`, a.mesesCubiertos / a.feMeses)}
    <p class="small">Meta: ${a.feMeses} meses de tu gasto medio (${fmt0(a.gastoMedio)}).</p>` +
    (asigEdit ? `<label for="feMeses">Meses de gasto en el fondo</label><input id="feMeses" inputmode="numeric" value="${a.feMeses}"><div class="two"><button class="btn sec" id="asigNo">Cancelar</button><button class="btn" id="asigOk">Guardar</button></div>` : '<button class="btn sec" id="asigEd">Cambiar objetivos</button>');
  if (asigEdit) {
    $('#asigNo').onclick = () => { asigEdit = false; pintar(); };
    $('#asigOk').onclick = () => {
      const o = {}; $$('[data-asig]').forEach(i => o[i.dataset.asig] = Number(i.value) || 0);
      const fe = { meses: Math.max(1, Number($('#feMeses').value) || 3) }; asigEdit = false;
      S.guardarAj({ asignacion: o, fe }).then(() => toast('Objetivos guardados')).catch(fallo);
    };
  } else $('#asigEd').onclick = () => { asigEdit = true; pintar(); };

  // pasivos
  $('#pPas').innerHTML = pasivosDe().map(p => {
    const e = P.estadoPasivo(p);
    const fin = p.cerrado ? 'cerrada' : e.pagada ? `pagada en ${etiquetaMesK(e.pagadaEn).toLowerCase()} según tus datos` : e.fin ? 'termina ' + etiquetaMesK(e.fin).toLowerCase() : e.nunca ? 'no termina nunca: la cuota no cubre los intereses' : 'pon la cuota para saber cuándo termina';
    const aviso = e.incoherente ? `<div class="small ko-txt" style="margin-top:4px">⚠️ Pero el banco la sigue cobrando en ${esc(etiquetaMesK(e.incoherente).toLowerCase())}: revisa el pendiente o la fecha (¿es de ${Number(p.aFecha.slice(0, 4)) + 1}?).</div>` : '';
    const det = e.pagosDetectados ? ` · ${e.pagosDetectados} pago${e.pagosDetectados === 1 ? '' : 's'} en el banco` : '';
    return `<div class="pas" data-pas="${esc(p.id)}"><div class="r"><b>${esc(p.nombre)}${p.cerrado ? ' <span class="tag">Cerrada</span>' : ''}</b><b>${fmt(e.pendienteHoy)}</b></div>
      <small>${p.cuota ? fmt(p.cuota) + '/mes' : 'sin cuota'} · ${e.sinTae ? 'TAE sin poner' : 'TAE ' + String(p.tae).replace('.', ',') + ' %'} · ${esc(fin)}${!e.sinTae && e.interesesFuturos ? ` · faltan ${fmt0(e.interesesFuturos)} de intereses` : ''}${det}</small>${aviso}</div>`;
  }).join('') || '<p class="small">Sin deudas.</p>';

  // fotos
  const ks = Object.keys(fotos).sort();
  const curK = ym(hoyIso());
  $('#pFotos').innerHTML = ks.slice().reverse().map(k => { const f = fotos[k], n = netoFoto(f);
    return `<li data-foto="${k}" style="cursor:pointer"><span>${esc(etiquetaMesK(k))} <span class="tag">${k === curK ? 'en curso' : f.origen === 'auto' ? 'auto' : f.origen === 'manual' ? 'a mano' : 'Excel'}</span><br><small style="color:var(--mut)">efectivo ${fmt0((f.efectivo || 0) + (f.fe || 0))} · invertido ${fmt0((f.cripto || 0) + (f.tradfi || 0) + (f.materias || 0) + (f.inmob || 0))} · deudas ${fmt0(f.pasivos || 0)}</small></span><b class="${n >= 0 ? 'pos' : 'neg'}">${fmt(n)}</b></li>`; }).join('');
  // evolución del neto: todos los meses en el eje (aunque falte alguno) y el actual con el valor de ahora mismo
  const eje = []; for (let k = ks[0] < curK ? ks[0] : curK; k <= curK; k = sigMes(k)) eje.push(k);
  const varios = eje[0].slice(0, 4) !== curK.slice(0, 4);
  $('#pGraf').innerHTML = eje.length > 1 ? lineasSVG(eje.map(k => etqMes(k, varios)), [{ v: eje.map(k => k === curK ? r.neto : fotos[k] ? netoFoto(fotos[k]) : null), color: 'var(--acc)' }], { area: true, titulo: 'Patrimonio neto por meses', largas: eje.map(k => etiquetaMesK(k) + (k === curK ? ' (ahora)' : '')) }) : '';
}
const monthsBetween = (a, b) => { const [y1, m1] = a.split('-').map(Number), [y2, m2] = b.split('-').map(Number); return (y2 - y1) * 12 + m2 - m1; };
$('#pRefresh').onclick = () => { toast('Buscando precios…'); refrescarPrecios(true).then(() => toast(textoPrecios() ? 'Precios. ' + textoPrecios() : 'No hay activos con precio', 5000)); };

// ---- activos de una plataforma ----
$('#pPlats').onclick = e => { const r = e.target.closest('[data-plat]'); if (r) abrirPlataforma(r.dataset.plat); };
function abrirPlataforma(pid) {
  const p = P.porPlataforma().find(x => x.id === pid);
  if (p.cartera) return abrirCartera(p);
  const h = hoja(`<div class="tit"><span>${p.emoji} ${esc(p.nombre)}</span><button class="x" data-x aria-label="Cerrar">✕</button></div>
    ${p.banco ? `<p class="small" style="margin-top:0">El efectivo del banco sale del saldo del último extracto${p.banco ? ` (${fmt(p.banco.saldo)} el ${esc(etiquetaDia(p.banco.fecha))})` : ''}. Aquí puedes añadir otras cosas que tengas en Laboral Kutxa.</p>` : ''}
    <div id="actList">${p.activos.map(a => `<div class="act" data-act="${esc(a.id)}"><span><b>${esc(a.nombre || a.ticker || a.simbolo)}</b>${a.tipo === 'bolsa' && a.nombre !== a.ticker ? ` <small>${esc(a.ticker)}</small>` : ''}<br><small>${a.tipo === 'cripto' || a.tipo === 'bolsa' ? `${fmtCant(a.cantidad)} × ${a.precio == null ? 'sin precio' : fmt(a.precio)}` : 'saldo en €'} · ${esc(CLASE[claseActivo(a)].nombre)}</small></span><span class="v">${a.valor == null ? '—' : fmt(a.valor)}</span></div>`).join('') || '<p class="small">Todavía no has apuntado nada aquí.</p>'}</div>
    <button class="btn" id="actAdd">Añadir activo</button>`);
  h.el.querySelector('#actAdd').onclick = () => { h.cerrar(); editarActivo(pid, null); };
  h.el.querySelector('#actList').onclick = e => { const r = e.target.closest('[data-act]'); if (!r) return; h.cerrar(); editarActivo(pid, (S.aj.activos || []).find(a => a.id === r.dataset.act)); };
}
function abrirCartera(p) {
  const c = p.cart, b = c.base;
  const h = hoja(`<div class="tit"><span>💵 Efectivo en mano</span><button class="x" data-x aria-label="Cerrar">✕</button></div>
    <div class="big" style="font-size:1.9rem">${fmt(c.saldo)}</div>
    <div class="kpi">${b ? `Punto de partida: <b>${fmt(b.valor)}</b> el ${esc(etiquetaDia(b.fecha))}<br>` : 'Aún no has cuadrado el efectivo: se suma todo lo apuntado a mano desde el principio.<br>'}
      Apuntado a mano desde entonces (ingresos − gastos): <b>${signo(c.manual)}</b><br>Retirado del cajero: <b>${signo(c.cajero)}</b></div>
    <p class="small">Todo lo que apuntas a mano (la parte de la nómina en efectivo, lo que pagas en efectivo, los recurrentes) se cuenta aquí, porque no pasa por el banco. Lo que gastes en efectivo sin apuntarlo aparece al cuadrar.</p>
    <label for="cuR">¿Cuánto efectivo tienes ahora mismo?</label><input id="cuR" inputmode="decimal" placeholder="Cuenta billetes y monedas">
    <label class="chk"><input type="checkbox" id="cuG" ${b ? 'checked' : ''}><span>Apuntar la diferencia como «Gastos en efectivo (sin detallar)»</span></label>
    <p class="small" id="cuInfo">${b ? 'Recomendado: así lo que gastaste en efectivo sin apuntar entra en los gastos del mes.' : 'La primera vez, mejor sin marcar: solo fija el punto de partida.'}</p>
    <button class="btn" id="cuOk">Cuadrar efectivo</button>`);
  const inp = h.el.querySelector('#cuR');
  inp.oninput = () => { const r = leerImporte(inp.value); if (isNaN(r)) return; const d = r2(r - c.saldo);
    h.el.querySelector('#cuInfo').textContent = Math.abs(d) < 0.01 ? 'Cuadra exacto.' : d < 0 ? `Faltan ${fmt(-d)}: es lo gastado en efectivo sin apuntar.` : `Sobran ${fmt(d)}: algún ingreso en efectivo sin apuntar.`; };
  h.el.querySelector('#cuOk').onclick = async () => {
    const real = leerImporte(inp.value); if (isNaN(real) || real < 0) { toast('Pon cuánto efectivo tienes'); return; }
    const d = r2(real - c.saldo), hoy = hoyIso();
    try {
      if (h.el.querySelector('#cuG').checked && Math.abs(d) >= 0.01) {
        await S.add(S.nuevoMov({ fecha: hoy, concepto: d < 0 ? 'Gastos en efectivo sin apuntar' : 'Efectivo de más al cuadrar', importe: d, categoria: d < 0 ? 'gasto_efectivo' : 'otros_ing', origen: 'cuadre' }));
      }
      await S.guardarAj({ cartera: { valor: real, fecha: hoy, ts: Date.now() } });
      h.cerrar(); toast('Efectivo cuadrado');
    } catch (e) { fallo(e); }
  };
}
function editarActivo(pid, act) {
  const a = act || { id: Date.now().toString(36), plat: pid, tipo: pid === 'kraken' || pid === 'hyperliquid' ? 'cripto' : pid === 'xtb' ? 'bolsa' : 'efectivo' };
  const h = hoja(`<div class="tit"><span>${act ? 'Editar' : 'Nuevo'} activo · ${esc(PLAT[pid].nombre)}</span><button class="x" data-x aria-label="Cerrar">✕</button></div>
    <div class="seg mini" id="aTipo"><button data-v="cripto">Cripto</button><button data-v="bolsa">Acción/ETF</button><button data-v="efectivo">Efectivo</button><button data-v="manual">Otro (€)</button></div>
    <div id="aCampos"></div>
    <button class="btn" id="aOk">Guardar</button>${act ? '<button class="btn danger" id="aDel">Quitar</button>' : ''}`);
  const el = h.el;
  const pintarCampos = () => {
    el.querySelectorAll('#aTipo button').forEach(b => b.classList.toggle('on', b.dataset.v === a.tipo));
    const c = el.querySelector('#aCampos');
    if (a.tipo === 'cripto') c.innerHTML = `<label>Moneda</label><div class="row"><input id="aBus" placeholder="Busca: btc, eth, sol…" value="${esc(a.nombre || '')}" autocomplete="off"><button class="btn inline sec" id="aBusOk">Buscar</button></div>
      <div class="res" id="aRes"></div><p class="small" id="aSel">${a.cgId ? `Elegida: <b>${esc(a.nombre)}</b> (${esc(String(a.simbolo || '').toUpperCase())})` : 'Busca y elige la moneda para que la app sepa su precio.'}</p>
      <label for="aCant">Cantidad</label><input id="aCant" inputmode="decimal" value="${a.cantidad != null ? String(a.cantidad).replace('.', ',') : ''}" placeholder="0,05">
      <label class="chk"><input type="checkbox" id="aFe" ${a.fe ? 'checked' : ''}><span>Es parte del fondo de emergencia</span></label>`;
    else if (a.tipo === 'bolsa') c.innerHTML = `<label>Empresa o ETF</label><div class="row"><input id="aBusB" placeholder="Iberdrola, Apple, Vanguard All-World…" autocomplete="off"><button class="btn inline sec" id="aBusBOk">Buscar</button></div>
      <div class="res" id="aResB"></div>
      <label for="aTick">Ticker (formato Yahoo Finance)</label><input id="aTick" value="${esc(a.ticker || '')}" placeholder="Se rellena al elegir arriba" autocomplete="off" style="text-transform:uppercase">
      <p class="small" id="aTickInfo">${a.nombre && a.nombre !== a.ticker ? esc(a.nombre) + ' · ' : ''}Si cotiza en varias bolsas, elige la de tu bróker (en Trade Republic y XTB suele valer la alemana o la de origen). El precio se actualiza varias veces al día los días laborables.</p>
      <label for="aCant">Cantidad (participaciones)</label><input id="aCant" inputmode="decimal" value="${a.cantidad != null ? String(a.cantidad).replace('.', ',') : ''}">
      <label for="aPm">Precio en € mientras llega el automático (opcional)</label><input id="aPm" inputmode="decimal" value="${a.precioManual ? String(a.precioManual).replace('.', ',') : ''}">`;
    else c.innerHTML = `<label for="aNom">Nombre</label><input id="aNom" value="${esc(a.nombre || (a.tipo === 'efectivo' ? 'Efectivo' : ''))}" placeholder="${a.tipo === 'efectivo' ? 'Efectivo remunerado' : 'Perps Hyperliquid (colateral + PnL)'}">
      <label for="aVal">Saldo / valor en €</label><input id="aVal" inputmode="decimal" value="${a.valor != null ? String(a.valor).replace('.', ',') : ''}">
      ${a.tipo === 'manual' ? `<label for="aCl">Clase</label><select id="aCl">${['cripto', 'tradfi', 'materias', 'inmob', 'efectivo'].map(x => `<option value="${x}" ${a.clase === x ? 'selected' : ''}>${esc(CLASE[x].nombre)}</option>`).join('')}</select>` : ''}
      <label class="chk"><input type="checkbox" id="aFe" ${a.fe ? 'checked' : ''}><span>Es (parte de) el fondo de emergencia</span></label>`;
    const bus = async () => {
      const q = el.querySelector('#aBus').value.trim(); if (!q) return;
      el.querySelector('#aRes').innerHTML = '<p class="small">Buscando…</p>';
      try {
        const l = await buscarCripto(q);
        el.querySelector('#aRes').innerHTML = l.map(x => `<button data-cg="${esc(x.id)}" data-n="${esc(x.nombre)}" data-s="${esc(x.simbolo)}">${esc(x.nombre)} · ${esc(String(x.simbolo).toUpperCase())}${x.rank ? ` · #${x.rank}` : ''}</button>`).join('') || '<p class="small">Nada.</p>';
      } catch (err) { el.querySelector('#aRes').innerHTML = `<p class="small ko-txt">${esc(err.message)}</p>`; }
    };
    if (a.tipo === 'bolsa') {
      const busB = async () => {
        const q = el.querySelector('#aBusB').value.trim(); if (!q) return;
        const res = el.querySelector('#aResB');
        res.innerHTML = '<p class="small">Buscando…</p>';
        try {
          const l = await buscarBolsa(q);
          res.innerHTML = l.map(x => `<button ${x.yahoo ? `data-yt="${esc(x.yahoo)}" data-n="${esc(x.nombre)}"` : 'disabled'}><b>${esc(x.yahoo || x.simbolo)}</b> · ${esc(x.nombre)}<br><small style="color:var(--mut)">${esc(x.bolsa)} · ${esc(x.pais || '')} · ${esc(x.moneda || '')}${x.tipo ? ' · ' + esc(x.tipo) : ''}${x.yahoo ? '' : ' · bolsa no soportada'}</small></button>`).join('')
            || `<p class="small">Nada. Prueba con otro nombre o <a href="https://finance.yahoo.com/lookup?s=${encodeURIComponent(q)}" target="_blank" rel="noopener">búscalo en Yahoo Finance</a>.</p>`;
        } catch (err) { res.innerHTML = `<p class="small ko-txt">${esc(err.message)}. <a href="https://finance.yahoo.com/lookup?s=${encodeURIComponent(q)}" target="_blank" rel="noopener">Búscalo en Yahoo Finance</a> y escribe el ticker abajo.</p>`; }
      };
      el.querySelector('#aBusBOk').onclick = busB;
      el.querySelector('#aBusB').onkeydown = e => { if (e.key === 'Enter') busB(); };
      el.querySelector('#aResB').onclick = e => { const b = e.target.closest('[data-yt]'); if (!b) return; el.querySelector('#aTick').value = b.dataset.yt; a.nombre = b.dataset.n; el.querySelector('#aResB').innerHTML = ''; el.querySelector('#aTickInfo').textContent = `${b.dataset.n} · ${b.dataset.yt}`; };
    }
    if (a.tipo === 'cripto') {
      el.querySelector('#aBusOk').onclick = bus;
      el.querySelector('#aBus').onkeydown = e => { if (e.key === 'Enter') bus(); };
      el.querySelector('#aRes').onclick = e => { const b = e.target.closest('[data-cg]'); if (!b) return; a.cgId = b.dataset.cg; a.nombre = b.dataset.n; a.simbolo = b.dataset.s; el.querySelector('#aRes').innerHTML = ''; el.querySelector('#aSel').innerHTML = `Elegida: <b>${esc(a.nombre)}</b> (${esc(a.simbolo.toUpperCase())})`; };
    }
  };
  el.querySelector('#aTipo').onclick = e => { const b = e.target.closest('[data-v]'); if (b) { a.tipo = b.dataset.v; pintarCampos(); } };
  pintarCampos();
  el.querySelector('#aOk').onclick = async () => {
    const v = id => el.querySelector(id)?.value;
    const n = { id: a.id, plat: pid, tipo: a.tipo };
    if (a.tipo === 'cripto') { if (!a.cgId) { toast('Busca y elige la moneda'); return; } Object.assign(n, { cgId: a.cgId, nombre: a.nombre, simbolo: a.simbolo, cantidad: leerImporte(v('#aCant')) || 0 }); }
    else if (a.tipo === 'bolsa') { const t = (v('#aTick') || '').trim().toUpperCase(); if (!t) { toast('Pon el ticker'); return; } Object.assign(n, { ticker: t, nombre: a.nombre && a.ticker !== t ? a.nombre : (a.nombre || t), cantidad: leerImporte(v('#aCant')) || 0 }); const pm = leerImporte(v('#aPm')); if (pm > 0) n.precioManual = pm; }
    else { Object.assign(n, { nombre: (v('#aNom') || '').trim() || 'Saldo', valor: leerImporte(v('#aVal')) || 0 }); if (a.tipo === 'manual') n.clase = v('#aCl'); }
    if (el.querySelector('#aFe')?.checked) n.fe = true;
    const l = (S.aj.activos || []).filter(x => x.id !== n.id).concat(n);
    try { await guardarActivos(l); h.cerrar(); toast('Guardado'); refrescarPrecios(true); } catch (err) { fallo(err); }
  };
  el.querySelector('#aDel')?.addEventListener('click', async () => {
    if (!await confirmar('¿Quitar este activo?', 'Quitar', '', true)) return;
    try { await guardarActivos((S.aj.activos || []).filter(x => x.id !== a.id)); h.cerrar(); toast('Quitado'); } catch (err) { fallo(err); }
  });
}
async function guardarActivos(l) {
  await S.guardarAj({ activos: l });
  const tickers = [...new Set(l.filter(a => a.tipo === 'bolsa' && a.ticker).map(a => a.ticker))];
  S.publicarTickers(tickers).catch(e => console.warn('tickers', e));
}

// ---- deudas ----
$('#pPas').onclick = e => { const r = e.target.closest('[data-pas]'); if (r) editarPasivo(pasivosDe().find(p => p.id === r.dataset.pas)); };
$('#pasAdd').onclick = () => editarPasivo(null);
function editarPasivo(p0) {
  const p = p0 || { id: Date.now().toString(36), nombre: '', cuota: null, pendiente: null, aFecha: hoyIso(), tae: null, buscar: '' };
  const n = x => x == null ? '' : String(x).replace('.', ',');
  const h = hoja(`<div class="tit"><span>${p0 ? 'Editar deuda' : 'Nueva deuda'}</span><button class="x" data-x aria-label="Cerrar">✕</button></div>
    <label for="dNom">Nombre</label><input id="dNom" value="${esc(p.nombre)}">
    <div class="two"><div><label for="dPen">Pendiente (€)</label><input id="dPen" inputmode="decimal" value="${n(p.pendiente)}"></div><div><label for="dFec">a fecha de</label><input id="dFec" type="date" value="${esc(p.aFecha)}"></div></div>
    <div class="two"><div><label for="dCuo">Cuota mensual (€)</label><input id="dCuo" inputmode="decimal" value="${n(p.cuota)}"></div><div><label for="dTae">TAE (%)</label><input id="dTae" inputmode="decimal" value="${n(p.tae)}" placeholder="p. ej. 7,9"></div></div>
    <label for="dBus">Texto de su recibo en el banco (para detectar los pagos)</label><input id="dBus" value="${esc(p.buscar || '')}" placeholder="Nº de préstamo (si lo dejas vacío, busca PRESTAMO + importe de la cuota)">
    <p class="small">Con el pendiente a una fecha, la app descuenta cada mes los pagos que encuentra en el banco (o la cuota, si aún no has importado ese mes), separa intereses de capital con la TAE y calcula cuándo terminas.</p>
    <label class="chk"><input type="checkbox" id="dCer" ${p.cerrado ? 'checked' : ''}><span>Ya está pagada / cancelada</span></label>
    <button class="btn" id="dOk">Guardar</button>${p0 ? '<button class="btn danger" id="dDel">Borrar</button>' : ''}`);
  const v = id => h.el.querySelector(id).value;
  h.el.querySelector('#dOk').onclick = async () => {
    const np = { id: p.id, nombre: v('#dNom').trim() || 'Deuda', pendiente: leerImporte(v('#dPen')) || 0, aFecha: v('#dFec') || hoyIso(),
      cuota: leerImporte(v('#dCuo')) || null, tae: v('#dTae').trim() ? leerImporte(v('#dTae')) : null, buscar: v('#dBus').trim(), cerrado: h.el.querySelector('#dCer').checked };
    const l = pasivosDe().filter(x => x.id !== np.id).concat(np);
    try { await S.guardarAj({ pasivos: l }); h.cerrar(); toast('Guardado'); } catch (e) { fallo(e); }
  };
  h.el.querySelector('#dDel')?.addEventListener('click', async () => {
    if (!await confirmar('¿Borrar esta deuda?', 'Borrar', 'Si solo la has terminado de pagar, mejor márcala como pagada.', true)) return;
    try { await S.guardarAj({ pasivos: pasivosDe().filter(x => x.id !== p.id) }); h.cerrar(); toast('Borrada'); } catch (e) { fallo(e); }
  });
}

// ---- fotos mensuales ----
$('#pFotos').onclick = e => { const r = e.target.closest('[data-foto]'); if (r) editarFoto(r.dataset.foto); };
$('#fotoAdd').onclick = () => { const ks = Object.keys(fotosDe()).sort(); let k = ks.length ? ks[0] : ym(hoyIso()); for (let x = ks[0]; x && x < ym(hoyIso()); x = sigMes(x)) if (!fotosDe()[x]) { k = x; break; } editarFoto(k, true); };
// propuesta para un mes que falta: efectivo = saldo del banco a fin de mes; deudas = calculadas; inversiones = las del mes anterior guardado
function propuestaFoto(k) {
  const prev = Object.keys(fotosDe()).filter(x => x < k).sort().pop(), fp = prev ? fotosDe()[prev] : {};
  const b = P.saldoBanco(finMes(k));
  return { efectivo: b ? b.saldo : (fp.efectivo || 0), fe: fp.fe || 0, cripto: fp.cripto || 0, tradfi: fp.tradfi || 0, materias: fp.materias || 0, inmob: fp.inmob || 0,
    pasivos: P.deudasEn(k), _prev: prev, _banco: !!b };
}
function editarFoto(k, nueva = false) {
  const f = fotosDe()[k] || propuestaFoto(k);
  const campos = [['efectivo', 'Efectivo en cuenta'], ['fe', 'Fondo de emergencia'], ['cripto', 'Cripto'], ['tradfi', 'Acciones / ETFs'], ['materias', 'Materias primas'], ['inmob', 'Inmobiliario'], ['pasivos', 'Deudas pendientes']];
  const h = hoja(`<div class="tit"><span>Balance de ${nueva ? '…' : esc(etiquetaMesK(k).toLowerCase())}</span><button class="x" data-x aria-label="Cerrar">✕</button></div>
    ${nueva ? `<label for="fk">Mes</label><input id="fk" type="month" value="${k}"><p class="small" id="fNotaP">${f._banco ? 'Efectivo: saldo del banco a fin de mes. ' : ''}Deudas: calculadas con tus préstamos.${f._prev ? ` Cripto y acciones: copiadas de ${esc(etiquetaMesK(f._prev).toLowerCase())}; pon lo que valían ese mes.` : ''}</p>` : ''}
    ${campos.map(([id, n]) => `<label for="f_${id}">${n}</label><input id="f_${id}" inputmode="decimal" value="${String(f[id] || 0).replace('.', ',')}">`).join('')}
    <button class="btn" id="fOk">Guardar</button>${!nueva ? '<button class="btn danger" id="fDel">Borrar este mes</button>' : ''}`);
  if (nueva) h.el.querySelector('#fk').onchange = e => {
    const pf = propuestaFoto(e.target.value || k);
    campos.forEach(([id]) => h.el.querySelector('#f_' + id).value = String(pf[id] || 0).replace('.', ','));
    h.el.querySelector('#fNotaP').textContent = `${pf._banco ? 'Efectivo: saldo del banco a fin de mes. ' : ''}Deudas: calculadas con tus préstamos.${pf._prev ? ` Cripto y acciones: copiadas de ${etiquetaMesK(pf._prev).toLowerCase()}; pon lo que valían ese mes.` : ''}`;
  };
  h.el.querySelector('#fOk').onclick = async () => {
    const kk = nueva ? h.el.querySelector('#fk').value : k; if (!kk) return;
    const nf = { origen: 'manual', ts: Date.now() }; campos.forEach(([id]) => nf[id] = leerImporte(h.el.querySelector('#f_' + id).value) || 0);
    try { await S.guardarAj({ fotos: { ...fotosDe(), [kk]: nf } }); h.cerrar(); toast('Guardado'); } catch (e) { fallo(e); }
  };
  h.el.querySelector('#fDel')?.addEventListener('click', async () => {
    const fs = { ...fotosDe() }; delete fs[k];
    try { await S.guardarAj({ fotos: fs }); h.cerrar(); toast('Borrado'); } catch (e) { fallo(e); }
  });
}
// foto automática del mes en curso (solo en la nube y con precios cargados)
let fotoGuardando = false;
async function fotoAuto() {
  if (fotoGuardando || S.modo !== 'nube' || !S.hogar?.miembros?.length || !criptoAlDia(S.aj.activos || [])) return;
  const k = ym(hoyIso()), act = fotosDe()[k];
  const ka = antMes(k), fa = fotosDe()[ka], ba = P.saldoBanco(finMes(ka));
  if (fa && fa.origen === 'auto' && fa.banco != null && ba && ba.fecha.slice(0, 7) === ka && (fa.bancoFecha || '') < ba.fecha && Math.abs(ba.saldo - fa.banco) > 0.005) {
    const cf = { ...fa, efectivo: r2(fa.efectivo - fa.banco + ba.saldo), banco: ba.saldo, bancoFecha: ba.fecha };
    fotoGuardando = true;
    try { await S.guardarAj({ fotos: { ...fotosDe(), [ka]: cf } }); } catch (e) { console.warn(e); } finally { fotoGuardando = false; }
    return;
  }
  if (act && act.origen === 'manual') return;
  const nf = fotoActual(P);
  if (act && Math.abs(netoFoto(act) - netoFoto(nf)) < 1 && Date.now() - (act.ts || 0) < 6 * 3600e3) return;
  fotoGuardando = true;
  try { await S.guardarAj({ fotos: { ...fotosDe(), [k]: nf } }); } catch (e) { console.warn(e); } finally { fotoGuardando = false; }
}

// ================= FLUJO DE CAJA =================
let flujoAnio = new Date().getFullYear();
function pintarFlujo() {
  const F = flujoAnual(S, C, flujoAnio);
  $('#fLbl').innerHTML = `${flujoAnio}<small>real hasta ${esc(etiquetaMesK(ym(hoyIso())).toLowerCase())}, luego proyección</small>`;
  const ult = F.filas[11];
  $('#fNota').innerHTML = `Al cierre de ${flujoAnio}: saldo total <b>${fmt0(ult.accTotal)}</b> (objetivo ${fmt0(ult.objTotal)}, <span class="${ult.desvTotal >= 0 ? 'pos' : 'neg'}">${ult.desvTotal >= 0 ? '+' : ''}${fmt0(ult.desvTotal)}</span>) · líquido <b>${fmt0(ult.accLiq)}</b> (objetivo ${fmt0(ult.objLiq)}, <span class="${ult.desvLiq >= 0 ? 'pos' : 'neg'}">${ult.desvLiq >= 0 ? '+' : ''}${fmt0(ult.desvLiq)}</span>). Proyección con ${fmt0(F.medI)} de ingresos y ${fmt0(F.medG)} de gastos al mes.`;
  $('#fTabla').innerHTML = `<tr><th>Mes</th><th>Ingresos</th><th>Gastos</th><th>Flujo</th><th>Invertido</th><th>Líquido</th><th>Acum. total</th><th>Objetivo</th><th>Acum. líquido</th><th>Objetivo</th></tr>` +
    F.filas.map(f => `<tr class="${f.real ? '' : 'proy'} ${f.enCurso ? 'cur' : ''}"><td>${MES[Number(f.k.slice(5)) - 1]}${f.real ? '' : ' *'}</td><td>${fmt0(f.ingresos)}</td><td>${fmt0(f.gastos)}</td><td class="${f.flujo >= 0 ? 'pos' : 'neg'}">${fmt0(f.flujo)}</td><td>${fmt0(f.inversion)}</td><td class="${f.liquidez >= 0 ? 'pos' : 'neg'}">${fmt0(f.liquidez)}</td><td>${fmt0(f.accTotal)}</td><td class="${f.desvTotal >= 0 ? 'pos' : 'neg'}">${fmt0(f.objTotal)}</td><td>${fmt0(f.accLiq)}</td><td class="${f.desvLiq >= 0 ? 'pos' : 'neg'}">${fmt0(f.objLiq)}</td></tr>`).join('');
  // gráfico: acumulados frente a objetivos
  $('#fGraf').innerHTML = lineasSVG(F.filas.map(f => etqMes(f.k)), [
    { nombre: 'Objetivo total', v: F.filas.map(f => f.objTotal), color: 'var(--acc)', dash: '5 3' }, { nombre: 'Objetivo líquido', v: F.filas.map(f => f.objLiq), color: 'var(--blue)', dash: '5 3' },
    { nombre: 'Total', v: F.filas.map(f => f.accTotal), color: 'var(--acc)' }, { nombre: 'Líquido', v: F.filas.map(f => f.accLiq), color: 'var(--blue)' }],
    { alto: 190, desdeCero: true, titulo: 'Flujo acumulado del año', hoy: F.filas.findIndex(f => f.enCurso), largas: F.filas.map(f => etiquetaMesK(f.k) + (f.real ? '' : ' (proyección)')) });
  if (document.activeElement?.id?.startsWith('fp') !== true) {
    $('#fpInv').value = String(F.par.aporteInv).replace('.', ','); $('#fpLiq').value = String(F.par.objLiquido).replace('.', ','); $('#fpTot').value = String(F.par.objTotal).replace('.', ',');
  }
}
$('#fPrev').onclick = () => { flujoAnio--; pintar(); };
$('#fNext').onclick = () => { flujoAnio++; pintar(); };
$('#fpOk').onclick = () => S.guardarAj({ flujo: { aporteInv: leerImporte($('#fpInv').value) || 0, objLiquido: leerImporte($('#fpLiq').value) || 0, objTotal: leerImporte($('#fpTot').value) || 0 } }).then(() => toast('Guardado')).catch(fallo);


// ---------------- pintar ----------------
function pintar() {
  if (!S.listo) return;
  quitarTip();
  C = crearCalc(S);
  P = crearPatrimonio(S, C);
  if (!formAlta) montarAlta();
  pintarCabecera();
  if (tab === 'inicio') pintarInicio();
  else if (tab === 'mes') pintarMes();
  else if (tab === 'movs') pintarMovs();
  else if (tab === 'historial') { const fl = histModo === 'flujo'; $('#flujoBox').hidden = !fl; $$('#histCard > :not(#histSeg)').forEach(x => x.hidden = fl); if (fl) pintarFlujo(); else pintarHistorial(); }
  else if (tab === 'patri') pintarPatrimonio();
  else pintarAjustes();
  generarRecurrentes();
  revisarPrecios();
  fotoAuto();
  $('#aviso').hidden = !S.error; $('#aviso').textContent = S.error;
}
S.on(pintar);
window.__app = { S, pintar };      // para depurar desde la consola
S.iniciar();
if ('serviceWorker' in navigator && /github\.io$|^localhost$/.test(location.hostname)) navigator.serviceWorker.register('sw.js').catch(() => { });
