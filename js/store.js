// Datos del hogar. Dos modos con la misma interfaz:
//  - local: este navegador (vista previa o sin sesión).
//  - nube:  Firebase (login con Google + Firestore con caché offline). Todo es común a los miembros del hogar.
//
// hogares/{hid}:            {nombre, miembros:[uid], perfiles:{uid:{nombre,email}}, aj:{...ajustes del hogar}}
// hogares/{hid}/movs/{id}:  {fecha:'yyyy-mm-dd', mes?:'yyyy-mm', concepto, importe (con signo, como en el banco),
//                            categoria, revisar?, nota?, origen:'manual'|'banco', saldo?, creadoPor, ts}
// usuarios/{uid}:           {hogar}
import { FIREBASE_CONFIG } from './config.js';
import { CATEGORIAS, MES_SIGUIENTE_DEF } from './categorias.js';
import { uid as nuevoId } from './util.js';

const LKEY = 'finanzas-hogar-v2';
const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';

export const AJ_DEF = () => ({
  presupuestos: Object.fromEntries(CATEGORIAS.map(c => [c.id, c.presupuesto])),
  diario: Object.fromEntries(CATEGORIAS.filter(c => c.diario).map(c => [c.id, true])),
  semanal: null,                 // null = se calcula con los presupuestos de las categorías del día a día
  mesSiguiente: MES_SIGUIENTE_DEF,
  reglas: {},                    // aprendidas: "concepto" o "concepto|importe" -> categoría
  saldoInicial: 0,
});
const conDef = aj => { const d = AJ_DEF(), a = aj || {}; return { ...d, ...a, presupuestos: { ...d.presupuestos, ...(a.presupuestos || {}) }, diario: a.diario || d.diario }; };

function leerLocal() {
  try { const d = JSON.parse(localStorage.getItem(LKEY)); if (d && Array.isArray(d.movs)) return d; } catch (e) { }
  return { movs: [], aj: {}, nombre: '' };
}
function guardarLocal(d) { try { localStorage.setItem(LKEY, JSON.stringify(d)); } catch (e) { console.warn('localStorage lleno o no disponible', e); } }

export const nubeConfigurada = () => !!(FIREBASE_CONFIG && FIREBASE_CONFIG.apiKey);

