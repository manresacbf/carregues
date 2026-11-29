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
  const CATALEG = [
    { id: 'esc', nom: 'Escalfament / activació',   pes: 2, min: 10, usual: true },
    { id: 'tir', nom: 'Tir en moviment',           pes: 3, min: 12, usual: true },
    { id: 'tec', nom: 'Tècnica individual',        pes: 3, min: 12, usual: true },
    { id: '1x1', nom: '1x1 mig camp',              pes: 7, min: 12, usual: true },
    { id: '2x2', nom: '2x2 amb oposició',          pes: 7, min: 14, usual: true },
    { id: '3x3', nom: '3x3 mig camp',              pes: 8, min: 15, usual: true },
    { id: 'tra', nom: 'Transició atac-contraatac', pes: 8, min: 13, usual: true },
    { id: '5x5', nom: '5x5 amb consigna',          pes: 8, min: 18, usual: true },
    { id: 'mob', nom: 'Mobilitat amb pilota',      pes: 2, min: 8 },
    { id: 'ron', nom: 'Rondo de manteniment',      pes: 4, min: 8 },
    { id: 'agi', nom: 'Circuit d’agilitat',   pes: 6, min: 10 },
    { id: 'for', nom: 'Força i salts',             pes: 9, min: 15 },
    { id: 'blo', nom: 'Bloqueig directe, sense oposició', pes: 4, min: 10 },
    { id: 'aju', nom: 'Ajudes defensives 2x2',     pes: 6, min: 12 },
    { id: 'pos', nom: 'Atac posicional sense defensa',    pes: 5, min: 12 },
    { id: 'par', nom: 'Partidet d’entrenament', pes: 9, min: 20 },
    { id: 'rec', nom: 'Recuperació activa',        pes: 1, min: 8 },
    { id: 'cal', nom: 'Tornada a la calma',        pes: 1, min: 7 }
  ];

  const ULTIM = [
    { id: 'esc', min: 10 }, { id: 'tir', min: 12 }, { id: '3x3', min: 15 },
    { id: 'tra', min: 13 }, { id: '5x5', min: 18 }, { id: 'cal', min: 7 }
  ];

  const MITJANA_PREVIA = 1050;

  const SETMANA = [
    { dia: 'dl', num: 30, llarg: 'Dilluns 30 de novembre', avui: true, estat: 'previst',
      tasques: copia(ULTIM) },
    { dia: 'dm', num: 1, llarg: 'Dimarts 1 de desembre', estat: 'cap', tasques: [] },
    { dia: 'dc', num: 2, llarg: 'Dimecres 2 de desembre', estat: 'previst', tasques: [
      { id: 'esc', min: 10 }, { id: 'tir', min: 12 }, { id: '3x3', min: 15 },
      { id: 'tra', min: 13 }, { id: '5x5', min: 18 }, { id: 'cal', min: 7 }] },
    { dia: 'dj', num: 3, llarg: 'Dijous 3 de desembre', estat: 'cap', tasques: [] },
    { dia: 'dv', num: 4, llarg: 'Divendres 4 de desembre', estat: 'previst', tasques: [
      { id: 'esc', min: 10 }, { id: 'for', min: 15 }, { id: '2x2', min: 14 },
      { id: 'par', min: 24 }, { id: 'cal', min: 7 }] },
    { dia: 'ds', num: 5, llarg: 'Dissabte 5 de desembre', estat: 'partit', tasques: [] },
    { dia: 'dg', num: 6, llarg: 'Diumenge 6 de desembre', estat: 'cap', tasques: [] }
  ];

  let iDia = 0;
  let totLlista = false;
  let assistents = 13;

  function copia(l) { return l.map((x) => ({ id: x.id, min: x.min })); }
  function exercici(id) { return CATALEG.filter((e) => e.id === id)[0] || null; }
  function coma(n) { return String(n).replace('.', ','); }
  function mil(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }

  function totalsDe(tasques) {
    let min = 0, car = 0;
    tasques.forEach((t) => { const e = exercici(t.id); min += t.min; car += e.pes * t.min; });
    return { min: min, car: car, duresa: min ? car / min : 0 };
  }

  function avisa(text) {
    const t = $('#toast');
    t.textContent = text;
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
    aLaSetmana();
  }

  /* ═════════ la setmana ═════════ */
  function aLaSetmana() {
    $('#titol').textContent = 'La setmana';
    $('#enrere').classList.add('amagat');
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

      '<p class="meta" style="margin:14px 2px 0">Toca un dia per muntar-lo o canviar-lo.</p>' +
      '<button type="button" class="btn secundari" id="surt" style="margin-top:18px">Sortir de la prova</button>';

    $$('#contingut [data-dia]').forEach((b) =>
      b.addEventListener('click', () => obreDia(Number(b.getAttribute('data-dia')))));
    $('#surt').addEventListener('click', () => {
      $('#vista-app').classList.add('amagat');
      $('#vista-qui').classList.remove('amagat');
      $('#codi').value = '';
    });
  }

  /* ═════════ un dia ═════════ */
  function obreDia(i) {
    iDia = i;
    const d = SETMANA[i];
    $('#titol').textContent = d.avui ? 'Avui' : 'Dia ' + d.num;
    $('#enrere').classList.remove('amagat');
    pintaDia();
    window.scrollTo(0, 0);
  }

  function pintaDia() {
    const d = SETMANA[iDia];
    const t = totalsDe(d.tasques);

    const tasques = d.tasques.map((x, i) => {
      const e = exercici(x.id);
      return '<div class="tasca">' +
          '<span class="nom">' + esc(e.nom) + '</span>' +
          '<span class="mins">' +
            '<button type="button" class="pas" data-menys="' + i + '" ' +
              'aria-label="Menys minuts">&minus;</button>' +
            '<span class="valor">' + x.min + '<small>min</small></span>' +
            '<button type="button" class="pas" data-mes="' + i + '" ' +
              'aria-label="M&eacute;s minuts">+</button>' +
            '<button type="button" class="treu" data-treu="' + i + '" ' +
              'aria-label="Treure">&#10005;</button>' +
          '</span>' +
          '<span class="sota">pes ' + e.pes + ' &middot; ' + (e.pes * x.min) + ' de c&agrave;rrega</span>' +
        '</div>';
    }).join('');

    const xips = CATALEG.filter((e) => totLlista || e.usual).map((e) =>
      '<button type="button" class="xip-ex" data-afegir="' + e.id + '">' +
        esc(e.nom) + '<span class="pes">pes ' + e.pes + '</span></button>').join('');

    $('#contingut').innerHTML =
      '<p class="meta" style="margin:0 0 14px">' + esc(d.llarg) + (d.avui ? ' &middot; avui' : '') + '</p>' +

      '<button type="button" class="repeteix" id="repetir">' +
        '<span class="ic">&#8634;</span>' +
        '<span><b>Com el de divendres</b>' +
        '<span>6 exercicis &middot; 75 min &middot; el canvies despr&eacute;s si cal</span></span>' +
      '</button>' +

      '<div class="card"><div class="eyebrow">Qu&egrave; hi ha previst</div>' +
        '<div style="margin-top:10px">' + tasques + '</div>' +
        (d.tasques.length ? '' :
          '<p class="meta" style="margin:2px 0 0">Encara no hi ha cap exercici. ' +
          'Toca&rsquo;n un de la llista de sota.</p>') +
      '</div>' +

      '<div class="card"><div class="eyebrow">Afegir-hi un exercici</div>' +
        '<div class="xips" style="margin-top:10px">' + xips + '</div>' +
        '<button type="button" class="mes-link" id="veure-mes">' +
          (totLlista ? 'Deixar nom&eacute;s els de sempre' : 'Veure la llista sencera') +
        '</button>' +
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
      d.tasques.push({ id: e.id, min: e.min });
      if (d.estat === 'cap') d.estat = 'previst';
      pintaDia();
    }));
    $('#repetir').addEventListener('click', () => {
      d.tasques = copia(ULTIM);
      if (d.estat === 'cap') d.estat = 'previst';
      pintaDia();
    });
    $('#veure-mes').addEventListener('click', () => { totLlista = !totLlista; pintaDia(); });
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
    const real = 6.4;                      // el que hauria dit l'equip
    const dif = real - prev;

    const veredicte = Math.abs(dif) < 0.4
      ? 'Ha anat <b>com la tenies pensada</b>.'
      : (dif > 0
        ? 'Els ha costat <b>m&eacute;s del que estava previst</b>. Val la pena mirar qu&egrave; ha pujat.'
        : 'Els ha costat <b>menys del que estava previst</b>.');

    const jug = [
      ['Marta Pons', '+2,6', 'var(--vermell)', 'Ha posat 9 &middot; l&rsquo;equip, 6,4 &middot; arribava amb cansament 4'],
      ['Alba Roca', '+1,6', 'var(--avis)', 'Ha posat 8 &middot; l&rsquo;equip, 6,4'],
      ['Nina Clotet', '&minus;2,4', 'var(--text-dim)', 'Ha posat 4 &middot; l&rsquo;equip, 6,4']
    ].map((j) =>
      '<div class="jug-fila">' +
        '<span class="nom">' + j[0] + '</span>' +
        '<span class="dif" style="color:' + j[2] + '">' + j[1] + '</span>' +
        '<span class="per">' + j[3] + '</span>' +
      '</div>').join('');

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
              '%; background:var(--avis)"></span></span>' +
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

      '<button type="button" class="btn secundari" id="torna">Tornar a la setmana</button>';

    $('#torna').addEventListener('click', aLaSetmana);
    window.scrollTo(0, 0);
  }

  /* ═════════ arrencada ═════════ */
  $('#form-codi').addEventListener('submit', entra);
  $('#enrere').addEventListener('click', aLaSetmana);
  $('#versio').textContent = 'prova';
})();
