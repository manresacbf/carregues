/* ═══════════════════════════════════════════════════════════════════
   Rendiment MCBF — lògica de l'app
   ═══════════════════════════════════════════════════════════════════
   Quatre idees que expliquen la resta del fitxer:

   1) La jugadora no té PIN: tria el seu nom un cop i el mòbil se'l
      recorda. El camí ha de ser el més curt possible.
   2) Tot el que s'envia passa abans per una cua local, així el
      vestidor sense cobertura no és un problema. El full desa una
      única fila per jugadora, dia i moment, de manera que reenviar
      el mateix registre mai no en crea un de nou.
   3) "El meu resum" es calcula AQUÍ, amb els registres que aquest
      mòbil ha enviat. No hi ha cap crida que digui "dona'm l'històric
      de la jugadora X" sense el PIN del cos tècnic: si n'hi hagués,
      canviant l'id es podrien llegir les dades d'una companya.
   4) L'app registra i avisa. No diagnostica ni recomana res.          */

'use strict';

/* ─────────────────────────────────────────────────────────────────────
   1. MODEL
   ───────────────────────────────────────────────────────────────────── */

/* Atenció a la direcció de les escales: a son i ànim, 5 és el millor;
   a fatiga, 5 és el pitjor (l'alerta de fatiga sostinguda mira ≥ 4). */
const ESC_SON = [
  { v: 1, e: '😵', l: 'Molt malament' },
  { v: 2, e: '😪', l: 'Malament' },
  { v: 3, e: '😐', l: 'Normal' },
  { v: 4, e: '🙂', l: 'Bé' },
  { v: 5, e: '😴', l: 'Molt bé' }
];
const ESC_FATIGA = [
  { v: 1, e: '💪', l: 'Gens' },
  { v: 2, e: '🙂', l: 'Poc' },
  { v: 3, e: '😐', l: 'Normal' },
  { v: 4, e: '😓', l: 'Bastant' },
  { v: 5, e: '🥵', l: 'Molt' }
];
const ESC_ANIM = [
  { v: 1, e: '😞', l: 'Molt baix' },
  { v: 2, e: '😕', l: 'Baix' },
  { v: 3, e: '😐', l: 'Normal' },
  { v: 4, e: '🙂', l: 'Bo' },
  { v: 5, e: '😃', l: 'Molt bo' }
];

/* La duresa es guarda en escala 0-10 encara que la jugadora triï entre cinc
   cares: la carrega es duresa x minuts i canviar l'escala partiria la
   comparacio amb les setmanes ja registrades. */
const ESC_DURESA = [
  { v: 2,  e: '😌', l: 'Molt suau' },
  { v: 4,  e: '🙂', l: 'Suau' },
  { v: 6,  e: '😐', l: 'Normal' },
  { v: 8,  e: '😓', l: 'Dura' },
  { v: 10, e: '🥵', l: 'Molt dura' }
];
/* Mateixos valors, pero parlant del partit: "com de dur ha estat el partit". */
const ESC_DURESA_PARTIT = ESC_DURESA.map(function (o) {
  return { v: o.v, e: o.e, l: o.l === 'Dura' ? 'Dur' : (o.l === 'Molt dura' ? 'Molt dur' : o.l) };
});
const ESC_COM_HA_ANAT = [
  { v: 1, e: '😞', l: 'Molt malament' },
  { v: 2, e: '😕', l: 'Malament' },
  { v: 3, e: '😐', l: 'Normal' },
  { v: 4, e: '🙂', l: 'Bé' },
  { v: 5, e: '😃', l: 'Molt bé' }
];

const DIES_CURT = ['dl', 'dm', 'dc', 'dj', 'dv', 'ds', 'dg'];

/* La versio que s'esta executant. Ha de coincidir amb VERSIO del
   service-worker.js: es l'unica manera de saber, des del telefon, si l'app
   ja s'ha refrescat. */
const VERSIO_APP = 'v63';

const CLAUS = {
  sessio: 'carregues.sessio',
  meus: 'carregues.meus',
  pendents: 'carregues.pendents',
  panell: 'carregues.panell',
  informes: 'carregues.informes',
  informesEquip: 'carregues.informes-equip'
};

/* ─────────────────────────────────────────────────────────────────────
   2. ESTAT
   ───────────────────────────────────────────────────────────────────── */

// Qui ha entrat en aquest mòbil. El codi val tant per a una jugadora com
// per a l'staff: el full mira a quina de les dues llistes és.
let sessio = { codi: '', tipus: '', jugadora: null, usuari: null, tipus_sessio: [], trams: [] };
let jo = null;                 // la jugadora, quan el codi és d'una jugadora
let meus = [];                 // registres propis, per al resum
let pendents = [];
let sincronitzant = false;
let idReintent;
let equipTriat = '';           // equip triat a les pantalles de l'entrenador
let equipDespres = '';         // de quin equip és la sessió que està contestant

/* ─────────────────────────────────────────────────────────────────────
   3. UTILITATS
   ───────────────────────────────────────────────────────────────────── */

const $ = (s, d) => (d || document).querySelector(s);
const $$ = (s, d) => Array.prototype.slice.call((d || document).querySelectorAll(s));