export function crearStore() {
  const subs = new Set();
  const S = {
    modo: 'local', listo: false, error: '',
    usuario: { uid: 'yo', nombre: '', email: '' },
    hogar: null, aj: conDef({}), movs: [],
    on(cb) { subs.add(cb); return () => subs.delete(cb); },
  };
  const avisar = () => subs.forEach(cb => { try { cb(S); } catch (e) { console.error(e); } });

  // ---------------- local ----------------
  let local = leerLocal();
  function cargarLocal() {
    S.modo = 'local';
    S.usuario = { uid: 'yo', nombre: local.nombre || '', email: '' };
    S.hogar = null; S.movs = local.movs; S.aj = conDef(local.aj); S.listo = true;
    avisar();
  }
  const L = {
    async addMany(ms) { const ids = new Set(ms.map(m => m.id)); local.movs = local.movs.filter(m => !ids.has(m.id)).concat(ms); guardarLocal(local); cargarLocal(); },
    async updMany(cambios) { const mp = new Map(cambios.map(c => [c.id, c.patch])); local.movs.forEach(m => { if (mp.has(m.id)) Object.assign(m, mp.get(m.id)); }); guardarLocal(local); cargarLocal(); },
    async delMany(ids) { const s = new Set(ids); local.movs = local.movs.filter(m => !s.has(m.id)); guardarLocal(local); cargarLocal(); },
    async aj(p) { local.aj = { ...local.aj, ...p }; guardarLocal(local); cargarLocal(); },
    async nombre(n) { local.nombre = n; guardarLocal(local); cargarLocal(); },
  };

  // ---------------- nube ----------------
  let F = null, unsubs = [];
  const cortar = () => { unsubs.forEach(u => u()); unsubs = []; };
  async function cargarFirebase() {
    if (F) return F;
    const [app, au, fs] = await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js'), import(SDK + 'firebase-firestore.js')]);
    const a = app.initializeApp(FIREBASE_CONFIG);
    let db;
    try { db = fs.initializeFirestore(a, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) }); }
    catch (e) { db = fs.getFirestore(a); }
    F = { au, fs, auth: au.getAuth(a), db };
    return F;
  }
  const hdoc = () => F.fs.doc(F.db, 'hogares', S.hogar.id);
  const mdoc = id => F.fs.doc(F.db, 'hogares', S.hogar.id, 'movs', id);

  async function conectar(user) {
    cortar();
    const { fs, db } = F;
    S.modo = 'nube';
    const nombre = (user.displayName || '').split(' ')[0] || 'Yo';
    S.usuario = { uid: user.uid, nombre, email: user.email || '' };
    const uref = fs.doc(db, 'usuarios', user.uid);
    const usnap = await fs.getDoc(uref).catch(() => null);
    if (!usnap || !usnap.exists()) {
      // primer acceso: hogar nuevo; si había datos en este dispositivo, se suben
      const hid = fs.doc(fs.collection(db, 'hogares')).id;
      await fs.setDoc(fs.doc(db, 'hogares', hid), { nombre: 'Nuestro hogar', miembros: [user.uid], creado: Date.now(),
        perfiles: { [user.uid]: { nombre, email: user.email || '' } }, aj: local.aj || {} });
      await fs.setDoc(uref, { hogar: hid });
      if (local.movs.length) { S.hogar = { id: hid }; await N.addMany(local.movs.map(m => ({ ...m, creadoPor: user.uid }))); }
    }
    unsubs.push(fs.onSnapshot(uref, snap => {
      const hid = snap.data()?.hogar;
      if (hid && (!S.hogar || S.hogar.id !== hid || !hogarUnsub)) escucharHogar(hid);
    }, e => { S.error = e.message; avisar(); }));
  }
  let hogarUnsub = null;
  function escucharHogar(hid) {
    hogarUnsub?.(); hogarUnsub = null;
    const { fs, db } = F;
    S.hogar = { id: hid, nombre: '', miembros: [S.usuario.uid], perfiles: {} };
    const u1 = fs.onSnapshot(fs.doc(db, 'hogares', hid), snap => {
      if (snap.exists()) { const d = snap.data(); S.hogar = { id: hid, nombre: d.nombre, miembros: d.miembros || [], perfiles: d.perfiles || {} }; S.aj = conDef(d.aj); }
      avisar();
    }, e => { S.error = e.message; avisar(); });
    // los dos últimos años; lo anterior se queda en la nube (para no leer miles de documentos en cada apertura)
    const desde = `${new Date().getFullYear() - 1}-01-01`;
    const q = fs.query(fs.collection(db, 'hogares', hid, 'movs'), fs.where('fecha', '>=', desde));
    const u2 = fs.onSnapshot(q, snap => { S.movs = snap.docs.map(d => ({ ...d.data(), id: d.id })); S.listo = true; avisar(); },
      e => { S.error = e.message; S.listo = true; avisar(); });
    hogarUnsub = () => { u1(); u2(); };
    unsubs.push(() => { hogarUnsub?.(); hogarUnsub = null; });
  }
  async function enLotes(items, fn) {
    const { fs, db } = F;
    for (let i = 0; i < items.length; i += 450) { const b = fs.writeBatch(db); items.slice(i, i + 450).forEach(x => fn(b, x)); await b.commit(); }
  }
  const limpio = m => { const { id, ...r } = m; Object.keys(r).forEach(k => r[k] === undefined && delete r[k]); return r; };
  const N = {
    addMany: ms => enLotes(ms, (b, m) => b.set(mdoc(m.id), limpio(m))),
    updMany: cs => enLotes(cs, (b, c) => b.update(mdoc(c.id), c.patch)),
    delMany: ids => enLotes(ids, (b, id) => b.delete(mdoc(id))),
    aj: p => { const o = {}; for (const k in p) o['aj.' + k] = p[k]; return F.fs.updateDoc(hdoc(), o); },
    nombre: n => F.fs.updateDoc(hdoc(), { [`perfiles.${S.usuario.uid}.nombre`]: n }),
    // lista pública de tickers de bolsa (solo los símbolos, sin cantidades) para que la GitHub Action busque sus precios
    publico: tickers => F.fs.setDoc(F.fs.doc(F.db, 'publico', S.hogar.id), { tickers, ts: Date.now() }),
  };
  const impl = () => S.modo === 'nube' ? N : L;

  Object.assign(S, {
    nubeConfigurada,
    nombreDe(uid) { return S.hogar?.perfiles?.[uid]?.nombre || (uid === S.usuario.uid ? (S.usuario.nombre || 'Yo') : ''); },
    pareja() { const o = (S.hogar?.miembros || []).find(u => u !== S.usuario.uid); return o ? { uid: o, nombre: S.nombreDe(o) || 'Pareja' } : null; },
    nuevoMov(c) { return { id: nuevoId(), origen: 'manual', creadoPor: S.usuario.uid, ts: Date.now(), ...c }; },
    add: m => impl().addMany([m]),
    addMany: ms => impl().addMany(ms),
    upd: (id, patch) => impl().updMany([{ id, patch }]),
    updMany: cs => impl().updMany(cs),
    del: id => impl().delMany([id]),
    delMany: ids => impl().delMany(ids),
    guardarAj: p => impl().aj(p),
    miNombre: n => impl().nombre(n),
    publicarTickers: t => S.modo === 'nube' ? N.publico(t) : Promise.resolve(),
    async login() {
      await cargarFirebase();
      const p = new F.au.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
      try { await F.au.signInWithPopup(F.auth, p); }
      catch (e) { if (/popup-blocked|operation-not-supported/.test(e?.code || '')) return F.au.signInWithRedirect(F.auth, p); throw e; }
    },
    async logout() { cortar(); if (F) await F.au.signOut(F.auth); cargarLocal(); },
    // unirse al hogar de la pareja con su código; lo apuntado en mi hogar anterior se copia
    async unirse(codigo) {
      const { fs, db } = F; const me = S.usuario.uid, hid = codigo.trim();
      if (!hid || hid === S.hogar?.id) throw new Error('Código no válido');
      await fs.updateDoc(fs.doc(db, 'hogares', hid), { miembros: fs.arrayUnion(me), [`perfiles.${me}`]: { nombre: S.usuario.nombre, email: S.usuario.email } });
      const mios = S.movs.slice();
      const viejo = S.hogar.id;
      S.hogar = { id: hid };
      await N.addMany(mios);
      S.hogar = { id: viejo };
      await fs.updateDoc(fs.doc(db, 'usuarios', me), { hogar: hid });
    },
    async iniciar() {
      cargarLocal();
      if (!nubeConfigurada()) return;
      try {
        await cargarFirebase();
        try { await F.au.getRedirectResult(F.auth); } catch (e) { }
        F.au.onAuthStateChanged(F.auth, u => { if (u) conectar(u).catch(e => { S.error = e.message; avisar(); }); else { cortar(); cargarLocal(); } });
      } catch (e) { S.sinNube = true; avisar(); }      // vista previa o sin red: sigue en modo local
    },
  });
  return S;
}
