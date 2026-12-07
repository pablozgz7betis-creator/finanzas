import { crearStore } from './store.js';
import { crearCalc, mesDe, sigMes, antMes, etiquetaMesK } from './calc.js';
import { CATEGORIAS, CAT, GRUPOS, GRUPO, grupoDe, emojiCat, nombreCat, clasificar, esGasto } from './categorias.js';
import { leerExtracto, prepararImport } from './importador.js';
import { iso, parse, addDias, lunes, ym, hoyIso, fmt, fmt0, r2, leerImporte, esc, norm, etiquetaDia, MES } from './util.js';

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
  tab = t;
  $$('[data-page]').forEach(p => p.hidden = p.dataset.page !== t);
  $$('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  pintar(); window.scrollTo(0, 0);
}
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
  <div class="seg" data-f="tipo"><button class="gasto on" data-v="-1">− Gasto</button><button class="ingreso" data-v="1">+ Entra dinero</button></div>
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
      formAlta.reset();
      toast('Apuntado');
    },
  });
}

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
  $('#revisarBanner').hidden = !nRev || tab === 'movs';
  $('#revisarBanner').textContent = `🔎 ${nRev} movimiento${nRev === 1 ? '' : 's'} del banco por revisar: toca para clasificarlos`;
}
$('#revisarBanner').onclick = () => { lista = { ...lista, rev: true, mes: '', cat: '', q: '' }; verTab('movs'); };

// ---------------- inicio ----------------
function pintarInicio() {
  formAlta.repintar();
  const actual = iso(lunes(new Date()));
  const s = C.semana(parse(curSem));
  $('#semLbl').innerHTML = `${esc(s.etiqueta)}${curSem === actual ? '<small>en curso</small>' : ''}`;
  $('#next').disabled = curSem >= actual;
  $('#sBud').textContent = fmt0(s.presupuesto);
  $('#sOut').textContent = fmt0(s.gastado);
  $('#sBal').textContent = fmt0(s.quedan);
  $('#sBalBox').className = 'stat ' + (s.quedan >= 0 ? 'pos' : 'neg');
  $('#sBalLbl').textContent = s.quedan >= 0 ? (curSem === actual ? 'Te quedan' : 'Sobró') : 'Te pasas';
  const cats = Object.entries(s.cats).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const max = cats[0]?.[1] || 1;
  $('#sCats').innerHTML = cats.map(([c, v]) => `<div class="cat"><span>${emojiCat(c)}</span><div>${esc(nombreCat(c))}<div class="bar"><i style="width:${v / max * 100}%"></i></div></div><b>${fmt(v)}</b></div>`).join('');
  $('#sMovs').innerHTML = s.movs.length ? listaPorDias(s.movs) : '<li class="empty" style="display:block">Sin movimientos esta semana.<br><small>Apunta arriba o importa el extracto del banco en Ajustes.</small></li>';
  // autocompletar conceptos
  const vistos = new Set(), opts = [];
  [...S.movs].sort((a, b) => (b.ts || 0) - (a.ts || 0)).forEach(m => { const k = norm(m.concepto); if (k && !vistos.has(k) && opts.length < 80) { vistos.add(k); opts.push(m.concepto); } });
  let dl = $('#conceptos'); if (!dl) { dl = document.createElement('datalist'); dl.id = 'conceptos'; document.body.appendChild(dl); }
  dl.innerHTML = opts.map(o => `<option value="${esc(o)}">`).join('');
}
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
  const todas = $('#mTodas').checked;
  $('#mGrupos').innerHTML = GRUPOS.map(g => {
    const cats = CATEGORIAS.filter(c => c.g === g.id).map(c => ({ c, real: x.cats[c.id] || 0, pres: x.pres(c.id) }))
      .filter(o => todas || Math.abs(o.real) > 0.004 || (o.pres > 0 && g.id !== 'neu'))
      .sort((a, b) => b.real - a.real);
    if (!cats.length) return '';
    const real = x.grupos[g.id], pres = x.presGrupo[g.id];
    const ing = g.id === 'ing';
    return `<section class="grupo"><div class="gh"><span>${esc(g.nombre)}</span><span>${fmt(real)}${pres > 0 && g.id !== 'neu' ? ` <small>de ${fmt0(pres)}</small>` : ''}</span></div>
      ${cats.map(o => `<div class="crow" data-c="${o.c.id}"><span>${o.c.emoji}</span><span class="n">${esc(o.c.nombre)}</span><span class="v">${fmt(o.real)}${o.pres > 0 ? `<small>${ing ? 'previsto' : 'de'} ${fmt0(o.pres)}</small>` : ''}</span>${g.id === 'neu' ? '' : barra(o.real, o.pres, ing, g.id === 'fij')}</div>`).join('')}</section>`;
  }).join('');
}
$('#mGrupos').onclick = e => { const r = e.target.closest('[data-c]'); if (!r) return; lista = { ...lista, mes: curMes, cat: r.dataset.c, rev: false, q: '', n: 150 }; verTab('movs'); };
$('#mPrev').onclick = () => { curMes = antMes(curMes); pintar(); };
$('#mNext').onclick = () => { curMes = sigMes(curMes); pintar(); };
$('#mTodas').onchange = () => pintar();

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
  $('#lMovs').innerHTML = listaPorDias(l.slice(0, lista.n));
  $('#lMas').hidden = l.length <= lista.n;
}
let qT;
$('#q').oninput = () => { clearTimeout(qT); qT = setTimeout(() => { lista.q = $('#q').value; lista.n = 150; pintar(); }, 200); };
$('#fMes').onchange = () => { lista.mes = $('#fMes').value; lista.n = 150; pintar(); };
$('#fCat').onchange = () => { lista.cat = $('#fCat').value; lista.n = 150; pintar(); };
$('#fRev').onchange = () => { lista.rev = $('#fRev').checked; lista.n = 150; pintar(); };
$('#lMas').onclick = () => { lista.n += 300; pintar(); };