function esc(v) {
  return String(v === undefined || v === null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function uuid() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

const pad = (n) => ('0' + n).slice(-2);

/** Avui en hora local: amb toISOString(), a la nit ens canviaria el dia. */
function avuiISO() {
  const d = new Date();
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function sumaDies(iso, n) {
  const p = iso.split('-').map(Number);
  const d = new Date(p[0], p[1] - 1, p[2]);
  d.setDate(d.getDate() + n);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

/** Dilluns de la setmana d'una data. */
function dillunsDe(iso) {
  const p = iso.split('-').map(Number);
  const d = new Date(p[0], p[1] - 1, p[2]);
  return sumaDies(iso, -((d.getDay() + 6) % 7));
}

function diaCurt(iso) {
  const p = iso.split('-').map(Number);
  const d = new Date(p[0], p[1] - 1, p[2]);
  return DIES_CURT[(d.getDay() + 6) % 7];
}

function formatDia(iso) { return iso.slice(8, 10) + '/' + iso.slice(5, 7); }

const DIES_LLARG = ['dilluns', 'dimarts', 'dimecres', 'dijous', 'divendres', 'dissabte', 'diumenge'];
const MESOS_LLARG = ['gener', 'febrer', 'març', 'abril', 'maig', 'juny', 'juliol',
                     'agost', 'setembre', 'octubre', 'novembre', 'desembre'];

/** "dilluns 23 de novembre". Per a les frases, no per a les graelles. */
function diaLlarg(iso) {
  const p = iso.split('-').map(Number);
  const d = new Date(p[0], p[1] - 1, p[2]);
  const mes = MESOS_LLARG[p[1] - 1] || '';
  const de = 'aeiou'.indexOf(mes.charAt(0)) !== -1 ? ' d\'' : ' de ';
  return DIES_LLARG[(d.getDay() + 6) % 7] + ' ' + p[2] + de + mes;
}

function llegeix(clau, defecte) {
  try {
    const v = localStorage.getItem(clau);
    return v ? JSON.parse(v) : defecte;
  } catch (err) { return defecte; }
}

function guarda(clau, valor) {
  try { localStorage.setItem(clau, JSON.stringify(valor)); } catch (err) { /* quota */ }
}

let idToast;
function avisa(text, dolent) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.toggle('ko', !!dolent);
  t.classList.remove('amagat', 'fora');
  clearTimeout(idToast);
  idToast = setTimeout(() => {
    t.classList.add('fora');
    setTimeout(() => t.classList.add('amagat'), 250);
  }, dolent ? 5200 : 2600);
}

/* ─────────────────────────────────────────────────────────────────────
   4. CONNEXIÓ AMB EL FULL
   ───────────────────────────────────────────────────────────────────── *
   Apps Script triga sovint entre 4 i 11 segons a contestar i de tant en
   tant retorna un 404 pel mig. Per això: marge ampli, uns quants intents
   i escriptures idempotents (una fila per jugadora, dia i moment).      */

const ESPERES = [1000, 2500, 5000, 8000];
const TEMPS_MAX = 25000;
const LIMIT_TOTAL = 60000;

async function api(action, extra, intents) {
  if (!CONFIG.API_URL) throw new Error('Falta configurar API_URL');
  intents = intents || 3;
  const cos = Object.assign({ action: action, codi: sessio.codi }, extra || {});
  const INICI = Date.now();
  let ultim;

  for (let i = 0; i < intents; i++) {
    const ctrl = new AbortController();
    const rellotge = setTimeout(() => ctrl.abort(), TEMPS_MAX);
    try {
      const res = await fetch(CONFIG.API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },  // evita el preflight CORS
        body: JSON.stringify(cos),
        signal: ctrl.signal
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const dades = await res.json();
      if (dades && dades.ok === false && dades.error === 'PIN') throw new Error('PIN');
      return dades;
    } catch (err) {
      ultim = err;
      if (String(err && err.message) === 'PIN') throw err;
      if (i >= intents - 1 || Date.now() - INICI > LIMIT_TOTAL) break;
      await new Promise((r) => setTimeout(r, ESPERES[Math.min(i, ESPERES.length - 1)]));
    } finally {
      clearTimeout(rellotge);
    }
  }
  throw ultim || new Error('Sense connexió');
}

/**
 * Els informes viuen en un altre projecte d'Apps Script, amb la seva pròpia
 * adreça: així el full de l'app no necessita cap permís nou de Drive.
 *
 * Aquí no hi ha reintents ni el límit curt de la resta: generar vint PDF
 * passa del minut. Si es talla, tornar-hi no fa mal, perquè cada informe
 * substitueix el que hi havia amb el mateix nom.
 */
async function apiInformes(accio, extra) {
  if (!CONFIG.API_INFORMES) throw new Error("Falta configurar API_INFORMES");
  const ctrl = new AbortController();
  const rellotge = setTimeout(() => ctrl.abort(), 6 * 60 * 1000);
  try {
    const res = await fetch(CONFIG.API_INFORMES, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },  // evita el preflight CORS
      body: JSON.stringify(Object.assign({ accio: accio, codi: sessio.codi }, extra || {})),
      signal: ctrl.signal
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const dades = await res.json();
    if (dades && dades.ok === false) throw new Error(dades.error || 'Error');
    return dades.data || {};
  } finally {
    clearTimeout(rellotge);
  }
}

/* ─────────────────────────────────────────────────────────────────────
   5. CUA I REGISTRES PROPIS
   ───────────────────────────────────────────────────────────────────── */

function guardaMeus() { guarda(CLAUS.meus, meus); }
function guardaPendents() { guarda(CLAUS.pendents, pendents); }

/** Un registre per dia i moment també aquí: el mòbil ha de veure el mateix
    que acabarà havent-hi al full. */
function desaLocal(reg) {
  /* La clau ha de ser la mateixa que la del full: a 'despres' hi entra
     l'equip. Sense això, la segona sessió del dia d'una jugadora que dobla
     s'escrivia bé al full però al mòbil trepitjava la primera, i el seu
     resum li ensenyava la meitat de la càrrega. */
  const i = meus.findIndex((r) => r.data === reg.data && r.moment === reg.moment &&
    (reg.moment !== 'despres' || (r.equip || '') === (reg.equip || '')));
  if (i === -1) meus.push(reg); else meus[i] = reg;
  // El resum només mira les últimes setmanes: no cal arrossegar-ho tot.
  meus = meus.filter((r) => r.data >= sumaDies(avuiISO(), -400));
  guardaMeus();
}

/* Els equips de la jugadora. Gairebé totes en tenen un; les que doblen, dos.
   Surt del mateix text que hi ha al full ("U16, U18"), partit igual que el
   parteix el full: així no cal tornar a entrar per veure-ho. */
function equipsDeLaJugadora() {
  return String((jo && jo.equip) || '').split(',')
    .map((e) => e.trim()).filter((e) => e);
}

/* El registre d'un dia. A 'despres' hi compta l'equip: qui dobla pot haver
   entrenat dos cops el mateix dia i cada sessió és una resposta.

   Si es demana un equip i no n'hi ha cap fila, val una fila sense equip:
   és una resposta d'abans que l'app preguntés de quin equip era. */
function registreDe(data, moment, equip) {
  const seus = meus.filter((r) => r.data === data && r.moment === moment);
  if (!equip) return seus[0] || null;
  return seus.filter((r) => r.equip === equip)[0] ||
         seus.filter((r) => !r.equip)[0] || null;
}

function encua(reg) {
  desaLocal(reg);
  pendents.push({ opId: uuid(), payload: reg, errades: 0, ultimError: '' });
  guardaPendents();
  pintaSync();
  sincronitza();
}

/** Quant fa, en paraules. Amb minuts sols, una còpia de dilluns llegida el
    dimecres deia "fa 2.880 min". */
function faQuant(ts) {
  const minuts = Math.max(1, Math.round((Date.now() - ts) / 60000));
  if (minuts < 60) return 'fa ' + minuts + ' min';
  const hores = Math.round(minuts / 60);
  if (hores < 24) return 'fa ' + hores + (hores === 1 ? ' hora' : ' hores');
  const dies = Math.round(hores / 24);
  return 'fa ' + dies + (dies === 1 ? ' dia' : ' dies');
}

function pintaSync() {
  const p = $('#estat-sync'), t = $('#estat-sync-text');
  if (!p) return;
  const n = pendents.length;
  p.classList.toggle('pendent', n > 0);
  p.classList.toggle('treballant', sincronitzant);
  /* "Desat", no "Enviat": el que fa el boto de sota es desar, i dues
     paraules per a la mateixa cosa a la mateixa pantalla confonen. */
  if (sincronitzant) t.textContent = 'Desant…';
  else if (!n) t.textContent = 'Desat';
  else t.textContent = n === 1 ? '1 pendent' : n + ' pendents';
}

async function sincronitza(manual) {
  if (sincronitzant || !pendents.length) return;
  if (!navigator.onLine && !manual) return;

  sincronitzant = true;
  pintaSync();
  try {
    const res = await api('sync', { operacions: pendents.map((o) => ({ opId: o.opId, payload: o.payload })) });

    // El full atén les escriptures d'una en una. Si totes envien alhora en
    // acabar l'entrenament, algunes es troben la porta ocupada: això no és
    // cap error, és esperar i tornar-hi, i la jugadora no se n'ha d'assabentar.
    if (res && res.ocupat) {
      clearTimeout(idReintent);
      idReintent = setTimeout(() => sincronitza(), 8000 + Math.random() * 12000);
      if (manual) avisa('Hi ha cua per desar. Es tornarà a provar sol.');
      return;
    }
    if (!res || !res.ok) throw new Error((res && res.error) || 'El full no ha contestat bé');

    const perId = {};
    ((res.data && res.data.resultats) || []).forEach((r) => { perId[r.opId] = r; });

    // Si el full rebutja el codi, reintentar-ho no arreglara res.
    if (Object.keys(perId).some((k) => perId[k].error === 'CODI')) { codiCaducat(); return; }
    pendents = pendents.filter((o) => {
      const r = perId[o.opId];
      if (!r) return true;
      if (r.ok) return false;
      o.errades++;
      o.ultimError = r.error || '';
      return true;
    });
    guardaPendents();
    if (manual) avisa(pendents.length ? 'Encara queda alguna cosa per enviar' : 'Tot enviat');
  } catch (err) {
    if (manual) avisa('No s\'ha pogut connectar. Queda desat al mòbil i s\'enviarà sol.', true);
  } finally {
    sincronitzant = false;
    pintaSync();
  }
}

/* ─────────────────────────────────────────────────────────────────────
   6. ENTRAR AMB CODI
   ───────────────────────────────────────────────────────────────────── *
   Un sol camp per a tothom. El full mira el codi i diu si és d'una
   jugadora, d'un entrenador o del director, i l'app obre el que toqui.
   La llista de noms ja no es reparteix a ningú.                        */

function esStaff() {
  return sessio.tipus === 'entrenador' || sessio.tipus === 'director';
}
function esDirector() { return sessio.tipus === 'director'; }

/** Com es diu cada formulari quan s'ensenya un comentari seu. */
const MOMENTS = { abans: 'Abans', despres: 'Després', partit: 'Dia de partit' };

/* El detall d'una cel·la sortia sota la graella i s'havia de saber que calia
   baixar-hi. Ara apareix enganxat a baix de la pantalla, com una safata. */
function amagaDetall() {
  const p = $('#detall-cel');
  if (p) p.classList.add('amagat');
  $$('#contingut td.cel.triada').forEach((x) => x.classList.remove('triada'));
}

function guardaSessio() { guarda(CLAUS.sessio, sessio); }

function pintaEntrada(missatge) {
  $('#vista-app').classList.add('amagat');
  $('#vista-qui').classList.remove('amagat');
  $('#codi-error').textContent = missatge || '';
  if ($('#versio')) $('#versio').textContent = VERSIO_APP;
  const camp = $('#codi');
  camp.value = '';
  setTimeout(() => { try { camp.focus(); } catch (e) { /* res */ } }, 100);
}

async function entraAmbCodi(ev) {
  if (ev) ev.preventDefault();
  // Els codis van en minuscula: que escrigui com vulgui.
  const codi = $('#codi').value.trim().toLowerCase();
  const boto = $('#codi-entra');
  const err = $('#codi-error');

  if (!codi) { err.textContent = 'Escriu el teu codi.'; return; }

  boto.disabled = true;
  boto.textContent = 'Comprovant…';
  err.textContent = '';

  const anterior = sessio.codi;
  sessio.codi = codi;
  try {
    const res = await api('entrar', {}, 4);
    if (!res || !res.ok) throw new Error((res && res.error) || 'Error');
    const d = res.data;

    // Si entra algú altre en aquest mòbil, el que hi havia desat no és seu.
    if (anterior && anterior !== codi) {
      meus = []; guardaMeus();
      localStorage.removeItem(CLAUS.panell);
      panell = null;
    }

    sessio = {
      codi: codi,
      tipus: d.tipus,
      jugadora: d.jugadora || null,
      usuari: d.usuari || null,
      tipus_sessio: d.tipus_sessio || [],
      trams: d.trams || []
    };
    jo = sessio.jugadora;
    guardaSessio();
    obreApp(esStaff() ? '#/panell' : '#/inici');
    // Si havia quedat res encallat perquè li havien canviat el codi, ara ja
    // es pot enviar: no esperem que torni a omplir un formulari.
    sincronitza();
  } catch (e) {
    sessio.codi = anterior;
    const motiu = String(e && e.message ? e.message : e);
    if (motiu === 'CODI') err.textContent = 'Aquest codi no és de ningú.';
    else if (!navigator.onLine) err.textContent = 'Cal cobertura per entrar el primer cop.';
    else err.textContent = 'El full no ha contestat (' + motiu + '). Torna-ho a provar.';
  } finally {
    boto.disabled = false;
    boto.textContent = 'Entrar';
  }
}

/** Tanca la sessió d'aquest mòbil i esborra el que hi havia desat. */
/**
 * El full diu que aquest codi ja no es de ningu. Passa quan es canvien els
 * codis i el mobil encara envia el vell: sense aixo, la jugadora omplia el
 * formulari, veia "Rebut" i el registre es quedava encallat a la cua per
 * sempre sense que ningu se n'assabentes.
 *
 * No fem surtDeTot(): el seu resum es calcula amb el que ha enviat aquest
 * aparell i no te cap culpa que li hagin canviat el codi. La cua tambe es
 * queda, i s'envia sola quan torni a entrar.
 */
function codiCaducat() {
  if (!sessio.codi) return;
  sessio.codi = '';
  guardaSessio();
  localStorage.removeItem(CLAUS.panell);
  panell = null;
  pintaEntrada('El teu codi ha canviat. Demana el nou al cos tècnic.');
}

function surtDeTot() {
  sessio = { codi: '', tipus: '', jugadora: null, usuari: null, tipus_sessio: [], trams: [] };
  jo = null;
  equipDespres = '';
  meus = [];
  panell = null;
  equipPanell = '';
  equipPla = '';
  resum = null;
  equipResum = '';
  guardaMeus();
  meusInformes = null;
  informesEquip = null;
  demanats = {};
  localStorage.removeItem(CLAUS.sessio);
  localStorage.removeItem(CLAUS.panell);
  localStorage.removeItem(CLAUS.informes);
  localStorage.removeItem(CLAUS.informesEquip);
  location.hash = '';
  pintaEntrada();
}

/* ─────────────────────────────────────────────────────────────────────
   7. NAVEGACIÓ
   ───────────────────────────────────────────────────────────────────── */

function rutaActual() {
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  return { vista: parts[0] || 'inici', id: parts[1] || '' };
}

function ves(hash) { location.hash = hash; }

function obreApp(hash) {
  $('#vista-qui').classList.add('amagat');
  $('#vista-app').classList.remove('amagat');
  pintaSync();
  if (hash && location.hash !== hash) { location.hash = hash; return; }
  ruta();
}

const VISTES_STAFF = ['panell', 'fitxa', 'partit-staff', 'entreno-staff', 'resum-partits',
                      'informes', 'informes-equip', 'planificar', 'dia', 'alerta'];

function ruta() {
  if (!sessio.codi) { pintaEntrada(); return; }
  const r = rutaActual();

  // Ningú entra on no li toca ni escrivint-ho a l'adreça.
  if (VISTES_STAFF.indexOf(r.vista) !== -1 && !esStaff()) { ves('#/inici'); return; }
  if (VISTES_STAFF.indexOf(r.vista) === -1 && esStaff() && r.vista !== 'inici') { ves('#/panell'); return; }
  if (esStaff() && r.vista === 'inici') { ves('#/panell'); return; }

  $('#vista-qui').classList.add('amagat');
  $('#vista-app').classList.remove('amagat');

  const enrere = $('#enrere');
  enrere.classList.toggle('amagat', r.vista === 'inici' || (esStaff() && r.vista === 'panell'));
  /* Es recalcula a cada pantalla i no nomes al panell nou: si no, a qui
     deixa de ser de la prova el boto se li quedava a la barra. */
  pintaBotoTema();

  amagaDetall();
  if (r.vista === 'abans') pintaAbans();
  else if (r.vista === 'despres') pintaDespres();
  else if (r.vista === 'partit') pintaPartit();
  else if (r.vista === 'resum') pintaResum();
  else if (r.vista === 'baixa') pintaBaixa();
  else if (r.vista === 'panell') pintaPanell();
  else if (r.vista === 'fitxa') pintaFitxa(r.id);
  else if (r.vista === 'partit-staff') pintaPartitStaff();
  else if (r.vista === 'entreno-staff') pintaEntrenoStaff();
  else if (r.vista === 'resum-partits') pintaResumPartits();
  else if (r.vista === 'informes') pintaInformes();
  else if (r.vista === 'elmeuinforme') pintaElMeuInforme();
  else if (r.vista === 'informes-equip') pintaInformesEquip();
  else if (r.vista === 'planificar') pintaPlanificar();
  else if (r.vista === 'dia') pintaDiaPla(r.id);
  else if (r.vista === 'alerta') pintaAlertaStaff(r.id);
  else pintaInici();

  window.scrollTo(0, 0);
}

/* ─────────────────────────────────────────────────────────────────────
   8. INICI DE LA JUGADORA
   ───────────────────────────────────────────────────────────────────── */

function pintaInici() {
  $('#titol').textContent = 'Rendiment';
  // La copia de l'ultima vegada, per no haver d'esperar el full: la rajola
  // ja hi es en obrir, i es refresca sola quan arriba la resposta.
  if (meusInformes === null) meusInformes = informesDeCopia(CLAUS.informes);
  const avui = avuiISO();
  const fet = (moment) => !!registreDe(avui, moment);

  /* Qui dobla té una sessió per equip, i la rajola ha de dir quina li falta.
     Marcar-la de "fet" havent contestat només una de les dues li faria
     pensar que ja ho té tot enviat. */
  const seus = equipsDeLaJugadora();
  const enviats = seus.filter((e) => !!registreDe(avui, 'despres', e));
  const totsEnviats = seus.length > 1 && enviats.length === seus.length;
  const subDespres = (seus.length < 2 || !enviats.length)
    ? 'Com ha anat la sessió?'
    : (totsEnviats
        ? enviats.join(' i ') + ': enviats'
        : enviats.join(', ') + ' enviat · falta ' +
          seus.filter((e) => enviats.indexOf(e) === -1).join(', '));

  const rajola = (hash, ic, tit, sub, jaFet) =>
    '<button type="button" class="accio' + (jaFet ? ' fet' : '') + '" data-ves="' + hash + '">' +
      '<span class="ic">' + ic + '</span>' +
      '<span><span class="tit">' + tit + '</span><br><span class="sub">' + sub + '</span></span>' +
      (jaFet ? '<span class="fetmarca">✓ fet</span>' : '') +
    '</button>';

  $('#contingut').innerHTML =
    '<p class="meta" style="margin:0">' + esc(diaCurt(avui)) + ' ' + esc(formatDia(avui)) + '</p>' +
    '<p class="hola">Hola, ' + esc((jo.nom || '').split(' ')[0]) + '</p>' +
    '<p class="meta" style="margin:0 0 16px">' + esc(jo.equip || '') + '</p>' +
    targetaBaixa() +

    rajola('#/abans', '🌅', 'Abans de l\'entrenament', 'Com arribes avui?', fet('abans')) +
    rajola('#/despres', '🌙', 'Després de l\'entrenament', subDespres,
           seus.length > 1 ? totsEnviats : fet('despres')) +
    rajola('#/partit', '🏀', 'Dia de partit', 'Com ha anat el partit?', fet('partit')) +
    rajola('#/resum', '📈', 'El meu resum', 'La teva setmana i la teva càrrega', false) +
    (laMevaBaixa()
      ? ''
      : rajola('#/baixa', '🚑', 'Avui no entreno', 'Lesió, malaltia o un altre motiu',
               !!registreDe(avui, 'baixa'))) +
    // Només si n'hi ha cap: una rajola que porta a una pantalla buida fa
    // pensar que l'app s'ha espatllat.
    (meusInformes && meusInformes.length
      ? rajola('#/elmeuinforme', '📄', 'El meu informe',
               meusInformes.length === 1 ? 'L&#39;informe que t&#39;han preparat'
                                         : meusInformes.length + ' informes preparats', false)
      : '') +

    '<p class="meta" style="text-align:center; margin-top:22px">' +
      '<button type="button" class="chip" id="surt" style="min-height:34px">Sortir</button>' +
    '</p>';

  $$('#contingut [data-ves]').forEach((b) => b.addEventListener('click', () => ves(b.getAttribute('data-ves'))));
  if ($('#torno')) $('#torno').addEventListener('click', () => {
    encua({ id: uuid(), data: avuiISO(), moment: 'baixa', motiu: 'alta',
            timestamp: new Date().toISOString() });
    avisa('Ja tornes a estar en marxa');
    pintaInici();
  });
  // Es demana un sol cop per obertura, i sense fer esperar: la pantalla ja
  // esta pintada i la rajola hi apareix quan arriba la resposta.
  demanaInformes('meusInformes', CLAUS.informes, (l) => { meusInformes = l; });
  $('#surt').addEventListener('click', () => {
    if (pendents.length && !confirm('Encara queda alguna cosa per enviar. Segur que vols sortir?')) return;
    surtDeTot();
  });
}

/* ─────────────────────────────────────────────────────────────────────
   9. LA MOLÈSTIA  (la fan servir el formulari d'abans i el de partit)
   ───────────────────────────────────────────────────────────────────── */

let zonaTriada = '';

function htmlMolestia() {
  return '<div class="pregunta" style="margin-bottom:0">' +
      '<div class="q">Tens alguna molèstia?</div>' +
      '<div class="sino" id="te-molestia">' +
        '<button type="button" data-valor="no" aria-pressed="false">No</button>' +
        '<button type="button" data-valor="si" aria-pressed="false">Sí</button>' +
      '</div>' +
    '</div>' +
    '</div>' +
    '<div class="card amagat" id="bloc-molestia">' +
      '<div class="eyebrow">On et fa mal</div>' +
      '<div id="mapa"></div>' +
      '<div class="pregunta" style="margin:18px 0 0">' +
        '<div class="q">Quant et fa mal?</div>' +
        blocNumeros('dolor', 0, 10, '0 gens', '10 moltíssim') +
      '</div>' +
      '<div class="pregunta" style="margin:18px 0 0">' +
        '<div class="q">Et limita per entrenar?</div>' +
        '<div class="sino" id="limita">' +
          '<button type="button" data-valor="no" aria-pressed="false">No</button>' +
          '<button type="button" data-valor="si" aria-pressed="false">Sí</button>' +
        '</div>' +
      '</div>';
}

function enganxaMolestia() {
  enganxaUnicaTria('[data-numeros="dolor"]');
  enganxaUnicaTria('#limita');
  enganxaUnicaTria('#te-molestia');
  // El detall només apareix si cal: qui no en té, no el veu.
  $$('#te-molestia button').forEach((b) => b.addEventListener('click', () => {
    const si = $('#te-molestia button[data-valor="si"]').getAttribute('aria-pressed') === 'true';
    $('#bloc-molestia').classList.toggle('amagat', !si);
    if (si && !$('#mapa').children.length) montaMapa();
  }));
}

function dadesMolestia() {
  const si = $('#te-molestia button[data-valor="si"]').getAttribute('aria-pressed') === 'true';
  const no = $('#te-molestia button[data-valor="no"]').getAttribute('aria-pressed') === 'true';
  return {
    contestada: si || no,
    te_molestia: si,
    zona_molestia: si ? zonaTriada : '',
    dolor: si ? triat('[data-numeros="dolor"]') : null,
    limita: si && $('#limita button[data-valor="si"]').getAttribute('aria-pressed') === 'true'
  };
}

/** El nom que es desa al full: "Isquiotibial dret", "Lumbars"… */
function nomDeZona(z) {
  return z.getAttribute('data-zona') +
    (z.getAttribute('data-costat') ? ' ' + z.getAttribute('data-costat') : '');
}

/** Ensenya una de les dues cares del cos. */
function mostraCara(quina) {
  $$('#mapa [data-vista]').forEach((v) =>
    v.classList.toggle('amagat', v.getAttribute('data-vista') !== quina));
  $$('#mapa [data-cara]').forEach((b) =>
    b.setAttribute('aria-pressed', String(b.getAttribute('data-cara') === quina)));
}

function montaMapa() {
  $('#mapa').appendChild(document.getElementById('tpl-cos').content.cloneNode(true));

  const mostra = () => { $('#zona-triada').textContent = zonaTriada || 'Toca on et fa mal'; };
  // Les dues cares alhora: una zona triada al darrere segueix triada encara
  // que es giri el ninot.
  const totes = () => $$('#mapa .zona').concat($$('#mapa .zona-boto'));

  $$('#mapa [data-cara]').forEach((b) =>
    b.addEventListener('click', () => mostraCara(b.getAttribute('data-cara'))));

  totes().forEach((z) => {
    const nom = nomDeZona(z);
    z.addEventListener('click', () => {
      const ja = z.getAttribute('aria-pressed') === 'true';
      // L'espatlla surt a les dues cares i és la mateixa: es marquen totes
      // dues, perquè en girar el ninot es vegi igualment triada.
      totes().forEach((x) =>
        x.setAttribute('aria-pressed', String(!ja && nomDeZona(x) === nom)));
      zonaTriada = ja ? '' : nom;
      mostra();
    });
  });
  mostra();
}

/** Deixa triada una zona, i gira el ninot si és només de l'altra cara. */
function triaZona(nom) {
  zonaTriada = nom || '';
  $('#zona-triada').textContent = zonaTriada || 'Toca on et fa mal';

  const totes = $$('#mapa .zona').concat($$('#mapa .zona-boto'));
  totes.forEach((z) => z.setAttribute('aria-pressed', 'false'));
  if (!zonaTriada) return;

  const seves = totes.filter((z) => nomDeZona(z) === zonaTriada);
  seves.forEach((z) => z.setAttribute('aria-pressed', 'true'));

  // Si ja se'n veu una a la cara que hi ha davant, no cal girar res:
  // l'espatlla és a totes dues i giraria sense motiu.
  const visible = seves.some((z) => {
    const v = z.closest('[data-vista]');
    return !v || !v.classList.contains('amagat');
  });
  if (visible) return;
  const v = seves[0] && seves[0].closest('[data-vista]');
  if (v) mostraCara(v.getAttribute('data-vista'));
}

/** Deixa la molèstia com estava en un registre ja enviat. */
function reomplMolestia(r) {
  const marca = (sel, valor) => {
    const b = $(sel + ' button[data-valor="' + valor + '"]');
    if (b) b.setAttribute('aria-pressed', 'true');
  };
  marca('#te-molestia', r.te_molestia ? 'si' : 'no');
  if (!r.te_molestia) return;
  $('#bloc-molestia').classList.remove('amagat');
  montaMapa();
  triaZona(r.zona_molestia || '');
  if (r.dolor !== null && r.dolor !== '') marca('[data-numeros="dolor"]', r.dolor);
  marca('#limita', r.limita ? 'si' : 'no');
}

/* ─────────────────────────────────────────────────────────────────────
   9 bis. LA BAIXA
   ─────────────────────────────────────────────────────────────────────

   Fins ara, una jugadora lesionada no deixava cap rastre: el compliment la
   comptava com si hagués passat de l'app i sortia a "qui falta". Ara ho pot
   dir, i mentre duri no se li demana res.

   La baixa es tanca sola quan torna a enviar un registre d'entrenament. És
   a posta: val més que es tanqui sola que no pas que quedi oberta perquè
   ningú no se'n recorda. */

const MOTIUS_BAIXA = [
  ['lesio', 'Lesió'],
  ['malaltia', 'Malaltia'],
  ['altres', 'Altres']
];

function nomMotiu(clau) {
  const m = MOTIUS_BAIXA.filter((x) => x[0] === clau)[0];
  return m ? m[1] : 'Baixa';
}

/**
 * Si avui és de baixa, quina.
 *
 * Es recorre dia a dia des de l'últim mes, no es mira l'última fila: pot
 * haver declarat la baixa al matí i haver acabat entrenant a la tarda, i
 * llavors la baixa segueix oberta però aquell dia va entrenar. És el mateix
 * càlcul que fa el full; aquí es fa amb el que hi ha al mòbil perquè la
 * pantalla d'inici no hagi d'esperar ningú.
 */
function laMevaBaixa() {
  const avui = avuiISO();
  const perDia = {};
  meus.forEach((r) => {
    if (!r.data || r.data > avui || r.data < sumaDies(avui, -120)) return;
    const x = perDia[r.data] || (perDia[r.data] = {});
    if (r.moment === 'baixa') {
      if (String(r.motiu || '').toLowerCase() === 'alta') x.alta = true;
      else x.baixa = r;
    } else x.entreno = true;
  });

  let oberta = null;
  Object.keys(perDia).sort().forEach((d) => {
    const x = perDia[d];
    if (x.alta || x.entreno) oberta = null;
    if (x.baixa) {
      oberta = { des: d, motiu: String(x.baixa.motiu || '').toLowerCase(),
                 zona: x.baixa.zona_molestia || '', dolor: x.baixa.dolor };
    }
  });
  return oberta;
}

/** Quants dies fa, comptant el d'avui. */
function diesDes(data) {
  let n = 1, d = data;
  const avui = avuiISO();
  while (d < avui && n < 400) { d = sumaDies(d, 1); n++; }
  return n;
}

function targetaBaixa() {
  const b = laMevaBaixa();
  if (!b) return '';
  const dies = diesDes(b.des);
  return '<div class="card" style="border-color:var(--avis)">' +
      '<div class="eyebrow" style="color:var(--avis)">Est&agrave;s de baixa</div>' +
      '<p style="margin:6px 0 2px; font-weight:600">' + esc(nomMotiu(b.motiu)) +
        (b.zona ? ' &middot; ' + esc(b.zona.toLowerCase()) : '') + '</p>' +
      '<p class="meta" style="margin:0 0 12px">Des de ' + esc(diaLlarg(b.des)) +
        ' &middot; ' + (dies === 1 ? 'avui mateix' : 'fa ' + dies + ' dies') + '</p>' +
      '<button type="button" class="btn secundari" id="torno">Ja torno a entrenar</button>' +
    '</div>';
}


function pintaBaixa() {
  $('#titol').textContent = 'No entreno';
  const dia = avuiISO();
  const previ = registreDe(dia, 'baixa');
  zonaTriada = '';

  $('#contingut').innerHTML =
    '<div class="card">' +
      '<div class="pregunta" style="margin:0">' +
        '<div class="q">No entreno per&hellip;</div>' +
        '<div class="sino tres" id="motiu">' +
          MOTIUS_BAIXA.map((m) =>
            '<button type="button" data-valor="' + m[0] + '" aria-pressed="false">' +
              esc(m[1]) + '</button>').join('') +
        '</div>' +
      '</div>' +
    '</div>' +

    '<div class="card amagat" id="bloc-on">' +
      '<div class="eyebrow">On et fa mal</div>' +
      '<div id="mapa"></div>' +
      '<div class="pregunta" style="margin:18px 0 0">' +
        '<div class="q">Quant et fa mal?</div>' +
        blocNumeros('dolor', 0, 10, '0 gens', '10 moltíssim') +
      '</div>' +
    '</div>' +

    blocComentari('Vols dir-hi alguna cosa? (opcional)') +

    '<div class="card">' +
      '<div class="eyebrow">Mentre estiguis de baixa</div>' +
      '<p class="meta" style="margin:8px 0 0">No et demanarem els formularis de cada ' +
      'dia i no sortir&agrave;s com si no haguessis contestat. <b>Quan tornis a entrenar ' +
      'i enviïs un registre, la baixa es tanca sola</b>; si tornes abans, la pots ' +
      'tancar tu des de l&rsquo;inici.</p>' +
    '</div>' +

    '<button class="btn" id="desa">' + (previ ? 'Actualitzar' : 'Enviar') + '</button>';

  enganxaUnicaTria('#motiu');
  enganxaUnicaTria('[data-numeros="dolor"]');

  // El mapa només surt si és una lesió: a qui té grip no li fa falta.
  const miraMotiu = () => {
    const lesio = $('#motiu button[data-valor="lesio"]').getAttribute('aria-pressed') === 'true';
    $('#bloc-on').classList.toggle('amagat', !lesio);
    if (lesio && !$('#mapa').children.length) montaMapa();
  };
  $$('#motiu button').forEach((b) => b.addEventListener('click', miraMotiu));

  if (previ) {
    const b = $('#motiu button[data-valor="' + previ.motiu + '"]');
    if (b) b.setAttribute('aria-pressed', 'true');
    miraMotiu();
    if (previ.zona_molestia) triaZona(previ.zona_molestia);
    if (previ.dolor !== null && previ.dolor !== '' && previ.dolor !== undefined) {
      const d = $('[data-numeros="dolor"] button[data-valor="' + previ.dolor + '"]');
      if (d) d.setAttribute('aria-pressed', 'true');
    }
    if (previ.comentari) $('#comentari').value = previ.comentari;
  }

  $('#desa').addEventListener('click', () => {
    const motiu = triatText('#motiu');
    if (!motiu) { avisa('Digues per què no entrenes', true); return; }
    if (motiu === 'lesio' && !zonaTriada) { avisa('Toca on et fa mal', true); return; }

    encua({
      id: uuid(), data: dia, moment: 'baixa', motiu: motiu,
      te_molestia: motiu === 'lesio',
      zona_molestia: motiu === 'lesio' ? zonaTriada : '',
      dolor: motiu === 'lesio' ? triat('[data-numeros="dolor"]') : null,
      comentari: $('#comentari').value.trim(),
      timestamp: new Date().toISOString()
    });
    zonaTriada = '';
    avisa('Rebut. Que et millloris!');
    ves('#/inici');
  });
}


/* ─────────────────────────────────────────────────────────────────────
   10. ABANS DE L'ENTRENAMENT
   ───────────────────────────────────────────────────────────────────── */

function blocEscala(clau, pregunta, escala) {
  return '<div class="pregunta"><div class="q">' + pregunta + '</div>' +
    '<div class="escala" data-escala="' + clau + '">' +
      escala.map((o) =>
        '<button type="button" class="mood" data-valor="' + o.v + '" aria-pressed="false">' +
          '<span class="emoji">' + o.e + '</span><span class="lbl">' + esc(o.l) + '</span>' +
        '</button>').join('') +
    '</div></div>';
}

function blocNumeros(clau, min, max, esqE, dreE) {
  const nums = [];
  for (let n = min; n <= max; n++) nums.push(n);
  return '<div class="escala11" data-numeros="' + clau + '">' +
      nums.map((n) => '<button type="button" class="num" data-valor="' + n + '" aria-pressed="false">' + n + '</button>').join('') +
    '</div><div class="extrems"><span>' + esqE + '</span><span>' + dreE + '</span></div>';
}

function enganxaUnicaTria(sel) {
  $$(sel + ' button').forEach((b) => b.addEventListener('click', () => {
    const ja = b.getAttribute('aria-pressed') === 'true';
    $$(sel + ' button').forEach((x) => x.setAttribute('aria-pressed', 'false'));
    b.setAttribute('aria-pressed', ja ? 'false' : 'true');
  }));
}

function triat(sel) {
  const b = $(sel + ' button[aria-pressed="true"]');
  return b ? Number(b.getAttribute('data-valor')) : null;
}

/** El mateix, per als grups on el valor no és un número sinó una paraula. */
function triatText(sel) {
  const b = $(sel + ' button[aria-pressed="true"]');
  return b ? b.getAttribute('data-valor') : '';
}

/* ─────────────── De quin dia són les dades ───────────────
   Fins ara sempre s'escrivia el dia d'avui. Qui entrena a les 21:30 i
   omple el formulari a les 00:20 escrivia el dia següent sense saber-ho,
   i aquell registre deixava de comptar com a resposta del dia d'entrenament. */

const DIES_ENRERE = 3;                 // avui i els dos dies anteriors
const ETIQUETES_DIA = ['Avui', 'Ahir', 'Abans-d\u2019ahir'];
let diaRegistre = '';

/** De matinada, la sessió que compta és la que acaba de plegar. */
function diaPerDefecte() {
  return new Date().getHours() < 5 ? sumaDies(avuiISO(), -1) : avuiISO();
}

/** El dia triat, o el de per defecte si no val (app oberta des d'ahir). */
function diaTriat() {
  const permesos = [];
  for (let n = 0; n < DIES_ENRERE; n++) permesos.push(sumaDies(avuiISO(), -n));
  if (permesos.indexOf(diaRegistre) === -1) diaRegistre = diaPerDefecte();
  return diaRegistre;
}

/* Una sola linia, com el camp "Dia" que ja fan servir els entrenadors.
   Nomes tres opcions i cap data endavant: un registre amb data futura
   desquadraria el panell i el calcul de carrega. */
function blocDia() {
  const tria = diaTriat();
  const esAvui = tria === avuiISO();
  let opcions = '';
  for (let n = 0; n < DIES_ENRERE; n++) {
    const d = sumaDies(avuiISO(), -n);
    opcions += '<option value="' + d + '"' + (tria === d ? ' selected' : '') + '>' +
      ETIQUETES_DIA[n] + ' · ' + esc(diaCurt(d)) + ' ' + esc(formatDia(d)) + '</option>';
  }
  return '<div class="card' + (esAvui ? '' : ' altre-dia') + '">' +
      '<div class="camp" style="margin:0">' +
        '<label for="dia-reg">De quin dia són les dades</label>' +
        '<select id="dia-reg">' + opcions + '</select>' +
      '</div>' +
      (esAvui ? ''
              : '<p class="avis-dia">Estàs entrant dades d’un altre dia.</p>') +
    '</div>';
}

function enganxaDia(repinta) {
  const sel = $('#dia-reg');
  if (sel) sel.addEventListener('change', () => { diaRegistre = sel.value; repinta(); });
}


/** «Ja has contestat»: avui, o el dia que sigui. */
function avisPrevi(dia) {
  const quan = dia === avuiISO() ? 'Avui' : diaCurt(dia) + ' ' + formatDia(dia);
  return '<p class="meta" style="text-align:center;margin-top:9px">' + esc(quan) +
    ' ja has contestat: si envies, s\'actualitza.</p>';
}

function blocComentari(text) {
  return '<div class="card"><div class="camp" style="margin:0">' +
    '<label for="comentari">' + text + '</label>' +
    '<textarea id="comentari"></textarea></div></div>';
}

function pintaAbans() {
  $('#titol').textContent = 'Abans';
  const dia = diaTriat();
  const previ = registreDe(dia, 'abans');
  zonaTriada = '';

  $('#contingut').innerHTML =
    blocDia() +
    '<div class="card">' +
      blocEscala('son', 'Com has dormit?', ESC_SON) +
      blocEscala('fatiga', 'Com estàs de cansada?', ESC_FATIGA) +
      blocEscala('anim', 'Com estàs d\'ànim?', ESC_ANIM) +
      htmlMolestia() +
    '</div>' +
    blocComentari('Vols afegir alguna cosa? (opcional)') +
    '<button class="btn" id="desa">' + (previ ? 'Actualitzar' : 'Enviar') + '</button>' +
    (previ ? avisPrevi(dia) : '');

  enganxaDia(pintaAbans);
  ['son', 'fatiga', 'anim'].forEach((k) => enganxaUnicaTria('[data-escala="' + k + '"]'));
  enganxaMolestia();

  if (previ) {
    const marca = (sel, valor) => {
      const b = $(sel + ' button[data-valor="' + valor + '"]');
      if (b) b.setAttribute('aria-pressed', 'true');
    };
    if (previ.son) marca('[data-escala="son"]', previ.son);
    if (previ.fatiga) marca('[data-escala="fatiga"]', previ.fatiga);
    if (previ.anim) marca('[data-escala="anim"]', previ.anim);
    reomplMolestia(previ);
    if (previ.comentari) $('#comentari').value = previ.comentari;
  }

  $('#desa').addEventListener('click', () => {
    const son = triat('[data-escala="son"]');
    const fatiga = triat('[data-escala="fatiga"]');
    const anim = triat('[data-escala="anim"]');
    const mol = dadesMolestia();

    if (!son || !fatiga || !anim) { avisa('Contesta les tres primeres preguntes', true); return; }
    if (!mol.contestada) { avisa('Digues si tens alguna molèstia', true); return; }

    encua(Object.assign({
      id: uuid(), data: dia, moment: 'abans',
      son: son, fatiga: fatiga, anim: anim,
      comentari: $('#comentari').value.trim(),
      timestamp: new Date().toISOString()
    }, mol));
    zonaTriada = '';
    avisa('Rebut. Bon entrenament!');
    ves('#/inici');
  });
}

/* ─────────────────────────────────────────────────────────────────────
   11. DESPRÉS DE L'ENTRENAMENT
   ───────────────────────────────────────────────────────────────────── */

function blocTipusSessio(triat) {
  const tipus = sessio.tipus_sessio || [];
  if (!tipus.length) return '';
  return '<div class="pregunta"><div class="q">Quin entrenament has fet?</div>' +
    '<div class="tipus-sessio" id="tipus-sessio">' +
      tipus.map((t) =>
        '<button type="button" class="tipus" data-valor="' + esc(t.nom) + '" data-minuts="' + t.minuts + '"' +
        ' aria-pressed="' + (t.nom === triat) + '">' +
          '<span class="nom">' + esc(t.nom) + '</span>' +
          '<span class="min">' + t.minuts + ' min</span>' +
        '</button>').join('') +
    '</div></div>';
}

/* Amb quin equip ha entrenat. Només el veuen les que doblen: per a la resta
   l'app ja ho sap i no té sentit fer-les triar res.

   Hi és perquè la seva resposta s'ha de poder comparar amb la sessió que va
   muntar aquell entrenador. Si dilluns entrena amb el U16 i dimarts amb el
   U18, sense això les dues respostes es compararien amb el pla del seu equip
   de sempre i la del dimarts sortiria sempre descol·locada.

   Sota cada equip hi diu si ja l'ha enviat: així veu d'un cop d'ull què li
   falta, i pot entrar a corregir la que vulgui sense pensar-hi. */
function blocEquipSessio(dia) {
  const seus = equipsDeLaJugadora();
  if (seus.length < 2) return '';
  return '<div class="pregunta"><div class="q">Amb quin equip has entrenat?</div>' +
    '<div class="tipus-sessio" id="equip-sessio">' +
      seus.map((e) => {
        const ja = meus.filter((r) => r.data === dia && r.moment === 'despres' &&
                                      r.equip === e)[0];
        return '<button type="button" class="tipus" data-valor="' + esc(e) + '"' +
          ' aria-pressed="' + (e === equipDespres) + '">' +
            '<span class="nom">' + esc(e) + '</span>' +
            '<span class="min">' + (ja ? '&#10003; enviat' : 'pendent') + '</span>' +
          '</button>';
      }).join('') +
    '</div></div>';
}

function pintaDespres() {
  $('#titol').textContent = 'Després';
  const dia = diaTriat();
  const seus = equipsDeLaJugadora();

  /* Qui té un sol equip no tria: s'apunta sol. Qui en té dos ha de dir-ho
     abans de res, i fins que no ho digui no se li ensenya la resta: una
     pregunta de cada, que és com s'omple bé un formulari al mòbil. */
  if (seus.length === 1) equipDespres = seus[0];
  else if (equipDespres && seus.indexOf(equipDespres) === -1) equipDespres = '';

  const previ = registreDe(dia, 'despres', equipDespres);
  const faltaEquip = seus.length > 1 && !equipDespres;

  $('#contingut').innerHTML =
    blocDia() +
    '<div class="card">' +
      blocEquipSessio(dia) +
      (faltaEquip
        ? '<p class="meta" style="margin:4px 0 0">Tria l&rsquo;equip i et preguntem ' +
          'com ha anat la sessi&oacute;.</p>'
        : blocTipusSessio(previ ? previ.tipus_sessio : '') +
          blocEscala('duresa', 'Com de dura ha estat?', ESC_DURESA)) +
    '</div>' +
    (faltaEquip ? '' :
      blocComentari('Vols afegir alguna cosa? (opcional)') +
      '<button class="btn" id="desa">' + (previ ? 'Actualitzar' : 'Enviar') + '</button>' +
      (previ ? avisPrevi(dia) : ''));

  enganxaDia(pintaDespres);

  // Canviar d'equip canvia la resposta que s'està mirant: cal tornar-ho a
  // pintar per carregar la que ja hi hagués d'aquell equip.
  $$('#equip-sessio button').forEach((b) => b.addEventListener('click', () => {
    const e = b.getAttribute('data-valor');
    equipDespres = (equipDespres === e) ? '' : e;
    pintaDespres();
  }));

  if (faltaEquip) return;

  enganxaUnicaTria('#tipus-sessio');
  enganxaUnicaTria('[data-escala="duresa"]');

  if (previ) {
    const b = $('[data-escala="duresa"] button[data-valor="' + previ.duresa + '"]');
    if (b) b.setAttribute('aria-pressed', 'true');
    if (previ.comentari) $('#comentari').value = previ.comentari;
  }

  $('#desa').addEventListener('click', () => {
    const botoTipus = $('#tipus-sessio button[aria-pressed="true"]');
    const duresa = triat('[data-escala="duresa"]');
    if (!botoTipus) { avisa('Tria quin entrenament has fet', true); return; }
    if (duresa === null) { avisa('Digues com de dura ha estat', true); return; }

    const minuts = Number(botoTipus.getAttribute('data-minuts'));
    encua({
      id: uuid(), data: dia, moment: 'despres',
      duresa: duresa,                      // ja en escala 0-10
      tipus_sessio: botoTipus.getAttribute('data-valor'),
      minuts: minuts,
      carrega: duresa * minuts,            // el bo el calcula el full
      // Buit si té un sol equip: el full hi posa el seu.
      equip: equipDespres,
      comentari: $('#comentari').value.trim(),
      timestamp: new Date().toISOString()
    });
    equipDespres = '';
    avisa('Rebut. Descansa!');
    ves('#/inici');
  });
}

/* ─────────────────────────────────────────────────────────────────────
   12. DIA DE PARTIT
   ───────────────────────────────────────────────────────────────────── */

function pintaPartit() {
  $('#titol').textContent = 'Partit';
  const dia = diaTriat();
  const previ = registreDe(dia, 'partit');
  zonaTriada = '';

  $('#contingut').innerHTML =
    blocDia() +
    '<div class="card">' +
      blocEscala('valoracio', 'Com ha anat el partit?', ESC_COM_HA_ANAT) +
      blocEscala('duresa', 'Com de dur ha estat?', ESC_DURESA_PARTIT) +
      htmlMolestia() +
    '</div>' +
    blocComentari('Com ha anat? (opcional)') +
    '<button class="btn" id="desa">' + (previ ? 'Actualitzar' : 'Enviar') + '</button>' +
    (previ ? avisPrevi(dia)
           : '<p class="meta" style="text-align:center;margin-top:9px">' +
             'Els minuts que has jugat els posa el teu entrenador/a.</p>');

  enganxaDia(pintaPartit);
  enganxaUnicaTria('[data-escala="valoracio"]');
  enganxaUnicaTria('[data-escala="duresa"]');
  enganxaMolestia();

  if (previ) {
    const marca = (sel, valor) => {
      const b = $(sel + ' button[data-valor="' + valor + '"]');
      if (b) b.setAttribute('aria-pressed', 'true');
    };
    if (previ.valoracio) marca('[data-escala="valoracio"]', previ.valoracio);
    if (previ.duresa) marca('[data-escala="duresa"]', previ.duresa);
    reomplMolestia(previ);
    if (previ.comentari) $('#comentari').value = previ.comentari;
  }

  $('#desa').addEventListener('click', () => {
    const valoracio = triat('[data-escala="valoracio"]');
    const duresa = triat('[data-escala="duresa"]');
    const mol = dadesMolestia();
    if (!valoracio) { avisa('Digues com ha anat el partit', true); return; }
    if (duresa === null) { avisa('Digues com de dur ha estat', true); return; }
    if (!mol.contestada) { avisa('Digues si tens alguna molèstia', true); return; }

    encua(Object.assign({
      id: uuid(), data: dia, moment: 'partit',
      valoracio: valoracio,
      duresa: duresa,
      comentari: $('#comentari').value.trim(),
      timestamp: new Date().toISOString()
    }, mol));
    zonaTriada = '';
    avisa('Rebut. Bon descans!');
    ves('#/inici');
  });
}

/* ─────────────────────────────────────────────────────────────────────
   13. EL MEU RESUM  (només dades d'aquest mòbil)
   ───────────────────────────────────────────────────────────────────── */

function carregaSetmana(dilluns) {
  let t = 0, n = 0;
  meus.forEach((r) => {
    if (r.moment !== 'despres') return;
    if (r.data < dilluns || r.data > sumaDies(dilluns, 6)) return;
    t += Number(r.carrega) || (Number(r.duresa) * Number(r.minuts)) || 0;
    n++;
  });
  return { total: t, sessions: n };
}

function pintaResum() {
  $('#titol').textContent = 'El meu resum';
  const dilluns = dillunsDe(avuiISO());
  const ara = carregaSetmana(dilluns);

  // Ratio: cal tenir les 3 setmanes anteriors. Amb una sola setmana no hi ha
  // referència possible, i inventar-la seria pitjor que no dir res.
  const previes = [1, 2, 3].map((k) => carregaSetmana(sumaDies(dilluns, -7 * k)));
  const completes = previes.filter((p) => p.sessions > 0);
  let ratio = null, mitjanaPrevia = null;
  if (completes.length === 3) {
    mitjanaPrevia = (previes[0].total + previes[1].total + previes[2].total) / 3;
    if (mitjanaPrevia > 0) ratio = Math.round((ara.total / mitjanaPrevia) * 100) / 100;
  }

  const setmanes = [];
  for (let k = 5; k >= 0; k--) {
    const dl = sumaDies(dilluns, -7 * k);
    setmanes.push({ dl: dl, total: carregaSetmana(dl).total });
  }
  const sostre = Math.max.apply(null, setmanes.map((s) => s.total).concat([1]));

  // Un 0,13 no el llegeix ningu: cal dir-ho amb paraules. I si la setmana
  // encara corre, el numero es baix per forca i no vol dir res.
  const percentatge = ratio === null ? null : Math.round(ratio * 100);
  const diumenge = new Date(avuiISO() + 'T12:00:00').getDay() === 0;

  const delaSetmana = meus.filter((r) => r.moment === 'abans' && r.data >= dilluns && r.data <= sumaDies(dilluns, 6));
  const mitjana = (camp) => {
    const v = delaSetmana.map((r) => Number(r[camp])).filter((n) => n >= 1 && n <= 5);
    return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1).replace('.', ',') : '—';
  };

  $('#contingut').innerHTML =
    '<div class="xifres">' +
      '<div class="xifra"><div class="k">Càrrega d\'aquesta setmana</div>' +
        '<div class="v">' + ara.total.toLocaleString('ca-ES') + '</div>' +
        '<div class="u">' + ara.sessions + (ara.sessions === 1 ? ' sessió' : ' sessions') + '</div></div>' +
      '<div class="xifra"><div class="k">Respecte les 3 anteriors</div>' +
        '<div class="v">' + (ratio === null ? '—' : String(ratio).replace('.', ',')) + '</div>' +
        '<div class="u">' + (ratio === null ? 'dades insuficients' : 'mitjana ' + Math.round(mitjanaPrevia).toLocaleString('ca-ES')) + '</div></div>' +
      '<div class="xifra"><div class="k">Son (mitjana)</div><div class="v">' + mitjana('son') + '</div><div class="u">sobre 5</div></div>' +
      '<div class="xifra"><div class="k">Cansament (mitjana)</div><div class="v">' + mitjana('fatiga') + '</div><div class="u">sobre 5</div></div>' +
    '</div>' +

    (percentatge === null
      ? '<p class="meta" style="text-align:center; margin:12px 0 0">' +
          'Encara no tens tres setmanes de referència: la comparació sortirà quan n&#39;hi hagi.' +
        '</p>'
      : '<p class="meta" style="text-align:center; margin:12px 0 0">' +
          'Aquesta setmana portes el <b>' + percentatge + '%</b> del que sols fer.' +
          (diumenge ? '' : ' La setmana encara no s&#39;ha acabat: aquest número puja ' +
                            'cada cop que envies una sessió.') +
        '</p>') +

    '<div class="card">' +
      '<div class="eyebrow">Les teves últimes 6 setmanes</div>' +
      '<div class="barres">' +
        setmanes.map((s) =>
          '<span class="b"><i style="height:' + Math.round((s.total / sostre) * 100) + '%"></i>' +
          '<span>' + formatDia(s.dl).slice(0, 5) + '</span></span>').join('') +
      '</div>' +
      '<p class="meta" style="margin-top:10px">Càrrega = duresa × minuts, sumada per setmana.</p>' +
    '</div>' +

    '<p class="meta" style="text-align:center">' +
      'Aquí només hi ha les teves dades, i són les que has enviat des d\'aquest mòbil.' +
    '</p>';
}

/* ─────────────────────────────────────────────────────────────────────
   14. COS TÈCNIC
   ───────────────────────────────────────────────────────────────────── */

let panell = null;
let setmanaPanell = '';
let panellDeCache = false;

async function demanaPanell(dilluns) {
  const res = await api('getPanell', { equip: equipTriat, setmana: dilluns }, 3);
  if (!res || !res.ok) throw new Error((res && res.error) || 'Error');
  panell = res.data;
  setmanaPanell = dilluns;
  panellDeCache = false;
  /* De pas, es refresca el que sabem de qui mira: els equips i si esta a
     la prova. Si no, el que hi ha desat al telefon es del dia que va
     entrar i no s'actualitza mai mes. */
  if (panell.usuari) {
    sessio.usuari = panell.usuari;
    guardaSessio();
  }
  // Copia per poder ensenyar alguna cosa a l'instant la propera vegada:
  // el full triga entre 10 i 17 segons a contestar aquesta crida.
  guarda(CLAUS.panell, { setmana: dilluns, ts: Date.now(), data: panell });
  return panell;
}

let equipPanell = '';

/* Que "Veure les N restants" de la llista d'avisos segueixi obert
   despres de pintar: el panell es repinta mes sovint del que sembla. */
let ulladaSenceraPanell = false;

/* Una jugadora pot ser de mes d'un equip: n'hi ha que entrenen amb dos.
   El full ho envia a 'equips'; 'equip' continua sent el text per ensenyar. */
function equipsDe(j) {
  if (j.equips && j.equips.length) return j.equips;
  return j.equip ? [j.equip] : [];
}

function jugadoresVisibles() {
  return (panell.jugadores || []).filter((j) =>
    !equipPanell || equipsDe(j).indexOf(equipPanell) !== -1);
}

/** Els equips de qui mira el panell. Buit vol dir que els veu tots. */
function elsSeusEquips() {
  const u = panell.usuari || {};
  return u.rol === 'director' ? [] : (u.equips || []);
}

function equipsDelPanell() {
  const vist = {};
  (panell.jugadores || []).forEach((j) => equipsDe(j).forEach((e) => { vist[e] = true; }));
  const tots = Object.keys(vist).sort();

  // Amb jugadores compartides hi surten equips que no son seus: una del U16
  // que tambe entrena amb el U17 hi porta el U17. Aquell xip prometria la
  // llista del U17 i nomes ensenyaria aquella jugadora.
  const seus = elsSeusEquips();
  return seus.length ? tots.filter((e) => seus.indexOf(e) !== -1) : tots;
}

/**
 * L'únic número que es pot llegir sol. "2100" no vol dir res; "+45% respecte
 * la seva mitjana" sí. Surt del ratio que ja calcula el full.
 */
function variacio(ratio) {
  return (ratio === null || ratio === undefined) ? null : Math.round((ratio - 1) * 100);
}

/**
 * Quins dies es compten per al compliment. No n'hi ha prou amb els dies
 * de 'dies_recordatori': és una sola llista per a tot el club i cada equip
 * entrena dies diferents, de manera que una resposta d'un dia "no previst"
 * no comptava i la jugadora sortia com si no hagués contestat mai.
 * Per això s'hi afegeix qualsevol dia en què algú hagi respost.
 */
function diesComptats(visibles) {
  const avui = avuiISO();
  const configurats = panell.dies_esperats || [];
  const ambActivitat = {};
  visibles.forEach((j) => j.dies.forEach((d) => {
    if (d.te_abans || d.te_despres) ambActivitat[d.data] = true;
  }));
  return (panell.dies || []).filter((d) =>
    d <= avui && (configurats.indexOf(d) !== -1 || ambActivitat[d]));
}

/** Compliment recalculat només amb les jugadores que es veuen ara. */
/**
 * Qui és de baixa ara mateix.
 *
 * Va amb el filtre d'equip, com les alertes. I la que fa massa dies que
 * dura surt marcada: o encara hi és, o s'ha quedat oberta perquè la
 * jugadora no ha tornat a entrar. Si no es veiés, desapareixeria en silenci
 * del compliment i de "qui falta".
 */
function blocBaixes(visibles) {
  const ids = {};
  visibles.forEach((j) => { ids[j.id] = true; });
  const llista = (panell.baixes || []).filter((b) => ids[b.id_jugadora]);
  if (!llista.length) return '';

  return '<div class="card"><div class="eyebrow">De baixa ara mateix</div>' +
    llista.map((b, i) =>
      '<div style="display:flex; justify-content:space-between; align-items:baseline; gap:10px;' +
        (i ? ' margin-top:12px; padding-top:12px; border-top:1px solid var(--line)' : ' margin-top:10px') + '">' +
        '<span style="font-weight:600">' + esc(b.jugadora) + '</span>' +
        '<span class="meta" style="text-align:right' + (b.llarga ? '; color:var(--avis)' : '') + '">' +
          esc(nomMotiu(b.motiu)) + (b.zona ? ' &middot; ' + esc(String(b.zona).toLowerCase()) : '') + '<br>' +
          'des del ' + esc(formatDia(b.des)) + ' &middot; ' +
          (b.llarga ? '<b>fa ' + b.dies + ' dies</b>' : 'fa ' + b.dies + ' dies') +
        '</span>' +
      '</div>').join('') +
    (llista.some((b) => b.llarga)
      ? '<p class="meta" style="margin:12px 0 0">Les marcades en groc fa massa dies que ' +
        'duren: o encara hi s&oacute;n, o s&rsquo;han quedat obertes perqu&egrave; la ' +
        'jugadora no ha tornat a entrar a l&rsquo;app.</p>'
      : '') +
    '</div>';
}


function complimentDe(visibles, diesEsperats) {
  let rebuts = 0;
  let esperats = 0;
  const sense = [];
  visibles.forEach((j) => {
    let meus = 0;
    let seus = 0;
    j.dies.forEach((d) => {
      if (diesEsperats.indexOf(d.data) === -1) return;
      // Els dies de baixa no es compten: una lesionada no ha fallat, i fins
      // ara sortia igual que qui passa de l'app.
      if (d.baixa) return;
      seus++;
      if (d.te_abans) meus++;
      if (d.te_despres) meus++;
    });
    rebuts += meus;
    esperats += seus * 2;
    if (!meus && seus) sense.push(j.nom);
  });
  return { rebuts: rebuts, esperats: esperats, sense: sense,
           percentatge: esperats ? Math.round((rebuts / esperats) * 100) : null };
}

/* La intensitat és relativa al dia més fort de la setmana que s'està mirant:
   el que es vol veure d'un cop d'ull és la forma de la setmana. El valor
   absolut surt tocant la cel·la. */
function colorCarrega(v, max) {
  if (v === null || v === undefined) return '';
  const p = max > 0 ? v / max : 0;
  return 'background:rgba(255,45,120,' + (0.14 + p * 0.66).toFixed(2) + ');';
}

/* El numero surt tocant la cel·la: a la graella nomes hi ha la forma.
   Compartit pels dos panells, perque tots dos ensenyin exactament el
   mateix. */
/* ─────────────────────────────────────────────────────────────────────
   14c. EL PANELL NOU

   Nomes el veuen els entrenadors que tenen 'si' a la columna "prova"
   d'Usuaris, i el director. La resta segueix amb el panell de sempre,
   que no s'ha tocat: aixi el canvi es prova amb tres persones abans que
   amb dotze, i donar-l'hi als altres es posar 'si' a una cel·la.

   Quan el tingui tothom, s'esborra pintaPanell() i aquest es queda sol.

   La idea de fons: el panell de sempre te onze blocs i quatre llistes que
   contesten la mateixa pregunta -- qui no esta be -- de manera que la
   mateixa jugadora pot sortir a tres. Aqui n'hi ha una de sola, i el que
   l'entrenador fa cada dia esta a dalt de tot i no al mig.
   ───────────────────────────────────────────────────────────────────── */

/* Qui esta provant les novetats.
   Mira PRIMER el que ha dit el full en aquesta crida del panell i nomes
   despres el que hi ha desat al telefon. El motiu: sessio.usuari nomes
   s'escriu en entrar, i es queda desat al mobil fins que algu tanca la
   sessio. Un entrenador que fa setmanes que no surt de l'app el tindria
   sense aquest camp, i posar-li 'si' al full no hauria servit de res. */
function esProva() {
  if (panell && panell.usuari && panell.usuari.prova !== undefined) {
    return !!panell.usuari.prova;
  }
  const u = sessio.usuari || {};
  return !!u.prova;
}

/** Les dates ISO que venen als detalls de les alertes, en format curt. */
function dataCurta(t) {
  return String(t).replace(/(\d{4})-(\d{2})-(\d{2})/g, '$3/$2');
}

/**
 * La llista unica: una targeta per jugadora amb tot el que li passa.
 *
 * Fusiona el que abans eren quatre blocs separats:
 *   - les alertes (dolor que limita, fatiga sostinguda, salt de carrega)
 *   - qui es de baixa ara mateix
 *   - les molesties que no limiten
 *   - qui no ha contestat cap formulari
 *
 * nivell: 'roja' demana una decisio avui, 'taronja' es mira quan obres
 * l'app, 'calma' no demana res pero es part de la mateixa pregunta.
 */
function quiNecessitaUllada(visibles, diesEsperats) {
  const perId = {};
  const ordre = [];

  function fitxa(id, nom) {
    if (!perId[id]) {
      perId[id] = { id: id, nom: nom, nivell: 'calma', senyals: [], marca: '', nota: '' };
      ordre.push(perId[id]);
    }
    return perId[id];
  }
  function puja(f, nivell) {
    const rang = { roja: 0, taronja: 1, calma: 2 };
    if (rang[nivell] < rang[f.nivell]) f.nivell = nivell;
  }

  const ids = {};
  visibles.forEach((j) => { ids[j.id] = true; });

  // 1. Les alertes
  (panell.alertes || []).forEach((a) => {
    if (!ids[a.id_jugadora]) return;
    const f = fitxa(a.id_jugadora, a.jugadora);
    const roja = a.nivell === 'vermella';
    puja(f, roja ? 'roja' : 'taronja');
    f.senyals.push({ fort: roja, text: a.titol + ' · ' + dataCurta(a.detall) });
  });

  // 2. Qui es de baixa. No es un avis, es un estat: no puja el nivell.
  (panell.baixes || []).forEach((b) => {
    if (!ids[b.id_jugadora]) return;
    const f = fitxa(b.id_jugadora, b.jugadora);
    f.marca = 'De baixa';
    f.senyals.push({
      fort: false,
      text: nomMotiu(b.motiu) + (b.zona ? ' · ' + String(b.zona).toLowerCase() : '')
    });
    f.nota = 'Des del ' + formatDia(b.des) + ' · fa ' + b.dies +
             (b.dies === 1 ? ' dia' : ' dies') + (b.llarga ? ' — fa massa que dura' : '');
  });

  // 3. Les molesties que NO limiten: no generen alerta, pero son les que
  //    d'aqui a dues setmanes ja son l'altra cosa.
  visibles.forEach((j) => {
    const seves = j.dies.filter((d) => d.molestia && !d.limita);
    if (!seves.length) return;
    const f = fitxa(j.id, j.nom);
    const ultima = seves[seves.length - 1];
    f.senyals.push({
      fort: false,
      text: (ultima.zona || 'zona sense indicar') +
            (ultima.dolor !== null && ultima.dolor !== '' && ultima.dolor !== undefined
              ? ' · ' + ultima.dolor + '/10' : '') +
            ' · pot entrenar' + (seves.length > 1 ? ' · ' + seves.length + ' dies' : '')
    });
  });

  /* 4. Qui no ha contestat NO fa targeta.
     Es informacio que l'entrenador necessita -- mentre no contesti, cap
     dels avisos de sobre pot saltar per ella -- pero no es el mateix que
     les altres: no demana una decisio, demana que algu la piqui, i no te
     sentit passar-la a la fisio. Surten totes juntes en una sola linia al
     final de la llista. */
  const senseResposta = [];
  visibles.forEach((j) => {
    let seus = 0, meus = 0;
    j.dies.forEach((d) => {
      if (diesEsperats.indexOf(d.data) === -1 || d.baixa) return;
      seus++;
      if (d.te_abans) meus++;
      if (d.te_despres) meus++;
    });
    // Si ja te targeta per una altra cosa, no es repeteix aqui: cada
    // jugadora ha de sortir en un sol lloc, que es tot el sentit d'aixo.
    if (!seus || meus || perId[j.id]) return;
    senseResposta.push(j.nom);
  });

  /* Si ja s'ha decidit que es fa amb ella, la targeta ho diu i deixa de
     cridar: passa al final del seu nivell. Es el que fa que la llista
     s'escuri sola en comptes de repetir-se igual cada dia. */
  const gest = panell.gestions || {};
  ordre.forEach((f) => {
    const g = gest[f.id];
    if (!g) return;
    f.marca = 'Gestionada';
    f.gestionada = true;
    f.nota = g.fet + ' per ' + g.qui + ' \u00b7 ' +
      (g.dies === 0 ? 'avui' : 'fa ' + g.dies + (g.dies === 1 ? ' dia' : ' dies')) +
      (g.nota ? ' \u00b7 ' + g.nota : '');
  });

  const rang = { roja: 0, taronja: 1, calma: 2 };
  ordre.sort((a, b) =>
    (rang[a.nivell] * 2 + (a.gestionada ? 1 : 0)) - (rang[b.nivell] * 2 + (b.gestionada ? 1 : 0)));
  return { fitxes: ordre, sense: senseResposta };
}

/** Que toca fer ara. Un sol boto, el que toqui, i pot callar. */
function blocAvuiPanell() {
  /* El director no entra sessions: les entra qui es a la pista. I no te
     equip propi, de manera que l'app n'hauria d'agafar un qualsevol i
     ensenyar-li l'estat d'un equip que no es seu. Per a ell, aquest bloc
     no hi es. */
  if (esDirector()) return '';

  const avui = avuiISO();

  /* Si s'esta mirant una altra setmana, el bloc d'avui no hi pinta res.
     Pero deixar el forat buit treia de la pantalla l'unica entrada
     VISIBLE al planificador: l'altra es dins del plegable "Mes", que a
     sobre es tanca sol cada cop que es canvia de setmana. Qui tirava una
     setmana enrere es quedava sense cap manera obvia de consultar que hi
     havia entrenat, i a mes sense saber del cert on era. */
  if ((panell.dies || []).indexOf(avui) === -1) {
    const quina = panell.setmana || '';
    const passada = !!quina && quina < dillunsDe(avui);
    return '<div class="avui calma">' +
      '<div class="qd">Setmana del ' + esc(formatDia(quina)) + '</div>' +
      '<div class="que">' +
        (passada ? 'Aix&ograve; ja ha passat' : 'Aix&ograve; encara no ha arribat') + '</div>' +
      '<div class="det">' + (passada
        ? 'Pots consultar qu&egrave; es va entrenar, i confirmar-ne qualsevol ' +
          'sessi&oacute; que t&rsquo;hagi quedat pendent.'
        : 'La pots deixar muntada des d&rsquo;ara.') + '</div>' +
      '<button type="button" class="btn secundari" id="avui-planificar">' +
        (passada ? 'Veure els entrenaments &rarr;' : 'Planificar la setmana &rarr;') +
      '</button>' +
      '<button type="button" class="despres" id="avui-ara">' +
        '&larr; Tornar a aquesta setmana</button>' +
    '</div>';
  }

  const ent = (panell.entrenaments || {})[avui] || null;
  const dia = diaCurt(avui);
  const capDeSetmana = dia === 'ds' || dia === 'dg';
  const capcalera = '<div class="qd">' + esc(diaCurt(avui)) + ' ' + esc(formatDia(avui)) + '</div>';

  if (ent && ent.estat === 'fet') {
    /* Si ja han contestat, aqui mateix: es l'esquer que fa entrar al dia
       a veure la comparacio sencera. L'equip es el de la sessio, no el
       filtre del panell. */
    const cmp = comparaDia(avui, ent.equip || '');
    return '<div class="avui fet">' + capcalera +
      '<div class="que">Sessi&oacute; confirmada</div>' +
      '<div class="det">' + ent.minuts + ' min &middot; c&agrave;rrega ' + ent.carrega +
        (cmp && cmp.n
          ? ' &middot; han dit <b>' + coma(cmp.mitjana.toFixed(1)) + '</b> de duresa (' +
            cmp.n + ' de ' + cmp.esperades + ')'
          : '') + '</div>' +
      '<button type="button" class="despres" id="avui-planificar">' +
        'Planificar la setmana &rarr;</button>' +
    '</div>';
  }

  if (ent && ent.estat === 'previst') {
    return '<div class="avui">' + capcalera +
      '<div class="que">Confirma la sessi&oacute; d&rsquo;avui</div>' +
      '<div class="det">Tens ' + ent.minuts + ' min plantejats. En acabar, canvia ' +
        'el que calgui i envia.</div>' +
      '<button type="button" class="btn" id="avui-boto">Confirmar la sessi&oacute;</button>' +
      '<button type="button" class="despres" id="avui-planificar">' +
        'Planificar la setmana &rarr;</button>' +
    '</div>';
  }

  if (capDeSetmana) {
    return '<div class="avui calma">' + capcalera +
      '<div class="que">Heu jugat avui?</div>' +
      '<div class="det">Si hi ha hagut partit, entra els minuts de cada jugadora. ' +
        'Si no, no has de fer res.</div>' +
      '<button type="button" class="btn secundari" id="avui-partit">Entrar el partit</button>' +
      '<button type="button" class="despres" id="avui-planificar">' +
        'Planificar la setmana &rarr;</button>' +
    '</div>';
  }

  return '<div class="avui calma">' + capcalera +
    '<div class="que">Avui no tens res plantejat</div>' +
    '<div class="det">Si heu entrenat, munta la sessi&oacute; ara. Si era dia de descans, ' +
      'no has de fer res.</div>' +
    '<button type="button" class="btn secundari" id="avui-boto">' +
      'Entrar l&rsquo;entrenament d&rsquo;avui</button>' +
    '<button type="button" class="despres" id="avui-planificar">' +
      'Planificar la setmana &rarr;</button>' +
  '</div>';
}

/* ── El fons clar o fosc ──────────────────────────────────────────────
   Tres coses, i en aquest ordre: el fosc de sempre; si l'entrenador ha
   tocat l'interruptor, el que hagi triat; i prou. A proposit NO segueix
   el telefon: si ho fes, totes les jugadores amb el mobil en mode clar
   es trobarien l'app canviada sense que ningu els hagues dit res.

   L'interruptor nomes el veuen els qui estan provant les novetats. */
const CLAU_TEMA = 'mcbf-tema';

function temaTriat() {
  try { return localStorage.getItem(CLAU_TEMA) || 'fosc'; } catch (e) { return 'fosc'; }
}

function posaTema(t) {
  if (t === 'clar') document.documentElement.setAttribute('data-tema', 'clar');
  else document.documentElement.removeAttribute('data-tema');
  try { localStorage.setItem(CLAU_TEMA, t); } catch (e) { /* mode privat */ }
  // La barra d'estat del mobil no llegeix les variables: se li ha de dir.
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content',
      getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#11141a');
  }
  pintaBotoTema();
}

function pintaBotoTema() {
  const boto = $('#tema');
  if (!boto) return;
  // Nomes per als provadors: la resta no l'ha de veure.
  /* El veuen les jugadores i els entrenadors que proven les novetats. Als
     altres entrenadors encara no, perquè fins al gener no els ha de canviar
     res; és una línia, el dia que es vulgui. */
  boto.classList.toggle('amagat', esStaff() && !esProva());
  const clar = temaTriat() === 'clar';
  boto.textContent = clar ? '◑' : '◐';
  boto.setAttribute('aria-label', clar ? 'Passar al fons fosc' : 'Passar al fons clar');
}

function pintaPanellNou() {
  // El panell el pinta de nou quan arriben les dades del full, i amb elles
  // pot haver canviat si aquest usuari es de la prova.
  pintaBotoTema();
  if (informesEquip === null) informesEquip = informesDeCopia(CLAUS.informesEquip);
  const equips = equipsDelPanell();
  if (equipPanell && equips.indexOf(equipPanell) === -1) equipPanell = '';
  const visibles = jugadoresVisibles();
  const diesEsperats = diesComptats(visibles);

  const u = panell.usuari || {};
  const seus = (u.equips || []).join(', ');
  const copia = llegeix(CLAUS.panell, null);

  const max = Math.max.apply(null, visibles.map((j) =>
    Math.max.apply(null, j.dies.map((d) => d.carrega || 0).concat([0]))).concat([1]));

  /* ---- la llista unica ---- */
  const ullada = quiNecessitaUllada(visibles, diesEsperats);
  const llista = ullada.fitxes;
  const MAX_VISIBLES = 6;
  const targetes = llista.length
    ? llista.map((f, i) =>
        '<button type="button" class="fitxa-al' +
            (f.nivell === 'roja' ? ' roja' : (f.nivell === 'calma' ? ' calma' : '')) +
            (i >= MAX_VISIBLES && !ulladaSenceraPanell ? ' extra amagat' : '') +
            '" data-alerta="' + esc(f.id) + '">' +
          '<span class="dalt"><span class="qui">' + esc(f.nom) + '</span>' +
            (f.marca ? '<span class="estat">' + esc(f.marca) + '</span>' : '') +
          '</span>' +
          '<span style="display:block">' +
            f.senyals.map((s) => '<span class="senyal' + (s.fort ? ' r' : '') + '">' +
              esc(s.text) + '</span>').join('') +
          '</span>' +
          (f.nota ? '<span class="qui-ho-te">' + esc(f.nota) + '</span>' : '') +
        '</button>').join('') +
      (llista.length > MAX_VISIBLES && !ulladaSenceraPanell
        ? '<button type="button" class="chip" id="mes-ullada" style="margin-top:4px">' +
          'Veure les ' + (llista.length - MAX_VISIBLES) + ' restants</button>'
        : '')
    : '<p class="meta" style="margin:0">Cap jugadora demana un cop d&rsquo;ull' +
      (equipPanell ? ' al ' + esc(equipPanell) : '') + ' aquesta setmana.</p>';

  /* Les que no han contestat, totes en una. No es un boto: no hi ha res a
     decidir, nomes cal saber de qui no en sabem res. */
  const blocSense = ullada.sense.length
    ? '<div class="sense-resp">' +
        '<b>' + ullada.sense.length +
          (ullada.sense.length === 1 ? ' sense resposta' : ' sense resposta') + '</b>' +
        '<span>' + esc(ullada.sense.join(' · ')) + '</span>' +
        '<span class="per">Mentre no contestin, cap av&iacute;s pot saltar per elles.</span>' +
      '</div>'
    : '';

  /* ---- la graella ---- */
  const capsDies = panell.dies.map((d) =>
    '<th' + (diesEsperats.indexOf(d) !== -1 ? ' class="dia-entreno"' : '') + '>' +
    esc(diaCurt(d)) + '<br>' + esc(d.slice(8, 10)) + '</th>').join('');

  const files = visibles.map((j) => {
    const v = variacio(j.ratio);
    const alt = j.ratio !== null && j.ratio > panell.llindar;
    const txt = v === null ? '—' : (v > 0 ? '+' + v : (v < 0 ? '−' + Math.abs(v) : '0')) + '%';
    const titol = v === null ? (j.motiu_ratio || 'sense referència')
      : 'setmana ' + j.carrega_setmana + ' · mitjana de les 3 anteriors ' + j.mitjana_previa;
    const elsSeus = equipsDe(j);
    const etiqueta = elsSeus.length > 1
      ? '<span class="equips-jug">' + esc(elsSeus.join(' · ')) + '</span>' : '';

    return '<tr><td class="nom"><button type="button" class="chip" data-fitxa="' + esc(j.id) +
        '" style="min-height:34px">' +
        (j.dorsal ? '<b>' + esc(j.dorsal) + '</b> ' : '') + esc(j.nom) + etiqueta + '</button></td>' +
      j.dies.map((d) => {
        const te = d.carrega !== null && d.carrega !== undefined;
        return '<td class="cel' + (te ? ' plena' : ' buida') + (d.baixa ? ' de-baixa' : '') + '"' +
          ' style="' + (te ? colorCarregaNou(d.carrega, max) : '') + '"' +
          ' data-jug="' + esc(j.id) + '" data-dia="' + esc(d.data) + '">' +
          (d.baixa ? '·' : '') +
          (d.molestia ? '<span class="punt-mol"></span>' : '') +
          (d.comentaris && d.comentaris.length
            ? '<span class="punt-com" title="Hi ha un comentari"></span>' : '') +
        '</td>';
      }).join('') +
      '<td class="variacio ' + (v === null ? 'neutre' : (alt ? 'alt' : (v <= -25 ? 'baix' : 'normal'))) + '"' +
        ' title="' + esc(titol) + '">' + txt + '</td></tr>';
  }).join('');

  /* ---- el que es pot fer des del panell ----
     Abans tot aixo vivia dins d'un plegable que es deia "Mes". El dia
     de partit no tenia cap altra porta: planificar, com a minim, el
     porta el requadre de dalt, pero els minuts d'un partit nomes
     s'entraven obrint un calaix que enlloc no deia que hi hagues cap
     partit a dins. Un calaix amb dues coses no paga el toc que costa. */
  const mesEntrades = [];
  if (esDirector()) {
    mesEntrades.push({ id: 'mes-resum', ic: '&#128202;',
                       text: 'Resum de sessions' });
    if (CONFIG.API_INFORMES) {
      mesEntrades.push({ id: 'mes-informes', ic: '&#128196;',
                         text: 'Generar informes' });
    }
  } else {
    // Planificar i el dia de partit son de qui es a la pista.
    mesEntrades.push({ id: 'mes-planificar', ic: '&#128197;',
                       text: 'Planificar la setmana' });
    mesEntrades.push({ id: 'mes-partit', ic: '&#127936;',
                       text: 'Dia de partit' });
  }
  if (informesEquip && informesEquip.length) {
    mesEntrades.push({ id: 'mes-inf-equip', ic: '&#128196;',
                       text: 'Informes de l&rsquo;equip' });
  }

  /* ---- la pantalla ---- */
  $('#contingut').innerHTML =
    '<div class="panell-nou">' +

    '<p class="meta" style="margin:0 0 4px">' + esc(u.nom || '') +
      (u.rol === 'director' ? ' · tots els equips' : (seus ? ' · ' + esc(seus) : '')) +
      '</p>' +

    /* Les fletxes de setmana, a dalt i a la vista. Abans eren dins del
       plegable "Mes", i qui no l'havia obert mai no tenia cap motiu per
       pensar que es podia mirar enrere. El panell de sempre ja les te
       aqui: era el nou qui les havia amagades. */
    '<div class="mes-setm" style="margin:0 0 8px">' +
      '<button type="button" class="chip" id="setm-ant" aria-label="Setmana anterior">&larr;</button>' +
      '<span class="meta">Setmana del ' + esc(formatDia(panell.setmana)) + '</span>' +
      '<button type="button" class="chip" id="setm-seg" aria-label="Setmana seg&uuml;ent">&rarr;</button>' +
    '</div>' +

    (panellDeCache
      ? '<p class="meta" style="margin:0 0 10px; color:var(--avis)">Dades ' +
        (copia && copia.ts ? faQuant(copia.ts) : 'd&#39;abans') + ' · actualitzant…</p>'
      : '<div style="height:8px"></div>') +

    (equips.length > 1
      ? '<div class="filtres-equip">' +
          '<button type="button" class="chip" data-equip="" aria-pressed="' + (!equipPanell) + '">Tots</button>' +
          equips.map((e) => '<button type="button" class="chip" data-equip="' + esc(e) + '"' +
            ' aria-pressed="' + (equipPanell === e) + '">' + esc(e) + '</button>').join('') +
        '</div>'
      : '') +

    blocAvuiPanell() +

    '<div class="card"><div class="eyebrow">Qui necessita un cop d&rsquo;ull</div>' +
      '<div style="margin-top:10px">' + targetes + '</div>' +
      (llista.length
        ? '<p class="meta" style="margin:4px 0 0">Toca una targeta per dir qui se n&rsquo;ocupa.</p>'
        : '') +
      blocSense +
    '</div>' +

    '<div class="card"><div class="eyebrow">La setmana</div>' +
      '<div class="graella-embolcall" style="margin-top:10px">' +
        '<table class="graella"><thead><tr><th></th>' + capsDies +
          '<th title="Respecte la mitjana de les 3 setmanes anteriors">vs<br>normal</th></tr></thead>' +
        '<tbody>' + (files || '<tr><td class="nom">Cap jugadora</td></tr>') + '</tbody></table>' +
      '</div>' +
      '<details class="plegable" style="margin:12px 0 0">' +
        '<summary><span class="eyebrow">Qu&egrave; vol dir aix&ograve;</span>' +
          '<span class="quantes">cinc codis</span></summary>' +
        '<div class="llegenda">' +
          '<div><span class="mostra" style="background:rgba(var(--carrega-rgb),.62)"></span>' +
            'La c&agrave;rrega del dia. Com m&eacute;s enc&egrave;s, m&eacute;s dura va ser, ' +
            'comparada amb la resta de la graella.</div>' +
          '<div><span class="mostra" style="background:rgba(var(--carrega-rgb),.30)">' +
            '<span class="punt-mol"></span></span>' +
            'Aquell dia li feia mal alguna cosa.</div>' +
          '<div><span class="mostra" style="background:rgba(var(--carrega-rgb),.30)">' +
            '<span class="punt-com"></span></span>' +
            'Aquell dia va escriure un comentari. Toca la cel&middot;la i el ' +
            'llegir&agrave;s.</div>' +
          '<div><span class="mostra" style="background:var(--gris-fons)">·</span>' +
            'Era de baixa. Una cel&middot;la del tot buida vol dir que no va contestar.</div>' +
          '<div><span class="mostra" style="font-size:11px; display:grid; place-items:center">' +
            '+12%</span>' +
            'La setmana de cada jugadora contra la mitjana de les seves tres anteriors, ' +
            'no contra la resta de l&rsquo;equip.</div>' +
        '</div>' +
      '</details>' +
      /* Aquesta linia explica la graella de sobre, no els botons: era
         dins del calaix nomes perque hi cabia. */
      '<p class="meta" style="margin:8px 2px 0">Dies comptats aquesta setmana: ' +
        (diesEsperats.length
          ? diesEsperats.map((d) => esc(diaCurt(d)) + ' ' + esc(d.slice(8, 10))).join(', ')
          : 'cap encara') + '.</p>' +
    '</div>' +

    /* Amb dues entrades van de costat: una sobre l'altra ocupaven mitja
       pantalla per dir dues coses. Amb una o amb tres, apilades. */
    '<div class="mes-llista' + (mesEntrades.length === 2 ? ' dos' : '') +
      '" style="margin-bottom:14px">' +
      mesEntrades.map((x) =>
        '<button type="button" class="enll" id="' + x.id + '">' +
          '<span class="ic">' + x.ic + '</span> ' + x.text + '</button>').join('') +
      /* L'ultim i sense icona: que es vegi, pero que no cridi. */
      '<button type="button" class="enll surt" id="surt-staff">Sortir del panell</button>' +
    '</div>' +

    '</div>';

  /* ---- els botons ---- */
  const toast = () => avisa('Aix&ograve; encara no hi &eacute;s');

  /* Un cop obert, queda obert. Es repinta mes sovint del que sembla —en
     canviar de setmana, quan arriben els informes i cada cop que es torna
     a l'app—, i cada repintada el tornava a plegar. */
  if ($('#mes-ullada')) {
    $('#mes-ullada').addEventListener('click', () => {
      ulladaSenceraPanell = true;
      $$('#contingut .fitxa-al.extra').forEach((x) => x.classList.remove('amagat'));
      $('#mes-ullada').classList.add('amagat');
    });
  }
  if ($('#avui-boto')) $('#avui-boto').addEventListener('click', () => ves('#/planificar'));
  if ($('#avui-planificar')) $('#avui-planificar').addEventListener('click', () => ves('#/planificar'));
  if ($('#avui-partit')) $('#avui-partit').addEventListener('click', () => ves('#/partit-staff'));
  if ($('#mes-planificar')) $('#mes-planificar').addEventListener('click', () => ves('#/planificar'));
  if ($('#mes-partit')) $('#mes-partit').addEventListener('click', () => ves('#/partit-staff'));
  if ($('#mes-resum')) $('#mes-resum').addEventListener('click', () => { resum = null; ves('#/resum-partits'); });
  if ($('#mes-informes')) $('#mes-informes').addEventListener('click', () => ves('#/informes'));
  if ($('#mes-inf-equip')) $('#mes-inf-equip').addEventListener('click', () => ves('#/informes-equip'));
  if ($('#surt-staff')) $('#surt-staff').addEventListener('click', surtDeTot);

  demanaInformes('informesEquip', CLAUS.informesEquip, (l) => { informesEquip = l; });

  $$('#contingut [data-equip]').forEach((b) => b.addEventListener('click', () => {
    amagaDetall();
    equipPanell = b.getAttribute('data-equip');
    pintaPanell();
  }));

  $$('#contingut [data-fitxa]').forEach((b) =>
    b.addEventListener('click', () => ves('#/fitxa/' + b.getAttribute('data-fitxa'))));
  $$('#contingut [data-alerta]').forEach((b) =>
    b.addEventListener('click', () => ves('#/alerta/' + b.getAttribute('data-alerta'))));

  // El detall de la cel·la: el mateix que al panell de sempre.
  $$('#contingut td.cel[data-jug]').forEach((td) => td.addEventListener('click', () =>
    obreDetallCella(td, visibles)));

  const vesSetmana = (n) => {
    amagaDetall();
    panell = null;
    setmanaPanell = sumaDies(setmanaPanell, n);
    pintaPanell();
  };
  $('#setm-ant').addEventListener('click', () => vesSetmana(-7));
  $('#setm-seg').addEventListener('click', () => vesSetmana(7));

  if ($('#avui-ara')) {
    $('#avui-ara').addEventListener('click', () => {
      amagaDetall();
      panell = null;
      setmanaPanell = dillunsDe(avuiISO());
      pintaPanell();
    });
  }
}

/* La carrega amb escala propia, separada del magenta del club, que ja vol
   dir "triat" i "boto principal". Nomes la fa servir el panell nou: el de
   sempre es queda amb el magenta fins que tothom tingui aquest. */
function colorCarregaNou(v, max) {
  if (v === null || v === undefined) return '';
  const p = max > 0 ? v / max : 0;
  return 'background:rgba(var(--carrega-rgb),' + (0.16 + p * 0.64).toFixed(2) + ');';
}


/* ─────────────────────────────────────────────────────────────────────
   14d. PLANIFICAR LA SETMANA I MUNTAR UN DIA

   Nomes per als qui proven les novetats. La carrega que es veu aqui es
   una PREVISUALITZACIO: qui la calcula de debo es el full, amb els pesos
   de la pestanya Exercicis. L'app en porta aquesta copia per poder
   ensenyar els numeros mentre es munta la sessio encara que al vestidor
   no hi hagi cobertura.

   Si algun dia el DT canvia un pes al full i encara no hem publicat una
   versio nova de l'app, la previsualitzacio anira una mica desfasada
   pero el que quedi guardat sera correcte, perque la multiplicacio de
   debo la fa el full.
   ───────────────────────────────────────────────────────────────────── */

const BLOCS_EX = [
  { id: 'esc', nom: 'Escalfament', items: [
    { id: 'esc1', nom: 'Fora pista', pes: 1 },
    { id: 'esc2', nom: 'Joc a pista', pes: 3 },
    { id: 'esc3', nom: 'Tec-tac bàsic', pes: 4 }] },
  /* El físic compta: elles ja el porten als seus minuts (una sessió de
     'Físic + pista' són 120 minuts i una de 'Pista' 75) i fins ara
     l'entrenador no el podia planificar enlloc, així que comparàvem
     75 minuts seus contra 120 d'elles. Bonus 0: no hi ha físic
     competitiu. */
  { id: 'fis', nom: 'Físic', items: [
    { id: 'fis1', nom: 'Suau o preventiu', pes: 3, min: 45 },
    { id: 'fis2', nom: 'Força o estàndard', pes: 6, min: 45 },
    { id: 'fis3', nom: 'Fort', pes: 9, min: 45 }] },
  /* Pes 0 a posta: una explicació no cansa ningú. Els minuts sí que
     compten, i per això baixen la duresa prevista de la sessió, que és
     el que de debò ha passat: una hora amb deu minuts de pissarra al mig
     és, de mitjana, menys exigent que una hora sencera jugant. */
  { id: 'teo', nom: 'Teoria', items: [
    { id: 'teo1', nom: 'Explicació o pissarra', pes: 0 }] },
  { id: 'tir', nom: 'Tir', items: [
    { id: 'tir1', nom: 'Volum estàtic', pes: 2 },
    { id: 'tir2', nom: 'Volum en moviment', pes: 3 },
    { id: 'tir3', nom: 'Tir competitiu', pes: 5 }] },
  { id: 'tio', nom: 'Tècnica individual · atac', items: [
    { id: 'tio1', nom: '1 esforç', pes: 5, bonus: 2 },
    { id: 'tio2', nom: '2-3 esforços', pes: 6, bonus: 2 },
    { id: 'tio3', nom: 'Continuat', pes: 9, bonus: 2 }] },
  { id: 'tid', nom: 'Tècnica individual · defensa', items: [
    { id: 'tid1', nom: '1 esforç', pes: 6, bonus: 2 },
    { id: 'tid2', nom: '2-3 esforços', pes: 8, bonus: 2 },
    { id: 'tid3', nom: 'Continuat', pes: 10, bonus: 2 }] },
  { id: '1x1', nom: '1x1', items: [
    { id: 'u1', nom: 'Mitja pista', pes: 7, bonus: 2 },
    { id: 'u2', nom: 'Pista completa', pes: 9, bonus: 2 },
    { id: 'u3', nom: 'Més de 2 esforços', pes: 14, bonus: 2 }] },
  { id: '2x2', nom: '2x2', items: [
    { id: 'd1', nom: 'Mitja pista', pes: 10, bonus: 2 },
    { id: 'd2', nom: 'Pistes reduïdes', pes: 11, bonus: 2 },
    { id: 'd3', nom: '2x0 + oposició', pes: 12, bonus: 2 },
    { id: 'd4', nom: 'Continuat', pes: 14, bonus: 2 }] },
  { id: '3x3', nom: '3x3', items: [
    { id: 't1', nom: 'Mitja pista', pes: 11, bonus: 2 },
    { id: 't2', nom: 'Pistes reduïdes', pes: 12, bonus: 2 },
    { id: 't3', nom: '3x0 + oposició', pes: 13, bonus: 2 },
    { id: 't4', nom: 'Continuat', pes: 15, bonus: 2 }] },
  { id: '4x4', nom: '4x4', items: [
    { id: 'q1', nom: 'Mitja pista', pes: 12, bonus: 3 },
    { id: 'q2', nom: 'Pistes reduïdes', pes: 14, bonus: 3 },
    { id: 'q3', nom: '4x0 + oposició', pes: 15, bonus: 3 },
    { id: 'q4', nom: 'Continuat', pes: 17, bonus: 3 }] },
  { id: '5x5', nom: '5x5', items: [
    { id: 'c1', nom: 'Mitja pista', pes: 12, bonus: 4 },
    { id: 'c2', nom: 'Pistes reduïdes', pes: 15, bonus: 4 },
    { id: 'c3', nom: '5x0 + oposició', pes: 16, bonus: 4 },
    { id: 'c4', nom: 'Continuat', pes: 20, bonus: 4 }] },
  { id: 'sup1', nom: 'Superioritats +1', items: [
    { id: 's11', nom: 'Mitja pista', pes: 10, bonus: 3 },
    { id: 's12', nom: 'Pistes reduïdes', pes: 12, bonus: 3 },
    { id: 's13', nom: 'Continuat', pes: 15, bonus: 3 }] },
  { id: 'sup2', nom: 'Superioritats +2', items: [
    { id: 's21', nom: 'Mitja pista', pes: 9, bonus: 3 },
    { id: 's22', nom: 'Pistes reduïdes', pes: 11, bonus: 3 },
    { id: 's23', nom: 'Continuat', pes: 14, bonus: 3 }] }
];

/* El nom tot sol no identifica res: "Mitja pista" surt a set blocs i
   "Continuat" a sis. Sempre va amb el bloc al davant. */
const EXERCICIS_EX = {};
BLOCS_EX.forEach((b) => b.items.forEach((it) => {
  EXERCICIS_EX[it.id] = { id: it.id, nom: it.nom, pes: it.pes, bonus: it.bonus || 0,
                          min: it.min || 0, bloc: b.id, blocNom: b.nom };
}));

let setmanaPlan = null;      // el que ha tornat getEntrenaments
let equipPla = '';           // de quin equip es la sessio que es munta
let diaPlan = 0;             // quin dia s'esta mirant (0 = dilluns)
let blocObertPlan = '';      // quin bloc d'exercicis es queda obert
/* Quin exercici de la sessio esta obert (-1 = cap). La llista es plega:
   oberts tots alhora, set exercicis feien 882 px i la pantalla d'un
   mobil en te 760 d'utils, o sigui que no es podia veure una sessio
   sencera ni arribar als totals sense baixar tres pantalles. */
let exObertPla = -1;
let desantPla = false;

/* Els fulls i la gent d'aqui escriuen els decimals amb coma. */
function coma(n) { return String(n).replace('.', ','); }
function mil(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }

function exerciciEx(id) { return EXERCICIS_EX[id] || null; }

function pesAplicatEx(t) {
  const e = exerciciEx(t.exercici);
  if (!e) return 0;
  return e.pes + (t.competitiu && e.bonus ? e.bonus : 0);
}

/* Els minuts de la sessio mes curta que hi ha a Config. Per sota, la
   duresa prevista no te amb que comparar-se. */
function minimsPla() {
  return (setmanaPlan && setmanaPlan.minuts_minims) || 75;
}

function totalsEx(tasques) {
  let min = 0, car = 0;
  (tasques || []).forEach((t) => { min += (t.minuts || 0); car += pesAplicatEx(t) * (t.minuts || 0); });
  const p10 = (setmanaPlan && setmanaPlan.pes_de_10) || 14;
  return { min: min, car: car, duresa: min ? Math.min(10, (car / min) / p10 * 10) : 0 };
}

/* ── El que han dit elles d'una sessio ────────────────────────────────

   La duresa prevista i la que contesten elles son la MATEIXA escala de 0
   a 10 a posta (vegeu totalsEx), i per aixo es poden posar una al costat
   de l'altra. El que NO es igual de solid son les dues bandes:

     - El que diuen elles surt de les seves respostes i no depen de res
       que haguem decidit nosaltres.
     - El previst passa per pes_de_10, que es un numero escrit a ma al
       Config i que encara s'ha d'anar ajustant.

   Per aixo la pantalla ensenya les dues coses, pero per parlar de
   jugadores concretes nomes es refia de la primera: la diferencia entre
   una jugadora i les seves companyes del MATEIX entrenament no depen de
   pes_de_10 per res. */

/** La duresa d'aquesta sessio, no la del dia sencer.
    Qui dobla pot haver entrenat dos cops el mateix dia, un amb cada
    equip, i al panell la cel.la les porta sumades: per comparar-la amb
    UNA sessio cal nomes la seva. Si nomes ha contestat per l'altre
    equip, aqui no hi compta -- aquella duresa no es d'aquest
    entrenament. */
function duresaDeLaSessio(c, equip) {
  const ses = (c.sessions || []).filter((s) =>
    s.duresa !== null && s.duresa !== '' && s.duresa !== undefined);
  if (ses.length) {
    /* Primer la que porta aquest equip escrit; si no n'hi ha cap, la que
       el porta en blanc, que son les d'un sol equip d'abans que es
       demanes de quin equip era la sessio. */
    const meva = ses.filter((s) => s.equip === equip)[0] ||
                 ses.filter((s) => !s.equip)[0];
    return meva ? Number(meva.duresa) : null;
  }
  if (!c.te_despres || c.duresa === null || c.duresa === '' ||
      c.duresa === undefined) return null;
  return Number(c.duresa);
}

/** Qui ha contestat aquella sessio, quina duresa ha dit cadascuna i
    quant s'ha separat de les seves companyes. */
function comparaDia(data, equip) {
  if (!panell) return null;
  const i = (panell.dies || []).indexOf(data);
  if (i === -1) return null;

  const seves = (panell.jugadores || []).filter((j) =>
    !equip || (j.equips || []).indexOf(equip) !== -1);
  if (!seves.length) return null;

  let esperades = 0, baixes = 0;
  const dites = [];
  seves.forEach((j) => {
    const c = (j.dies || [])[i];
    if (!c) return;
    // De baixa no es "no ha contestat": no se li demanava res.
    if (c.baixa) { baixes++; return; }
    esperades++;
    const dur = duresaDeLaSessio(c, equip);
    if (dur === null) return;
    dites.push({ nom: j.nom, dorsal: j.dorsal, duresa: dur, fatiga: c.fatiga });
  });

  if (!dites.length) {
    return { esperades: esperades, baixes: baixes, n: 0, mitjana: null, llista: [] };
  }
  const mitjana = dites.reduce((s, x) => s + x.duresa, 0) / dites.length;
  const llista = dites.map((x) => { x.dif = x.duresa - mitjana; return x; })
    .sort((a, b) => b.dif - a.dif);
  return { esperades: esperades, baixes: baixes, n: dites.length,
           mitjana: mitjana, llista: llista };
}

/* El cos de la targeta "Com ha anat de debo". Va a part de la targeta
   perque un toc al +/- el pugui tornar a omplir sol: el previst canvia
   amb els minuts, i el que han dit elles no. */
function cosCompara(data, t, equip) {
  const c = comparaDia(data, equip);
  if (!c) return '';

  if (!c.n) {
    return '<p class="meta" style="margin:10px 0 0">Encara no ha contestat ning&uacute;' +
      (c.esperades ? ' de les ' + c.esperades : '') + '. Elles ho fan en acabar, des del ' +
      'seu m&ograve;bil: quan n&rsquo;hi hagi alguna, aqu&iacute; hi sortir&agrave; el que ' +
      'han dit.' +
      (c.baixes
        ? ' (' + c.baixes + (c.baixes === 1 ? ' era de baixa' : ' eren de baixa') + ')'
        : '') + '</p>';
  }

  const real = c.mitjana;
  /* El previst nomes val si la sessio te una durada de debo: mateix
     criteri que la targeta de dalt, i pel mateix motiu. */
  const prev = t.min >= minimsPla() ? t.duresa : null;
  const dif = prev === null ? null : real - prev;

  const barres =
    (prev === null ? ''
      : '<div class="barra-fila"><span class="et">Previst</span>' +
          '<span class="pista"><span class="ple" style="width:' +
            Math.round(prev / 10 * 100) + '%; background:var(--text-dim)"></span></span>' +
          '<span class="n">' + coma(prev.toFixed(1)) + '</span></div>') +
    '<div class="barra-fila"><span class="et">Han dit</span>' +
      '<span class="pista"><span class="ple" style="width:' +
        Math.round(real / 10 * 100) + '%; background:rgb(var(--carrega-rgb))"></span></span>' +
      '<span class="n">' + coma(real.toFixed(1)) + '</span></div>';

  /* Un punt de marge abans de dir que s'ha desviat. Elles trien entre
     cinc cares (2, 4, 6, 8 i 10): un pas sencer de la seva escala son 2
     punts, i amb el previst encara per calibrar, cridar "desviat" per
     mig punt seria cridar per soroll. */
  const veredicte = dif === null
    ? 'Posa-hi la sessi&oacute; sencera i aqu&iacute; hi sortir&agrave; tamb&eacute; el ' +
      'previst, per poder-ho comparar.'
    : (Math.abs(dif) < 1
      ? 'Ha anat <b>com la tenies pensada</b>.'
      : (dif > 0
        ? 'Els ha costat <b>m&eacute;s del que estava previst</b>.'
        : 'Els ha costat <b>menys del que estava previst</b>.'));

  /* Qui s'ha separat de les seves companyes, i no del previst: aixo es
     informacio de debo encara que pes_de_10 estigui per revisar. El
     llindar es 1,5 pel mateix motiu d'abans -- per sota no hi ha ni un
     pas de la seva escala. */
  const fora = c.llista.filter((x) => Math.abs(x.dif) >= 1.5).slice(0, 6);
  const jugs = fora.map((x) => {
    const col = x.dif >= 2 ? 'var(--vermell)'
      : (x.dif > 0 ? 'var(--avis)' : 'var(--text-dim)');
    return '<div class="jug-fila">' +
      '<span class="nom">' + (x.dorsal ? '<b>' + esc(String(x.dorsal)) + '</b> ' : '') +
        esc(x.nom) + '</span>' +
      '<span class="dif" style="color:' + col + '">' +
        (x.dif > 0 ? '+' : '&minus;') + coma(Math.abs(x.dif).toFixed(1)) + '</span>' +
      '<span class="per">Ha posat ' + coma(String(x.duresa)) +
        ' &middot; l&rsquo;equip, ' + coma(real.toFixed(1)) +
        (Number(x.fatiga) >= 4
          ? ' &middot; hi arribava ' +
            (Number(x.fatiga) >= 5 ? 'molt cansada' : 'bastant cansada')
          : '') + '</span>' +
    '</div>';
  }).join('');

  return '<div style="margin-top:12px">' + barres + '</div>' +
    '<p class="meta" style="margin:4px 0 0">' + veredicte + '</p>' +
    '<p class="meta" style="margin:6px 0 0">Han contestat <b>' + c.n + ' de ' +
      c.esperades + '</b>' +
      (c.baixes ? ' (' + c.baixes + ' de baixa, que no hi compten)' : '') + '.</p>' +

    (prev === null ? ''
      : '<div class="avis-setm" style="margin-top:11px">El <b>previst</b> encara ' +
        'est&agrave; <b>a revisar</b>: per passar la teva c&agrave;rrega a aquesta escala ' +
        'de 0 a 10 fem servir un n&uacute;mero del Config que s&rsquo;ha d&rsquo;anar ' +
        'ajustant amb el que vagin dient elles. Mentre no hi hagi unes quantes setmanes, ' +
        'mira&rsquo;t aquesta difer&egrave;ncia com una pregunta i no com una nota.</div>') +

    (jugs
      ? '<div class="nota-peu">' +
          '<div class="eyebrow">A qui li ha costat m&eacute;s del que tocava</div>' +
          '<div style="margin-top:11px">' + jugs + '</div>' +
          '<p class="meta" style="margin:11px 0 0">Mateixa sessi&oacute; i mateixos minuts ' +
            'per a totes: aquesta difer&egrave;ncia &eacute;s d&rsquo;elles i no de ' +
            'l&rsquo;entrenament, i no dep&egrave;n del n&uacute;mero que hi ha a revisar. ' +
            'No &eacute;s un diagn&ograve;stic, &eacute;s un motiu per preguntar-los-ho.</p>' +
        '</div>'
      : '<p class="nota-peu">Cap d&rsquo;elles s&rsquo;ha separat gaire de la resta: ' +
        'totes ho han sentit de manera semblant.</p>');
}

/* El cos de la targeta "La sessio". Igual que l'altra, va a part perque
   un toc al +/- el pugui tornar a omplir sense repintar res mes. */
function cosSessio(t) {
  return '<div class="duo">' +
      '<div><div class="xifra">' + t.min + '</div><div class="et">minuts</div></div>' +
      '<div><div class="xifra">' + mil(t.car) + '</div>' +
        '<div class="et">c&agrave;rrega prevista</div></div>' +
    '</div>' +
    /* La duresa nomes surt quan la sessio ja te una durada de debo.
       Es una MITJANA per minut, i mentre s'esta muntant no representa res:
       amb dos exercicis forts de 10 minuts la mitjana es 18 i surt un 10
       sobre 10, perque encara no hi ha ni l'escalfament ni la feina mes
       fluixa que despres l'abaixaran. Una sessio sencera de 90 minuts,
       per dura que sigui, es mou entre el 5 i el 9. Ensenyar el 10 a mig
       muntar fa desconfiar del numero quan mes falta fa que s'hi confii. */
    '<p class="meta" style="margin:10px 0 0">' + (!t.min
      ? 'Afegeix-hi exercicis i aqu&iacute; hi sortir&agrave; la c&agrave;rrega prevista.'
      : (t.min < minimsPla()
        ? 'Amb ' + t.min + ' min encara no hi ha sessi&oacute;. La duresa surt a partir dels ' +
          minimsPla() + ' min, que &eacute;s la sessi&oacute; m&eacute;s curta que elles poden ' +
          'dir que han fet: abans, la mitjana nom&eacute;s t&eacute; la part que ja hi has posat.'
        : 'Equival a una duresa de <b>' + coma(t.duresa.toFixed(1)) + ' sobre 10</b>, que ' +
          '&eacute;s el que comparem amb el que diuen elles.')) + '</p>';
}

/* Un toc al +/- nomes canvia els minuts d'un exercici: val mes refer els
   tres numeros que depenen d'aixo que repintar la pantalla sencera.
   Repintar-la vol dir tornar a muntar els trenta-set exercicis de la
   llista i els onze blocs, i mentre ho feia un segon toc rapid queia en
   un boto que ja no existia i es perdia. Es justament el que feia que el
   +/- "de vegades no funciones". */
function refrescaMinuts(d, i) {
  const t = totalsEx(d.exercicis);
  const v = $('#contingut [data-valor-min="' + i + '"]');
  if (v) v.innerHTML = d.exercicis[i].minuts + '<small>min</small>';
  /* Les barres van respecte del mes llarg: pujar els minuts de l'obert pot
     canviar la llargada de totes les altres, encara que no les toquem. */
  const maxMin = Math.max(1, ...d.exercicis.map((x) => x.minuts || 0));
  $$('#contingut [data-barra]').forEach((p) => {
    const k = Number(p.getAttribute('data-barra'));
    if (d.exercicis[k]) p.style.width = Math.round((d.exercicis[k].minuts / maxMin) * 100) + '%';
  });
  if ($('#cos-sessio')) $('#cos-sessio').innerHTML = cosSessio(t);
  if ($('#cos-compara')) {
    $('#cos-compara').innerHTML =
      cosCompara((panell.dies || [])[diaPlan], t, equipDelPla());
  }
}

/** De quin equip es el pla que s'esta muntant.
    Primer el que hagi triat ell als xips del planificador, despres el
    filtre del panell i, si no hi ha res de tot aixo, el primer de la
    seva fila d'Usuaris.

    Aquest ultim cas es el que abans era l'unic, i es el que feia que un
    entrenador de dos equips (U16 i U17, posem) muntes l'entrenament del
    U17 i quedes desat com a U16 sense que res li ho digues. Per aixo ara
    els xips surten sempre que en porti mes d'un. */
function equipDelPla() {
  const seus = elsMeusEquips();
  if (equipPla && seus.indexOf(equipPla) !== -1) return equipPla;
  if (equipPanell && seus.indexOf(equipPanell) !== -1) return equipPanell;
  return seus[0] || '';
}

/** Els dies que hi ha partit, deduits del panell: un dia amb partit es un
 *  dia on alguna jugadora te minuts jugats. */
function diesDePartit() {
  const amb = {};
  ((panell && panell.jugadores) || []).forEach((j) =>
    (j.dies || []).forEach((d) => { if (d.te_partit) amb[d.data] = true; }));
  return amb;
}

/* ---- la setmana ---- */

async function pintaPlanificar() {
  // El director no hi pinta res aqui: no te equip propi i les sessions les
  // entra qui es a la pista.
  if (!esStaff() || !esProva() || esDirector()) { ves('#/panell'); return; }
  $('#titol').textContent = 'Planificar';
  /* Sense panell no hi ha ni dies ni equip: aixo passa si s'hi arriba
     escrivint l'adreca. */
  if (!panell) { ves('#/panell'); return; }

  const equip = equipDelPla();
  if (!equip) {
    $('#contingut').innerHTML = '<p class="buit">No tens cap equip assignat.</p>';
    return;
  }

  if (!setmanaPlan || setmanaPlan.setmana !== setmanaPanell || setmanaPlan.equip !== equip) {
    $('#contingut').innerHTML = '<p class="buit">Carregant…<br>' +
      '<span class="meta">El full sol trigar uns segons.</span></p>';
    try {
      const res = await api('getEntrenaments', { equip: equip, setmana: setmanaPanell }, 3);
      if (!res || !res.ok) throw new Error((res && res.error) || 'Error');
      setmanaPlan = res.data;
    } catch (e) {
      $('#contingut').innerHTML = '<p class="buit">No s&#39;ha pogut carregar: ' +
        esc(String(e && e.message ? e.message : e)) + '</p>';
      return;
    }
    if (rutaActual().vista !== 'planificar') return;
  }
  pintaSetmanaPla();
}

function pintaSetmanaPla() {
  const dies = (panell && panell.dies) || [];
  const seus = elsMeusEquips();
  const avui = avuiISO();
  const partits = diesDePartit();
  let total = 0, dur = { car: -1, i: -1 }, iPartit = -1;

  const info = dies.map((d, i) => {
    const s = (setmanaPlan.dies || {})[d] || null;
    const t = s ? totalsEx(s.exercicis) : { min: 0, car: 0, duresa: 0 };
    if (s) total += t.car;
    if (t.car > dur.car) dur = { car: t.car, i: i };
    if (partits[d]) iPartit = i;
    return { data: d, s: s, t: t, partit: !!partits[d] };
  });

  const files = info.map((x, i) => {
    let que, det, car;
    if (x.s) {
      const n = (x.s.exercicis || []).length;
      que = n + (n === 1 ? ' exercici' : ' exercicis') +
        '<span class="marca ' + (x.s.estat === 'fet' ? 'conf">fet' : 'plan">previst') + '</span>';
      // Mateix criteri que a la pantalla del dia: la duresa d'una sessio a
      // mig muntar no vol dir res, i aqui al costat hi ha els minuts que ho
      // delaten. Val mes no dir-la que dir-ne una de falsa.
      det = x.t.min + ' min' + (x.t.min >= minimsPla()
        ? ' &middot; duresa ' + coma(x.t.duresa.toFixed(1))
        : ' &middot; a mig muntar');
      /* I que han dit elles, si ja ho han dit: es el que fa veure d'una
         ullada quins dies ja tenen resposta i val la pena obrir. */
      if (x.s.estat === 'fet' && x.data <= avui) {
        const cmp = comparaDia(x.data, equipDelPla());
        if (cmp && cmp.n) det += ' &middot; han dit ' + coma(cmp.mitjana.toFixed(1));
      }
      car = mil(x.t.car) + '<small>prevista</small>';
    } else if (x.partit) {
      que = 'Partit';
      det = 'La c&agrave;rrega surt dels minuts jugats';
      car = '<span style="color:var(--text-dim)">&mdash;</span>';
    } else {
      que = 'Sense res previst';
      det = 'Toca per muntar-lo';
      car = '<span style="color:var(--text-dim)">&mdash;</span>';
    }
    return '<button type="button" class="dia-fila' +
        (x.data === avui ? ' avui' : '') + (x.partit && !x.s ? ' partit' : '') +
        (!x.s && !x.partit ? ' cap' : '') + '" data-dia="' + i + '">' +
        '<span class="qd">' + esc(diaCurt(x.data)) + '<small>' + esc(x.data.slice(8, 10)) + '</small></span>' +
        '<span class="que">' + que + '</span>' +
        '<span class="car">' + car + '</span>' +
        '<span class="det">' + det + '</span>' +
      '</button>';
  }).join('');

  const mitjana = setmanaPlan.mitjana_previa;
  const rel = mitjana ? total / mitjana : null;
  const avisos = [];
  if (rel !== null && rel > 1.25) {
    avisos.push('Aquesta setmana en preveus un <b>' + Math.round((rel - 1) * 100) +
      ' % m&eacute;s</b> que la mitjana de les setmanes anteriors.');
  }
  if (iPartit > 0 && dur.i === iPartit - 1 && dur.car > 0) {
    avisos.push('El dia m&eacute;s dur el tens <b>just abans del partit</b>.');
  }

  $('#contingut').innerHTML =
    '<div class="panell-nou">' +
    '<p class="meta" style="margin:0 0 ' + (seus.length > 1 ? '9px' : '14px') + '">' +
      esc(equipDelPla()) + ' &middot; setmana del ' +
      esc(formatDia(setmanaPlan.setmana)) + '</p>' +

    /* Qui porta dos equips ha de poder dir de quin es la sessio. Sense
       aixo s'agafava el primer equip de la seva fila d'Usuaris i prou:
       un entrenador del U16 i el U17 muntava l'entrenament del U17 i
       quedava desat com a U16, i despres la comparacio enfrontava la
       seva sessio amb les respostes de les jugadores de l'altre equip. */
    (seus.length > 1
      ? '<div class="filtres-equip">' +
          seus.map((e) => '<button type="button" class="chip" data-equip-pla="' + esc(e) +
            '" aria-pressed="' + (equipDelPla() === e ? 'true' : 'false') + '">' +
            esc(e) + '</button>').join('') +
        '</div>'
      : '') +

    '<div class="card"><div class="eyebrow">El que tens plantejat</div>' +
      '<div style="margin-top:10px">' + files + '</div>' +
    '</div>' +

    '<div class="card"><div class="eyebrow">Com queda la setmana</div>' +
      '<div class="duo" style="margin-top:10px">' +
        '<div><div class="xifra">' + mil(total) + '</div>' +
          '<div class="et">c&agrave;rrega prevista</div></div>' +
        '<div><div class="xifra"' + (rel !== null && rel > 1.25 ? ' style="color:var(--avis)"' : '') + '>' +
          (rel === null ? '—'
            : (rel >= 1 ? '+' : '&minus;') + Math.round(Math.abs(rel - 1) * 100) + ' %') +
          '</div><div class="et">respecte les anteriors</div></div>' +
      '</div>' +
      (avisos.length ? '<div class="avis-setm">' + avisos.join(' ') + '</div>' : '') +
      '<p class="meta" style="margin:10px 0 0">' +
        (mitjana
          ? 'Mitjana de les ' + setmanaPlan.setmanes_previes +
            (setmanaPlan.setmanes_previes === 1 ? ' setmana anterior' : ' setmanes anteriors') +
            ': <b>' + mil(mitjana) + '</b>. Nom&eacute;s hi compta el que est&agrave; fet.'
          : 'Encara no hi ha cap setmana confirmada amb qu&egrave; comparar.') +
      '</p>' +
    '</div>' +

    '<p class="meta" style="margin:14px 2px 0">Toca un dia per muntar-lo o canviar-lo. ' +
      'Mentre sigui un pla <b>no suma c&agrave;rrega a ning&uacute;</b>.</p>' +
    '</div>';

  $$('#contingut [data-equip-pla]').forEach((b) => b.addEventListener('click', () => {
    const e = b.getAttribute('data-equip-pla');
    if (e === equipDelPla()) return;
    equipPla = e;
    // Tornar a demanar-ho: el pla de la setmana es d'un equip concret.
    pintaPlanificar();
  }));

  $$('#contingut [data-dia]').forEach((b) => b.addEventListener('click', () => {
    blocObertPlan = '';
    exObertPla = -1;
    ves('#/dia/' + b.getAttribute('data-dia'));
  }));
}

/* ---- un dia ---- */

function pintaDiaPla(id) {
  if (!esStaff() || !esProva() || esDirector()) { ves('#/panell'); return; }
  const i = Math.max(0, Math.min(6, Number(id) || 0));
  diaPlan = i;
  const dies = (panell && panell.dies) || [];
  const data = dies[i];
  if (!setmanaPlan || !data) { ves('#/planificar'); return; }

  const avui = avuiISO();
  $('#titol').textContent = data === avui ? 'Avui' : 'Dia ' + data.slice(8, 10);

  // La copia de treball viu a setmanaPlan: aixi tornar enrere i endavant
  // no perd el que s'estava muntant.
  if (!setmanaPlan.dies) setmanaPlan.dies = {};
  if (!setmanaPlan.dies[data]) {
    setmanaPlan.dies[data] = { id: '', estat: 'previst', minuts: 0, carrega: 0, exercicis: [] };
  }
  pintaDiaPlaCos();
}

function pintaDiaPlaCos() {
  const data = (panell.dies || [])[diaPlan];
  const seus = elsMeusEquips();
  const d = setmanaPlan.dies[data];
  const t = totalsEx(d.exercicis);
  const avui = avuiISO();
  const passat = data <= avui;
  const fet = d.estat === 'fet';

  /* El mes llarg de la sessio marca el 100% de les barres: la barra diu
     quant s'emporta cada exercici comparat amb el que mes, no respecte
     d'un total inventat. */
  const maxMin = Math.max(1, ...(d.exercicis || []).map((x) => x.minuts || 0));

  const tasques = (d.exercicis || []).map((x, i) => {
    const e = exerciciEx(x.exercici);
    if (!e) return '';
    /* Plegat, l'exercici es una linia: bloc, nom, minuts i la barra. Obert,
       es la targeta de sempre amb els botons grossos.

       Nomes n'hi ha un d'obert alhora, i per aixo els botons es poden
       quedar a 52x46: amb tots oberts no hi cabien i el dit no encertava
       els de 32 px amb l'app a la ma a la pista. */
    if (i !== exObertPla) {
      return '<button type="button" class="tasca-fila" data-obre="' + i +
          '" aria-expanded="false">' +
          '<span class="et">' +
            '<span class="bl">' + esc(e.blocNom) + '</span>' +
            '<span class="nm">' + esc(e.nom) + '</span>' +
          '</span>' +
          /* Plegat tambe s'ha de veure quin exercici es competitiu: es el
             que li puja el pes, i amagar-ho voldria dir obrir-los un per un
             per saber que s'ha marcat. */
          (x.competitiu ? '<span class="cmp">comp</span>' : '<span class="cmp"></span>') +
          '<span class="m" data-valor-min="' + i + '">' + x.minuts + ' min</span>' +
          '<span class="via"><span class="plena" data-barra="' + i +
            '" style="width:' + Math.round((x.minuts / maxMin) * 100) + '%"></span></span>' +
        '</button>';
    }
    /* La creu va a dalt a la dreta, i no enganxada al +. Abans els quatre
       botons anaven en fila (- valor + x) i un dit que apuntava al + treia
       l'exercici sencer. Els minuts tenen fila propia per tenir l'amplada
       de poder fer els botons prou grans per encertar-los. */
    return '<div class="tasca oberta">' +
        '<button type="button" class="nom" data-obre="' + i + '" aria-expanded="true">' +
          '<span class="bl">' + esc(e.blocNom) + '</span>' + esc(e.nom) + '</button>' +
        '<button type="button" class="treu" data-treu="' + i +
          '" aria-label="Treure aquest exercici">&#10005;</button>' +
        '<span class="mins">' +
          '<button type="button" class="pas" data-menys="' + i + '" aria-label="Menys minuts">&minus;</button>' +
          '<span class="valor" data-valor-min="' + i + '">' + x.minuts + '<small>min</small></span>' +
          '<button type="button" class="pas" data-mes="' + i + '" aria-label="M&eacute;s minuts">+</button>' +
        '</span>' +
        '<span class="sota">' +
          (e.bonus
            ? '<button type="button" class="comp' + (x.competitiu ? ' si' : '') +
              '" data-comp="' + i + '" aria-pressed="' + (x.competitiu ? 'true' : 'false') + '">' +
              (x.competitiu ? '&#10003; ' : '') + 'Competitiu</button>'
            : '') +
        '</span>' +
      '</div>';
  }).join('');

  /* Els onze blocs, plegats: son trenta-set exercicis i oberts de serie
     farien quatre pantalles de llista abans d'arribar a res mes. */
  const llista = BLOCS_EX.map((b) =>
    '<details class="bloc-ex"' + (blocObertPlan === b.id ? ' open' : '') +
        ' data-bloc="' + b.id + '">' +
      '<summary><span class="nb">' + esc(b.nom) + '</span>' +
        '<span class="quants">' + b.items.length + '</span></summary>' +
      '<div class="xips">' +
        b.items.map((it) => '<button type="button" class="xip-ex" data-afegir="' + it.id + '">' +
          esc(it.nom) + '</button>').join('') +
      '</div>' +
    '</details>').join('');

  // L'ultima sessio confirmada d'aquesta setmana, per al boto de repetir.
  let ultim = null, ultimDia = '';
  (panell.dies || []).forEach((dd, k) => {
    if (k >= diaPlan) return;
    const s = setmanaPlan.dies[dd];
    if (s && s.estat === 'fet' && (s.exercicis || []).length) { ultim = s; ultimDia = dd; }
  });

  $('#contingut').innerHTML =
    '<div class="panell-nou">' +
    '<p class="meta" style="margin:0 0 ' + (seus.length > 1 ? '8px' : '14px') + '">' +
      esc(diaCurt(data)) + ' ' + esc(formatDia(data)) +
      (data === avui ? ' &middot; avui' : '') + ' &middot; ' + esc(equipDelPla()) + '</p>' +

    /* A qui porta dos equips se li diu ben clar de quin equip esta
       muntant la sessio. En una linia grisa de dalt no es mira, i
       equivocar-se vol dir que la carrega va a parar a l'altre equip. */
    (seus.length > 1
      ? '<div class="avis-setm" style="margin:0 0 14px">Est&agrave;s muntant la ' +
        'sessi&oacute; del <b>' + esc(equipDelPla()) + '</b>. Si &eacute;s de l&rsquo;altre ' +
        'equip, torna a la setmana i canvia-ho abans de desar.</div>'
      : '') +

    (ultim
      ? '<button type="button" class="repeteix" id="repetir">' +
          '<span class="ic">&#8634;</span>' +
          '<span><b>Com el de ' + esc(diaLlargDia(ultimDia)) + '</b>' +
          '<span>' + ultim.exercicis.length + ' exercicis &middot; ' +
            totalsEx(ultim.exercicis).min + ' min &middot; el canvies despr&eacute;s si cal</span></span>' +
        '</button>'
      : '') +

    '<div class="card"><div class="eyebrow">Qu&egrave; hi ha previst</div>' +
      '<div style="margin-top:10px">' + tasques + '</div>' +
      (d.exercicis.length ? '' :
        '<p class="meta" style="margin:2px 0 0">Encara no hi ha cap exercici. ' +
        'Toca&rsquo;n un de la llista de sota.</p>') +
    '</div>' +

    '<div class="card"><div class="eyebrow">Afegir-hi un exercici</div>' +
      '<div style="margin-top:8px">' + llista + '</div>' +
    '</div>' +

    '<div class="card"><div class="eyebrow">La sessi&oacute;</div>' +
      '<div id="cos-sessio" style="margin-top:10px">' + cosSessio(t) + '</div>' +
    '</div>' +

    /* Com ha anat de debo: el previst al costat del que han dit elles.
       Nomes als dies passats i amb la sessio ja confirmada -- mentre
       nomes es un pla no hi ha res que comparar, i el dia que es
       confirma encara no ha contestat ningu, perque elles ho fan en
       acabar l'entrenament des del seu mobil. Per aixo no surt en
       confirmar sino quan es torna a obrir el dia. */
    (passat && fet
      ? '<div class="card"><div class="eyebrow">Com ha anat de deb&ograve;</div>' +
          '<div id="cos-compara">' + cosCompara(data, t, equipDelPla()) + '</div>' +
        '</div>'
      : '') +

    /* Com ha anat. Nomes als dies que ja han passat: a un pla de dijous
       que ve no se li pot preguntar com ha anat.

       Aixo ho desava la pantalla de "Dia d'entrenament" de sempre, que els
       entrenadors de la prova ja no tenen al menu. Sense aquest bloc
       perdrien el lloc on expliquen com ha anat la sessio, que es
       justament el que despres es llegeix per entendre una setmana rara. */
    (passat
      ? '<div class="card"><div class="eyebrow">Com ha anat</div>' +
          blocEscala('valoracio-dia', 'Com ha anat l&rsquo;entrenament?', ESC_COM_HA_ANAT) +
          '<div class="pregunta">' +
            '<div class="q">S&rsquo;ha complert l&rsquo;objectiu?</div>' +
            '<div class="sino" id="objectiu-dia">' +
              '<button type="button" data-valor="no" aria-pressed="' +
                (d.objectiu === false ? 'true' : 'false') + '">No</button>' +
              '<button type="button" data-valor="si" aria-pressed="' +
                (d.objectiu === true ? 'true' : 'false') + '">S&iacute;</button>' +
            '</div>' +
          '</div>' +
          '<div class="pregunta" style="margin-bottom:0">' +
            '<div class="q">Alguna cosa a dir? (opcional)</div>' +
            // .camp per heretar la caixa: un textarea pelat surt sense vora.
            '<div class="camp" style="margin:0">' +
              '<textarea id="com-anat" maxlength="600" placeholder="Com ha anat, ' +
                'qui ha fet alguna cosa diferent, el que sigui&hellip;">' +
                esc(d.comentari || '') + '</textarea>' +
            '</div>' +
          '</div>' +
        '</div>'
      : '') +

    /* El boto de sota nomes surt quan la sessio ja esta confirmada, i
       serveix per desfer-ho: es l'unica manera de treure una sessio que al
       final no es va fer, o que es va confirmar al dia equivocat.
       Hi havia tambe un "desar-ho sense confirmar" per a les que encara no
       ho estaven; s'ha tret perque el cas no passa gairebe mai i deixava
       dos botons a sota que semblaven el mateix. */
    '<button class="btn" id="desa-dia"' + (d.exercicis.length && !desantPla ? '' : ' disabled') + '>' +
      (desantPla ? 'Desant…'
        : (!passat ? 'Desar el pla'
          : (fet ? 'Desar els canvis' : 'Confirmar la sessi&oacute;'))) + '</button>' +
    (fet
      ? '<button type="button" class="btn secundari" id="nomes-pla"' +
          (desantPla || !d.exercicis.length ? ' disabled' : '') +
          ' style="margin-top:9px">Tornar-ho a deixar com a pla</button>'
      : '') +
    '<p class="meta" id="avis-dia" style="text-align:center; margin-top:10px; min-height:18px">' +
      (!passat
        ? 'Mentre sigui un pla <b>no suma c&agrave;rrega a ning&uacute;</b>.'
        : (fet
          ? 'Aquesta sessi&oacute; ja compta per a l&rsquo;equip. Si al final no es va fer, ' +
            'torna-la a deixar com a pla.'
          : 'En confirmar-la, la c&agrave;rrega ja compta per a l&rsquo;equip.')) + '</p>' +
    '</div>';

  /* Cada toc de +/- torna a pintar la pantalla sencera. Sense recollir
     abans el que hi ha escrit, pujar un minut a un exercici esborrava el
     comentari que l'entrenador acabava d'escriure. */
  const refes = () => { recullComAnat(d); pintaDiaPlaCos(); };

  if (passat) {
    const bv = $('[data-escala="valoracio-dia"] button[data-valor="' + d.valoracio + '"]');
    if (bv) bv.setAttribute('aria-pressed', 'true');
    enganxaUnicaTria('[data-escala="valoracio-dia"]');
    enganxaUnicaTria('#objectiu-dia');
  }

  /* Els minuts amunt i avall NO repinten la pantalla: nomes canvien el
     numero i els resums que en depenen. Mireu refrescaMinuts(). */
  $$('#contingut [data-menys]').forEach((b) => b.addEventListener('click', () => {
    const i = Number(b.getAttribute('data-menys'));
    d.exercicis[i].minuts = Math.max(1, d.exercicis[i].minuts - 1);
    refrescaMinuts(d, i);
  }));
  $$('#contingut [data-mes]').forEach((b) => b.addEventListener('click', () => {
    const i = Number(b.getAttribute('data-mes'));
    d.exercicis[i].minuts = Math.min(180, d.exercicis[i].minuts + 1);
    refrescaMinuts(d, i);
  }));
  /* Tocar una linia l'obre i tanca la que hi hagues; tocar el nom de la
     que ja esta oberta la torna a plegar. */
  $$('#contingut [data-obre]').forEach((b) => b.addEventListener('click', () => {
    const i = Number(b.getAttribute('data-obre'));
    exObertPla = (exObertPla === i ? -1 : i);
    refes();
  }));
  $$('#contingut [data-treu]').forEach((b) => b.addEventListener('click', () => {
    const i = Number(b.getAttribute('data-treu'));
    d.exercicis.splice(i, 1);
    /* Treure'l deixa la llista plegada: si es quedes obert el mateix
       index, s'obriria sol el que hagi passat a ocupar-lo. */
    exObertPla = -1;
    refes();
  }));
  $$('#contingut [data-comp]').forEach((b) => b.addEventListener('click', () => {
    const i = Number(b.getAttribute('data-comp'));
    d.exercicis[i].competitiu = !d.exercicis[i].competitiu; refes();
  }));
  $$('#contingut [data-afegir]').forEach((b) => b.addEventListener('click', () => {
    // El bloc d'on surt es queda obert: si es tanqués, afegir-ne dos del
    // mateix bloc voldria dir desplegar-lo cada vegada.
    const det = b.closest('details.bloc-ex');
    blocObertPlan = det ? det.getAttribute('data-bloc') : '';
    /* Hi ha exercicis que no duren el que dura un exercici: el fisic son
       45 minuts (la diferencia entre 'Pista' i 'Fisic + pista' al Config)
       i entrar-lo a cops de + des de 10 son trenta-cinc tocs. */
    const idEx = b.getAttribute('data-afegir');
    const propi = (EXERCICIS_EX[idEx] || {}).min;
    d.exercicis.push({ exercici: idEx,
                       minuts: propi || setmanaPlan.minuts_exercici || 10,
                       competitiu: false });
    // S'obre sol: afegir-lo i haver de tocar-lo per posar-li els minuts
    // serien dos tocs per a una cosa que es fa sempre seguida.
    exObertPla = d.exercicis.length - 1;
    refes();
  }));
  if ($('#repetir')) {
    $('#repetir').addEventListener('click', () => {
      d.exercicis = ultim.exercicis.map((x) => ({ exercici: x.exercici, minuts: x.minuts,
                                                  competitiu: !!x.competitiu }));
      refes();
    });
  }

  if ($('#desa-dia')) $('#desa-dia').addEventListener('click', () => desaDiaPla(passat ? 'fet' : 'previst'));
  if ($('#nomes-pla')) $('#nomes-pla').addEventListener('click', () => desaDiaPla('previst'));
}

/** "dilluns", "dimecres"... a partir d'una data ISO. */
function diaLlargDia(iso) {
  const noms = { dl: 'dilluns', dm: 'dimarts', dc: 'dimecres', dj: 'dijous',
                 dv: 'divendres', ds: 'dissabte', dg: 'diumenge' };
  return noms[diaCurt(iso)] || formatDia(iso);
}

/* Passa al dia el que hi ha triat i escrit a la pantalla. Es crida abans
   de tornar a pintar i abans de desar: el dia es l'unic lloc on aixo viu
   mentre no s'envia al full. */
function recullComAnat(d) {
  if (!d) return;
  const v = triat('[data-escala="valoracio-dia"]');
  if (v !== null) d.valoracio = v;
  const o = $('#objectiu-dia button[aria-pressed="true"]');
  if (o) d.objectiu = o.getAttribute('data-valor') === 'si';
  const t = $('#com-anat');
  if (t) d.comentari = t.value.trim();
}

async function desaDiaPla(estat) {
  if (desantPla) return;
  const data = (panell.dies || [])[diaPlan];
  const d = setmanaPlan.dies[data];
  if (!d || !d.exercicis.length) return;
  recullComAnat(d);

  // Si ja estava confirmada, desar-la com a pla vol dir desfer-ho, i el
  // missatge ho ha de dir: "Pla desat" no explica que la carrega hagi
  // deixat de comptar.
  const desfent = (d.estat === 'fet' && estat === 'previst');

  desantPla = true;
  pintaDiaPlaCos();
  $('#avis-dia').textContent = 'Desant…';

  try {
    const res = await api('saveEntrenament', {
      payload: {
        id: d.id || '', data: data, equip: equipDelPla(), estat: estat,
        /* Buits volen dir "no ho toquis": el full es queda el que ja hi
           hagues. Aixi, desar un pla d'un dia futur no esborra el comentari
           que hi pogues haver d'abans. */
        valoracio: d.valoracio === undefined || d.valoracio === null ? '' : d.valoracio,
        objectiu: d.objectiu === undefined || d.objectiu === null
          ? '' : (d.objectiu ? 'si' : 'no'),
        comentari: d.comentari === undefined ? '' : d.comentari,
        exercicis: d.exercicis.map((x) => ({
          exercici: x.exercici, minuts: x.minuts, competitiu: x.competitiu ? 'si' : 'no'
        }))
      }
    }, 2);
    if (!res || !res.ok) throw new Error((res && res.error) || 'Error');

    // El full mana: es guarda el que ell diu que ha quedat.
    d.id = res.data.id;
    d.estat = res.data.estat;
    d.minuts = res.data.minuts;
    d.carrega = res.data.carrega;
    desantPla = false;

    /* El bloc d'avui del panell llegeix l'estat de la sessio, i ara ha
       canviat. No es buida el panell -- el planificador llegeix panell.dies
       tot seguit, i tornar a demanar-lo son quinze segons -- sino que
       s'actualitza nomes el que ha canviat. */
    if (panell && panell.entrenaments) {
      panell.entrenaments[data] = { id: d.id, equip: equipDelPla(), estat: d.estat,
                                    minuts: d.minuts, carrega: d.carrega };
    }
    avisa(estat === 'fet' ? 'Sessió confirmada'
      : (desfent ? 'Ja no compta com a feta' : 'Pla desat'));
    ves('#/planificar');
  } catch (e) {
    desantPla = false;
    pintaDiaPlaCos();
    $('#avis-dia').innerHTML = '<span style="color:var(--vermell)">No s&#39;ha pogut desar: ' +
      esc(String(e && e.message ? e.message : e)) + '</span>';
  }
}


/* ─────────────────────────────────────────────────────────────────────
   14e. QUÈ ES FA AMB UNA ALERTA

   Nomes per als qui proven les novetats. Tres opcions, perque ni la fisio
   ni el preparador tenen app ni compte: tot passa pel director esportiu,
   que es qui ho mou.

   La decisio queda escrita al full amb nom i data, i la targeta deixa de
   cridar cada dia: passa a dir qui se n'ocupa.
   ───────────────────────────────────────────────────────────────────── */

const OPCIONS_AL = [
  { id: 'jo', nom: 'Ho gestiono jo',
    que: 'Es queda a la teva app i a la del director esportiu. No s’envia cap correu.' },
  { id: 'fisio', nom: 'Necessita fisio',
    que: 'Correu al director esportiu, que és qui ho mou amb la fisio.' },
  { id: 'coord', nom: 'Avisar coordinació',
    que: 'Correu al director esportiu i al coordinador.' }
];

let alertaOberta = '';       // id de la jugadora
let opcioAlerta = '';
let notaAlerta = '';
let enviantAlerta = false;

/** La jugadora oberta, tal com surt a la llista del panell. */
function fitxaDeLaUllada(id) {
  if (!panell) return null;
  const visibles = jugadoresVisibles();
  const diesEsperats = diesComptats(visibles);
  return quiNecessitaUllada(visibles, diesEsperats).fitxes
    .filter((f) => f.id === id)[0] || null;
}

function pintaAlertaStaff(id) {
  if (!esStaff() || !esProva()) { ves('#/panell'); return; }
  if (!panell) { ves('#/panell'); return; }

  const f = fitxaDeLaUllada(id);
  if (!f) { ves('#/panell'); return; }
  if (alertaOberta !== id) { alertaOberta = id; opcioAlerta = ''; }

  $('#titol').textContent = 'Què hi fem';
  pintaAlertaCos(f);
}

function pintaAlertaCos(f) {
  const g = ((panell.gestions || {})[f.id]) || null;

  const opcions = OPCIONS_AL.map((o) =>
    '<button type="button" class="opcio' + (opcioAlerta === o.id ? ' triada' : '') +
        '" data-opcio="' + o.id + '">' +
      '<span class="t">' + esc(o.nom) +
        (opcioAlerta === o.id ? '<span class="tic">&#10003;</span>' : '') + '</span>' +
      '<span class="d">' + esc(o.que) + '</span>' +
    '</button>').join('');

  $('#contingut').innerHTML =
    '<div class="panell-nou">' +

    '<div class="card">' +
      '<div style="border-left:4px solid ' +
        (f.nivell === 'roja' ? 'var(--vermell)'
          : (f.nivell === 'calma' ? 'var(--line)' : 'var(--avis)')) +
        '; padding-left:11px">' +
        '<div style="font-weight:700; font-size:16px">' + esc(f.nom) + '</div>' +
        f.senyals.map((s) => '<span class="senyal' + (s.fort ? ' r' : '') + '">' +
          esc(s.text) + '</span>').join('') +
        (f.nota ? '<span class="qui-ho-te">' + esc(f.nota) + '</span>' : '') +
      '</div>' +
      '<button type="button" class="despres" id="ves-fitxa" style="text-align:left">' +
        'Veure la seva fitxa &rarr;</button>' +
    '</div>' +

    (g
      ? '<div class="avis-setm" style="margin-bottom:14px">Ja hi ha una decisi&oacute;: ' +
        '<b>' + esc(g.fet) + '</b> per ' + esc(g.qui) + ', ' +
        (g.dies === 0 ? 'avui' : 'fa ' + g.dies + (g.dies === 1 ? ' dia' : ' dies')) + '. ' +
        'Si en tries una altra, mana la nova.' +
        (g.nota ? '<br>Nota: ' + esc(g.nota) : '') + '</div>'
      : '') +

    '<div class="card"><div class="eyebrow">Qui se n&rsquo;ocupa</div>' +
      '<div style="margin-top:12px">' + opcions + '</div></div>' +

    '<div class="card"><div class="camp" style="margin:0">' +
      '<label for="nota-alerta">Vols dir-hi alguna cosa? (opcional)</label>' +
      '<textarea id="nota-alerta" style="min-height:64px" maxlength="500"></textarea>' +
    '</div></div>' +

    '<button class="btn" id="envia-alerta"' +
      (opcioAlerta && !enviantAlerta ? '' : ' disabled') + '>' +
      (enviantAlerta ? 'Enviant…' : 'Enviar') + '</button>' +
    '<p class="meta" id="avis-alerta" style="text-align:center; margin-top:10px; min-height:18px">' +
      'L&rsquo;alerta deixar&agrave; de sortir cada dia i passar&agrave; a dir qui se n&rsquo;ocupa.</p>' +

    '</div>';

  if (notaAlerta) $('#nota-alerta').value = notaAlerta;

  $$('#contingut [data-opcio]').forEach((b) => b.addEventListener('click', () => {
    notaAlerta = $('#nota-alerta') ? $('#nota-alerta').value : '';
    opcioAlerta = b.getAttribute('data-opcio');
    pintaAlertaCos(f);
  }));
  $('#nota-alerta').addEventListener('input', (ev) => { notaAlerta = ev.target.value; });
  $('#ves-fitxa').addEventListener('click', () => ves('#/fitxa/' + f.id));
  $('#envia-alerta').addEventListener('click', () => enviaAlerta(f));
}

/* Un cop enviada. Aqui hi ha el boto de WhatsApp, i hi es per un motiu:
   el correu garanteix que l'avis ha sortit, pero arriba a un lloc on ningu
   mira un dissabte al vespre. El WhatsApp el llegeix avui i el DT pot
   contestar alla mateix.

   Es OPCIONAL a proposit: l'app no pot saber si s'ha premut el boto
   d'enviar del WhatsApp, aixi que no es pot fiar d'aixo per dir que algu
   ha estat avisat. Qui ho garanteix es el correu, que ja ha sortit. */
function pintaAlertaFeta(d) {
  // (A la demo hi havia una variable 'vista'; aquí la pantalla la mana
  //  l'adreça, que ja és #/alerta/<id> i no cal tocar-la.)
  $('#titol').textContent = 'Fet';
  $('#enrere').classList.add('amagat');

  /* El mateix que diu el correu, i pel mateix ordre. Abans aqui nomes hi
     anava el nom i que s'havia demanat, per no escampar el detall a un
     xat; pero aixo obligava el DT a obrir el correu per saber de que li
     parlen, i si no el te a ma no fa res fins l'endema. Qui ho rep es el
     mateix en els dos casos, i el detall ES el motiu de l'avis: sense ell
     el missatge no serveix de res. */
  const text = [
    d.nom + (d.equip ? ' (' + d.equip + ')' : ''),
    d.fet,
    d.senyals ? '\nQuè li passa:\n' + d.senyals : '',
    d.nota ? '\nNota de ' + d.qui + ':\n' + d.nota : '',
    '\nHo ha enviat ' + d.qui + '. També t\'ha arribat per correu.'
  ].filter(Boolean).join('\n');
  const enllac = d.tel_dt
    ? 'https://wa.me/' + encodeURIComponent(d.tel_dt) + '?text=' + encodeURIComponent(text)
    : '';

  const malCorreu = String(d.correu).indexOf('NO') === 0;

  $('#contingut').innerHTML =
    '<div class="panell-nou">' +
    '<div class="card" style="text-align:center">' +
      '<p style="font-size:30px; margin:4px 0 6px; color:var(--ok)">&#10003;</p>' +
      '<p style="margin:0 0 4px; font-weight:700; font-size:18px">' + esc(d.fet) + '</p>' +
      '<p class="meta" style="margin:0">' + esc(d.nom) +
        (d.equip ? ' · ' + esc(d.equip) : '') + '</p>' +
    '</div>' +

    (malCorreu
      ? '<div class="avis-setm" style="margin-bottom:14px">La decisi&oacute; ha quedat ' +
        'desada, per&ograve; <b>el correu no ha sortit</b> (' + esc(d.correu) + '). ' +
        'Avisa&rsquo;l tu, que ell encara no ho sap.</div>'
      : '<p class="meta" style="margin:0 0 14px; text-align:center">' +
        esc(String(d.correu).charAt(0).toUpperCase() + String(d.correu).slice(1)) +
        ' al director esportiu.</p>') +

    (enllac
      ? '<button type="button" class="btn' + (malCorreu ? '' : ' secundari') +
          '" id="al-whatsapp">Avisar-lo tamb&eacute; per WhatsApp</button>' +
        '<p class="meta" style="text-align:center; margin:9px 0 14px">S&rsquo;obre el xat amb ' +
          'el missatge escrit. L&rsquo;has d&rsquo;enviar tu.</p>'
      : '') +

    '<button type="button" class="btn secundari" id="al-panell">Tornar al panell</button>' +
    '</div>';

  if ($('#al-whatsapp')) {
    $('#al-whatsapp').addEventListener('click', () => window.open(enllac, '_blank'));
  }
  $('#al-panell').addEventListener('click', () => ves('#/panell'));
  window.scrollTo(0, 0);
}


async function enviaAlerta(f) {
  if (!opcioAlerta || enviantAlerta) return;
  enviantAlerta = true;
  pintaAlertaCos(f);
  $('#avis-alerta').textContent = 'Enviant…';

  try {
    const res = await api('saveAlerta', {
      payload: {
        id_jugadora: f.id,
        opcio: opcioAlerta,
        nota: notaAlerta,
        // Que li passava quan es va prendre la decisio: aixi el correu ho
        // diu i la fila del full es pot llegir d'aqui a mesos.
        senyals: f.senyals.map((s) => s.text).join(' · ')
      }
    }, 2);
    if (!res || !res.ok) throw new Error((res && res.error) || 'Error');

    // El panell ha de refer-se: la targeta ha de passar a dir qui se n'ocupa.
    if (!panell.gestions) panell.gestions = {};
    panell.gestions[f.id] = { data: res.data.data, opcio: res.data.opcio,
                              fet: res.data.fet, qui: res.data.qui,
                              nota: notaAlerta, dies: 0 };
    enviantAlerta = false;
    opcioAlerta = '';
    notaAlerta = '';
    alertaOberta = '';
    /* Es diu que ha passat amb el correu sense adornar-ho: si no s'ha
       pogut enviar, val mes que l'entrenador ho sapiga ara que no pas que
       es pensi que el DT ja ho sap. */
    avisa(String(res.data.correu).indexOf('NO') === 0
      ? 'Desat, però el correu ' + res.data.correu
      : 'Fet · ' + res.data.fet);
    pintaAlertaFeta(res.data);
  } catch (e) {
    enviantAlerta = false;
    pintaAlertaCos(f);
    $('#avis-alerta').innerHTML = '<span style="color:var(--vermell)">No s&#39;ha pogut desar: ' +
      esc(String(e && e.message ? e.message : e)) + '</span>';
  }
}


function obreDetallCella(td, visibles) {
  const j = visibles.filter((x) => x.id === td.getAttribute('data-jug'))[0];
  const d = j ? j.dies.filter((x) => x.data === td.getAttribute('data-dia'))[0] : null;
  if (!d) return;
  const trossos = [esc(j.nom) + ' · ' + esc(diaCurt(d.data)) + ' ' + esc(formatDia(d.data))];
  const ses = d.sessions || [];
  if (d.carrega !== null && d.carrega !== undefined) {
    trossos.push('càrrega <b>' + Math.round(d.carrega) + '</b>' +
      (d.tipus_sessio ? ' · ' + esc(d.tipus_sessio) : '') +
      (d.te_partit ? ' · partit ' + Math.round(d.carrega_partit || 0) : ''));
    /* Si aquell dia va entrenar dos cops, un amb cada equip, cal dir de qui
       és cada sessió. Sense això, l'entrenador del U16 veu una càrrega alta
       un dimarts que ell no entrena i no pot saber d'on surt. */
    if (ses.length > 1) {
      trossos.push(ses.map((x) =>
        (x.equip ? esc(x.equip) : 'sense equip') + ' ' + Math.round(x.carrega) +
        ' (' + x.minuts + ' min, duresa ' + String(x.duresa).replace('.', ',') + ')')
        .join(' + '));
    }
  } else if (d.te_abans) {
    trossos.push('va contestar abans, però no després');
  } else {
    trossos.push('sense resposta');
  }
  if (d.fatiga) trossos.push('cansament ' + d.fatiga + '/5');
  if (d.son) trossos.push('son ' + d.son + '/5');
  if (d.molestia) {
    const on = (d.zona || 'zona sense indicar') +
      (d.dolor !== null && d.dolor !== '' && d.dolor !== undefined ? ' ' + d.dolor + '/10' : '');
    trossos.push(d.limita
      ? '<b style="color:var(--vermell)">' + esc(on) + ' &mdash; la limita</b>'
      : esc(on));
  }
  // El que va escriure ella. Fins ara només es veia si aquell dia havia
  // declarat una molèstia, i la resta es quedava al full sense llegir.
  const seus = (d.comentaris || [])
    .map((c) => '<span class="diu"><b>' + esc(MOMENTS[c.moment] || c.moment) + ':</b> ' +
                esc(c.text) + '</span>').join('');

  $('#detall-cel').innerHTML =
    '<span class="info">' + trossos.join(' — ') + '</span>' + seus +
    '<button type="button" class="tanca" id="tanca-detall" aria-label="Tancar">×</button>';
  $('#detall-cel').classList.remove('amagat');
  $('#tanca-detall').addEventListener('click', amagaDetall);
  $$('#contingut td.cel.triada').forEach((x) => x.classList.remove('triada'));
  td.classList.add('triada');
}

function pintaPanell() {
  if (!esStaff()) { ves('#/inici'); return; }
  $('#titol').textContent = 'Panell';

  if (!panell) {
    const quina = setmanaPanell || dillunsDe(avuiISO());
    const copia = llegeix(CLAUS.panell, null);

    if (copia && copia.setmana === quina && copia.data) {
      // Ensenyem l'última còpia mentre arriba la bona: el full triga entre
      // 10 i 17 segons i mirar una pantalla buida tanta estona fa pensar
      // que l'app no funciona.
      panell = copia.data;
      setmanaPanell = quina;
      panellDeCache = true;
      pintaPanell();
      demanaPanell(quina)
        .then(() => { if (rutaActual().vista === 'panell') pintaPanell(); })
        .catch(() => { panellDeCache = true; });
      return;
    }

    $('#contingut').innerHTML = '<p class="buit">Carregant…<br><span class="meta">El full sol trigar uns segons.</span></p>';
    demanaPanell(quina)
      .then(() => { if (rutaActual().vista === 'panell') pintaPanell(); })
      .catch((e) => {
        if (String(e && e.message) === 'CODI') {
          // El codi ja no val: millor tornar a demanar-lo que deixar-ho encallat.
          surtDeTot();
          return;
        }
        $('#contingut').innerHTML = '<p class="buit">No s&#39;ha pogut carregar: ' +
          esc(String(e && e.message ? e.message : e)) + '</p>';
      });
    return;
  }

  /* Qui esta provant les novetats veu el panell nou; la resta, el de
     sempre, que no s'ha tocat. Va aqui i no a dalt perque les dades ja
     hi han de ser: tots dos pinten sobre el mateix 'panell'. */
  if (esProva()) { pintaPanellNou(); return; }

  if (informesEquip === null) informesEquip = informesDeCopia(CLAUS.informesEquip);
  const equips = equipsDelPanell();
  // Un filtre heretat d'una altra sessio deixaria la graella buida sense
  // manera de treure'l: un entrenador d'un sol equip no veu els xips.
  if (equipPanell && equips.indexOf(equipPanell) === -1) equipPanell = '';
  const visibles = jugadoresVisibles();
  const diesEsperats = diesComptats(visibles);
  const c = complimentDe(visibles, diesEsperats);

  // Les alertes segueixen el filtre: si mires el U15, les del U13 no hi pinten res.
  const idsVisibles = {};
  visibles.forEach((j) => { idsVisibles[j.id] = true; });
  const alertes = panell.alertes.filter((a) => idsVisibles[a.id_jugadora]);

  const max = Math.max.apply(null, visibles.map((j) =>
    Math.max.apply(null, j.dies.map((d) => d.carrega || 0).concat([0]))).concat([1]));

  // Qui ha entrat i fins on arriba. El filtratge de debò es fa al full;
  // això només és per saber què estàs mirant.
  const u = panell.usuari || {};
  const seus = (u.equips || []).join(', ');
  const copia = llegeix(CLAUS.panell, null);
  const avisCopia = panellDeCache
    ? '<p class="meta" style="margin:-2px 0 10px; text-align:center; color:var(--avis)">' +
      'Dades ' + (copia && copia.ts ? faQuant(copia.ts) : 'd&#39;abans') +
      ' · actualitzant…</p>'
    : '';
  const quiSoc = u.nom
    ? '<p class="meta" style="margin:-2px 0 10px; text-align:center">' + esc(u.nom) + ' · ' +
      (u.rol === 'director'
        ? 'veus tots els equips'
        : (seus ? 'veus ' + esc(seus) : 'no tens cap equip assignat')) + '</p>'
    : '';

  const filtres = equips.length > 1
    ? '<div class="filtres-equip">' +
        '<button type="button" class="chip" data-equip="" aria-pressed="' + (!equipPanell) + '">Tots</button>' +
        equips.map((e) => '<button type="button" class="chip" data-equip="' + esc(e) + '"' +
          ' aria-pressed="' + (equipPanell === e) + '">' + esc(e) + '</button>').join('') +
      '</div>'
    : '';

  // Agrupades per jugadora: si li fa mal tres dies seguits és una jugadora
  // amb un problema, no tres alertes. Amb el club sencer, sense agrupar,
  // aquest bloc feia dues pantalles i mitja abans d'arribar a res més.
  const perJugadora = [];
  const indexAlertes = {};
  alertes.forEach((a) => {
    let g = indexAlertes[a.id_jugadora];
    if (!g) {
      g = { jugadora: a.jugadora, id: a.id_jugadora, vermella: false, motius: [] };
      indexAlertes[a.id_jugadora] = g;
      perJugadora.push(g);
    }
    if (a.nivell === 'vermella') g.vermella = true;
    g.motius.push(a);
  });
  perJugadora.sort((a, b) => (b.vermella ? 1 : 0) - (a.vermella ? 1 : 0));

  const MAX_VISIBLES = 5;
  const blocAlertes = perJugadora.length
    ? perJugadora.map((g, i) =>
        '<div class="alerta' + (g.vermella ? ' vermella' : '') +
          (i >= MAX_VISIBLES ? ' extra amagat' : '') + '">' +
          '<div class="qui">' + esc(g.jugadora) + '</div>' +
          g.motius.map((m) =>
            '<div class="que"><b>' + esc(m.titol) + '</b> · ' + esc(m.detall) + '</div>').join('') +
        '</div>').join('') +
      (perJugadora.length > MAX_VISIBLES
        ? '<button type="button" class="chip" id="mes-alertes" style="margin-top:4px">' +
          'Veure les ' + (perJugadora.length - MAX_VISIBLES) + ' restants</button>'
        : '')
    : '<p class="meta" style="margin:0">Cap alerta' +
      (equipPanell ? ' al ' + esc(equipPanell) : '') + ' aquesta setmana.</p>';

  // Les molesties que no limiten no generen alerta i, fins ara, nomes es
  // veien entrant a la fitxa de cada jugadora d'una en una.
  const molesties = [];
  visibles.forEach((j) => j.dies.forEach((d) => {
    if (d.molestia) {
      molesties.push({ nom: j.nom, data: d.data, zona: d.zona, dolor: d.dolor, limita: d.limita });
    }
  }));
  molesties.sort((a, b) => (b.limita - a.limita) || b.data.localeCompare(a.data));

  const blocMolesties =
    '<div class="card"><div class="eyebrow">Mol&egrave;sties d&#39;aquesta setmana</div>' +
    (molesties.length
      ? molesties.map((m, i) =>
          '<div class="molestia' + (m.limita ? ' limita' : '') +
            (i >= MAX_VISIBLES ? ' extra amagat' : '') + '">' +
            '<span class="qui">' + esc(m.nom) + '</span>' +
            '<span class="on">' + esc(m.zona || 'zona sense indicar') +
              (m.dolor !== null && m.dolor !== '' && m.dolor !== undefined
                ? ' &middot; dolor ' + esc(m.dolor) + '/10' : '') + '</span>' +
            '<span class="quan">' + esc(diaCurt(m.data)) + ' ' + esc(formatDia(m.data)) +
              (m.limita ? ' &middot; <b>la limita per entrenar</b>' : '') + '</span>' +
          '</div>').join('')
      : '<p class="meta" style="margin:0">Cap mol&egrave;stia declarada aquesta setmana.</p>') +
    (molesties.length > MAX_VISIBLES
      ? '<button type="button" class="chip" id="mes-molesties" style="margin-top:10px">' +
        'Veure les ' + (molesties.length - MAX_VISIBLES) + ' restants</button>'
      : '') +
    '</div>';

  const capsDies = panell.dies.map((d) =>
    '<th' + (diesEsperats.indexOf(d) !== -1 ? ' class="dia-entreno"' : '') + '>' +
    esc(diaCurt(d)) + '<br>' + esc(d.slice(8, 10)) + '</th>').join('');

  const files = visibles.map((j) => {
    const v = variacio(j.ratio);
    const alt = j.ratio !== null && j.ratio > panell.llindar;
    const txt = v === null ? '—' : (v > 0 ? '+' + v : (v < 0 ? '−' + Math.abs(v) : '0')) + '%';
    const titol = v === null ? (j.motiu_ratio || 'sense referència')
      : 'setmana ' + j.carrega_setmana + ' · mitjana de les 3 anteriors ' + j.mitjana_previa;

    // Qui entrena amb mes d'un equip porta els seus equips al costat: si no,
    // no s'enten que faci mes carrega de la que ha fet amb tu.
    const seus = equipsDe(j);
    const etiqueta = seus.length > 1
      ? '<span class="equips-jug">' + esc(seus.join(' · ')) + '</span>'
      : '';

    return '<tr><td class="nom"><button type="button" class="chip" data-fitxa="' + esc(j.id) + '" style="min-height:34px">' +
        (j.dorsal ? '<b>' + esc(j.dorsal) + '</b> ' : '') + esc(j.nom) + etiqueta + '</button></td>' +
      j.dies.map((d) => {
        const te = d.carrega !== null && d.carrega !== undefined;
        /* Una casella buida vol dir "no ha contestat". El dia que era de
           baixa no és el mateix, i fins ara es veien igual. */
        return '<td class="cel' + (te ? ' plena' : ' buida') + (d.limita ? ' limita' : '') +
            (d.baixa ? ' de-baixa' : '') + '"' +
          ' style="' + (te ? colorCarrega(d.carrega, max) : '') + '"' +
          ' data-jug="' + esc(j.id) + '" data-dia="' + esc(d.data) + '">' +
          (d.baixa ? (d.baixa === 'lesio' ? '✚' : '○') : (te ? '' : (d.te_abans ? '·' : '–'))) +
          (d.molestia ? '<span class="punt-mol"></span>' : '') +
          (d.comentaris && d.comentaris.length
            ? '<span class="punt-com" title="Hi ha un comentari"></span>' : '') +
        '</td>';
      }).join('') +
      '<td class="variacio ' + (v === null ? 'neutre' : (alt ? 'alt' : (v <= -25 ? 'baix' : 'normal'))) + '"' +
        ' title="' + esc(titol) + '">' + txt + '</td></tr>';
  }).join('');

  $('#contingut').innerHTML =
    '<div style="display:flex; align-items:center; gap:8px; margin-bottom:10px">' +
      '<button type="button" class="chip" id="setm-ant">←</button>' +
      '<span class="meta" style="flex:1; text-align:center">Setmana del ' + esc(formatDia(panell.setmana)) + '</span>' +
      '<button type="button" class="chip" id="setm-seg">→</button>' +
    '</div>' +
    quiSoc + avisCopia +
    filtres +

    '<div class="card"><div class="eyebrow">Alertes actives</div>' + blocAlertes + '</div>' +
    blocBaixes(visibles) +
    blocMolesties +

    // Qui no ha contestat segueix sent útil; el percentatge no, que ja es
    // veu a la graella de sota.
    // Plegat de sèrie: la llista de noms ocupava mitja pantalla. El títol ja
    // diu quantes en falten, que si no s'hauria d'obrir cada dia només per
    // saber si val la pena obrir-lo.
    '<details class="plegable">' +
      '<summary>' +
        '<span class="eyebrow">Qui falta' + (equipPanell ? ' · ' + esc(equipPanell) : '') + '</span>' +
        '<span class="quantes' + (c.sense.length ? ' hi-ha' : '') + '">' +
          (!visibles.length
            ? 'cap jugadora'
            : (c.sense.length ? c.sense.length + ' sense resposta' : 'totes han contestat')) +
        '</span>' +
      '</summary>' +
      '<p class="meta" style="margin:12px 0 0">Dies comptats: ' +
        (diesEsperats.length
          ? diesEsperats.map((d) => esc(diaCurt(d)) + ' ' + esc(d.slice(8, 10))).join(', ')
          : 'cap encara') + '.</p>' +
      (c.sense.length
        ? '<p class="meta" style="margin:8px 0 0"><b>Sense cap resposta aquests dies:</b><br>' + esc(c.sense.join(', ')) + '</p>'
        : (visibles.length
            ? '<p class="meta" style="margin:8px 0 0">Totes han contestat algun dia.</p>'
            : '<p class="meta" style="margin:8px 0 0">Cap jugadora en aquesta vista.</p>')) +
    '</details>' +

    // El director no entra dades de cap equip — les entra qui hi és a la pista —
    // i el resum de partits és només seu.
    '<div class="accions-staff">' +
      (esDirector()
        ? '<button type="button" class="btn secundari" id="ves-resum">📊 Resum de sessions</button>' +
          (CONFIG.API_INFORMES
            ? '<button type="button" class="btn secundari" id="ves-informes">📄 Generar informes</button>'
            : '')
        : '<button type="button" class="btn secundari" id="ves-partit">🏀 Dia de partit</button>' +
          '<button type="button" class="btn secundari" id="ves-entreno">🏋️ Dia d&#39;entrenament</button>') +
      (informesEquip && informesEquip.length
        ? '<button type="button" class="btn secundari" id="ves-inf-equip">📄 Informes de l&#39;equip</button>'
        : '') +
    '</div>' +

    '<div class="card">' +
      '<div class="eyebrow">La setmana d&#39;un cop d&#39;ull</div>' +
      '<div class="graella-embolcall"><table class="graella"><thead><tr><th></th>' + capsDies +
        '<th title="Respecte la mitjana de les 3 setmanes anteriors">vs<br>normal</th></tr></thead>' +
      '<tbody>' + (files || '<tr><td class="nom">Cap jugadora</td></tr>') + '</tbody></table></div>' +
      '<p class="meta" style="margin:10px 0 0">Toca una cel·la per veure què hi ha darrere.</p>' +
      '<p class="meta" style="margin-top:10px">' +
        'Com més magenta, més càrrega. Les cel·les es comparen entre elles: la més encesa de ' +
        'tota la graella és la sessió més dura que ha fet qualsevol jugadora aquesta setmana, ' +
        'i la resta es pinten en proporció. ' +
        'Punt taronja: molèstia. Cantonada doblegada: ha escrit un comentari. ' +
        'Vora vermella: la limita. «·»: va contestar abans però no després. ' +
        '«–»: no va contestar.' +
      '</p>' +
      '<p class="meta" style="margin-top:8px">' +
        '<b>vs normal</b>: la setmana de cada jugadora comparada amb la mitjana de les seves ' +
        '3 anteriors, no amb la resta de l&#39;equip. Taronja quan supera el llindar ' +
        '(' + esc(String(panell.llindar).replace('.', ',')) + '). ' +
        '«—» vol dir que encara no té 3 setmanes de referència.' +
      '</p>' +
    '</div>' +

    '<button class="btn secundari" id="surt-staff">Sortir del panell</button>';

  [['#mes-alertes', '.alerta.extra'], ['#mes-molesties', '.molestia.extra']].forEach((parell) => {
    const boto = $(parell[0]);
    if (!boto) return;
    boto.addEventListener('click', () => {
      $$(parell[1]).forEach((x) => x.classList.remove('amagat'));
      boto.classList.add('amagat');
    });
  });

  if ($('#ves-partit')) $('#ves-partit').addEventListener('click', () => ves('#/partit-staff'));
  if ($('#ves-entreno')) $('#ves-entreno').addEventListener('click', () => ves('#/entreno-staff'));
  if ($('#ves-resum')) $('#ves-resum').addEventListener('click', () => { resum = null; ves('#/resum-partits'); });
  if ($('#ves-informes')) $('#ves-informes').addEventListener('click', () => ves('#/informes'));
  if ($('#ves-inf-equip')) $('#ves-inf-equip').addEventListener('click', () => ves('#/informes-equip'));
  demanaInformes('informesEquip', CLAUS.informesEquip, (l) => { informesEquip = l; });

  $$('#contingut [data-equip]').forEach((b) => b.addEventListener('click', () => {
    amagaDetall();
    equipPanell = b.getAttribute('data-equip');
    pintaPanell();
  }));

  // El número surt tocant la cel·la: a la graella només hi ha la forma.
  $$('#contingut td.cel[data-jug]').forEach((td) => td.addEventListener('click', () =>
    obreDetallCella(td, visibles)));

  const vesSetmana = (n) => {
    amagaDetall();
    panell = null;
    setmanaPanell = sumaDies(setmanaPanell, n);
    pintaPanell();
  };
  $('#setm-ant').addEventListener('click', () => vesSetmana(-7));
  $('#setm-seg').addEventListener('click', () => vesSetmana(7));
  $$('#contingut [data-fitxa]').forEach((b) =>
    b.addEventListener('click', () => ves('#/fitxa/' + b.getAttribute('data-fitxa'))));
  $('#surt-staff').addEventListener('click', surtDeTot);
}

/* ─────────────────────────────────────────────────────────────────────
   14b. EL QUE ESCRIU L'ENTRENADOR
   ───────────────────────────────────────────────────────────────────── */

/** Equips sobre els quals pot escriure qui ha entrat. */
function elsMeusEquips() {
  const seus = (sessio.usuari && sessio.usuari.equips) || [];
  if (seus.length) return seus;
  return panell ? equipsDelPanell() : [];
}

function blocDataIEquip(equips, equipActiu, data) {
  return '<div class="card">' +
    '<div class="camp"><label for="data-sessio">Dia</label>' +
      '<input id="data-sessio" type="date" value="' + esc(data) + '"></div>' +
    (equips.length > 1
      ? '<div class="camp" style="margin:0"><label>Equip</label><div class="multi" id="equip-sessio">' +
        equips.map((e) => '<button type="button" class="chip" data-valor="' + esc(e) + '"' +
          ' aria-pressed="' + (e === equipActiu) + '">' + esc(e) + '</button>').join('') +
        '</div></div>'
      : '<input type="hidden" id="equip-unic" value="' + esc(equips[0] || '') + '">') +
  '</div>';
}

function equipTriatALaPantalla() {
  const b = $('#equip-sessio button[aria-pressed="true"]');
  if (b) return b.getAttribute('data-valor');
  const u = $('#equip-unic');
  return u ? u.value : '';
}

/* ---- Dia de partit: minuts per jugadora ---- */

let partitStaff = null;     // el que ha tornat getPartit

/** Les jugadores que ja tenim del panell: no cal demanar-les al full. */
function jugadoresDelEquip(equip) {
  if (!panell || !panell.jugadores) return [];
  return panell.jugadores
    .filter((j) => !equip || equipsDe(j).indexOf(equip) !== -1)
    .map((j) => ({ id: j.id, nom: j.nom, dorsal: j.dorsal }));
}

function pintaPartitStaff() {
  if (!esStaff()) { ves('#/inici'); return; }
  $('#titol').textContent = 'Dia de partit';
  // El que hi hagi carregat es d'un altre dia o d'un altre equip: en entrar
  // aqui es torna a demanar, i mentrestant val mes no ensenyar-ho.
  partitStaff = null;

  const equips = elsMeusEquips();
  if (!equips.length) {
    $('#contingut').innerHTML = '<p class="buit">No tens cap equip assignat.</p>';
    return;
  }
  const equip = equipPanell && equips.indexOf(equipPanell) !== -1 ? equipPanell : equips[0];

  /* Obrir sempre amb el dia d'avui treia l'entrenador de la setmana que
     estava mirant sense dir-li-ho. Si n'esta mirant una altra, s'obre amb
     el dia d'aquella setmana on consta que es va jugar; si no en consta
     cap —un partit que encara no s'ha entrat no hi surt—, el dissabte. */
  const diesPanell = (panell && panell.dies) || [];
  let data = avuiISO();
  if (diesPanell.length && diesPanell.indexOf(data) === -1) {
    const jugats = diesPanell.filter((d) => diesDePartit()[d]);
    data = jugats.length ? jugats[jugats.length - 1]
                         : (diesPanell[5] || diesPanell[diesPanell.length - 1]);
  }

  $('#contingut').innerHTML =
    blocDataIEquip(equips, equip, data) +
    '<div id="cos-partit"></div>';

  $$('#equip-sessio .chip').forEach((b) => b.addEventListener('click', () => {
    $$('#equip-sessio .chip').forEach((x) => x.setAttribute('aria-pressed', 'false'));
    b.setAttribute('aria-pressed', 'true');
    partitStaff = null;
    pintaCosPartit();
    carregaPartit();
  }));
  $('#data-sessio').addEventListener('change', () => {
    partitStaff = null;
    pintaCosPartit();
    carregaPartit();
  });

  // Les jugadores surten ja; el que hi hagi desat arriba després.
  pintaCosPartit();
  carregaPartit();
}

function pintaCosPartit() {
  const equip = equipTriatALaPantalla();
  const trams = sessio.trams || [];
  const jugs = (partitStaff && partitStaff.jugadores) || jugadoresDelEquip(equip);
  const desat = (partitStaff && partitStaff.trams) || {};
  const sessioPrevia = (partitStaff && partitStaff.sessio) || {};

  $('#cos-partit').innerHTML =
    '<div class="card">' +
      blocEscala('valoracio-partit', 'Com ha anat el partit?', ESC_COM_HA_ANAT) +
    '</div>' +
    '<div class="card">' +
      '<div class="eyebrow">Minuts jugats</div>' +
      (jugs.length
        ? jugs.map((j) =>
            '<div class="fila-minuts">' +
              '<span class="qui">' + (j.dorsal ? '<b>' + esc(j.dorsal) + '</b> ' : '') + esc(j.nom) + '</span>' +
              '<select data-minuts="' + esc(j.id) + '">' +
                '<option value="">—</option>' +
                trams.map((t) => '<option value="' + esc(t.tram) + '"' +
                  (desat[j.id] === t.tram ? ' selected' : '') + '>' + esc(t.tram) + ' min</option>').join('') +
              '</select>' +
            '</div>').join('')
        : '<p class="meta" style="margin:0">Cap jugadora en aquest equip.</p>') +
      '<p class="meta" style="margin-top:10px">Deixa el guionet a qui no hagi jugat.' +
        (partitStaff ? '' : ' <span style="color:var(--avis)">Comprovant si aquest dia ja tenia res desat…</span>') +
      '</p>' +
    '</div>' +
    blocComentari('Com ha anat el partit? (opcional)') +
    '<button class="btn" id="desa-partit">Desar el partit</button>';

  enganxaUnicaTria('[data-escala="valoracio-partit"]');
  if (sessioPrevia.valoracio) {
    const b = $('[data-escala="valoracio-partit"] button[data-valor="' + sessioPrevia.valoracio + '"]');
    if (b) b.setAttribute('aria-pressed', 'true');
  }
  if (sessioPrevia.comentari) $('#comentari').value = sessioPrevia.comentari;

  $('#desa-partit').addEventListener('click', desaPartitStaff);
}

/**
 * Omple el que ja estigui desat al full SENSE trepitjar el que l'entrenador
 * hagi començat a triar mentre arribava: només toca el que encara és buit.
 */
function aplicaPartitDesat() {
  if (!partitStaff) return;
  const desat = partitStaff.trams || {};
  $$('#cos-partit [data-minuts]').forEach((sel) => {
    const tram = desat[sel.getAttribute('data-minuts')];
    if (tram && !sel.value) sel.value = tram;
  });

  const s = partitStaff.sessio || {};
  if (s.valoracio && !$('[data-escala="valoracio-partit"] button[aria-pressed="true"]')) {
    const b = $('[data-escala="valoracio-partit"] button[data-valor="' + s.valoracio + '"]');
    if (b) b.setAttribute('aria-pressed', 'true');
  }
  if (s.comentari && !$('#comentari').value) $('#comentari').value = s.comentari;

  // Si el full porta alguna jugadora que el panell no tenia, la pintem.
  const alaPantalla = $$('#cos-partit [data-minuts]').map((x) => x.getAttribute('data-minuts'));
  const falten = (partitStaff.jugadores || []).filter((j) => alaPantalla.indexOf(j.id) === -1);
  if (falten.length) pintaCosPartit();

  const avis = $('#cos-partit .meta span');
  if (avis) avis.remove();
}

async function carregaPartit() {
  const data = $('#data-sessio').value || avuiISO();
  const equip = equipTriatALaPantalla();
  try {
    const res = await api('getPartit', { data: data, equip: equip }, 3);
    if (!res || !res.ok) throw new Error((res && res.error) || 'Error');
    if (rutaActual().vista !== 'partit-staff') return;   // ja no hi som
    partitStaff = res.data;
    aplicaPartitDesat();
    // Una segona passada per si la resposta i un repintat s'han creuat.
    // Nomes omple el que encara es buit, aixi que repetir-ho no fa cap mal.
    setTimeout(aplicaPartitDesat, 300);
  } catch (e) {
    const avis = $('#cos-partit .meta span');
    if (avis) {
      avis.textContent = 'No s\'ha pogut mirar si ja hi havia res desat.';
      avis.style.color = 'var(--pink)';
    }
  }
}

async function desaPartitStaff() {
  const boto = $('#desa-partit');
  const data = $('#data-sessio').value || avuiISO();
  const equip = equipTriatALaPantalla();
  const valoracio = triat('[data-escala="valoracio-partit"]');

  const minuts = $$('#cos-partit [data-minuts]').map((sel) => ({
    id_jugadora: sel.getAttribute('data-minuts'),
    tram: sel.value
  })).filter((m) => m.tram);

  if (!valoracio && !minuts.length) { avisa('No hi ha res a desar', true); return; }

  boto.disabled = true;
  boto.textContent = 'Desant…';
  try {
    await api('saveSessio', { payload: {
      data: data, equip: equip, tipus: 'partit',
      valoracio: valoracio, comentari: $('#comentari').value.trim()
    } }, 3);
    await api('saveMinuts', { payload: { data: data, equip: equip, minuts: minuts } }, 3);
    avisa('Partit desat · ' + minuts.length + (minuts.length === 1 ? ' jugadora' : ' jugadores'));
    panell = null;                    // la càrrega de la setmana ha canviat
    localStorage.removeItem(CLAUS.panell);
    ves('#/panell');
  } catch (e) {
    avisa('No s\'ha pogut desar (' + String(e && e.message ? e.message : e) + ')', true);
  } finally {
    boto.disabled = false;
    boto.textContent = 'Desar el partit';
  }
}

/* ---- Dia d'entrenament ---- */

/**
 * Omple el que ja estigui desat d'aquell dia SENSE trepitjar el que
 * l'entrenador hagi comencat a triar mentre arribava la resposta.
 */
function aplicaEntrenoDesat(s) {
  if (!s) return;
  if (s.valoracio && !$('[data-escala="valoracio-entreno"] button[aria-pressed="true"]')) {
    const b = $('[data-escala="valoracio-entreno"] button[data-valor="' + s.valoracio + '"]');
    if (b) b.setAttribute('aria-pressed', 'true');
  }
  if (s.te_objectiu && !$('#objectiu button[aria-pressed="true"]')) {
    const b = $('#objectiu button[data-valor="' + (s.objectiu ? 'si' : 'no') + '"]');
    if (b) b.setAttribute('aria-pressed', 'true');
  }
  if (s.comentari && !$('#comentari').value) $('#comentari').value = s.comentari;

  const avis = $('#avis-entreno');
  if (avis) {
    avis.textContent = 'Aquest dia ja estava desat: si deses, s\'actualitza.';
    avis.style.color = 'var(--avis)';
  }
}

async function carregaEntreno() {
  const avis = $('#avis-entreno');
  if (avis) { avis.textContent = ''; }
  try {
    const res = await api('getSessio', {
      data: $('#data-sessio').value || avuiISO(),
      equip: equipTriatALaPantalla(),
      tipus: 'entrenament'
    }, 3);
    if (!res || !res.ok) throw new Error((res && res.error) || 'Error');
    if (rutaActual().vista !== 'entreno-staff') return;   // ja no hi som
    aplicaEntrenoDesat(res.data.sessio);
  } catch (e) {
    if (avis) {
      avis.textContent = 'No s\'ha pogut mirar si ja hi havia res desat.';
      avis.style.color = 'var(--pink)';
    }
  }
}

function pintaEntrenoStaff() {
  if (!esStaff()) { ves('#/inici'); return; }
  $('#titol').textContent = 'Dia d\'entrenament';

  const equips = elsMeusEquips();
  if (!equips.length) {
    $('#contingut').innerHTML = '<p class="buit">No tens cap equip assignat.</p>';
    return;
  }
  const equip = equipPanell && equips.indexOf(equipPanell) !== -1 ? equipPanell : equips[0];

  $('#contingut').innerHTML =
    blocDataIEquip(equips, equip, avuiISO()) +
    '<div class="card">' +
      blocEscala('valoracio-entreno', 'Com ha anat l\'entrenament?', ESC_COM_HA_ANAT) +
      '<div class="pregunta" style="margin-bottom:0">' +
        '<div class="q">S\'ha complert l\'objectiu?</div>' +
        '<div class="sino" id="objectiu">' +
          '<button type="button" data-valor="no" aria-pressed="false">No</button>' +
          '<button type="button" data-valor="si" aria-pressed="false">Sí</button>' +
        '</div>' +
      '</div>' +
    '</div>' +
    blocComentari('Com ha anat? (opcional)') +
    '<button class="btn" id="desa-entreno">Desar l\'entrenament</button>' +
    '<p class="meta" id="avis-entreno" style="text-align:center;margin-top:9px;min-height:18px"></p>';

  $$('#equip-sessio .chip').forEach((b) => b.addEventListener('click', () => {
    $$('#equip-sessio .chip').forEach((x) => x.setAttribute('aria-pressed', 'false'));
    b.setAttribute('aria-pressed', 'true');
  }));
  enganxaUnicaTria('[data-escala="valoracio-entreno"]');
  enganxaUnicaTria('#objectiu');
  carregaEntreno();

  // Canviant d'equip o de dia, el que hi havia triat ja no val.
  const altreDia = () => {
    $$('[data-escala="valoracio-entreno"] button').forEach((b) => b.setAttribute('aria-pressed', 'false'));
    $$('#objectiu button').forEach((b) => b.setAttribute('aria-pressed', 'false'));
    $('#comentari').value = '';
    carregaEntreno();
  };
  $$('#equip-sessio .chip').forEach((b) => b.addEventListener('click', altreDia));
  $('#data-sessio').addEventListener('change', altreDia);

  $('#desa-entreno').addEventListener('click', async () => {
    const boto = $('#desa-entreno');
    const valoracio = triat('[data-escala="valoracio-entreno"]');
    const objBoto = $('#objectiu button[aria-pressed="true"]');
    if (!valoracio) { avisa('Digues com ha anat l\'entrenament', true); return; }

    boto.disabled = true;
    boto.textContent = 'Desant…';
    try {
      await api('saveSessio', { payload: {
        data: $('#data-sessio').value || avuiISO(),
        equip: equipTriatALaPantalla(),
        tipus: 'entrenament',
        valoracio: valoracio,
        objectiu: objBoto ? objBoto.getAttribute('data-valor') === 'si' : '',
        comentari: $('#comentari').value.trim()
      } }, 3);
      avisa('Entrenament desat');
      ves('#/panell');
    } catch (e) {
      avisa('No s\'ha pogut desar (' + String(e && e.message ? e.message : e) + ')', true);
    } finally {
      boto.disabled = false;
      boto.textContent = 'Desar l\'entrenament';
    }
  });
}


/* ──────────────────────────────────────────────────────────────────
   14. RESUM DE PARTITS
   ────────────────────────────────────────────────────────────────── *
   Qui juga i quants minuts, partit a partit. Sense rival ni resultat a
   posta: això va de repartiment de minuts, no de classificació.          */

let resum = null;
let equipResum = '';

function colorMinuts(m, max) {
  const p = max > 0 ? m / max : 0;
  return "background:rgba(255,45,120," + (0.16 + p * 0.64).toFixed(2) + ");";
}

/** El full desa l'objectiu com a SI/NO. */
function esSi(v) { return String(v).trim().toUpperCase() === 'SI'; }

function caraDe(v) {
  const c = ESC_COM_HA_ANAT.filter((x) => x.v === Number(v))[0];
  return c ? c.e : '';
}

function pintaResumPartits() {
  if (!esStaff()) { ves('#/inici'); return; }
  if (!esDirector()) { ves('#/panell'); return; }
  $('#titol').textContent = 'Resum de sessions';

  if (!resum) {
    $('#contingut').innerHTML = '<p class="buit">Carregant…<br>' +
      '<span class="meta">El full sol trigar uns segons.</span></p>';
    api('getResumPartits', { n: 8 }, 3)
      .then((res) => {
        if (!res || !res.ok) throw new Error((res && res.error) || 'Error');
        if (rutaActual().vista !== 'resum-partits') return;   // ja no hi som
        resum = res.data;
        pintaResumPartits();
      })
      .catch((e) => {
        if (rutaActual().vista !== 'resum-partits') return;
        if (String(e && e.message) === 'CODI') { surtDeTot(); return; }
        $('#contingut').innerHTML = '<p class="buit">No s&#39;ha pogut carregar: ' +
          esc(String(e && e.message ? e.message : e)) + '</p>';
      });
    return;
  }

  const tots = resum.equips || [];
  if (equipResum && !tots.filter((e) => e.equip === equipResum).length) equipResum = '';
  const visibles = equipResum ? tots.filter((e) => e.equip === equipResum) : tots;

  const filtres = tots.length > 1
    ? '<div class="filtres-equip">' +
        '<button type="button" class="chip" data-eq="" aria-pressed="' + (!equipResum) + '">Tots</button>' +
        tots.map((e) => '<button type="button" class="chip" data-eq="' + esc(e.equip) + '"' +
          ' aria-pressed="' + (equipResum === e.equip) + '">' + esc(e.equip) + '</button>').join('') +
      '</div>'
    : '';

  const blocs = visibles.map((eq) => {
    if (!eq.partits.length && !(eq.entrenaments || []).length) {
      return '<div class="card"><div class="eyebrow">' + esc(eq.equip) + '</div>' +
        '<p class="meta" style="margin:0">Cap sessi\u00f3 registrada encara.</p></div>';
    }

    const maxTotal = Math.max.apply(null, eq.jugadores.map((j) => j.total).concat([1]));

    const caps = eq.partits.map((p) =>
      '<th>' + esc(diaCurt(p.data)) + '<br>' + esc(p.data.slice(8, 10) + '/' + p.data.slice(5, 7)) +
        '<br><span class="cara">' + caraDe(p.valoracio) + '</span></th>').join('');

    const files = eq.jugadores.map((j) =>
      '<tr><td class="nom"><button type="button" class="chip" data-fitxa="' + esc(j.id) + '"' +
          ' style="min-height:34px">' +
          (j.dorsal ? '<b>' + esc(j.dorsal) + '</b> ' : '') + esc(j.nom) + '</button></td>' +
        j.minuts.map((m, i) =>
          '<td class="cel' + (m ? ' plena' : ' buida') + '"' +
            ' style="' + (m ? colorMinuts(m.minuts, eq.maxim) : '') + '"' +
            ' title="' + esc(eq.partits[i].data) + (m ? ' &middot; ' + esc(m.tram) + ' min' : '') + '">' +
            (m ? esc(String(m.minuts)) : '–') + '</td>').join('') +
        '</tr>').join('');

    // El total fora de la taula: amb vuit partits la graella ja no hi cap a
    // la pantalla, i és justament el total el que no s'ha d'anar a buscar.
    const totals = eq.jugadores.map((j) =>
      '<div class="fila-min">' +
        '<span class="qui">' + (j.dorsal ? '<b>' + esc(j.dorsal) + '</b> ' : '') + esc(j.nom) + '</span>' +
        '<span class="bar"><i style="width:' + Math.round((j.total / maxTotal) * 100) + '%"></i></span>' +
        '<span class="tot">' + esc(String(j.total)) + '′ <span class="quants">' +
          j.jugats + '/' + eq.partits.length + '</span></span>' +
      '</div>').join('');

    // Del mes nou al mes antic, com els entrenaments: el que interessa
    // es l'ultim partit, no el primer de la temporada.
    const comentaris = eq.partits.filter((p) => p.comentari).slice().reverse();

    // El que han anat escrivint els entrenadors cada dia d'entrenament.
    const entrenos = (eq.entrenaments || []).slice().reverse();
    const blocEntrenos = entrenos.length
      ? '<div class="eyebrow" style="margin-top:' + (eq.partits.length ? '16' : '0') + 'px">Entrenaments</div>' +
        entrenos.map((e) =>
          '<div class="molestia">' +
            '<span class="qui">' + esc(diaCurt(e.data)) + ' ' + esc(formatDia(e.data)) + ' ' +
              caraDe(e.valoracio) +
              (e.objectiu ? ' &middot; objectiu ' + (esSi(e.objectiu) ? 'sí' : 'no') : '') +
            '</span>' +
            (e.comentari ? '<span class="on">' + esc(e.comentari) + '</span>' : '') +
            (e.responsable ? '<span class="quan">' + esc(e.responsable) + '</span>' : '') +
          '</div>').join('')
      : '';

    // Un equip pot tenir entrenaments i encara cap partit: llavors la graella
    // de minuts no te res a dir i val mes no ensenyar-la.
    const blocPartits = eq.partits.length
      ? '<div class="eyebrow">' + esc(eq.equip) + ' &middot; ' +
          (eq.partits.length === 1 ? 'últim partit' : 'últims ' + eq.partits.length + ' partits') + '</div>' +
        '<div class="graella-embolcall"><table class="graella minuts"><thead><tr><th></th>' +
          caps + '</tr></thead><tbody>' + files + '</tbody></table></div>' +
        '<p class="meta" style="margin-top:10px">' +
          'Cada cel·la són els minuts d&#39;aquell partit (el punt mitjà del tram que va ' +
          'posar l&#39;entrenador/a). «–» vol dir que no va jugar. ' +
          'La cara de sobre la data és com va dir el cos tècnic que havia anat el partit.' +
        '</p>' +
        '<div class="eyebrow" style="margin-top:16px">Minuts totals</div>' +
        '<div class="barres-min">' + totals + '</div>' +
        '<p class="meta" style="margin-top:10px">' +
          'De més a menys minuts, i al costat en quants dels ' + eq.partits.length + ' partits ha jugat.' +
        '</p>' +
        (comentaris.length
          ? '<div class="eyebrow" style="margin-top:16px">Què es va dir de cada partit</div>' +
            comentaris.map((p) =>
              '<div class="molestia"><span class="qui">' + esc(diaCurt(p.data)) + ' ' +
                esc(formatDia(p.data)) + ' ' + caraDe(p.valoracio) + '</span>' +
                '<span class="on">' + esc(p.comentari) + '</span></div>').join('')
          : '')
      : '<div class="eyebrow">' + esc(eq.equip) + '</div>' +
        '<p class="meta" style="margin:0 0 4px">Cap partit registrat encara.</p>';

    return '<div class="card">' + blocPartits + blocEntrenos + '</div>';
  }).join('');

  $('#contingut').innerHTML =
    filtres +
    (blocs || '<p class="buit">Encara no hi ha cap sessió registrada.</p>') +
    '<button class="btn secundari" id="torna-panell">Tornar al panell</button>';

  $$('#contingut [data-eq]').forEach((b) => b.addEventListener('click', () => {
    equipResum = b.getAttribute('data-eq');
    pintaResumPartits();
  }));
  $$('#contingut [data-fitxa]').forEach((b) =>
    b.addEventListener('click', () => ves('#/fitxa/' + b.getAttribute('data-fitxa'))));
  $('#torna-panell').addEventListener('click', () => ves('#/panell'));
}


function pintaFitxa(id) {
  if (!esStaff()) { ves('#/inici'); return; }
  $('#titol').textContent = 'Fitxa';
  $('#contingut').innerHTML = '<p class="buit">Carregant…</p>';

  api('getJugadora', { id: id, n_setmanes: 8 }, 3).then((res) => {
    if (!res || !res.ok) throw new Error((res && res.error) || 'Error');
    if (rutaActual().vista !== 'fitxa') return;   // ja no hi som
    const d = res.data;
    const sostre = Math.max.apply(null, d.setmanes.map((s) => s.carrega).concat([1]));

    const serie = (camp, titol, maxim) =>
      '<div class="card"><div class="eyebrow">' + titol + '</div><div class="barres">' +
        d.setmanes.map((s) =>
          '<span class="b"><i style="height:' +
          (s[camp] === null ? 0 : Math.round((s[camp] / maxim) * 100)) + '%"></i>' +
          '<span>' + formatDia(s.setmana).slice(0, 5) + '</span></span>').join('') +
      '</div><p class="meta" style="margin-top:8px">' +
      d.setmanes.map((s) => (s[camp] === null ? '—' : String(s[camp]).replace('.', ','))).join(' · ') +
      '</p></div>';

    $('#contingut').innerHTML =
      '<p class="hola" style="margin-bottom:2px">' + esc(d.jugadora.nom) + '</p>' +
      '<p class="meta" style="margin:0 0 14px">' + esc(d.jugadora.equip || '') +
        (d.jugadora.dorsal ? ' · dorsal ' + esc(d.jugadora.dorsal) : '') + '</p>' +

      serie('carrega', 'Càrrega setmanal', sostre) +
      serie('fatiga', 'Cansament mitjà (1–5)', 5) +
      serie('son', 'Son mitjà (1–5)', 5) +

      (d.comentaris && d.comentaris.length
        ? '<div class="card">' +
            '<div class="eyebrow">El que ha escrit ella</div>' +
            d.comentaris.map((c) =>
              '<div style="padding:8px 0; border-bottom:1px solid var(--line)">' +
                '<b>' + esc(formatDia(c.data)) + '</b> · ' +
                esc(MOMENTS[c.moment] || c.moment) +
                (c.te_molestia ? ' · <span style="color:var(--avis)">amb molèstia</span>' : '') +
                '<br><span class="meta">' + esc(c.text) + '</span>' +
              '</div>').join('') +
          '</div>'
        : '') +

      '<div class="card">' +
        '<div class="eyebrow">Molèsties registrades</div>' +
        (d.molesties.length
          ? d.molesties.map((m) =>
              '<div style="padding:8px 0; border-bottom:1px solid var(--line)">' +
                '<b>' + esc(formatDia(m.data)) + '</b> · ' + esc(m.zona || 'zona sense indicar') +
                (m.dolor !== '' && m.dolor !== null ? ' · dolor ' + esc(m.dolor) + '/10' : '') +
                (m.limita ? ' · <span style="color:var(--vermell); font-weight:700">limita</span>' : '') +
                (m.comentari ? '<br><span class="meta">' + esc(m.comentari) + '</span>' : '') +
              '</div>').join('')
          : '<p class="meta" style="margin:0">Cap molèstia registrada.</p>') +
      '</div>';
  }).catch((e) => {
    $('#contingut').innerHTML = '<p class="buit">No s\'ha pogut carregar: ' +
      esc(String(e && e.message ? e.message : e)) + '</p>';
  });
}

/* ──────────────────────────────────────────────────────────────────
   15. GENERAR INFORMES
   ────────────────────────────────────────────────────────────────── *
   Només el director. La comprovació de debò no és aquesta: la fa el
   projecte dels informes contra la pestanya Usuaris. Amagar un botó no
   protegeix res.                                                        */

let equipsInformes = null;
let equipInforme = '';
let periodeInforme = 'ultims';
let treballant = false;

const PERIODES = [
  ['ultims', 'Els últims 30 dies'],
  ['mes', 'Aquest mes, fins avui'],
  ['mesanterior', 'El mes passat sencer']
];

function pintaInformes() {
  if (!esStaff()) { ves('#/inici'); return; }
  if (!esDirector() || !CONFIG.API_INFORMES) { ves('#/panell'); return; }
  // Curt a posta: la barra retalla els títols llargs amb punts suspensius.
  $('#titol').textContent = 'Informes';

  if (!equipsInformes) {
    $('#contingut').innerHTML = '<p class="buit">Carregant…</p>';
    apiInformes('equips', {})
      .then((d) => {
        if (rutaActual().vista !== 'informes') return;
        equipsInformes = d.equips || [];
        pintaInformes();
      })
      .catch((e) => {
        if (rutaActual().vista !== 'informes') return;
        if (String(e && e.message) === 'CODI') { codiCaducat(); return; }
        $('#contingut').innerHTML = '<p class="buit">No s&#39;ha pogut connectar: ' +
          esc(String(e && e.message ? e.message : e)) + '</p>';
      });
    return;
  }

  const xips = equipsInformes.map((e) =>
    '<button type="button" class="chip" data-eq="' + esc(e) + '"' +
      ' aria-pressed="' + (equipInforme === e) + '">' + esc(e) + '</button>').join('');

  const opcions = PERIODES.map((p) =>
    '<option value="' + p[0] + '"' + (periodeInforme === p[0] ? ' selected' : '') + '>' +
      esc(p[1]) + '</option>').join('');

  $('#contingut').innerHTML =
    '<div class="card">' +
      '<div class="eyebrow">Equip</div>' +
      // Aquí no poden quedar amagats a la dreta: triar l'equip és obligatori.
      '<div class="filtres-equip" style="flex-wrap:wrap">' + xips + '</div>' +
      '<div class="eyebrow" style="margin-top:14px">Període</div>' +
      '<div class="camp" style="margin-bottom:0">' +
        '<select id="periode-inf">' + opcions + '</select>' +
      '</div>' +
    '</div>' +

    (equipInforme
      ? ''
      : '<p class="meta" style="margin:0 0 12px">Tria un equip per continuar.</p>') +

    // Els dos amb el mateix pes: si un fos magenta semblaria que és l'únic
    // que es pot tocar, i tots dos fan la mateixa feina per a públics diferents.
    '<button type="button" class="btn secundari" id="fes-families"' +
      (equipInforme ? '' : ' disabled') + '>Informes per a les famílies</button>' +
    '<p class="meta" style="margin:8px 0 20px">Un PDF per jugadora, per enviar a casa. ' +
      'No hi surt res del que escriuen elles en text lliure.</p>' +

    '<button type="button" class="btn secundari" id="fes-equip"' +
      (equipInforme ? '' : ' disabled') + '>Informe per a l&#39;equip tècnic</button>' +
    '<p class="meta" style="margin:8px 0 20px">Un sol PDF amb alertes, càrregues i comentaris. ' +
      'És d&#39;ús intern.</p>' +

    '<div id="estat-inf"></div>' +
    '<button class="btn secundari" id="torna-panell">Tornar al panell</button>';

  $$('#contingut [data-eq]').forEach((b) => b.addEventListener('click', () => {
    equipInforme = b.getAttribute('data-eq');
    pintaInformes();
  }));
  $('#periode-inf').addEventListener('change', (ev) => { periodeInforme = ev.target.value; });
  $('#fes-families').addEventListener('click', () => generaInformes('families'));
  $('#fes-equip').addEventListener('click', () => generaInformes('equip'));
  $('#torna-panell').addEventListener('click', () => ves('#/panell'));
}

function generaInformes(accio) {
  if (treballant || !equipInforme) return;
  treballant = true;
  $$('#contingut button').forEach((b) => { b.disabled = true; });

  $('#estat-inf').innerHTML = '<div class="card"><p style="margin:0">Generant…</p>' +
    '<p class="meta" style="margin:6px 0 0">Sol trigar entre mig minut i un minut. Deixa la ' +
    'pantalla oberta. Si es talla, pots tornar-hi: els informes se substitueixen, no es dupliquen.</p></div>';

  apiInformes(accio, { equip: equipInforme, periode: periodeInforme })
    .then((d) => {
      if (rutaActual().vista !== 'informes') return;
      $('#estat-inf').innerHTML = '<div class="card">' +
        '<div class="eyebrow">Fet</div>' + resultatInformes(accio, d) + '</div>';
    })
    .catch((e) => {
      if (rutaActual().vista !== 'informes') return;
      if (String(e && e.message) === 'CODI') { codiCaducat(); return; }
      $('#estat-inf').innerHTML = '<div class="card"><p style="margin:0;color:var(--avis)">' +
        'No ha anat: ' + esc(String(e && e.message ? e.message : e)) + '</p></div>';
    })
    .then(() => {
      treballant = false;
      if (rutaActual().vista === 'informes') {
        $$('#contingut button').forEach((b) => { b.disabled = false; });
      }
    });
}

function resultatInformes(accio, d) {
  if (accio === 'equip') {
    return '<p style="margin:0 0 12px">Informe de <b>' + esc(equipInforme) + '</b> (' +
      esc(d.periode || '') + ') desat al Drive.</p>' + enllac(d.fitxer, 'Obrir el PDF');
  }

  return '<p style="margin:0 0 12px"><b>' + d.fets + '</b> informes de ' + d.total +
      ' jugadores del ' + esc(equipInforme) + ' (' + esc(d.periode || '') + ').</p>' +
    enllac(d.carpeta, 'Obrir la carpeta al Drive') +
    ((d.sense || []).length
      ? '<p class="meta" style="margin:12px 0 0"><b>Sense cap registre aquests dies</b> ' +
        '(no se&#39;ls ha fet informe):<br>' + esc(d.sense.join(', ')) + '</p>'
      : '');
}

/** Un enllaç amb cara de botó: això s'ha de poder tocar amb el dit. */
/* ─────────────────────────────────────────────────────────────────────
   15 bis. ELS INFORMES, A QUI SON
   ─────────────────────────────────────────────────────────────────────

   La jugadora veu els seus i l'entrenador els del seu equip, cadascú amb el
   codi amb què ja ha entrat. Qui pot veure què es decideix al full, no aquí:
   amagar un botó no protegeix res.

   Mentre els interruptors del Config estiguin apagats, el full torna una
   llista buida i no apareix res enlloc. */

let meusInformes = null;      // null = encara no s'ha demanat mai
let informesEquip = null;
let demanats = {};

/**
 * Demana la llista un sol cop per obertura de l'app, sense fer esperar
 * ningú: es pinta el que hi ha a la còpia i, quan arriba la resposta, es
 * repinta. Si falla, no es diu res: una pantalla que no hi havia de ser no
 * ha de treure cap error.
 */
function demanaInformes(accio, clau, desa) {
  if (!CONFIG.API_INFORMES) return;
  const vista = rutaActual().vista;
  if (demanats[accio]) return;
  demanats[accio] = true;

  apiInformes(accio, {})
    .then((d) => {
      const llista = (d && d.actiu) ? (d.informes || []) : [];
      desa(llista);
      guarda(clau, llista);
      if (rutaActual().vista === vista) {
        if (vista === 'inici') pintaInici();
        else if (vista === 'panell') pintaPanell();
      }
    })
    .catch(() => {});
}

/** La còpia de l'última vegada, per no haver d'esperar en tornar a obrir. */
function informesDeCopia(clau) {
  const l = llegeix(clau, null);
  return Array.isArray(l) ? l : null;
}


function pintaElMeuInforme() {
  if (esStaff()) { ves('#/panell'); return; }
  $('#titol').textContent = 'El meu informe';

  if (meusInformes === null) meusInformes = informesDeCopia(CLAUS.informes);
  const l = meusInformes || [];

  $('#contingut').innerHTML =
    '<div class="card">' +
      '<div class="eyebrow">Per a tu i per a casa</div>' +
      '<p class="meta" style="margin:8px 0 0">Un resum del que has anat enviant: ' +
      'com has dormit, com has arribat als entrenaments, la c&agrave;rrega que has fet i ' +
      'les mol&egrave;sties que has dit que tenies.</p>' +
      '<p class="meta" style="margin:8px 0 0">El que escrius als comentaris ' +
      '<b>no hi surt</b>: aix&ograve; ho dius al cos t&egrave;cnic.</p>' +
    '</div>' +
    (l.length
      ? l.map((x, i) =>
          '<div class="card">' +
            '<div class="eyebrow">' + (i === 0 ? 'L&rsquo;&uacute;ltim' : 'Anterior') + '</div>' +
            '<p style="margin:6px 0 12px; font-weight:600">' + esc(x.titol || '') + '</p>' +
            '<button type="button" class="btn secundari" data-inf="' + esc(x.id) + '">' +
              'Obrir l&rsquo;informe</button>' +
            '<p class="meta avis-inf amagat" style="margin:10px 0 0"></p>' +
          '</div>').join('')
      : '<p class="buit">Encara no te n&#39;han preparat cap.</p>');

  enganxaBaixades();
}


function pintaInformesEquip() {
  if (!esStaff()) { ves('#/inici'); return; }
  $('#titol').textContent = 'Informes';

  if (informesEquip === null) informesEquip = informesDeCopia(CLAUS.informesEquip);
  const l = informesEquip || [];

  $('#contingut').innerHTML =
    '<div class="card">' +
      '<div class="eyebrow">&Uacute;s intern</div>' +
      '<p class="meta" style="margin:8px 0 0">Aquests informes porten el que les ' +
      'jugadores escriuen als comentaris. No s&oacute;n per enviar a les fam&iacute;lies.</p>' +
    '</div>' +
    (l.length
      ? l.map((x) =>
          '<div class="card">' +
            '<div class="eyebrow">' + esc(x.equip || '') + '</div>' +
            '<p style="margin:6px 0 12px; font-weight:600">' + esc(x.titol || '') + '</p>' +
            '<button type="button" class="btn secundari" data-inf="' + esc(x.id) + '">' +
              'Obrir l&rsquo;informe</button>' +
            '<p class="meta avis-inf amagat" style="margin:10px 0 0"></p>' +
          '</div>').join('')
      : '<p class="buit">Encara no n&#39;hi ha cap de generat.</p>');

  enganxaBaixades();
}


function enganxaBaixades() {
  $$('#contingut [data-inf]').forEach((b) =>
    b.addEventListener('click', () => baixaInforme(b)));
}


/**
 * Porta el PDF i el deixa a punt.
 *
 * El full triga uns segons a respondre, i quan arriba ja no som dins del
 * toc de la jugadora: el navegador no es fia d'una descàrrega que no surt
 * d'un gest seu i la pot bloquejar sense dir res. Per això el botó es
 * converteix en un enllaç de debò, que ella toca. S'intenta obrir sol, i
 * si el navegador no ho permet, l'enllaç es queda a la pantalla.
 */
async function baixaInforme(boto) {
  const card = boto.parentNode;
  const avis = card.querySelector('.avis-inf');
  boto.disabled = true;
  boto.textContent = 'Preparant\u2026';
  avis.classList.add('amagat');

  try {
    const d = await apiInformes('baixaInforme', { id: boto.getAttribute('data-inf') });
    const nom = d.nom || 'Informe.pdf';
    const bytes = bytesDePdf(d.pdf);
    const fitxer = new File([bytes], nom, { type: 'application/pdf' });
    const url = urlDePdf(fitxer);

    const a = document.createElement('a');
    a.className = 'btn secundari';
    a.href = url;
    a.download = nom;
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = 'Obrir l\u2019informe';
    card.replaceChild(a, boto);

    /* Compartir des del visor del m\u00f2bil comparteix l'adre\u00e7a del blob, que
       no val res fora de l'app: ni te la pots enviar a tu mateix. Per desar
       el PDF de deb\u00f2 cal passar-li el fitxer, i aix\u00f2 el m\u00f2bil nom\u00e9s ho
       accepta dins d'un toc. Per sort el segon toc ja hi \u00e9s. */
    /* El boto surt sempre que el mobil sapiga compartir. Abans es demanava
       permis a canShare(), i al telefon del director deia que no al fitxer
       de debo mentre deia que si a les quatre proves: no es de fiar. Qui
       mana de debo es la crida, i si falla ja ho direm. */
    const potDesar = !!navigator.share;

    // Si canShare accepta alguna versio del nom, aquella; si no, el de
    // debo igualment, que la seva opinio ja hem vist que val poc.
    const aprovat = fitxerCompartible(bytes, nom);

    if (potDesar) {
      const quin = aprovat || fitxer;
      const desa = document.createElement('button');
      desa.type = 'button';
      desa.className = 'btn secundari';
      desa.style.marginTop = '8px';
      desa.textContent = 'Desar o enviar';
      desa.addEventListener('click', () => {
        // Sense títol ni text: Safari només accepta el fitxer sol, i amb
        // res més al costat la crida pot fallar. I un sol intent: un segon
        // ja cauria fora del toc i el mòbil tampoc no el deixaria passar.
        navigator.share({ files: [quin] }).catch((err) => {
          if (String(err && err.name) === 'AbortError') return;   // l'ha tancat ell
          avis.innerHTML = aPdf();
        });
      });
      a.parentNode.insertBefore(desa, a.nextSibling);
    }

    avis.innerHTML = 'Si no s&#39;obre sol, toca <b>Obrir l&rsquo;informe</b>.' +
      (potDesar
        ? ' Per desar-lo al m&ograve;bil o enviar-lo, fes servir <b>Desar o enviar</b>.'
        : ' ' + aPdf());
    avis.classList.remove('amagat');
    a.click();
  } catch (e) {
    boto.disabled = false;
    boto.textContent = 'Obrir l\u2019informe';
    if (String(e && e.message) === 'CODI') { codiCaducat(); return; }
    avis.textContent = 'No s\u2019ha pogut obrir: ' +
      String(e && e.message ? e.message : e);
    avis.classList.remove('amagat');
  }
}


/**
 * El camí de reserva, que és de l'iPhone i no nostre.
 *
 * Obrint l'informe i compartint-lo, l'iOS envia l'enllaç i no el PDF. Té
 * una opció per canviar-ho, però està amagada i ningú no la trobaria sol.
 */
function aPdf() {
  return 'Per desar-lo o enviar-lo des del visor, toca <b>Opcions</b> a dalt ' +
    'del full de compartir i tria <b>PDF</b>. Si no, nom&eacute;s s&rsquo;envia ' +
    'l&rsquo;enlla&ccedil;, que no val fora de l&rsquo;app.';
}


/**
 * El fitxer tal com el mòbil l'accepta, o null si no n'accepta cap.
 *
 * Safari pot dir que no a un fitxer pel nom: el de l'equip porta accent i
 * parèntesis. Si rebutja el de debò, es torna a provar amb el nom net.
 * Val més que la família desi un «Informe equip U17 us intern.pdf» que no
 * pas que no pugui desar res.
 */
function fitxerCompartible(bytes, nom) {
  const mira = (quin) => {
    if (!navigator.canShare) return null;
    try {
      const f = new File([bytes], quin, { type: 'application/pdf' });
      return navigator.canShare({ files: [f] }) ? f : null;
    } catch (_) { return null; }
  };
  return mira(nom) || mira(nomNet(nom));
}

/** Sense accents, sense parèntesis i sense res que no sigui de tota la vida. */
function nomNet(nom) {
  const net = String(nom || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9 .\-_]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return net.length > 4 ? net : 'Informe.pdf';
}


/** El base64 que arriba del full, convertit en els bytes del PDF. */
function bytesDePdf(base64) {
  const bin = atob(base64 || '');
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/** Una adreça que el mòbil pot obrir, a partir del fitxer. */
function urlDePdf(fitxer) {
  const url = URL.createObjectURL(fitxer);
  // Mitja hora de marge i fora: si no, el PDF es queda a la memòria del
  // mòbil fins que es tanca l'app.
  setTimeout(() => URL.revokeObjectURL(url), 30 * 60 * 1000);
  return url;
}


function enllac(url, text) {
  if (!url) return '';
  return '<a class="btn secundari" href="' + esc(url) + '" target="_blank" rel="noopener">' +
    esc(text) + '</a>';
}

/* ─────────────────────────────────────────────────────────────────────
   16. ARRENCADA
   ───────────────────────────────────────────────────────────────────── */

async function arrenca() {
  sessio = Object.assign(
    { codi: '', tipus: '', jugadora: null, usuari: null, tipus_sessio: [], trams: [] },
    llegeix(CLAUS.sessio, {}) || {});
  jo = sessio.jugadora;
  meus = llegeix(CLAUS.meus, []) || [];
  pendents = llegeix(CLAUS.pendents, []) || [];

  $('#form-codi').addEventListener('submit', entraAmbCodi);
  $('#enrere').addEventListener('click', () => {
    const r = rutaActual();
    if (r.vista === 'fitxa' || r.vista === 'partit-staff' || r.vista === 'entreno-staff' ||
        r.vista === 'planificar') ves('#/panell');
    else if (r.vista === 'dia') ves('#/planificar');
    else if (r.vista === 'alerta') ves('#/panell');
    else if (['abans', 'despres', 'partit', 'resum'].indexOf(r.vista) !== -1) ves('#/inici');
    else if (history.length > 1) history.back();
    else ves(esStaff() ? '#/panell' : '#/inici');
  });
  $('#estat-sync').addEventListener('click', () => sincronitza(true));
  $('#tema').addEventListener('click', () => {
    posaTema(temaTriat() === 'clar' ? 'fosc' : 'clar');
    avisa(temaTriat() === 'clar' ? 'Fons clar' : 'Fons fosc');
  });
  window.addEventListener('hashchange', ruta);
  window.addEventListener('online', () => sincronitza());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    sincronitza();
    // El "fet" de les rajoles és d'avui. Si l'app s'ha quedat oberta tota la
    // nit, en tornar-hi encara mostraria el d'ahir.
    if (jo && rutaActual().vista === 'inici') pintaInici();
  });

  if (sessio.codi) {
    obreApp(esStaff() ? '#/panell' : '#/inici');
    sincronitza();
  } else {
    pintaEntrada();
  }

  if (!CONFIG.API_URL) {
    $('#codi-error').textContent = 'Falta enganxar la URL de l&#39;Apps Script a CONFIG.API_URL.';
  }

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('service-worker.js'));
  }
}

arrenca();
