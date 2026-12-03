/* ═══════════════════════════════════════════════════════════════════
   Còpia de proves · planificació d'entrenaments
   ═══════════════════════════════════════════════════════════════════

   Això NO és l'app de les jugadores. És una maqueta que ensenya com
   l'entrenador muntaria la setmana, confirmaria l'entrenament del dia i
   veuria com ha anat de debò.

   Tres coses que la fan inofensiva:
     · no registra cap service worker, o sigui que no es queda instal·lada;
     · no hi ha cap CONFIG ni cap crida a l'API: no toca el full;
     · tot el que s'hi fa viu a la memòria i desapareix en tancar.

   Quan s'acabi la prova, s'esborra la carpeta i no queda res.          */

(function () {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const esc = (t) => String(t == null ? '' : t)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  /* ─────────────────────────────────────────────────────────────────
     El catàleg

     'pes' és quant pesa un minut d'aquest exercici, a la MATEIXA escala
     de 0 a 10 que fan servir les jugadores per dir la duresa. Per això
     després es poden comparar: la càrrega prevista dividida pels minuts
     dóna una duresa equivalent.

     Els números són inventats per a la prova. Els de debò els hauria de
     posar el club i després calibrar-los amb les dades.
     ───────────────────────────────────────────────────────────────── */
  /* ──────────────────────────────────────────────────────────────────
     EL CATÀLEG, tal com el va passar el director esportiu.

     Cada exercici és d'un bloc, i el nom tot sol NO identifica res: "Mitja
     pista" surt a set blocs diferents. L'identificador és el bloc més
     l'exercici, i a la pantalla sempre es mostren tots dos junts.

     pes  = la càrrega per minut (la columna "Carrega" del full).
     comp = quant se suma al pes si l'entrenador marca l'exercici com a
            competitiu. 0 vol dir que aquell exercici no pot ser-ho.
     ────────────────────────────────────────────────────────────────── */
  const BLOCS = [
    { id: 'esc', nom: 'Escalfament', items: [
      { id: 'esc1', nom: 'Fora pista',      pes: 1 },
      { id: 'esc2', nom: 'Joc a pista',     pes: 3 },
      { id: 'esc3', nom: 'Tec-tac bàsic',   pes: 4 }]},
    { id: 'tir', nom: 'Tir', items: [
      { id: 'tir1', nom: 'Volum estàtic',     pes: 2 },
      { id: 'tir2', nom: 'Volum en moviment', pes: 3 },
      { id: 'tir3', nom: 'Tir competitiu',    pes: 5 }]},
    { id: 'tio', nom: 'Tècnica individual · atac', items: [
      { id: 'tio1', nom: '1 esforç',      pes: 5,  comp: 2 },
      { id: 'tio2', nom: '2-3 esforços',  pes: 6,  comp: 2 },
      { id: 'tio3', nom: 'Continuat',     pes: 9,  comp: 2 }]},
    { id: 'tid', nom: 'Tècnica individual · defensa', items: [
      { id: 'tid1', nom: '1 esforç',      pes: 6,  comp: 2 },
      { id: 'tid2', nom: '2-3 esforços',  pes: 8,  comp: 2 },
      { id: 'tid3', nom: 'Continuat',     pes: 10, comp: 2 }]},
    { id: '1x1', nom: '1x1', items: [
      { id: 'u1', nom: 'Mitja pista',        pes: 7,  comp: 2 },
      { id: 'u2', nom: 'Pista completa',     pes: 9,  comp: 2 },
      { id: 'u3', nom: 'Més de 2 esforços',  pes: 14, comp: 2 }]},
    { id: '2x2', nom: '2x2', items: [
      { id: 'd1', nom: 'Mitja pista',      pes: 10, comp: 2 },
      { id: 'd2', nom: 'Pistes reduïdes',  pes: 11, comp: 2 },
      { id: 'd3', nom: '2x0 + oposició',   pes: 12, comp: 2 },
      { id: 'd4', nom: 'Continuat',        pes: 14, comp: 2 }]},
    { id: '3x3', nom: '3x3', items: [
      { id: 't1', nom: 'Mitja pista',      pes: 11, comp: 2 },
      { id: 't2', nom: 'Pistes reduïdes',  pes: 12, comp: 2 },
      { id: 't3', nom: '3x0 + oposició',   pes: 13, comp: 2 },
      { id: 't4', nom: 'Continuat',        pes: 15, comp: 2 }]},
    { id: '4x4', nom: '4x4', items: [
      { id: 'q1', nom: 'Mitja pista',      pes: 12, comp: 3 },
      { id: 'q2', nom: 'Pistes reduïdes',  pes: 14, comp: 3 },
      { id: 'q3', nom: '4x0 + oposició',   pes: 15, comp: 3 },
      { id: 'q4', nom: 'Continuat',        pes: 17, comp: 3 }]},
    { id: '5x5', nom: '5x5', items: [
      { id: 'c1', nom: 'Mitja pista',      pes: 12, comp: 4 },
      { id: 'c2', nom: 'Pistes reduïdes',  pes: 15, comp: 4 },
      { id: 'c3', nom: '5x0 + oposició',   pes: 16, comp: 4 },
      { id: 'c4', nom: 'Continuat',        pes: 20, comp: 4 }]},
    { id: 'sup1', nom: 'Superioritats +1', items: [
      { id: 's11', nom: 'Mitja pista',     pes: 10, comp: 3 },
      { id: 's12', nom: 'Pistes reduïdes', pes: 12, comp: 3 },
      { id: 's13', nom: 'Continuat',       pes: 15, comp: 3 }]},
    { id: 'sup2', nom: 'Superioritats +2', items: [
      { id: 's21', nom: 'Mitja pista',     pes: 9,  comp: 3 },
      { id: 's22', nom: 'Pistes reduïdes', pes: 11, comp: 3 },
      { id: 's23', nom: 'Continuat',       pes: 14, comp: 3 }]}
  ];

  /* Índex pla, per poder buscar un exercici pel seu id sense recórrer els
     blocs cada vegada. Cada exercici es queda sabent de quin bloc és. */
  const EXERCICIS = {};
  BLOCS.forEach(function (b) {
    b.items.forEach(function (it) {
      EXERCICIS[it.id] = { id: it.id, nom: it.nom, pes: it.pes, comp: it.comp || 0,
                           bloc: b.id, blocNom: b.nom };
    });
  });

  /* Els minuts que es posen en afegir un exercici. El full no en porta, i
     val més un número rodó per a tots que no pas inventar-ne un per
     exercici: es puja i baixa amb els botons. */
  const MIN_DEFECTE = 10;

  /* El pes mitjà que es considera una sessió de 10 sobre 10. Serveix per
     passar la càrrega prevista (pes × minuts, en unitats del full) a la
     mateixa escala de 0 a 10 que fan servir les jugadores, perquè es puguin
     comparar. És L'ÚNIC número d'aquí que no surt del full del DT: 14 vol
     dir que una sessió sencera de 3x3/4x4 continuat seria un 10. Aquest és
     el número que s'anirà ajustant amb el que diguin elles. */
  const PES_DE_10 = 14;

  /* Les tres setmanes d'abans, ja confirmades: serveixen per al resum i per
     tenir amb què comparar la que s'està plantejant. Els minuts van per
     bloc, que és l'agrupació que ja porta el full. */
  const HISTORIC = [
    { et: '9 – 15 nov',  car: 1440, sentida: 1670,
      blocs: { esc: 30, tir: 34, tio: 24, tid: 12, '2x2': 27, '3x3': 30, '5x5': 38, sup1: 15 } },
    { et: '16 – 22 nov', car: 1520, sentida: 1640,
      blocs: { esc: 30, tir: 24, tio: 12, tid: 24, '1x1': 12, '3x3': 30, '4x4': 32, '5x5': 36 } },
    { et: '23 – 29 nov', car: 1120, sentida: 1320,
      blocs: { esc: 20, tir: 24, tio: 12, tid: 12, '2x2': 15, '3x3': 15, '5x5': 20, sup2: 12 } }
  ];

  /* L'última sessió confirmada: és el que copia el botó de repetir. */
  const ULTIM = [
    { id: 'esc2', min: 10 },
    { id: 'tir2', min: 12 },
    { id: 'tio2', min: 12 },
    { id: 't1',   min: 15, comp: true },
    { id: 'c1',   min: 18 }
  ];

  const MITJANA_PREVIA = 1360;

  /* Som divendres 4: dilluns i dimecres ja estan confirmats, avui encara no.
     Abans "avui" era dilluns i la graella ensenyava dimecres i divendres ja
     fets, cosa que amb el bloc d'avui a dalt de tot quedava a la vista. */
  const SETMANA = [
    { dia: 'dl', num: 30, llarg: 'Dilluns 30 de novembre', estat: 'fet',
      tasques: copia(ULTIM) },
    { dia: 'dm', num: 1, llarg: 'Dimarts 1 de desembre', estat: 'cap', tasques: [] },
    { dia: 'dc', num: 2, llarg: 'Dimecres 2 de desembre', estat: 'fet', tasques: [
      { id: 'esc2', min: 10 }, { id: 'tir1', min: 12 }, { id: 'tid2', min: 12 },
      { id: 'd1', min: 15, comp: true }, { id: 'q1', min: 16 }] },
    { dia: 'dj', num: 3, llarg: 'Dijous 3 de desembre', estat: 'cap', tasques: [] },
    { dia: 'dv', num: 4, llarg: 'Divendres 4 de desembre', avui: true, estat: 'previst', tasques: [
      { id: 'esc2', min: 12 }, { id: 'tir2', min: 12 }, { id: 't2', min: 15, comp: true },
      { id: 'd4', min: 12, comp: true }, { id: 'c1', min: 14 }] },
    { dia: 'ds', num: 5, llarg: 'Dissabte 5 de desembre', estat: 'partit', minuts: false, tasques: [] },
    { dia: 'dg', num: 6, llarg: 'Diumenge 6 de desembre', estat: 'cap', tasques: [] }
  ];

  /** El dia que és avui. Abans sempre era SETMANA[0]. */
  function indexAvui() {
    for (let i = 0; i < SETMANA.length; i++) if (SETMANA[i].avui) return i;
    return 0;
  }

  /** L'últim entrenament confirmat abans d'avui: "dimecres", "dilluns"...
      Abans el botó de repetir deia sempre "com el de divendres". */
  function diaDeLUltim() {
    const noms = { dl: 'de dilluns', dm: 'de dimarts', dc: 'de dimecres', dj: 'de dijous',
                   dv: 'de divendres', ds: 'de dissabte', dg: 'de diumenge' };
    for (let i = indexAvui() - 1; i >= 0; i--) {
      if (SETMANA[i].estat === 'fet') return noms[SETMANA[i].dia];
    }
    return 'de l’últim dia';
  }

  let iDia = 0;
  let vista = 'panell';
  /* D'on s'ha entrat al dia: ara s'hi pot arribar des del botó d'avui i no
     només des del planificador, i la fletxa de tornar ha de saber-ho. */
  let vineDe = 'setmana';
  let blocObert = '';          // quin bloc d'exercicis es queda obert
  let assistents = 13;

  function copia(l) { return l.map((x) => ({ id: x.id, min: x.min, comp: !!x.comp })); }
  function exercici(id) { return EXERCICIS[id] || null; }
  /* El pes que val de debò: el de l'exercici, més el que hi suma el fet
     de marcar-lo competitiu. */
  function pesDe(t) {
    const e = exercici(t.id);
    if (!e) return 0;
    return e.pes + (t.comp ? e.comp : 0);
  }
  function coma(n) { return String(n).replace('.', ','); }
  function mil(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }

  function totalsDe(tasques) {
    let min = 0, car = 0;
    tasques.forEach((t) => { min += t.min; car += pesDe(t) * t.min; });
    // La duresa, passada a l'escala de 0 a 10 que fan servir les jugadores.
    const pesMig = min ? car / min : 0;
    return { min: min, car: car, pesMig: pesMig,
             duresa: Math.min(10, pesMig / PES_DE_10 * 10) };
  }

  function avisa(text) {
    const t = $('#toast');
    // innerHTML i no textContent: els avisos porten entitats (&middot;, accents)
    // i amb textContent sortien escrites tal qual a la pantalla.
    t.innerHTML = text;
    t.classList.remove('amagat');
    clearTimeout(avisa._id);
    avisa._id = setTimeout(() => t.classList.add('amagat'), 2600);
  }

  /* ═════════ entrada ═════════ */
  function entra(ev) {
    if (ev) ev.preventDefault();
    $('#vista-qui').classList.add('amagat');
    $('#vista-app').classList.remove('amagat');
    $('#estat-sync-text').textContent = 'Prova';
    alPanell();
  }

  /* ═════════ el panell ═════════

     És el que l'entrenador ja té avui. L'únic que hi és nou és el botó de
     planificar, entre les accions, i el resum de les últimes setmanes a
     sota de la graella. La resta està aquí perquè es vegi on encaixa. */

  /* Les alertes, com quedarien amb la proposta: una fitxa per jugadora amb
     tot el que li passa resumit, l'estat, i qui se n'ocupa. */
  /* Una sola llista. Abans n'hi havia quatre al panell -- alertes, de baixa,
     molèsties de la setmana i qui falta -- i totes contestaven la mateixa
     pregunta: qui no està bé. La mateixa jugadora podia sortir a tres, i
     l'entrenador acabava fent la fusió al cap.

     nivell: 'roja' demana una decisió avui; 'taronja' es mira quan obres
     l'app; 'calma' no demana res (de baixa, molèstia que no limita, qui no
     contesta), però és part de la mateixa llista perquè és la mateixa
     pregunta. */
  const ALERTES = [
    { qui: 'Núria Ferrer', nivell: 'roja', marca: 'Nova &middot; 5 dies', nova: true, senyals: [
      { fort: true, text: 'Espatlla dreta &middot; 3 dies &middot; la limita &middot; fins a 3/10' }] },
    { qui: 'Lea Pujol', nivell: 'roja', marca: 'En marxa', nova: false,
      nota: 'Demanada la fisio per <b>Miki</b> &middot; dissabte 21', senyals: [
      { fort: true, text: 'Bessó dret &middot; 2 dies &middot; la limita &middot; fins a 7/10' },
      { fort: false, text: 'Arriba cansada &middot; 4 i 5' }] },
    { qui: 'Martina Pons', nivell: 'taronja', marca: 'Nova &middot; 3 dies', nova: true, senyals: [
      { fort: false, text: 'Salt de càrrega &middot; &times;1,6' }] },
    { qui: 'Aina Torras', nivell: 'calma', marca: 'De baixa', nova: false,
      nota: 'Ho va dir ella el 23/11 &middot; fa 8 dies', senyals: [
      { fort: false, text: 'Lesió &middot; turmell dret' }] },
    { qui: 'Alba Roca', nivell: 'calma', marca: 'Per mirar', nova: false, senyals: [
      { fort: false, text: 'Genoll esquerre &middot; 2/10 &middot; pot entrenar' }] },
    { qui: 'Nina Clotet', nivell: 'calma', marca: 'Per mirar', nova: false, senyals: [
      { fort: false, text: 'No contesta des del 23/11 &middot; 3 dies d&rsquo;entrenament' }] }
  ];

  const RANG = { roja: 0, taronja: 1, calma: 2 };

  /* Tres opcions, no quatre. Ni la fisio ni el preparador tenen app ni
     compte: tot passa pel director esportiu, que és qui ho mou. Això ens
     estalvia crear rols nous, permisos nous i decidir qui pot llegir els
     comentaris de les jugadores. */
  const OPCIONS = [
    { id: 'jo', nom: 'Ho gestiono jo', fet: 'Ho gestiona',
      que: 'Es queda a la teva app i a la del director esportiu. No s’envia cap correu.' },
    { id: 'fisio', nom: 'Necessita fisio', fet: 'Demanada la fisio',
      que: 'Correu al director esportiu, que és qui ho mou amb la fisio.' },
    { id: 'coord', nom: 'Avisar coordinació', fet: 'Avisada la coordinació',
      que: 'Correu al director esportiu i al coordinador.' }
  ];


  let iAlerta = 0;
  let opcioTriada = '';

  /* Dilluns i dimecres tenen dades; divendres és avui i encara no s'ha
     confirmat. Nina Clotet no té cap cel·la: és la que no contesta, i per
     això surt a la llista de dalt amb nom i cognom. Si no, seria invisible. */
  const JUGADORES = [
    { n: 'Núria Ferrer', d: '7',  c: [620, null, 540, null, null, null, null], mol: [1, 0, 1, 0, 0, 0, 0], avui: 470 },
    { n: 'Lea Pujol',    d: '9',  c: [700, null, 660, null, null, null, null], mol: [0, 0, 1, 0, 0, 0, 0], avui: 490 },
    { n: 'Martina Pons', d: '4',  c: [780, null, 720, null, null, null, null], mol: [0, 0, 0, 0, 0, 0, 0], avui: 666 },
    { n: 'Alba Roca',    d: '11', c: [540, null, 500, null, null, null, null], mol: [0, 0, 1, 0, 0, 0, 0], avui: 592 },
    { n: 'Jana Vidal',   d: '12', c: [600, null, 570, null, null, null, null], mol: [0, 0, 0, 0, 0, 0, 0], avui: 296 },
    { n: 'Aina Torras',  d: '5',  baixa: true },
    { n: 'Nina Clotet',  d: '8',  c: [null, null, null, null, null, null, null], mol: [0, 0, 0, 0, 0, 0, 0], avui: null }
  ];

  function alPanell() {
    vista = 'panell';
    $('#titol').textContent = 'Panell';
    $('#enrere').classList.add('amagat');
    pintaPanell();
    window.scrollTo(0, 0);
  }

  /** Una targeta de la llista. Serveix per al panell i per a la pantalla
      de l'alerta, perquè diguin exactament el mateix. */
  function targetaUllada(a, i) {
    return '<button type="button" class="fitxa-al' +
        (a.nivell === 'roja' ? ' roja' : (a.nivell === 'calma' ? ' calma' : '')) +
        '" data-alerta="' + i + '">' +
      '<span class="dalt"><span class="qui">' + esc(a.qui) + '</span>' +
        '<span class="estat' + (a.nova ? ' nova' : '') + '">' + a.marca + '</span></span>' +
      '<span style="display:block">' +
        a.senyals.map((s) => '<span class="senyal' + (s.fort ? ' r' : '') + '">' +
          s.text + '</span>').join('') +
      '</span>' +
      (a.nota ? '<span class="qui-ho-te">' + a.nota + '</span>' : '') +
    '</button>';
  }

  /* El bloc de dalt de tot. No descriu el dia: diu què toca fer ara, i el
     títol és l'acció. Un sol botó, el que toqui.

     Important: ha de poder callar. Quan ja està tot fet es posa verd i no
     demana res. Un bloc que sempre crida deixa de voler dir res. */
  /* L'app encara no sap quins dies toca entrenar cada equip. Fins que ho
     sàpiga (sortirà sol de les sessions que els entrenadors vagin confirmant),
     el dia de la setmana fa de substitut: entre setmana s'ofereix entrar un
     entrenament, i el cap de setmana, el partit.

     Només un dels estats demana res de debò: el de confirmar una sessió que
     ja tens plantejada. Els altres dos són una OFERTA, i per això van en
     gris i amb botó secundari. Un botó magenta cada dimarts de descans
     s'acaba ignorant, i amb ell s'ignora el dia que sí que calia. */
  function blocAvui() {
    const d = SETMANA[indexAvui()];
    const t = totalsDe(d.tasques);
    const capDeSetmana = d.dia === 'ds' || d.dia === 'dg';
    let classe = '', tit, det, boto, secundari = false;

    if (d.estat === 'fet') {
      classe = ' fet';
      tit = 'Sessi&oacute; confirmada';
      det = d.tasques.length + ' exercicis &middot; ' + t.min + ' min &middot; c&agrave;rrega ' +
            mil(t.car);
      boto = 'Veure com ha anat';
      secundari = true;
    } else if (capDeSetmana && d.minuts) {
      classe = ' fet';
      tit = 'Partit entrat';
      det = 'Ja hi s&oacute;n els minuts de cada jugadora.';
      boto = 'Veure el partit';
      secundari = true;
    } else if (d.tasques.length) {
      // L'únic estat que demana alguna cosa: hi ha sessió plantejada i
      // encara no s'ha confirmat.
      tit = 'Confirma la sessi&oacute; d&rsquo;avui';
      det = 'Tens ' + d.tasques.length + ' exercicis plantejats, ' + t.min + ' min. ' +
            'En acabar, canvia el que calgui i envia.';
      boto = 'Confirmar la sessi&oacute;';
    } else if (capDeSetmana) {
      classe = ' calma';
      tit = 'Heu jugat avui?';
      det = 'Si hi ha hagut partit, entra els minuts de cada jugadora: la c&agrave;rrega ' +
            'del dia surt sola d&rsquo;aqu&iacute;. Si no, no has de fer res.';
      boto = 'Entrar el partit';
      secundari = true;
    } else {
      classe = ' calma';
      tit = 'Avui no tens res plantejat';
      det = 'Si heu entrenat, munta la sessi&oacute; ara: amb el bot&oacute; de repetir ' +
            'l&rsquo;&uacute;ltima &eacute;s mig minut. Si era dia de descans, no has de fer res.';
      boto = 'Entrar l&rsquo;entrenament d&rsquo;avui';
      secundari = true;
    }

    return '<div class="avui' + classe + '">' +
      '<div class="qd">' + esc(d.llarg) + '</div>' +
      '<div class="que">' + tit + '</div>' +
      '<div class="det">' + det + '</div>' +
      '<button type="button" class="btn' + (secundari ? ' secundari' : '') +
        '" id="avui-boto">' + boto + '</button>' +
      '<button type="button" class="despres" id="avui-planificar">' +
        'Planificar la setmana &rarr;</button>' +
    '</div>';
  }

  /** Quant s'han separat, de mitjana, el que es preveia i el que han dit
      elles. És el titular que porta a "Com anem". */
  function desviacio() {
    const amb = HISTORIC.filter((w) => w.sentida);
    if (!amb.length) return 0;
    return Math.round((amb.reduce((t, w) => t + w.sentida / w.car, 0) / amb.length - 1) * 100);
  }

  function pintaPanell() {
    const dies = ['dl', 'dm', 'dc', 'dj', 'dv', 'ds', 'dg'];
    const nums = [30, 1, 2, 3, 4, 5, 6];
    const entreno = [0, 2, 4];
    const max = 800;

    /* Primer les que demanen una decisió avui i, dins de cada nivell, les
       que encara no té ningú. */
    const ordenades = ALERTES.map((a, i) => ({ a: a, i: i }))
      .sort((x, y) => (RANG[x.a.nivell] * 2 + (x.a.nova ? 0 : 1)) -
                      (RANG[y.a.nivell] * 2 + (y.a.nova ? 0 : 1)));
    const alertes = ordenades.map((o) => targetaUllada(o.a, o.i)).join('');

    const files = JUGADORES.map((j) =>
      '<tr><td class="nom"><b>' + j.d + '</b> ' + esc(j.n) + '</td>' +
      dies.map((d, i) => {
        if (j.baixa) return '<td class="cel de-baixa">' + (i <= 4 ? '&middot;' : '') + '</td>';
        // El dia d'avui no té res fins que l'entrenador confirma la sessió.
        const v = (i === indexAvui())
          ? (SETMANA[i].estat === 'fet' ? j.avui : null)
          : j.c[i];
        // Buida vol dir "no ha contestat". No cal cap símbol: la jugadora
        // que no contesta ja surt a la llista de dalt amb el seu nom.
        if (v === null || v === undefined) return '<td class="cel buida"></td>';
        const p = 0.16 + (v / max) * 0.64;
        return '<td class="cel plena" style="background:rgba(var(--carrega-rgb),' + p.toFixed(2) + ')">' +
          (j.mol[i] ? '<span class="punt-mol"></span>' : '') + '</td>';
      }).join('') + '</tr>').join('');

    $('#contingut').innerHTML =
      '<p class="meta" style="margin:0 0 12px">Miki &middot; U17</p>' +

      blocAvui() +

      '<div class="card">' +
        '<div class="eyebrow">Qui necessita un cop d&rsquo;ull</div>' +
        '<div style="margin-top:10px">' + alertes + '</div>' +
        '<p class="meta" style="margin:4px 0 0">Toca una targeta per dir qui se n&rsquo;ocupa.</p>' +
      '</div>' +

      '<div class="card"><div class="eyebrow">La setmana</div>' +
        '<div class="graella-embolcall" style="margin-top:10px">' +
          '<table class="graella"><thead><tr><th></th>' +
            dies.map((d, i) => '<th' + (entreno.indexOf(i) !== -1 ? ' class="dia-entreno"' : '') +
              '>' + d + '<br>' + nums[i] + '</th>').join('') +
          '</tr></thead><tbody>' + files + '</tbody></table>' +
        '</div>' +
        // La llegenda es llegeix un cop, no cada dia. Abans eren tres
        // paràgrafs sempre oberts a sota de la graella.
        '<details class="plegable" style="margin:12px 0 0">' +
          '<summary><span class="eyebrow">Qu&egrave; vol dir aix&ograve;</span>' +
            '<span class="quantes">tres codis</span></summary>' +
          '<div class="llegenda">' +
            '<div><span class="mostra" style="background:rgba(var(--carrega-rgb),.62)"></span>' +
              'La c&agrave;rrega del dia. Com m&eacute;s enc&egrave;s, m&eacute;s dura ' +
              'va ser, comparada amb la resta de la graella.</div>' +
            '<div><span class="mostra" style="background:rgba(var(--carrega-rgb),.30)">' +
              '<span class="punt-mol" style="position:absolute; left:50%; bottom:4px; ' +
              'transform:translateX(-50%)"></span></span>' +
              'Aquell dia va dir alguna cosa. Toca la cel&middot;la i ho veur&agrave;s.</div>' +
            '<div><span class="mostra" style="background:var(--gris-fons)"></span>' +
              'Era de baixa. Una cel&middot;la del tot buida vol dir que no va contestar.</div>' +
          '</div>' +
        '</details>' +
      '</div>' +

      /* Les dues seccions de números tenen pantalla pròpia. Aquí només hi
         queda el titular: amagar el detall i deixar-hi l'esquer és el que
         fa que algú hi entri. Dins d'un plegable es llegeixen un cop i no
         s'obren mai més. */
      '<button type="button" class="enll hook" id="ves-comanem">' +
        '<span class="ic">&#128200;</span>' +
        '<span><b>Com anem</b><span class="sub">' +
          (desviacio()
            ? 'Les tres &uacute;ltimes setmanes les han sentides <b>un ' +
              Math.abs(desviacio()) + ' % m&eacute;s ' + (desviacio() > 0 ? 'dures' : 'suaus') +
              '</b> del que estava previst.'
            : 'La c&agrave;rrega de les &uacute;ltimes setmanes i on van els minuts.') +
        '</span></span>' +
      '</button>' +

      // El que es fa de tant en tant, fora del camí del que es fa cada dia.
      '<details class="plegable" style="margin-bottom:14px">' +
        '<summary><span class="eyebrow">M&eacute;s</span>' +
          '<span class="quantes">planificar, partit, informes&hellip;</span></summary>' +
        '<div class="mes-llista">' +
          '<button type="button" class="enll" id="ves-planificar">' +
            '<span class="ic">&#128197;</span> Planificar la setmana</button>' +
          '<button type="button" class="enll" id="ves-comanem-2">' +
            '<span class="ic">&#128200;</span> Com anem</button>' +
          '<button type="button" class="enll" data-encara>' +
            '<span class="ic">&#127936;</span> Dia de partit</button>' +
          '<button type="button" class="enll" data-encara>' +
            '<span class="ic">&#128196;</span> Informes de l&rsquo;equip</button>' +
          '<div class="mes-setm">' +
            '<button type="button" class="chip" data-encara>&larr;</button>' +
            '<span class="meta">Setmana del 30/11</span>' +
            '<button type="button" class="chip" data-encara>&rarr;</button>' +
          '</div>' +
          '<button type="button" class="enll" id="surt">Sortir de la prova</button>' +
        '</div>' +
      '</details>';

    $$('#contingut [data-alerta]').forEach((b) =>
      b.addEventListener('click', () => obreAlerta(Number(b.getAttribute('data-alerta')))));
    $('#avui-boto').addEventListener('click', () => {
      iDia = indexAvui();
      const d = SETMANA[iDia];
      const capDeSetmana = d.dia === 'ds' || d.dia === 'dg';
      vineDe = 'panell';
      if (d.estat === 'fet') pintaComHaAnat();
      // El dia de partit no és a la prova: el formulari dels minuts ja
      // existeix a l'app de debò i no canvia.
      else if (capDeSetmana) avisa('El dia de partit no &eacute;s a la prova: ja el tens a l&rsquo;app');
      else obreDia(iDia);     // amb sessió plantejada o sense: s'hi munta igual
    });
    if ($('#avui-planificar')) $('#avui-planificar').addEventListener('click', aLaSetmana);
    $('#ves-planificar').addEventListener('click', aLaSetmana);
    $('#ves-comanem').addEventListener('click', alsNumeros);
    $('#ves-comanem-2').addEventListener('click', alsNumeros);
    $$('#contingut [data-encara]').forEach((b) => b.addEventListener('click', () =>
      avisa('A la prova nom&eacute;s hi ha el que &eacute;s nou')));
    $('#surt').addEventListener('click', () => {
      $('#vista-app').classList.add('amagat');
      $('#vista-qui').classList.remove('amagat');
      $('#codi').value = '';
    });
  }

  /* ═════════ què fem amb una alerta ═════════ */
  function obreAlerta(i) {
    iAlerta = i;
    opcioTriada = '';
    vista = 'alerta';
    $('#titol').textContent = 'Què hi fem';
    $('#enrere').classList.remove('amagat');
    pintaAlerta();
    window.scrollTo(0, 0);
  }

  function pintaAlerta() {
    const a = ALERTES[iAlerta];

    const opcions = OPCIONS.map((o) =>
      '<button type="button" class="opcio' + (opcioTriada === o.id ? ' triada' : '') +
          '" data-opcio="' + o.id + '">' +
        '<span class="t">' + esc(o.nom) +
          (opcioTriada === o.id ? '<span class="tic">&#10003;</span>' : '') + '</span>' +
        '<span class="d">' + o.que + '</span>' +
      '</button>').join('');

    $('#contingut').innerHTML =
      '<div class="card">' +
        '<div style="border-left:4px solid ' +
          (a.nivell === 'roja' ? 'var(--vermell)'
            : (a.nivell === 'calma' ? 'var(--line)' : 'var(--avis)')) +
          '; padding-left:11px">' +
          '<div style="font-weight:700; font-size:16px">' + esc(a.qui) + '</div>' +
          a.senyals.map((s) => '<span class="senyal' + (s.fort ? ' r' : '') + '">' +
            s.text + '</span>').join('') +
        '</div>' +
      '</div>' +

      '<div class="card"><div class="eyebrow">Qui se n&rsquo;ocupa</div>' +
        '<div style="margin-top:12px">' + opcions + '</div></div>' +

      '<div class="card"><div class="camp" style="margin:0">' +
        '<label for="nota">Vols dir-hi alguna cosa? (opcional)</label>' +
        '<textarea id="nota" style="min-height:64px"></textarea>' +
      '</div></div>' +

      '<button class="btn" id="envia-alerta"' + (opcioTriada ? '' : ' disabled') + '>Enviar</button>' +
      '<p class="meta" style="text-align:center; margin-top:10px">L&rsquo;alerta deixarà de ' +
        'sortir cada dia i passarà a dir qui se n&rsquo;ocupa.</p>';

    $$('#contingut [data-opcio]').forEach((b) => b.addEventListener('click', () => {
      const nota = $('#nota') ? $('#nota').value : '';
      opcioTriada = b.getAttribute('data-opcio');
      pintaAlerta();
      if ($('#nota')) $('#nota').value = nota;
    }));

    $('#envia-alerta').addEventListener('click', () => {
      const o = OPCIONS.filter((x) => x.id === opcioTriada)[0];
      a.marca = 'En marxa';
      a.nova = false;
      a.nota = esc(o.fet) + ' per <b>Miki</b> &middot; avui';
      avisa(o.id === 'jo' ? 'Apuntat &middot; ho gestiones tu'
                          : 'Enviat &middot; ' + o.nom);
      alPanell();
    });
  }

  /* ═════════ el resum de les últimes setmanes ═════════ */
  function resumSetmanes() {
    const totes = HISTORIC.concat([
      { et: '30 nov – 6 des', car: carregaSetmana(), blocs: blocsSetmana(), ara: true }
    ]);
    const maxCar = Math.max.apply(null, totes.map((w) => Math.max(w.car, w.sentida || 0)));

    const ample = (v) => Math.max(3, Math.round(v / maxCar * 100));

    const barres = totes.map((w) =>
      '<div class="setm-fila">' +
        '<span class="et"' + (w.ara ? ' style="color:var(--pink)"' : '') + '>' + w.et + '</span>' +
        '<span class="dues-barres">' +
          '<span class="pista mini"><span class="ple" style="width:' + ample(w.car) +
            '%; background:' + (w.ara ? 'var(--previst-ara)' : 'var(--text-dim)') + '"></span></span>' +
          '<span class="pista mini">' + (w.sentida
            ? '<span class="ple" style="width:' + ample(w.sentida) +
              '%; background:var(--carrega)"></span>'
            : '') + '</span>' +
        '</span>' +
        '<span class="nn">' + mil(w.car) +
          '<small>' + (w.sentida ? mil(w.sentida) : 'encara no') + '</small></span>' +
      '</div>').join('');

    const desvi = desviacio();

    /* Els minuts per bloc. Abans eren sis "fases" que m'havia inventat jo;
       ara els blocs ja venen del full del DT. Són onze, massa per a una
       barra de trams: una llista amb el seu propi pes es llegeix millor i
       no necessita onze colors. */
    const suma = {};
    let totalMin = 0;
    totes.forEach((w) => Object.keys(w.blocs || {}).forEach((k) => {
      const v = w.blocs[k] || 0;
      if (!v) return;
      suma[k] = (suma[k] || 0) + v;
      totalMin += v;
    }));
    const ordre = Object.keys(suma).sort((a, b) => suma[b] - suma[a]);
    const maxBloc = ordre.length ? suma[ordre[0]] : 1;

    const llistaBlocs = ordre.map((k) => {
      const b = BLOCS.filter((x) => x.id === k)[0];
      return '<div class="fila-bloc">' +
        '<span class="nb">' + esc(b ? b.nom : k) + '</span>' +
        '<span class="pista mini"><span class="ple" style="width:' +
          Math.max(3, Math.round(suma[k] / maxBloc * 100)) +
          '%; background:var(--carrega)"></span></span>' +
        '<span class="pc">' + Math.round(suma[k] / totalMin * 100) + ' %</span>' +
      '</div>';
    }).join('');


    return '<div class="card"><div class="eyebrow">Les últimes setmanes</div>' +
      '<p class="meta" style="margin:10px 0 10px">' +
        '<span style="display:inline-flex; align-items:center; gap:5px; margin-right:14px">' +
          '<span style="width:9px; height:9px; border-radius:2px; background:var(--text-dim)"></span>' +
          'Previst</span>' +
        '<span style="display:inline-flex; align-items:center; gap:5px">' +
          '<span style="width:9px; height:9px; border-radius:2px; background:var(--carrega)"></span>' +
          'El que han dit elles</span>' +
      '</p>' +
      '<div>' + barres + '</div>' +
      '<p class="meta" style="margin:2px 0 0">L&rsquo;última setmana és la que tens ' +
        'plantejada: encara no l&rsquo;han viscuda, i per això no hi ha res a comparar.</p>' +
      (desvi
        /* No diu què s'ha de canviar ni ho canvia sol: l'ajust el decideixen
           el director esportiu i el club mirant unes quantes setmanes. El
           text només informa i diu que s'està revisant. */
        ? '<div class="avis-setm" style="margin-top:11px">Les setmanes passades les han ' +
          'sentides <b>un ' + Math.abs(desvi) + ' % més ' + (desvi > 0 ? 'dures' : 'suaus') +
          '</b> del que estava previst. Amb poques setmanes això encara es mou molt: ' +
          'ho estem revisant i ja direm si cal ajustar res.</div>'
        : '') +
    '</div>' +

    '<div class="card"><div class="eyebrow">On van els minuts</div>' +
      '<div class="blocs-min">' + llistaBlocs + '</div>' +
      '<p class="nota-peu">Suma de les quatre setmanes. Surt sol de l&rsquo;etiqueta que porta ' +
        'cada exercici, i per això s&rsquo;ha de guardar des del primer dia.</p>' +
    '</div>';
  }

  /* ═════════ com anem ═════════
     Els números tenen destinació pròpia amb nom. Abans eren els dos últims
     blocs de la portada: la gent els veia cada dia sense buscar-los, però
     feien la portada el doble de llarga. */
  function alsNumeros() {
    vista = 'comanem';
    $('#titol').textContent = 'Com anem';
    $('#enrere').classList.remove('amagat');
    $('#contingut').innerHTML =
      '<p class="meta" style="margin:0 0 14px">U17 &middot; les quatre &uacute;ltimes setmanes</p>' +
      resumSetmanes();
    window.scrollTo(0, 0);
  }

  function carregaSetmana() {
    let c = 0;
    SETMANA.forEach((d) => {
      if (d.estat === 'previst' || d.estat === 'fet') c += totalsDe(d.tasques).car;
    });
    return c;
  }

  function blocsSetmana() {
    const f = {};
    SETMANA.forEach((d) => {
      if (d.estat !== 'previst' && d.estat !== 'fet') return;
      d.tasques.forEach((t) => {
        const e = exercici(t.id);
        f[e.bloc] = (f[e.bloc] || 0) + t.min;
      });
    });
    return f;
  }

  /* ═════════ la setmana ═════════ */
  function aLaSetmana() {
    vista = 'setmana';
    $('#titol').textContent = 'Planificar';
    $('#enrere').classList.remove('amagat');
    pintaSetmana();
    window.scrollTo(0, 0);
  }

  function pintaSetmana() {
    let total = 0, dur = { car: -1, i: -1 }, iPartit = -1;

    SETMANA.forEach((d, i) => {
      const t = totalsDe(d.tasques);
      if (d.estat === 'previst' || d.estat === 'fet') total += t.car;
      if (t.car > dur.car) dur = { car: t.car, i: i };
      if (d.estat === 'partit') iPartit = i;
    });

    const files = SETMANA.map((d, i) => {
      const t = totalsDe(d.tasques);
      const buit = d.estat === 'cap' || d.estat === 'partit';
      let que, det, car;

      if (d.estat === 'partit') {
        que = 'Partit';
        det = 'La c&agrave;rrega surt dels minuts jugats';
      } else if (d.estat === 'cap') {
        que = 'Sense res previst';
        det = 'Toca per muntar-lo';
      } else {
        que = d.tasques.length + ' exercicis' +
          '<span class="marca ' + (d.estat === 'fet' ? 'conf">fet' : 'plan">previst') + '</span>';
        det = t.min + ' min &middot; duresa ' + coma(t.duresa.toFixed(1));
      }
      car = buit
        ? '<span style="color:var(--text-dim)">&mdash;</span>'
        : mil(t.car) + '<small>prevista</small>';

      return '<button type="button" class="dia-fila' +
          (d.avui ? ' avui' : '') + (d.estat === 'partit' ? ' partit' : '') +
          (d.estat === 'cap' ? ' cap' : '') + '" data-dia="' + i + '">' +
          '<span class="qd">' + d.dia + '<small>' + d.num + '</small></span>' +
          '<span class="que">' + que + '</span>' +
          '<span class="car">' + car + '</span>' +
          '<span class="det">' + det + '</span>' +
        '</button>';
    }).join('');

    const rel = total / MITJANA_PREVIA;
    const avisos = [];
    if (rel > 1.25) {
      avisos.push('Aquesta setmana en preveus un <b>' + Math.round((rel - 1) * 100) +
        ' % m&eacute;s</b> que la mitjana de les tres anteriors.');
    }
    if (iPartit > 0 && dur.i === iPartit - 1 && dur.car > 0) {
      avisos.push('El dia m&eacute;s dur el tens <b>just abans del partit</b>.');
    }

    $('#contingut').innerHTML =
      '<p class="meta" style="margin:0 0 14px">Del 30 de novembre al 6 de desembre &middot; U17</p>' +

      '<div class="card"><div class="eyebrow">El que tens plantejat</div>' +
        '<div style="margin-top:10px">' + files + '</div>' +
      '</div>' +

      '<div class="card"><div class="eyebrow">Com queda la setmana</div>' +
        '<div class="duo" style="margin-top:10px">' +
          '<div><div class="xifra">' + mil(total) + '</div><div class="et">c&agrave;rrega prevista</div></div>' +
          '<div><div class="xifra"' + (rel > 1.25 ? ' style="color:var(--avis)"' : '') + '>' +
            (rel >= 1 ? '+' : '&minus;') + Math.round(Math.abs(rel - 1) * 100) + ' %' +
            '</div><div class="et">respecte les 3 anteriors</div></div>' +
        '</div>' +
        (avisos.length ? '<div class="avis-setm">' + avisos.join(' ') + '</div>' : '') +
        '<p class="meta" style="margin:10px 0 0">Mitjana de les tres setmanes anteriors: ' +
          '<b>' + mil(MITJANA_PREVIA) + '</b>.</p>' +
      '</div>' +

      '<p class="meta" style="margin:14px 2px 0">Toca un dia per muntar-lo o canviar-lo.</p>';

    $$('#contingut [data-dia]').forEach((b) =>
      b.addEventListener('click', () => {
        vineDe = 'setmana';
        obreDia(Number(b.getAttribute('data-dia')));
      }));
  }

  /* ═════════ un dia ═════════ */
  function obreDia(i) {
    iDia = i;
    const d = SETMANA[i];
    vista = 'dia';
    $('#titol').textContent = d.avui ? 'Avui' : 'Dia ' + d.num;
    $('#enrere').classList.remove('amagat');
    pintaDia();
    window.scrollTo(0, 0);
  }

  function pintaDia() {
    const d = SETMANA[iDia];
    const t = totalsDe(d.tasques);

    /* El nom tot sol no diu res: "Mitja pista" surt a set blocs. Sempre
       va amb el bloc al davant. I el pes no es mostra enlloc: l'entrenador
       no l'ha de veure, ni directament ni dividint la càrrega per minuts. */
    const tasques = d.tasques.map((x, i) => {
      const e = exercici(x.id);
      if (!e) return '';
      return '<div class="tasca">' +
          '<span class="nom"><span class="bl">' + esc(e.blocNom) + '</span>' +
            esc(e.nom) + '</span>' +
          '<span class="mins">' +
            '<button type="button" class="pas" data-menys="' + i + '" ' +
              'aria-label="Menys minuts">&minus;</button>' +
            '<span class="valor">' + x.min + '<small>min</small></span>' +
            '<button type="button" class="pas" data-mes="' + i + '" ' +
              'aria-label="M&eacute;s minuts">+</button>' +
            '<button type="button" class="treu" data-treu="' + i + '" ' +
              'aria-label="Treure">&#10005;</button>' +
          '</span>' +
          '<span class="sota">' +
            /* Els que no poden ser competitius no diuen res: abans hi havia
               un "No pot ser competitiu" que sortia a cada escalfament i a
               cada tir, i era soroll a canvi de cap informacio. */
            (e.comp
              ? '<button type="button" class="comp' + (x.comp ? ' si' : '') +
                '" data-comp="' + i + '" aria-pressed="' + (x.comp ? 'true' : 'false') + '">' +
                (x.comp ? '&#10003; ' : '') + 'Competitiu</button>'
              : '') +
          '</span>' +
        '</div>';
    }).join('');

    /* Els blocs, plegats. Són trenta-set exercicis: oberts de sèrie farien
       quatre pantalles i mitja de llista abans d'arribar a res més. */
    const llista = BLOCS.map((b) =>
      '<details class="bloc-ex"' + (blocObert === b.id ? ' open' : '') +
          ' data-bloc="' + b.id + '">' +
        '<summary><span class="nb">' + esc(b.nom) + '</span>' +
          '<span class="quants">' + b.items.length + '</span></summary>' +
        '<div class="xips">' +
          b.items.map((it) =>
            '<button type="button" class="xip-ex" data-afegir="' + it.id + '">' +
              esc(it.nom) + '</button>').join('') +
        '</div>' +
      '</details>').join('');

    $('#contingut').innerHTML =
      '<p class="meta" style="margin:0 0 14px">' + esc(d.llarg) + (d.avui ? ' &middot; avui' : '') + '</p>' +

      '<button type="button" class="repeteix" id="repetir">' +
        '<span class="ic">&#8634;</span>' +
        '<span><b>Com el ' + diaDeLUltim() + '</b>' +
        '<span>' + ULTIM.length + ' exercicis &middot; ' + totalsDe(ULTIM).min +
          ' min &middot; el canvies despr&eacute;s si cal</span></span>' +
      '</button>' +

      '<div class="card"><div class="eyebrow">Qu&egrave; hi ha previst</div>' +
        '<div style="margin-top:10px">' + tasques + '</div>' +
        (d.tasques.length ? '' :
          '<p class="meta" style="margin:2px 0 0">Encara no hi ha cap exercici. ' +
          'Toca&rsquo;n un de la llista de sota.</p>') +
      '</div>' +

      '<div class="card"><div class="eyebrow">Afegir-hi un exercici</div>' +
        '<div style="margin-top:8px">' + llista + '</div>' +
      '</div>' +

      '<div class="card"><div class="eyebrow">La sessi&oacute;</div>' +
        '<div class="duo" style="margin-top:10px">' +
          '<div><div class="xifra">' + t.min + '</div><div class="et">minuts</div></div>' +
          '<div><div class="xifra">' + mil(t.car) + '</div><div class="et">c&agrave;rrega prevista</div></div>' +
        '</div>' +
        '<p class="meta" style="margin:10px 0 0">' + (t.min
          ? 'Equival a una duresa de <b>' + coma(t.duresa.toFixed(1)) + ' sobre 10</b>, que &eacute;s ' +
            'el que despr&eacute;s compararem amb el que diguin elles.'
          : 'Afegeix-hi exercicis i aqu&iacute; hi sortir&agrave; la c&agrave;rrega prevista.') + '</p>' +
      '</div>' +

      (d.avui
        ? '<div class="card"><div class="eyebrow">Qui hi era</div>' +
            '<div style="display:flex; align-items:center; justify-content:space-between; gap:10px; margin-top:10px">' +
              '<div><p style="margin:0"><b>' + assistents + '</b> de 14</p>' +
              '<p class="meta" style="margin:2px 0 0">L&rsquo;Aina Torras &eacute;s de baixa</p></div>' +
              '<button type="button" class="chip" id="canvia-assist">Canviar</button>' +
            '</div>' +
          '</div>'
        : '') +

      '<button class="btn" id="desar"' + (d.tasques.length ? '' : ' disabled') + '>' +
        (d.avui ? 'Confirmar com ha anat' : 'Desar el pla') + '</button>' +
      '<p class="meta" style="text-align:center; margin-top:10px">' + (d.avui
        ? 'En confirmar-ho, la c&agrave;rrega ja compta per a les que hi eren.'
        : 'Mentre sigui un pla <b>no suma c&agrave;rrega a ning&uacute;</b>. Es confirma el mateix dia.') +
      '</p>';

    $$('#contingut [data-menys]').forEach((b) => b.addEventListener('click', () => {
      const i = Number(b.getAttribute('data-menys'));
      d.tasques[i].min = Math.max(1, d.tasques[i].min - 1); pintaDia();
    }));
    $$('#contingut [data-mes]').forEach((b) => b.addEventListener('click', () => {
      const i = Number(b.getAttribute('data-mes'));
      d.tasques[i].min = Math.min(90, d.tasques[i].min + 1); pintaDia();
    }));
    $$('#contingut [data-treu]').forEach((b) => b.addEventListener('click', () => {
      d.tasques.splice(Number(b.getAttribute('data-treu')), 1); pintaDia();
    }));
    $$('#contingut [data-afegir]').forEach((b) => b.addEventListener('click', () => {
      const e = exercici(b.getAttribute('data-afegir'));
      // El bloc d'on surt es queda obert: si es tanca, afegir-ne dos del
      // mateix bloc vol dir tornar-lo a desplegar cada vegada.
      const det = b.closest('details.bloc-ex');
      blocObert = det ? det.getAttribute('data-bloc') : '';
      d.tasques.push({ id: e.id, min: MIN_DEFECTE, comp: false });
      if (d.estat === 'cap') d.estat = 'previst';
      pintaDia();
    }));

    $$('#contingut [data-comp]').forEach((b) => b.addEventListener('click', () => {
      const i = Number(b.getAttribute('data-comp'));
      d.tasques[i].comp = !d.tasques[i].comp;
      pintaDia();
    }));
    $('#repetir').addEventListener('click', () => {
      d.tasques = copia(ULTIM);
      if (d.estat === 'cap') d.estat = 'previst';
      pintaDia();
    });
    if ($('#canvia-assist')) {
      $('#canvia-assist').addEventListener('click', () => {
        assistents = assistents === 13 ? 12 : 13; pintaDia();
      });
    }
    $('#desar').addEventListener('click', () => {
      if (!d.avui) { avisa('Pla desat'); aLaSetmana(); return; }
      d.estat = 'fet';
      pintaComHaAnat();
    });
  }

  /* ═════════ com ha anat ═════════ */
  function pintaComHaAnat() {
    const d = SETMANA[iDia];
    const t = totalsDe(d.tasques);
    const prev = t.duresa;
    const real = 8.0;                      // el que hauria dit l'equip
    const dif = real - prev;

    const veredicte = Math.abs(dif) < 0.4
      ? 'Ha anat <b>com la tenies pensada</b>.'
      : (dif > 0
        ? 'Els ha costat <b>m&eacute;s del que estava previst</b>. Val la pena mirar qu&egrave; ha pujat.'
        : 'Els ha costat <b>menys del que estava previst</b>.');

    const jug = [
      ['Martina Pons', '+2,0', 'var(--vermell)', 'Ha posat 10 &middot; l&rsquo;equip, 8,0 &middot; arribava amb cansament 4'],
      ['Alba Roca', '+1,0', 'var(--avis)', 'Ha posat 9 &middot; l&rsquo;equip, 8,0'],
      ['Jana Vidal', '&minus;3,0', 'var(--text-dim)', 'Ha posat 5 &middot; l&rsquo;equip, 8,0']
    ].map((j) =>
      '<div class="jug-fila">' +
        '<span class="nom">' + j[0] + '</span>' +
        '<span class="dif" style="color:' + j[2] + '">' + j[1] + '</span>' +
        '<span class="per">' + j[3] + '</span>' +
      '</div>').join('');

    vista = 'resultat';
    $('#titol').textContent = 'Com ha anat';
    $('#enrere').classList.add('amagat');
    $('#contingut').innerHTML =
      '<div class="card" style="text-align:center">' +
        '<p style="font-size:30px; margin:4px 0 6px; color:var(--ok)">&#10003;</p>' +
        '<p style="margin:0 0 4px; font-weight:700; font-size:18px">Entrenament confirmat</p>' +
        '<p class="meta" style="margin:0">' + d.tasques.length + ' exercicis &middot; ' +
          t.min + ' min &middot; c&agrave;rrega prevista ' + mil(t.car) + '</p>' +
      '</div>' +

      '<div class="card"><div class="eyebrow">Com ha anat de deb&ograve;</div>' +
        '<div style="margin-top:12px">' +
          '<div class="barra-fila"><span class="et">Previst</span>' +
            '<span class="pista"><span class="ple" style="width:' + (prev / 10 * 100) +
              '%; background:var(--text-dim)"></span></span>' +
            '<span class="n">' + coma(prev.toFixed(1)) + '</span></div>' +
          '<div class="barra-fila"><span class="et">L&rsquo;equip ha dit</span>' +
            '<span class="pista"><span class="ple" style="width:' + (real / 10 * 100) +
              '%; background:var(--carrega)"></span></span>' +
            '<span class="n">' + coma(real.toFixed(1)) + '</span></div>' +
        '</div>' +
        '<p class="meta" style="margin:4px 0 0">' + veredicte + '</p>' +
        '<p class="nota-peu">Han contestat 11 de 13. La duresa va de 0 a 10 i &eacute;s la ' +
          'mateixa escala que fan servir elles, perqu&egrave; es pugui comparar.</p>' +
      '</div>' +

      '<div class="card"><div class="eyebrow">A qui li ha costat m&eacute;s del que tocava</div>' +
        '<div style="margin-top:12px">' + jug + '</div>' +
        '<p class="nota-peu">Mateixa sessi&oacute; i mateixos minuts per a totes: la ' +
          'difer&egrave;ncia &eacute;s d&rsquo;elles, no de l&rsquo;entrenament. No &eacute;s ' +
          'un diagn&ograve;stic, &eacute;s un motiu per preguntar.</p>' +
      '</div>' +

      '<button type="button" class="btn secundari" id="torna">' +
        (vineDe === 'panell' ? 'Tornar al panell' : 'Tornar a la setmana') + '</button>';

    $('#torna').addEventListener('click', vineDe === 'panell' ? alPanell : aLaSetmana);
    window.scrollTo(0, 0);
  }

  /* ═════════ el fons ═════════

     Tres estats, i en aquest ordre: el que hagi triat aquí l'interruptor,
     si no el que digui el mòbil, i si el mòbil no diu res, fosc.

     Res d'això és a l'app de debò: aquí hi és per poder comparar els dos
     fons sense haver de canviar la configuració del telèfon. */
  const CLAU_TEMA = 'prova-tema';

  function temaGuardat() {
    try { return localStorage.getItem(CLAU_TEMA) || ''; } catch (e) { return ''; }
  }

  function temaQueEsVeu() {
    const t = temaGuardat();
    if (t) return t;
    return (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches)
      ? 'clar' : 'fosc';
  }

  function posaTema(t) {
    if (t) document.documentElement.setAttribute('data-tema', t);
    else document.documentElement.removeAttribute('data-tema');
    try { if (t) localStorage.setItem(CLAU_TEMA, t); } catch (e) { /* mode privat */ }
    // La barra d'estat del mòbil no llegeix les variables: se li ha de dir.
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content',
        getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#11141a');
    }
    const boto = $('#tema');
    if (boto) {
      const ara = temaQueEsVeu();
      boto.textContent = ara === 'clar' ? '◑' : '◐';
      boto.setAttribute('aria-label',
        ara === 'clar' ? 'Passar al fons fosc' : 'Passar al fons clar');
    }
  }

  /* ═════════ arrencada ═════════ */
  posaTema(temaGuardat());
  $('#tema').addEventListener('click', () => {
    posaTema(temaQueEsVeu() === 'clar' ? 'fosc' : 'clar');
    avisa(temaQueEsVeu() === 'clar' ? 'Fons clar' : 'Fons fosc');
  });

  $('#form-codi').addEventListener('submit', entra);
  // La fletxa torna d'on has vingut: del dia a la setmana, i de la setmana
  // al panell.
  /* La fletxa torna d'on has vingut. Abans mirava el text del títol, que
     és una manera de saber-ho que es trenca el dia que es canvia una
     paraula. */
  $('#enrere').addEventListener('click', () => {
    if (vista === 'setmana' || vista === 'alerta' || vista === 'comanem') alPanell();
    else if (vista === 'dia' && vineDe === 'panell') alPanell();
    else aLaSetmana();
  });
  $('#versio').textContent = 'prova';
})();