// ---------------- historial ----------------
function pintarHistorial() {
  const ps = histModo === 'mes' ? C.historialMeses() : histModo === 'año' ? C.historialAnios() : C.historialSemanas();
  const val = p => histModo === 'semana' ? p.quedan : p.ahorro;
  $('#histNota').textContent = histModo === 'semana' ? `Lo que sobró (o faltó) del presupuesto semanal del día a día: ${fmt0(C.presSemanal())}.` : 'Ahorro real = ingresos − gastos. La inversión y los traspasos no restan.';
  const vals = ps.map(val), max = Math.max(1, ...vals.map(Math.abs));
  const hasNeg = vals.some(v => v < 0), hasPos = vals.some(v => v > 0);
  const zeroPos = hasNeg && hasPos ? Math.max(...vals) / (Math.max(...vals) - Math.min(...vals)) : hasNeg ? 0 : 1;
  $('#bars').innerHTML = ps.map((p, i) => {
    const v = vals[i], rango = hasNeg && hasPos ? (Math.max(...vals) - Math.min(...vals)) : max;
    const h = Math.abs(v) / rango * 100, top = v >= 0 ? zeroPos * 100 - h : zeroPos * 100;
    return `<div class="b ${p.enCurso ? 'cur' : ''}" title="${esc(p.long)}: ${fmt(v)}"><div class="col"><div class="zero" style="top:${zeroPos * 100}%"></div><i class="${v >= 0 ? 'p' : 'n'}" style="top:${top}%;height:${Math.max(h, 1)}%"></i></div><span>${esc(p.label)}</span></div>`;
  }).join('') || '<p class="empty">Aún no hay datos: importa el extracto del banco en Ajustes.</p>';
  $('#bars').scrollLeft = 1e6;
  $('#plist').innerHTML = [...ps].reverse().map(p => {
    const v = val(p);
    const sub = histModo === 'semana' ? `Día a día ${fmt(p.gastado)}` : `Entra ${fmt0(p.ingresos)} · gastos ${fmt0(p.gastos)} · invertido ${fmt0(p.inversion)}`;
    return `<li><span>${esc(p.long)}${p.enCurso ? ' <span class="tag">en curso</span>' : ''}<br><small style="color:var(--mut)">${esc(sub)}</small></span><b class="${v >= 0 ? 'pos' : 'neg'}">${v >= 0 ? '+' : ''}${fmt(v)}</b></li>`;
  }).join('');
  // acumulado (solo meses)
  $('#lineaCard').hidden = histModo !== 'mes' || ps.length < 2;
  if (histModo === 'mes' && ps.length >= 2) {
    const pts = ps.map(p => ({ y: p.acc, l: p.label }));
    const W = 320, Hh = 150, pad = 8;
    const ys = pts.map(p => p.y), lo = Math.min(...ys), hi = Math.max(...ys), mg = Math.max((hi - lo) * 0.15, 20), mn = lo - mg, mx = hi + mg;
    const X = i => pad + i * (W - 2 * pad) / (pts.length - 1), Y = v => 8 + (mx - v) / (mx - mn || 1) * (Hh - 30);
    const line = pts.map((p, i) => `${X(i)},${Y(p.y)}`).join(' ');
    $('#linea').innerHTML = `<svg viewBox="0 0 ${W} ${Hh}" width="100%" role="img" aria-label="Ahorro acumulado">
      ${mn < 0 && mx > 0 ? `<line x1="${pad}" x2="${W - pad}" y1="${Y(0)}" y2="${Y(0)}" stroke="#cbd5e1" stroke-dasharray="3 3"/>` : ''}
      <polygon points="${X(0)},${Y(mn)} ${line} ${X(pts.length - 1)},${Y(mn)}" fill="#0f766e18"/>
      <polyline points="${line}" fill="none" stroke="#0f766e" stroke-width="2.5" stroke-linejoin="round"/>
      <circle cx="${X(pts.length - 1)}" cy="${Y(ys[ys.length - 1])}" r="4" fill="#fff" stroke="#0f766e" stroke-width="2"/>
      <text x="${pad}" y="${Hh - 4}">${esc(ps[0].long)}</text><text x="${W - pad}" y="${Hh - 4}" text-anchor="end">${fmt(ys[ys.length - 1])}</text>
      <text x="${pad}" y="${Y(hi) - 6}">máx. ${fmt0(hi)}</text></svg>`;
  }
}
$('#histSeg').onclick = e => { const b = e.target.closest('[data-h]'); if (!b) return; histModo = b.dataset.h; $$('#histSeg button').forEach(x => x.classList.toggle('on', x === b)); pintar(); };

