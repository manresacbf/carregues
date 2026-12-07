/* ─────────────────────────────────────────────────────────────────────
   MODE DEMO

   Nomes s'executa si l'adreca porta ?demo. Serveix per ensenyar l'app
   projectada sense dependre de la cobertura ni esperar el full: el panell
   de debo triga entre 10 i 17 segons i aixo, davant de vint persones, se't
   menja la presentacio.

   Que fa: es posa al mig de l'unica porta per on l'app parla amb Google
   (totes les crides passen per fetch cap a script.google.com) i contesta
   ell mateix, a l'instant, amb jugadores inventades.

   Tres coses que val la pena tenir clares:

   - NO es una maqueta. L'app es la de debo, sencera. El que es veu el dia
     de la presentacio es exactament el que tindran al gener.
   - NO pot tocar res. Cap dada arriba al full, cap correu surt, cap
     WhatsApp s'envia.
   - Les jugadores son inventades. Projectar el dolor i el cansament de
     nenes de debo davant de tot l'staff no toca.

   Si et quedes a mig cami mentre parles, F5 i torna a començar.
   ───────────────────────────────────────────────────────────────────── */
(function () {
  'use strict';
  if (location.search.indexOf('demo') === -1) return;

  /* ═════════ que no deixi rastre ═════════

     L'app desa a localStorage el codi de qui ha entrat i l'ultim panell
     que ha rebut, per poder obrir-se de seguida el cop seguent. Si la
     demo escriu alla, les jugadores inventades es queden al navegador:
     qui despres obri l'app de debo veu un moment l'Aina Bosch amb el
     genoll, i si es el seu propi mobil, hi perd el panell seu i el seu
     codi.

     Com que aquest fitxer es carrega ABANS que app.js, n'hi ha prou de
     canviar-li el magatzem per un que nomes viu a la memoria. L'app no
     se n'assabenta -- fa getItem i setItem igual -- i en tancar la
     pestanya no queda res. El localStorage de debo ni es llegeix ni es
     toca. */
  (function sensePetjada() {
    var caixa = {};
    var memoria = {};

    /* Els metodes, amagats: en un localStorage de debo, Object.keys()
       torna les claus desades i no pas getItem i companyia. Avui l'app
       no les recorre mai, pero si algun dia ho fa, que trobi el que
       esperaria trobar. */
    [
      ['getItem', function (k) {
        return Object.prototype.hasOwnProperty.call(caixa, k) ? caixa[k] : null;
      }],
      ['setItem', function (k, v) { caixa[String(k)] = String(v); }],
      ['removeItem', function (k) { delete caixa[String(k)]; }],
      ['clear', function () { caixa = {}; }],
      ['key', function (i) { var c = Object.keys(caixa); return i < c.length ? c[i] : null; }]
    ].forEach(function (p) {
      Object.defineProperty(memoria, p[0], { value: p[1], enumerable: false });
    });

    Object.defineProperty(memoria, 'length', {
      enumerable: false,
      get: function () { return Object.keys(caixa).length; }
    });

    try {
      Object.defineProperty(window, 'localStorage', {
        configurable: true, value: memoria
      });
    } catch (err) {
      /* Si el navegador no ho deixa canviar, mes val saber-ho ara que no
         pas descobrir-ho quan la demo ja hagi escrit al mobil d'algu. */
      console.warn('DEMO: no s\'ha pogut aillar el magatzem local.', err);
    }
  }());


  /* ═════════ les dates ═════════
     Totes es calculen a partir d'avui, aixi la demo no caduca mai: sempre
     ensenya "aquesta setmana". */
  function pad(n) { return ('0' + n).slice(-2); }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function suma(s, n) {
    var d = new Date(s + 'T12:00:00');
    d.setDate(d.getDate() + n);
    return iso(d);
  }

  var AVUI = iso(new Date());
  var DILLUNS = suma(AVUI, -((new Date(AVUI + 'T12:00:00').getDay() + 6) % 7));
  var DIES = [];
  for (var i = 0; i < 7; i++) DIES.push(suma(DILLUNS, i));

  /* Quin dia porta la sessio ja feta i contestada, i quin queda per
     muntar. Es trien segons on caigui avui, perque la demo funcioni tant
     si la fas un dimarts com un divendres:

       - FET: l'ultim dia d'entrenament que ja ha passat (avui hi compta,
         que l'app considera passat el dia d'avui).
       - BUIT: el primer dia d'entrenament que queda per endavant.

     Els dies d'entrenament de la demo son dilluns, dimecres i divendres. */
  var ENTRENO = [0, 2, 4];
  var iFet = -1, iBuit = -1;
  ENTRENO.forEach(function (k) {
    if (DIES[k] <= AVUI) iFet = k;
  });
  ENTRENO.forEach(function (k) {
    if (iBuit === -1 && DIES[k] > AVUI) iBuit = k;
  });
  // Cap de setmana, o dilluns a primera hora: que sempre hi hagi les dues.
  if (iFet === -1) iFet = 0;
  if (iBuit === -1) iBuit = ENTRENO.filter(function (k) { return k !== iFet; })[0];
  var DIA_FET = DIES[iFet];
  var DIA_BUIT = DIES[iBuit];
  // Un tercer dia amb la sessio ja plantejada pero sense confirmar.
  var iPrevist = ENTRENO.filter(function (k) { return k !== iFet && k !== iBuit; })[0];
  var DIA_PREVIST = DIES[iPrevist];

  /* ═════════ qui hi surt ═════════
     Noms inventats. Cap no es de ningu del club. */
  var EQUIP = 'U16';
  /* Un nom inventat i que NO comenci per vocal: l'app escriu "Nota de
     <qui>" al WhatsApp, i amb "Entrenador/a" en sortia "Nota de
     Entrenador/a". El retol de sota ja diu que es una demo. */
  var USUARI = { nom: 'Pau Vendrell', rol: 'entrenador',
                 equips: [EQUIP], prova: true };

  /* duresa: el que va dir d'aquell entrenament (elles trien entre 2, 4,
     6, 8 i 10). null = no ha contestat. */
  var PLANTILLA = [
    { dorsal: 4,  nom: 'Aina Bosch',    duresa: 10, fatiga: 4, son: 2,
      molestia: true, limita: true, zona: 'Genoll dret', dolor: 7,
      comentari: 'El genoll m’ha molestat tota l’estona.' },
    { dorsal: 5,  nom: 'Júlia Mir',     duresa: 6,  fatiga: 5, son: 2 },
    { dorsal: 7,  nom: 'Rita Clos',     duresa: 10, fatiga: 3, son: 3 },
    { dorsal: 8,  nom: 'Carlota Nin',   duresa: 6,  fatiga: 2, son: 4 },
    { dorsal: 9,  nom: 'Lluïsa Pau',    duresa: 8,  fatiga: 3, son: 3 },
    { dorsal: 10, nom: 'Ivet Boada',    duresa: 8,  fatiga: 2, son: 4,
      molestia: true, zona: 'Esquena', dolor: 3 },
    { dorsal: 11, nom: 'Emma Tort',     duresa: 8,  fatiga: 3, son: 3 },
    { dorsal: 12, nom: 'Gal·la Rius',   duresa: 8,  fatiga: 2, son: 4 },
    { dorsal: 14, nom: 'Noa Sala',      duresa: 8,  fatiga: 4, son: 3 },
    { dorsal: 15, nom: 'Queralt Fabra', duresa: null },
    { dorsal: 17, nom: 'Blanca Oriol',  duresa: null, baixa: 'Turmell' },
    { dorsal: 21, nom: 'Mariona Grau',  duresa: 6,  fatiga: 2, son: 4 }
  ];
  PLANTILLA.forEach(function (j) { j.id = 'demo-' + j.dorsal; });

  function jugadoraPerDorsal(d) {
    return PLANTILLA.filter(function (j) { return j.dorsal === d; })[0];
  }

  /* ═════════ els entrenaments ═════════
     Una sessio de 93 minuts que surt a una duresa prevista de 6,7, i que
     elles han sentit com un 7,8: la comparacio ensenya una diferencia
     petita i creible, que es el cas normal. */
  var SESSIO_FETA = [
    { exercici: 'esc2', minuts: 12, competitiu: false },
    { exercici: 'tir2', minuts: 12, competitiu: false },
    { exercici: 'tio2', minuts: 15, competitiu: true },
    { exercici: 'tid2', minuts: 12, competitiu: false },
    { exercici: 't2',   minuts: 18, competitiu: true },
    { exercici: 'c1',   minuts: 14, competitiu: false },
    { exercici: 'q2',   minuts: 10, competitiu: true }
  ];
  /* 78 minuts a posta: per sota de 75 l'app diu "a mig muntar" i no
     ensenya la duresa, i un dia que es presenta com a pla acabat no pot
     sortir a mitges. */
  var SESSIO_PREVISTA = [
    { exercici: 'esc3', minuts: 12, competitiu: false },
    { exercici: 'tir3', minuts: 16, competitiu: false },
    { exercici: 'tid1', minuts: 14, competitiu: true },
    { exercici: 'd2',   minuts: 16, competitiu: true },
    { exercici: 'c2',   minuts: 20, competitiu: false }
  ];

  /* L'estat viu de la demo. Es a la memoria del navegador i prou: tocar
     coses canvia el que es veu (que es tot el sentit de la demo), i un F5
     ho torna a deixar com estava. */
  var ESTAT = {
    sessions: {},
    gestions: {}
  };
  ESTAT.sessions[DIA_FET] = {
    id: 's-fet', estat: 'fet', exercicis: SESSIO_FETA,
    valoracio: 4, objectiu: true,
    comentari: 'Han competit bé. El 3x3 se’ns ha allargat.'
  };
  ESTAT.sessions[DIA_PREVIST] = {
    id: 's-previst', estat: 'previst', exercicis: SESSIO_PREVISTA,
    valoracio: null, objectiu: null, comentari: ''
  };

  /* ═════════ els numeros d'una sessio ═════════
     Es repeteix el calcul del full (pes x minuts) perque la demo no hi pot
     parlar. Els pesos son els mateixos que porta l'app a dins. */
  var PESOS = {
    esc1: [1, 0], esc2: [3, 0], esc3: [4, 0],
    tir1: [2, 0], tir2: [3, 0], tir3: [5, 0],
    tio1: [5, 2], tio2: [6, 2], tio3: [9, 2],
    tid1: [6, 2], tid2: [8, 2], tid3: [10, 2],
    u1: [7, 2], u2: [9, 2], u3: [14, 2],
    d1: [10, 2], d2: [11, 2], d3: [12, 2], d4: [14, 2],
    t1: [11, 2], t2: [12, 2], t3: [13, 2], t4: [15, 2],
    q1: [12, 3], q2: [14, 3], q3: [15, 3], q4: [17, 3],
    c1: [12, 4], c2: [15, 4], c3: [16, 4], c4: [20, 4],
    s11: [10, 3], s12: [12, 3], s13: [15, 3],
    s21: [9, 3], s22: [11, 3], s23: [13, 3]
  };
  function totals(exercicis) {
    var min = 0, car = 0;
    (exercicis || []).forEach(function (x) {
      var p = PESOS[x.exercici] || [0, 0];
      var pes = p[0] + ((x.competitiu === true || x.competitiu === 'si') ? p[1] : 0);
      min += Number(x.minuts) || 0;
      car += pes * (Number(x.minuts) || 0);
    });
    return { minuts: min, carrega: car };
  }

  /* ═════════ el panell ═════════ */
  function cellaBuida(data) {
    return { data: data, carrega: null, duresa: null, minuts: null, tipus_sessio: '',
             sessions: [], fatiga: null, son: null, molestia: false, zona: '',
             dolor: null, limita: false, te_abans: false, te_despres: false,
             te_partit: false, baixa: '', carrega_partit: null, comentaris: [] };
  }

  function filaJugadora(j) {
    var sFeta = ESTAT.sessions[DIA_FET];
    var confirmada = sFeta && sFeta.estat === 'fet';
    var t = confirmada ? totals(sFeta.exercicis) : { minuts: 0, carrega: 0 };

    var dies = DIES.map(function (d) {
      var c = cellaBuida(d);
      if (j.baixa) { c.baixa = j.baixa; return c; }
      if (d !== DIA_FET) return c;

      // Com hi arribava, al mati.
      if (j.fatiga) {
        c.te_abans = true;
        c.fatiga = j.fatiga;
        c.son = j.son;
        if (j.molestia) {
          c.molestia = true;
          c.zona = j.zona;
          c.dolor = j.dolor;
          c.limita = !!j.limita;
        }
      }
      // I com l'ha acabat. Nomes si la sessio esta confirmada: mentre
      // nomes sigui un pla, elles encara no han contestat res.
      if (confirmada && j.duresa !== null && j.duresa !== undefined) {
        c.te_despres = true;
        c.duresa = j.duresa;
        c.minuts = t.minuts;
        c.carrega = j.duresa * t.minuts;
        c.tipus_sessio = 'Entrenament';
        c.sessions = [{ equip: EQUIP, duresa: j.duresa, minuts: t.minuts,
                        carrega: j.duresa * t.minuts, tipus_sessio: 'Entrenament' }];
        if (j.comentari) c.comentaris.push({ moment: 'abans', text: j.comentari });
      }
      return c;
    });

    var setmana = dies.reduce(function (s, c) { return s + (Number(c.carrega) || 0); }, 0);
    var previa = 820;
    return {
      id: j.id, nom: j.nom, dorsal: j.dorsal, equip: EQUIP, equips: [EQUIP],
      dies: dies,
      carrega_setmana: setmana,
      mitjana_previa: previa,
      ratio: setmana ? Math.round((setmana / previa) * 100) / 100 : null,
      motiu_ratio: ''
    };
  }

  function panell() {
    var confirmada = ESTAT.sessions[DIA_FET] && ESTAT.sessions[DIA_FET].estat === 'fet';
    var alertes = [];
    if (confirmada) {
      alertes.push({
        nivell: 'vermella', jugadora: 'Aina Bosch', id_jugadora: 'demo-4',
        titol: 'Dolor que limita',
        detall: 'genoll dret · dolor 7/10 · ' + DIA_FET
      });
      alertes.push({
        nivell: 'taronja', jugadora: 'Júlia Mir', id_jugadora: 'demo-5',
        titol: 'Fatiga sostinguda',
        detall: 'cansament 5 i 4 (' + suma(DIA_FET, -2) + ' i ' + DIA_FET + ')'
      });
      alertes.push({
        nivell: 'taronja', jugadora: 'Noa Sala', id_jugadora: 'demo-14',
        titol: 'Salt de càrrega', detall: 'ratio 1.42 (llindar 1.3)'
      });
    }

    var entrenaments = {};
    Object.keys(ESTAT.sessions).forEach(function (d) {
      var s = ESTAT.sessions[d];
      var t = totals(s.exercicis);
      entrenaments[d] = { id: s.id, equip: EQUIP, estat: s.estat,
                          minuts: t.minuts, carrega: t.carrega };
    });

    var baixa = jugadoraPerDorsal(17);
    return { ok: true, data: {
      setmana: DILLUNS,
      usuari: USUARI,
      dies: DIES,
      dies_esperats: DIES.filter(function (d, k) {
        return ENTRENO.indexOf(k) !== -1 && d <= AVUI;
      }),
      llindar: 1.3,
      equips: [EQUIP],
      jugadores: PLANTILLA.map(filaJugadora),
      baixes: [{
        id_jugadora: baixa.id, jugadora: baixa.nom, equip: EQUIP,
        motiu: 'lesio', zona: 'Turmell', dolor: 4,
        des: suma(AVUI, -9), dies: 9, llarga: false
      }],
      alertes: alertes,
      compliment: (function () {
        var esperats = 11 * 2, rebuts = 0;
        PLANTILLA.forEach(function (j) {
          if (j.baixa) return;
          if (j.fatiga) rebuts++;
          if (confirmada && j.duresa !== null) rebuts++;
        });
        return { esperats: esperats, rebuts: rebuts,
                 percentatge: Math.round((rebuts / esperats) * 100),
                 sense_resposta: confirmada ? ['Queralt Fabra'] : [] };
      })(),
      entrenaments: entrenaments,
      gestions: ESTAT.gestions
    }};
  }

  /* ═════════ el planificador ═════════ */
  function entrenaments() {
    var dies = {};
    Object.keys(ESTAT.sessions).forEach(function (d) {
      var s = ESTAT.sessions[d];
      var t = totals(s.exercicis);
      dies[d] = { id: s.id, estat: s.estat, minuts: t.minuts, carrega: t.carrega,
                  valoracio: s.valoracio, objectiu: s.objectiu, comentari: s.comentari,
                  exercicis: s.exercicis };
    });
    return { ok: true, data: {
      equip: EQUIP, setmana: DILLUNS, dies: dies,
      mitjana_previa: 2180, setmanes_previes: 3,
      pes_de_10: 14, minuts_exercici: 10, minuts_minims: 75
    }};
  }

  /* ═════════ desar ═════════
     Es desa de debo, pero nomes aqui dins: aixi confirmar una sessio
     davant de tothom fa el que ha de fer (el panell canvia, apareix la
     comparacio) sense que res surti del portatil. */
  function desaEntrenament(p) {
    var t = totals(p.exercicis);
    var previ = ESTAT.sessions[p.data] || {};
    ESTAT.sessions[p.data] = {
      id: p.id || previ.id || ('s-' + p.data),
      estat: p.estat,
      exercicis: p.exercicis,
      valoracio: p.valoracio === '' ? (previ.valoracio === undefined ? null : previ.valoracio) : p.valoracio,
      objectiu: p.objectiu === '' ? (previ.objectiu === undefined ? null : previ.objectiu)
                                  : (p.objectiu === 'si'),
      comentari: p.comentari === '' ? (previ.comentari || '') : p.comentari
    };
    return { ok: true, data: { id: ESTAT.sessions[p.data].id, estat: p.estat,
                               minuts: t.minuts, carrega: t.carrega }};
  }

  var OPCIONS = {
    jo:    { fet: 'Ho gestiona' },
    fisio: { fet: 'Demanada la fisio' },
    coord: { fet: 'Avisada la coordinació' }
  };

  function desaAlerta(p) {
    var j = PLANTILLA.filter(function (x) { return x.id === p.id_jugadora; })[0];
    var o = OPCIONS[p.opcio] || OPCIONS.jo;
    ESTAT.gestions[p.id_jugadora] = {
      data: AVUI, opcio: p.opcio, fet: o.fet, qui: USUARI.nom,
      nota: p.nota || '', dies: 0
    };
    return { ok: true, data: {
      id: 'al-demo', data: AVUI, opcio: p.opcio, fet: o.fet, qui: USUARI.nom,
      nom: j ? j.nom : '', equip: EQUIP,
      senyals: p.senyals || '', nota: p.nota || '',
      /* L'app hi enganxa " al director esportiu" al darrere i en puja la
         primera lletra: amb 'enviat' en surt "Enviat al director esportiu." */
      correu: p.opcio === 'jo' ? 'no en calia cap' : 'enviat',
      tel_dt: p.opcio === 'jo' ? '' : '34600000000'
    }};
  }

  /* ═════════ la porta ═════════ */
  var fetchOriginal = window.fetch;
  window.fetch = function (url, opcions) {
    var adreca = String((url && url.url) || url || '');
    // Tot el que no sigui el full segueix el seu cami (l'app mateixa, les
    // icones...). Nomes s'intercepta Google.
    if (adreca.indexOf('script.google.com') === -1) {
      return fetchOriginal.apply(window, arguments);
    }

    var cos = {};
    try { cos = JSON.parse((opcions && opcions.body) || '{}'); } catch (e) { cos = {}; }
    var p = cos.payload || {};
    var r;

    switch (cos.action) {
      case 'entrar':
        r = { ok: true, data: { tipus: 'entrenador', usuari: USUARI,
                                tipus_sessio: [], trams: [] } };
        break;
      case 'getPanell':      r = panell(); break;
      case 'getEntrenaments': r = entrenaments(); break;
      case 'saveEntrenament': r = desaEntrenament(p); break;
      case 'saveAlerta':     r = desaAlerta(p); break;
      case 'getCataleg':     r = { ok: true, data: { exercicis: [], pes_de_10: 14 } }; break;
      case 'sync':           r = { ok: true, data: { resultats: [] } }; break;
      default:
        /* La resta de pantalles (dia de partit, informes, fitxa) no son
           part de la demo: contesten buit en comptes de petar. */
        r = { ok: true, data: {} };
    }

    return Promise.resolve(new Response(JSON.stringify(r), {
      status: 200, headers: { 'Content-Type': 'application/json' }
    }));
  };

  /* Els informes van per una altra adreca i tampoc han de sortir d'aqui.
     No en formen part: si algu hi entra, que ho digui i no es quedi
     carregant per sempre. */
  var FORA = 'Aquesta part no entra a la demo.';

  /* El boto de WhatsApp obre wa.me amb el missatge escrit. En una demo
     projectada aixo obriria la conversa de debo amb el director esportiu
     a la pantalla gran. Aqui s'ensenya el missatge, que de fet es el que
     es vol que es vegi. */
  var openOriginal = window.open;
  window.open = function (adreca) {
    var a = String(adreca || '');
    if (a.indexOf('wa.me') !== -1) {
      var text = '';
      try { text = decodeURIComponent(a.split('text=')[1] || ''); } catch (e) { text = a; }
      ensenyaWhatsApp(text);
      return null;
    }
    return openOriginal.apply(window, arguments);
  };

  /* El missatge del WhatsApp, projectat. Un alert() del navegador
     ensenyaria "localhost diu:" i un marc de Chrome al mig de la pantalla
     gran; aixo es llegeix i s'enten des del fons de la sala. */
  function ensenyaWhatsApp(text) {
    var fons = document.createElement('div');
    fons.style.cssText = 'position:fixed; inset:0; z-index:10000; background:rgba(0,0,0,.72);' +
      'display:flex; align-items:center; justify-content:center; padding:24px;';
    var caixa = document.createElement('div');
    caixa.style.cssText = 'background:#111b21; color:#e9edef; border-radius:16px;' +
      'max-width:520px; width:100%; padding:20px 22px;' +
      'font:15px/1.55 system-ui,sans-serif; box-shadow:0 20px 60px rgba(0,0,0,.6);';

    var dalt = document.createElement('div');
    dalt.textContent = 'Mode demo · el WhatsApp no s’envia';
    dalt.style.cssText = 'font:700 11px/1 system-ui,sans-serif; letter-spacing:.1em;' +
      'text-transform:uppercase; color:#f5a524; margin-bottom:14px;';

    // El globus verd del WhatsApp, perque es vegi d'un cop que es allo.
    var globus = document.createElement('div');
    globus.textContent = text;
    globus.style.cssText = 'background:#005c4b; border-radius:12px; padding:12px 14px;' +
      'white-space:pre-wrap; word-break:break-word;';

    var peu = document.createElement('div');
    peu.textContent = 'Això és el que li arribaria al director esportiu.';
    peu.style.cssText = 'color:#8696a0; font-size:13px; margin:14px 0 16px;';

    var boto = document.createElement('button');
    boto.type = 'button';
    boto.textContent = 'Tancar';
    boto.style.cssText = 'width:100%; min-height:44px; border:0; border-radius:11px;' +
      'background:#2a3942; color:#e9edef; font:600 15px system-ui,sans-serif;';

    function tanca() { if (fons.parentNode) document.body.removeChild(fons); }
    boto.addEventListener('click', tanca);
    fons.addEventListener('click', function (ev) { if (ev.target === fons) tanca(); });

    caixa.appendChild(dalt);
    caixa.appendChild(globus);
    caixa.appendChild(peu);
    caixa.appendChild(boto);
    fons.appendChild(caixa);
    document.body.appendChild(fons);
  }

  /* ═════════ el rètol ═════════
     Que ningu es pensi mai que alla hi ha jugadores de debo. */
  function retol() {
    if (document.getElementById('retol-demo')) return;
    var d = document.createElement('div');
    d.id = 'retol-demo';
    d.textContent = 'MODE DEMO · jugadores inventades · no toca el full';
    d.style.cssText = 'position:fixed; left:0; right:0; bottom:0; z-index:9999;' +
      'background:#f5a524; color:#1a1200; font:700 12px/1 system-ui,sans-serif;' +
      'letter-spacing:.08em; text-transform:uppercase; text-align:center;' +
      'padding:7px 10px; pointer-events:none;';
    document.body.appendChild(d);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', retol);
  } else {
    retol();
  }

  /* Que no es quedi cap codi desat d'una demo anterior demanant pas: amb
     ?demo s'entra amb qualsevol codi, i el de l'ultima vegada ja va be. */
  console.log('MODE DEMO actiu. Entra amb el codi que vulguis. ' +
              'Dia ja fet: ' + DIA_FET + ' · dia per muntar: ' + DIA_BUIT +
              ' · ' + FORA);
})();