// ---------------- ajustes ----------------
function pintarAjustes() {
  const nube = S.modo === 'nube', conf = S.nubeConfigurada() && !S.sinNube;
  $('#cuentaInfo').textContent = !conf ? 'Aquí no se puede conectar con la nube (vista previa): los datos se guardan solo en este navegador.'
    : nube ? `Has entrado como ${S.usuario.email}. Todo se guarda en la nube y se ve igual en todos vuestros dispositivos.`
      : 'Entra con Google para guardar en la nube y compartir con tu pareja. Lo que hayas apuntado en este dispositivo se sube la primera vez.';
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
    const { nuevos, repetidos } = prepararImport(r.movs, S);
    $('#toast').hidden = true;
    mostrarImport(r, nuevos, repetidos);
  } catch (err) { console.error(err); toast('No se pudo leer el PDF: ' + err.message, 6000); }
};
function mostrarImport(r, nuevos, repetidos) {
  const fechas = r.movs.map(m => m.fecha).sort();
  const porCat = {};
  nuevos.forEach(m => porCat[m.categoria] = (porCat[m.categoria] || 0) + 1);
  const top = Object.entries(porCat).sort((a, b) => b[1] - a[1]);
  const nRev = nuevos.filter(m => m.revisar).length, nMes = nuevos.filter(m => m.mes).length;
  $('#impSheet').innerHTML = `<div class="tit"><span>Extracto leído</span><button class="x" data-x aria-label="Cerrar">✕</button></div>
    <p class="small" style="margin:0">${esc(r.cuenta || 'Laboral Kutxa')}<br>Del ${esc(etiquetaDia(fechas[0]))} ${fechas[0].slice(0, 4)} al ${esc(etiquetaDia(fechas[fechas.length - 1]))} ${fechas[fechas.length - 1].slice(0, 4)}</p>
    <p class="small">${r.saltos ? `<span class="ko-txt">⚠️ El saldo no encadena en ${r.saltos} punto${r.saltos === 1 ? '' : 's'}: puede faltar alguna línea.</span>` : '<span class="ok-txt">✓ Saldo comprobado línea a línea: no falta ningún movimiento.</span>'}</p>
    <div class="imp-res stats"><div class="stat"><div class="v">${r.movs.length}</div><div class="l">Leídos</div></div><div class="stat pos"><div class="v">${nuevos.length}</div><div class="l">Nuevos</div></div><div class="stat"><div class="v">${repetidos.length}</div><div class="l">Ya estaban</div></div></div>
    <p class="small">${nRev} quedarán marcados para revisar (sobre todo Bizums con nombre de persona).${nMes ? ` ${nMes} nóminas de final de mes contarán para el mes siguiente.` : ''}</p>
    <ul class="plist">${top.slice(0, 12).map(([c, n]) => `<li><span>${emojiCat(c)} ${esc(nombreCat(c))}</span><b>${n}</b></li>`).join('')}${top.length > 12 ? `<li><span>y ${top.length - 12} categorías más</span><b></b></li>` : ''}</ul>
    <div class="two"><button class="btn sec" data-x>Cancelar</button><button class="btn" id="impOk" ${nuevos.length ? '' : 'disabled'}>Importar ${nuevos.length}</button></div>`;
  $('#impBg').hidden = false;
  $$('#impSheet [data-x]').forEach(b => b.onclick = () => $('#impBg').hidden = true);
  $('#impOk').onclick = async () => {
    $('#impOk').disabled = true; $('#impOk').textContent = 'Importando…';
    try {
      await S.addMany(nuevos);
      $('#impBg').hidden = true;
      toast(`${nuevos.length} movimientos importados`);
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
$('#borrarTodo').onclick = async () => {
  if (!await confirmar(`¿Borrar los ${S.movs.length} movimientos?`, 'Borrar todo', 'No se puede deshacer. Guarda antes una copia si la quieres.', true)) return;
  try { await S.delMany(S.movs.map(m => m.id)); toast('Movimientos borrados'); } catch (e) { fallo(e); }
};

// ---------------- pintar ----------------
function pintar() {
  if (!S.listo) return;
  C = crearCalc(S);
  if (!formAlta) montarAlta();
  pintarCabecera();
  if (tab === 'inicio') pintarInicio();
  else if (tab === 'mes') pintarMes();
  else if (tab === 'movs') pintarMovs();
  else if (tab === 'historial') pintarHistorial();
  else pintarAjustes();
  generarRecurrentes();
  $('#aviso').hidden = !S.error; $('#aviso').textContent = S.error;
}
S.on(pintar);
window.__app = { S, pintar };      // para depurar desde la consola
S.iniciar();
if ('serviceWorker' in navigator && /github\.io$|^localhost$/.test(location.hostname)) navigator.serviceWorker.register('sw.js').catch(() => { });
