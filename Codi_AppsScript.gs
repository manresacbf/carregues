/**
 * Backend de l'app "Càrregues MCBF" (equips de rendiment del Manresa CBF).
 *
 * COM POSAR-HO EN MARXA
 * ---------------------
 * 1) Crea un Google Sheet nou i anomena'l  Càrregues MCBF.
 * 2) Extensions -> Apps Script. Esborra el que hi hagi i enganxa aquest
 *    fitxer sencer. Desa.
 * 3) Tria la funcio "setup" i clica ▶ Executar. Crea les 3 pestanyes amb
 *    les capçaleres correctes i la configuracio inicial.
 * 4) Omple la pestanya Jugadores (nom, dorsal, equip, activa = SI) i,
 *    a Config, canvia el pin_staff i els dies d'entrenament.
 * 5) Desplega -> Nou desplegament -> "Aplicacio web":
 *       Executa com:  Jo (el teu compte)
 *       Qui hi te acces:  Qualsevol persona
 *    Copia la URL que acaba en /exec i enganxa-la a CONFIG.API_URL
 *    dins d'index.html.
 *
 * SI DESPRES CANVIES AQUEST CODI: Desplega -> Gestiona desplegaments ->
 * llapis -> Versio: Nova versio -> Desplega. La URL /exec no canvia.
 *
 * PRIVACITAT (§9 de les instruccions, aplicada aqui, no nomes al paper)
 * --------------------------------------------------------------------
 * - Les dades d'estat i de dolor NOMES surten d'aqui amb pin_staff
 *   correcte. No hi ha cap accio que, donat un id de jugadora, retorni
 *   el seu historic sense PIN.
 * - getJugadores nomes retorna nom, dorsal i equip: cap dada de salut.
 * - saveRegistre no retorna res d'altres jugadores, nomes la carrega
 *   calculada del registre que acaba de desar.
 */

/* ------------------------------------------------------------------ *
 *  Esquema                                                            *
 * ------------------------------------------------------------------ */

var FULLS = {
  jugadores: {
    nom: 'Jugadores',
    clau: 'id',
    // 'codi' es amb que entra la jugadora a l'app. Ha de ser unic a tot el
    // club, tambe respecte dels codis de l'staff: vegeu entrar_().
    capcalera: ['id', 'nom', 'dorsal', 'equip', 'activa', 'codi'],
    text: ['id', 'dorsal', 'codi']
  },
  registres: {
    nom: 'Registres',
    /* La clau real d'un registre no es l'id sino jugadora+dia+moment, i a
       'despres' tambe l'equip: vegeu desaRegistre_(). L'id nomes identifica
       l'enviament del mobil. */
    clau: 'id',
    // nom_jugadora es nomes per poder llegir el full amb ulls humans: qui mana
    // es id_jugadora. Si canvia un nom a Jugadores, les files velles conserven
    // el que hi havia el dia que es van escriure.
    // moment: 'abans' | 'despres' | 'partit' | 'baixa'.
    // 'baixa' es el dia que la jugadora diu que no entrena. El motiu diu per
    // que ('lesio', 'malaltia', 'altres') o que ja torna ('alta'). Una baixa
    // dura fins que torna a registrar un entrenament o fins que la tanca.
    // valoracio (1-5) es la cara de "com ha anat": nomes a despres i partit.
    // duresa es guarda SEMPRE en escala 0-10, encara que la jugadora triï
    // entre cinc cares, perque les setmanes velles i les noves es puguin
    // comparar: la carrega es duresa x minuts i canviar l'escala la partiria.
    /* equip: amb quin equip ha fet AQUESTA sessio. Per a la majoria es el seu
       unic equip i l'app l'omple sola. Per a qui dobla es el que fa que la
       seva resposta es pugui comparar amb la sessio que va muntar aquell
       entrenador: sense aixo, el dimarts del U18 es compararia amb el pla
       del U16. A 'abans' i 'baixa' va en blanc a proposit: com arriba al mati
       no es d'un equip, es del dia. */
    capcalera: ['id', 'id_jugadora', 'nom_jugadora', 'data', 'moment', 'son', 'fatiga', 'anim',
                'te_molestia', 'zona_molestia', 'dolor', 'limita', 'valoracio', 'duresa',
                'tipus_sessio', 'minuts', 'carrega', 'comentari', 'motiu', 'timestamp',
                'equip'],
    text: ['id', 'id_jugadora', 'data', 'moment', 'te_molestia', 'limita', 'tipus_sessio',
           'motiu', 'timestamp', 'equip']
  },
  usuaris: {
    nom: 'Usuaris',
    clau: 'pin',
    // rol: 'director' (ho veu tot) o 'entrenador' (nomes els seus equips).
    // equips: llista separada per comes. Un entrenador sense equips no veu
    // res: val mes que es quedi curt que no pas que ho obri tot per error.
    // prova: 'si' nomes als entrenadors que estan provant les novetats
    // (planificar i confirmar sessions). La resta veu el panell de sempre.
    // Es una columna i no una branca de codi: aixi s'hi posa i es treu gent
    // sense publicar res.
    capcalera: ['pin', 'nom', 'rol', 'equips', 'prova'],
    text: ['pin', 'equips', 'prova']
  },
  // Una fila per partit o entrenament, escrita per l'entrenador.
  sessions: {
    nom: 'Sessions',
    clau: 'id',
    // estat: 'previst' mentre nomes es un pla i 'fet' quan l'entrenador
    // confirma que s'ha fet. Un pla NO suma carrega a ningu: nomes compta
    // el que esta fet.
    // minuts_total i carrega son el resum del que hi ha a Exercicis sessio.
    // Es guarden per no haver de sumar trenta files cada cop que s'obre el
    // panell, pero els que manen son els de la pestanya de detall.
    capcalera: ['id', 'data', 'equip', 'tipus', 'responsable', 'valoracio',
                'objectiu', 'comentari', 'timestamp', 'estat', 'minuts_total', 'carrega'],
    text: ['id', 'data', 'tipus', 'objectiu', 'timestamp', 'estat']
  },

  /* El cataleg d'exercicis, tal com el va definir el director esportiu.
     Aqui es la REFERENCIA llegible i la font per recalcular: l'app en porta
     una copia per poder ensenyar la carrega prevista mentre es munta la
     sessio, encara que no hi hagi cobertura.

     id      no es toca MAI un cop s'ha fet servir. Si un exercici es
             retira, es posa actiu = no; no es reaprofita l'id per a una
             altra cosa o tots els registres vells menteixen.
     pes     la carrega per minut.
     bonus   quant se suma al pes si l'entrenador el marca competitiu.
             0 vol dir que aquell exercici no pot ser-ho. */
  /* Que s'ha decidit fer amb l'alerta d'una jugadora. Una fila per
     decisio: qui se n'ocupa, qui ho ha dit i quan. No es modifica mai cap
     fila; si cal canviar de parer, se'n posa una de nova i mana la mes
     recent. Aixi queda el rastre de tot el que s'ha anat fent. */
  alertes: {
    nom: 'Alertes',
    clau: 'id',
    capcalera: ['id', 'data', 'id_jugadora', 'nom_jugadora', 'equip',
                'opcio', 'qui', 'nota', 'senyals', 'timestamp'],
    text: ['id', 'data', 'id_jugadora', 'opcio', 'timestamp']
  },

  exercicis: {
    nom: 'Exercicis',
    clau: 'id',
    capcalera: ['id', 'bloc', 'nom', 'pes', 'bonus', 'actiu'],
    text: ['id', 'bloc', 'actiu']
  },

  /* Els exercicis de cada sessio: una fila per exercici.
     Es guarden els INGREDIENTS (quin exercici, quants minuts, si era
     competitiu) i tambe la carrega que en va sortir. El dia que s'ajustin
     els pesos, amb els ingredients es pot recalcular tot el passat; si
     nomes hi hagues la carrega, les setmanes d'abans i les de despres no
     es podrien comparar mai mes. */
  sessio_exercicis: {
    nom: 'Exercicis sessió',
    clau: 'id',
    capcalera: ['id', 'id_sessio', 'data', 'equip', 'exercici', 'minuts',
                'competitiu', 'carrega'],
    text: ['id', 'id_sessio', 'data', 'exercici', 'competitiu']
  },
  // Una fila per jugadora i partit: els minuts que ha jugat.
  minuts: {
    nom: 'Minuts',
    clau: 'id',
    capcalera: ['id', 'data', 'equip', 'id_jugadora', 'nom_jugadora',
                'minuts', 'tram', 'timestamp'],
    text: ['id', 'data', 'id_jugadora', 'tram', 'timestamp']
  },
  config: {
    nom: 'Config',
    clau: 'clau',
    capcalera: ['clau', 'valor'],
    text: ['clau', 'valor']
  }
};

/* Trams de minuts que tria l'entrenador. Es guarda el tram tal com el tria
   i, per calcular la carrega, el punt mig del tram. */
var TRAMS_MINUTS = [
  { tram: '1-5',   minuts: 3 },
  { tram: '6-10',  minuts: 8 },
  { tram: '11-15', minuts: 13 },
  { tram: '16-20', minuts: 18 },
  { tram: '21-25', minuts: 23 },
  { tram: '26-30', minuts: 28 },
  { tram: '31-35', minuts: 33 },
  { tram: '36-40', minuts: 38 }
];

function minutsDelTram_(tram) {
  var t = text_(tram);
  for (var i = 0; i < TRAMS_MINUTS.length; i++) {
    if (TRAMS_MINUTS[i].tram === t) return TRAMS_MINUTS[i].minuts;
  }
  return '';
}

var CONFIG_INICIAL = [
  ['pin_staff', '1234'],
  ['equips', 'Sènior A'],
  ['llindar_carrega', '1,3'],
  // Dies que es considera que toca entrenar. Serveixen per saber quantes
  // respostes s'esperen i, per tant, per calcular el compliment.
  ['dies_recordatori', 'dl,dc,dv'],
  ['minuts_defecte', '90'],
  // Tipus d'entrenament i els minuts que val cadascun, tal com es compten
  // al club. Es toca aqui, no al codi.
  ['tipus_sessio', 'Pista:75, Físic + pista:120, Doble sessió:120, Físic + pista + tècnic:160'],

  /* El pes mitja que es considera una sessio de 10 sobre 10. Serveix NOMES
     per poder posar de costat el que planteja l'entrenador (pes x minuts,
     en unitats d'aquest full) i el que contesten les jugadores (duresa de
     0 a 10). No toca cap carrega ni cap ratio: nomes la comparacio.
     14 vol dir "una sessio sencera de 3x3 o 4x4 continuat seria un 10".
     Es l'unic numero d'aqui que no surt del cataleg, i es revisa a ma quan
     hi hagi unes quantes setmanes de sessions confirmades. */
  ['pes_de_10', '14'],

  /* On van els correus de les alertes. Si una adreca es buida, no s'hi
     envia res i la resta funciona igual: aixi es pot comencar amb la del
     director esportiu i afegir la del coordinador mes endavant sense
     tocar codi ni publicar res. */
  ['mail_dt', ''],
  ['mail_coordinador', ''],

  /* Dies que una decisio sobre una alerta segueix comptant. Passat aquest
     temps, si la jugadora torna a tenir senyals es tracta com una cosa
     nova i no pas com la de fa un mes. Catorze es un punt de partida, no
     una veritat: es canvia aqui. */
  ['dies_alerta_oberta', '14'],

  /* De quina adreca surten els correus, i amb quin nom.
     NO n'hi ha prou d'escriure-la aqui: aquesta adreca ha de ser un
     "send mail as" verificat del compte de Google que executa l'script.
     Executa provaRemitent() per saber quines hi ha disponibles i si
     aquesta val. Si es deixa buida, surten de l'adreca del compte. */
  ['mail_remitent', 'dt@manresacbf.com'],
  ['nom_remitent', 'Rendiment MCBF'],

  /* A on han de contestar. Mentre el remitent no pugui ser l'adreca del
     club, aixo es el que fa que una resposta vagi a parar al lloc bo en
     comptes de a la bustia personal de qui te l'script. */
  ['mail_respondre_a', 'dt@manresacbf.com'],

  /* El telefon del director esportiu, per poder-li obrir un WhatsApp amb
     l'avis ja escrit. Amb prefix de pais i sense cap espai ni el signe +:
     per exemple 34600112233. Si es deixa buit, el boto no surt.
     NOMES es un numero, d'un adult que ho autoritza: no te res a veure amb
     posar al full els telefons de les jugadores, que es una altra decisio. */
  ['tel_dt', ''],

  // Minuts que es posen en afegir un exercici a una sessio.
  ['minuts_exercici', '10']
];

var DIES_CODI = ['dg', 'dl', 'dm', 'dc', 'dj', 'dv', 'ds'];   // getUTCDay(): 0=diumenge

/* Sessions registrades que calen cada setmana per fiar-se de la ratio.
   Ha de coincidir amb el mateix valor de l'informe de l'equip tecnic. */
var MIN_SESSIONS_RATIO = 3;

var MAX_ERRADES = 8;
var FINESTRA_MS = 5 * 60 * 1000;

/* ------------------------------------------------------------------ *
 *  Preparacio del full                                                *
 * ------------------------------------------------------------------ */

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  Object.keys(FULLS).forEach(function (clau) {
    var def = FULLS[clau];
    var sh = ss.getSheetByName(def.nom) || ss.insertSheet(def.nom);
    if (String(sh.getRange(1, 1).getValue() || '').trim() === '') {
      sh.getRange(1, 1, 1, def.capcalera.length).setValues([def.capcalera]);
      sh.getRange(1, 1, 1, def.capcalera.length).setFontWeight('bold');
      sh.setFrozenRows(1);
    }
    var caps = capcalera_(sh);

    // Columnes noves d'una versio posterior: s'afegeixen al final, sense
    // moure res del que ja hi ha. L'ordre no importa, el codi hi accedeix
    // sempre pel nom de la capcalera.
    var falten = def.capcalera.filter(function (c) { return caps.indexOf(c) === -1; });
    if (falten.length && caps.length) {
      var nova = sh.getRange(1, caps.length + 1, 1, falten.length);
      nova.setValues([falten]);
      nova.setFontWeight('bold');
      caps = capcalera_(sh);
    }

    (def.text || []).forEach(function (nomCol) {
      var i = caps.indexOf(nomCol);
      if (i !== -1) sh.getRange(2, i + 1, sh.getMaxRows() - 1, 1).setNumberFormat('@');
    });
  });

  var conf = ss.getSheetByName(FULLS.config.nom);
  var existents = files_('config').map(function (f) { return String(f.clau || '').trim(); });
  var afegir = CONFIG_INICIAL.filter(function (c) { return existents.indexOf(c[0]) === -1; });
  if (afegir.length) conf.getRange(conf.getLastRow() + 1, 1, afegir.length, 2).setValues(afegir);

  var noms = omplirNomsJugadores_();
  var codis = generaCodis_();
  var repetits = codisRepetits_();

  ss.toast('Pestanyes preparades' + (noms ? ' · ' + noms + ' noms omplerts' : '') +
           (codis ? ' · ' + codis + ' codis de jugadora generats' : '') +
           (repetits.length ? ' · ATENCIO: ' + repetits.length + ' codis repetits' : '') +
           '. Omple Jugadores i Usuaris.', 'Rendiment MCBF', 10);

  /* El toast se'n va sol i aixo no es pot passar per alt: dos codis iguals
     voldrien dir que una persona entra com una altra. */
  if (repetits.length) {
    var avis = 'Hi ha ' + repetits.length +
      (repetits.length === 1 ? ' codi repetit:' : ' codis repetits:') +
      '\n\n' + repetits.join('\n') +
      '\n\nMentre siguin iguals, qui entri amb aquest codi entrara com la primera ' +
      'de la llista. Canvia\'ls a la columna "codi" de Jugadores, o al "pin" ' +
      'd\'Usuaris.';
    Logger.log(avis);
    try {
      var ui = SpreadsheetApp.getUi();
      ui.alert('Rendiment MCBF', avis, ui.ButtonSet.OK);
    } catch (err) {
      /* Segons d'on s'executi setup() no hi ha finestra on ensenyar-ho; al
         registre d'execucions hi es igualment. */
    }
  }
}


/* ------------------------------------------------------------------ *
 *  El cataleg d'exercicis                                             *
 * ------------------------------------------------------------------ */

/* Els 37 exercicis del director esportiu. Nomes serveix per no haver-los
   d'escriure a ma la primera vegada: omple la pestanya Exercicis si esta
   buida i, si ja te files, NO toca res i avisa. A partir d'aqui mana el
   full, no aquesta llista.

   El bonus es el que se suma al pes quan l'exercici es marca competitiu.
   El full del DT ho deia amb un "si" (que volia dir 2) o amb un 3 o un 4;
   aqui va sempre com a numero, i 0 vol dir que no pot ser competitiu. */
var CATALEG_INICIAL = [
  // id,     bloc,                            nom,                   pes, bonus
  ['esc1', 'Escalfament',                    'Fora pista',             1, 0],
  ['esc2', 'Escalfament',                    'Joc a pista',            3, 0],
  ['esc3', 'Escalfament',                    'Tec-tac bàsic',          4, 0],
  /* El fisic que fan abans (o despres) de la pista. Elles ja el sumen
     als seus minuts -- 'Fisic + pista' son 120 i 'Pista' 75, o sigui 45
     minuts -- i fins ara l'entrenador no el podia posar enlloc: el
     10/12 l'U18 va planificar 75 minuts i nou de dotze jugadores en van
     declarar 120. Amb pes 6 aquella sessio hauria donat una duresa
     prevista de 6,2 contra el 6,3 que van dir elles; sense el fisic,
     deia 7,4. El 6 surt d'aquella sessio, que es l'unica on es podia
     comprovar: el 3 i el 9 son una escala al voltant, per revisar al
     febrer amb el pes_de_10. Bonus 0: el fisic no es competitiu. */
  ['fis1', 'Físic',                          'Suau o preventiu',       3, 0],
  ['fis2', 'Físic',                          'Força o estàndard',      6, 0],
  ['fis3', 'Físic',                          'Fort',                   9, 0],
  /* Pes 0 a posta: una explicacio no cansa ningu. Pero els minuts SI que
     compten, i per aixo baixa la duresa prevista de la sessio: mitja hora
     amb un quart de pissarra al mig es, de mitjana, menys exigent que
     mitja hora sencera jugant. Que es exactament el que han sentit elles,
     que es amb qui ho comparem. */
  ['teo1', 'Teoria',                         'Explicació o pissarra',  0, 0],
  ['tir1', 'Tir',                            'Volum estàtic',          2, 0],
  ['tir2', 'Tir',                            'Volum en moviment',      3, 0],
  ['tir3', 'Tir',                            'Tir competitiu',         5, 0],
  ['tio1', 'Tècnica individual · atac',      '1 esforç',               5, 2],
  ['tio2', 'Tècnica individual · atac',      '2-3 esforços',           6, 2],
  ['tio3', 'Tècnica individual · atac',      'Continuat',              9, 2],
  ['tid1', 'Tècnica individual · defensa',   '1 esforç',               6, 2],
  ['tid2', 'Tècnica individual · defensa',   '2-3 esforços',           8, 2],
  ['tid3', 'Tècnica individual · defensa',   'Continuat',             10, 2],
  ['u1',   '1x1',                            'Mitja pista',            7, 2],
  ['u2',   '1x1',                            'Pista completa',         9, 2],
  ['u3',   '1x1',                            'Més de 2 esforços',     14, 2],
  ['d1',   '2x2',                            'Mitja pista',           10, 2],
  ['d2',   '2x2',                            'Pistes reduïdes',       11, 2],
  ['d3',   '2x2',                            '2x0 + oposició',        12, 2],
  ['d4',   '2x2',                            'Continuat',             14, 2],
  ['t1',   '3x3',                            'Mitja pista',           11, 2],
  ['t2',   '3x3',                            'Pistes reduïdes',       12, 2],
  ['t3',   '3x3',                            '3x0 + oposició',        13, 2],
  ['t4',   '3x3',                            'Continuat',             15, 2],
  ['q1',   '4x4',                            'Mitja pista',           12, 3],
  ['q2',   '4x4',                            'Pistes reduïdes',       14, 3],
  ['q3',   '4x4',                            '4x0 + oposició',        15, 3],
  ['q4',   '4x4',                            'Continuat',             17, 3],
  ['c1',   '5x5',                            'Mitja pista',           12, 4],
  ['c2',   '5x5',                            'Pistes reduïdes',       15, 4],
  ['c3',   '5x5',                            '5x0 + oposició',        16, 4],
  ['c4',   '5x5',                            'Continuat',             20, 4],
  ['s11',  'Superioritats +1',               'Mitja pista',           10, 3],
  ['s12',  'Superioritats +1',               'Pistes reduïdes',       12, 3],
  ['s13',  'Superioritats +1',               'Continuat',             15, 3],
  ['s21',  'Superioritats +2',               'Mitja pista',            9, 3],
  ['s22',  'Superioritats +2',               'Pistes reduïdes',       11, 3],
  ['s23',  'Superioritats +2',               'Continuat',             14, 3]
];


/** S'executa un sol cop, despres de setup(). Si la pestanya ja te
 *  exercicis no toca res: el full mana. */
function omplirCataleg() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(FULLS.exercicis.nom);
  if (!sh) {
    Logger.log('No hi ha la pestanya "' + FULLS.exercicis.nom + '". Executa setup() primer.');
    return;
  }

  var caps = capcalera_(sh);
  if (sh.getLastRow() > 1) {
    Logger.log('La pestanya "' + FULLS.exercicis.nom + '" ja te ' + (sh.getLastRow() - 1) +
               ' exercicis. No s\'hi toca res. Si els vols tornar a generar, ' +
               'buida-la a ma primer.');
    return;
  }

  // Per nom de columna i no per posicio: si algun dia se n'afegeix una al
  // mig, aixo segueix escrivint on toca.
  var files = CATALEG_INICIAL.map(function (e) {
    var fila = [];
    caps.forEach(function (c) {
      if (c === 'id') fila.push(e[0]);
      else if (c === 'bloc') fila.push(e[1]);
      else if (c === 'nom') fila.push(e[2]);
      else if (c === 'pes') fila.push(e[3]);
      else if (c === 'bonus') fila.push(e[4]);
      else if (c === 'actiu') fila.push('si');
      else fila.push('');
    });
    return fila;
  });

  sh.getRange(2, 1, files.length, caps.length).setValues(files);
  Logger.log('Escrits ' + files.length + ' exercicis a "' + FULLS.exercicis.nom + '".');
}


/**
 * Afegeix al full els exercicis de CATALEG_INICIAL que encara no hi son,
 * i no toca RES del que ja hi ha.
 *
 * omplirCataleg() no serveix per aixo: es nega a escriure si la pestanya
 * ja te files, perque el full mana sobre el codi i un pes canviat a ma
 * no s'ha de perdre mai. Pero quan s'afegeix un exercici nou a la llista
 * de referencia cal una manera de baixar-lo al full sense buidar-la.
 *
 * Es pot executar tantes vegades com es vulgui: si no hi ha res nou, no
 * escriu res i ho diu.
 */
function completaCataleg() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(FULLS.exercicis.nom);
  if (!sh) {
    Logger.log('No hi ha la pestanya "' + FULLS.exercicis.nom + '". Executa setup() primer.');
    return;
  }
  var caps = capcalera_(sh);
  var iId = caps.indexOf('id');
  if (iId === -1) {
    Logger.log('La pestanya "' + FULLS.exercicis.nom + '" no te columna "id".');
    return;
  }

  /* Els que ja hi son, actius o retirats. Un exercici retirat a ma NO
     s'ha de tornar a afegir: si el DT l'ha donat de baixa, per algun
     motiu sera. */
  var teId = {};
  if (sh.getLastRow() > 1) {
    sh.getRange(2, iId + 1, sh.getLastRow() - 1, 1).getValues()
      .forEach(function (f) {
        var id = text_(f[0]);
        if (id) teId[id] = true;
      });
  }

  var nous = CATALEG_INICIAL.filter(function (e) { return !teId[e[0]]; });
  if (!nous.length) {
    Logger.log('El full ja te tots els exercicis de la llista (' +
               Object.keys(teId).length + '). No s\'hi ha tocat res.');
    return;
  }

  var files = nous.map(function (e) {
    var fila = [];
    caps.forEach(function (c) {
      if (c === 'id') fila.push(e[0]);
      else if (c === 'bloc') fila.push(e[1]);
      else if (c === 'nom') fila.push(e[2]);
      else if (c === 'pes') fila.push(e[3]);
      else if (c === 'bonus') fila.push(e[4]);
      else if (c === 'actiu') fila.push('si');
      else fila.push('');
    });
    return fila;
  });

  sh.getRange(sh.getLastRow() + 1, 1, files.length, caps.length).setValues(files);
  Logger.log('Afegits ' + files.length + ' exercici/s nou/s: ' +
             nous.map(function (e) { return e[1] + ' · ' + e[2]; }).join(', ') +
             '.\nNo s\'ha tocat cap de les ' + Object.keys(teId).length +
             ' files que ja hi havia.');
}


/** Els exercicis que valen, llegits del full. Clau: l'id. */
function cataleg_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(FULLS.exercicis.nom);
  if (!sh || sh.getLastRow() < 2) return {};
  var caps = capcalera_(sh);
  var files = sh.getRange(2, 1, sh.getLastRow() - 1, caps.length).getValues();
  var out = {};
  files.forEach(function (f) {
    var o = {};
    caps.forEach(function (c, i) { o[c] = f[i]; });
    var id = text_(o.id);
    if (!id) return;
    // esSi_ i no siNo_: siNo_ torna 'SI'/'NO' en majuscules i la comparacio
    // amb minuscules no s'acomplia mai, aixi que els retirats seguien sortint.
    if (!esSi_(o.actiu)) return;                  // retirat: no es pot triar
    out[id] = {
      id: id,
      bloc: text_(o.bloc),
      nom: text_(o.nom),
      pes: num_(o.pes) || 0,
      bonus: num_(o.bonus) || 0
    };
  });
  return out;
}


/* ------------------------------------------------------------------ *
 *  Comprovacio del muntatge                                            *
 * ------------------------------------------------------------------ */

/* Nomes llegeix: no escriu res enlloc. Diu si setup() i omplirCataleg()
   han deixat el full com cal. No ensenya cap pin ni cap codi de jugadora:
   dels entrenadors de prova en diu el nom, que es el que cal saber. */
function provaMuntatge() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var out = [];
  var problemes = 0;

  function diu(ok, text) {
    out.push((ok ? 'BE   ' : 'MAL  ') + text);
    if (!ok) problemes++;
  }

  // ---- les pestanyes ----
  ['exercicis', 'sessio_exercicis', 'sessions', 'usuaris', 'config'].forEach(function (k) {
    var nom = FULLS[k].nom;
    var sh = ss.getSheetByName(nom);
    diu(!!sh, 'pestanya "' + nom + '"' + (sh ? '' : ' NO HI ES: executa setup()'));
    if (!sh) return;
    var caps = capcalera_(sh);
    var falten = FULLS[k].capcalera.filter(function (c) { return caps.indexOf(c) === -1; });
    diu(falten.length === 0,
        '  columnes de "' + nom + '"' + (falten.length ? ': FALTEN ' + falten.join(', ') : ' hi son totes'));
  });

  // ---- el cataleg ----
  var shEx = ss.getSheetByName(FULLS.exercicis.nom);
  if (shEx) {
    var cat = cataleg_();
    var ids = Object.keys(cat);
    diu(ids.length > 0, '  exercicis actius: ' + ids.length);
    if (ids.length) {
      var blocs = {}, pesMax = 0, senseP = [], ambBonus = 0;
      ids.forEach(function (id) {
        var e = cat[id];
        blocs[e.bloc] = (blocs[e.bloc] || 0) + 1;
        if (e.pes + e.bonus > pesMax) pesMax = e.pes + e.bonus;
        if (!e.pes) senseP.push(id);
        if (e.bonus) ambBonus++;
      });
      diu(senseP.length === 0,
          '  pes a tots' + (senseP.length ? ': SENSE PES ' + senseP.join(', ') : ''));
      diu(true, '  blocs: ' + Object.keys(blocs).length +
                ' (' + Object.keys(blocs).join(' / ') + ')');
      diu(true, '  poden ser competitius: ' + ambBonus + ' de ' + ids.length);
      diu(pesMax > 0, '  pes maxim amb bonus: ' + pesMax);
      // Files del full que el cataleg descarta (id buit o actiu = no)
      var totals = shEx.getLastRow() - 1;
      if (totals > ids.length) {
        diu(true, '  ' + (totals - ids.length) + ' fila/es inactiva/es o sense id (correcte si les has retirat tu)');
      }
    }
  }

  // ---- el config ----
  var conf = configuracio_();
  var p10 = num_(conf.pes_de_10);
  diu(p10 > 0, 'pes_de_10 = ' + (p10 === '' ? 'BUIT' : p10));
  diu(!!text_(conf.mail_dt), 'mail_dt = ' + (text_(conf.mail_dt) || 'BUIT: hi falta el correu del director esportiu'));
  diu(true, 'mail_coordinador = ' + (text_(conf.mail_coordinador) || 'buit (de moment, correcte)'));
  diu(num_(conf.minuts_exercici) > 0, 'minuts_exercici = ' + conf.minuts_exercici);

  // ---- qui esta a la prova ----
  var shU = ss.getSheetByName(FULLS.usuaris.nom);
  if (shU && shU.getLastRow() > 1) {
    var capsU = capcalera_(shU);
    var iProva = capsU.indexOf('prova'), iNom = capsU.indexOf('nom'), iEq = capsU.indexOf('equips');
    var iRol = capsU.indexOf('rol');
    var filesU = shU.getRange(2, 1, shU.getLastRow() - 1, capsU.length).getValues();
    var provadors = [];
    var cecs = [];
    filesU.forEach(function (f) {
      // esSi_ i no siNo_: siNo_ torna 'SI' en majuscules i la comparacio
      // amb minuscules no s'acomplia mai, aixi que aquesta comprovacio
      // deia "cap encara" encara que el full estigues ben posat.
      if (iProva >= 0 && esSi_(f[iProva])) {
        var nom = text_(f[iNom]);
        var rol = iRol >= 0 ? text_(f[iRol]).toLowerCase() : '';
        var equips = text_(f[iEq]);
        provadors.push(nom + ' (' + (rol || 'sense rol') + ', ' +
                       (equips || 'sense equip') + ')');
        /* Qui no es director i no te cap equip NO VEU RES: equipsPermesos_
           li torna una llista buida i el filtre de jugadores no en deixa
           passar cap. Obre l'app i troba un panell buit, sense cap error i
           sense cap explicacio. Val mes saber-ho ara que no pas el dia de
           la presentacio. */
        if (rol.indexOf('director') !== 0 && !equips) cecs.push(nom);
      }
    });
    diu(true, 'a la prova: ' + (provadors.length ? provadors.join(' | ') : 'cap encara'));
    diu(cecs.length === 0, cecs.length
      ? 'NO VEURAN RES (no son director i no tenen equip): ' + cecs.join(', ')
      : 'tothom qui esta a la prova pot veure alguna jugadora');
  }

  // ---- el comptador de sessions ----
  var shS = ss.getSheetByName(FULLS.sessions.nom);
  if (shS) diu(true, 'sessions guardades: ' + Math.max(0, shS.getLastRow() - 1));
  var shSE = ss.getSheetByName(FULLS.sessio_exercicis.nom);
  if (shSE) diu(true, 'files a "Exercicis sessio": ' + Math.max(0, shSE.getLastRow() - 1));

  out.push('');
  out.push(problemes ? '>>> ' + problemes + ' cosa/es per mirar' : '>>> TOT BE');
  Logger.log(out.join('\n'));
}


/** El pes que val de debo un exercici en una sessio: el seu, mes el bonus
 *  si l'entrenador l'ha marcat competitiu. Marcar-ne un que no ho admet no
 *  es cap error: el bonus es zero i prou. */
function pesAplicat_(e, competitiu) {
  return e.pes + (esSi_(competitiu) && e.bonus > 0 ? e.bonus : 0);
}

/**
 * Posa el nom a les files de Registres que encara no en tinguin. S'executa
 * dins de setup(), aixi que tornar-lo a executar es sempre segur: nomes toca
 * les caselles buides.
 */
function omplirNomsJugadores_() {
  var sh = full_('registres');
  var ultima = sh.getLastRow();
  if (ultima < 2) return 0;

  var caps = capcalera_(sh);
  var iJ = caps.indexOf('id_jugadora'), iN = caps.indexOf('nom_jugadora');
  if (iJ === -1 || iN === -1) return 0;

  var noms = {};
  jugadores_('', false).forEach(function (j) { noms[j.id] = j.nom; });

  var rang = sh.getRange(2, 1, ultima - 1, caps.length);
  var dades = rang.getValues();
  var canviats = 0;
  dades.forEach(function (fila) {
    if (text_(fila[iN])) return;
    var nom = noms[text_(fila[iJ])];
    if (nom) { fila[iN] = nom; canviats++; }
  });
  if (canviats) rang.setValues(dades);
  return canviats;
}

/* ------------------------------------------------------------------ *
 *  Utilitats de full                                                  *
 * ------------------------------------------------------------------ */

function full_(clau) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(FULLS[clau].nom);
  if (!sh) throw new Error('Falta la pestanya "' + FULLS[clau].nom + '". Executa setup().');
  return sh;
}

function capcalera_(sh) {
  var n = sh.getLastColumn();
  if (!n) return [];
  return sh.getRange(1, 1, 1, n).getValues()[0].map(function (v) { return String(v || '').trim(); });
}

function files_(clau) {
  var sh = full_(clau);
  if (sh.getLastRow() < 2) return [];
  var caps = capcalera_(sh);
  return sh.getRange(2, 1, sh.getLastRow() - 1, caps.length).getValues().map(function (fila) {
    var o = {};
    caps.forEach(function (nom, i) { if (nom) o[nom] = fila[i]; });
    return o;
  });
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function text_(v) { return String(v === undefined || v === null ? '' : v).trim(); }

/* Els codis son lletres i numeros en minuscula ("as2u13"). Es comparen
   sempre passats per aqui: si al full hi ha "CBU13" i ella escriu "cbu13",
   ha d'entrar igual. */
function clauCodi_(v) { return text_(v).toLowerCase(); }

function num_(v) {
  if (v === '' || v === null || v === undefined) return '';
  var n = Number(String(v).replace(',', '.'));
  return isNaN(n) ? '' : n;
}

function esSi_(v) {
  var s = text_(v).toUpperCase();
  return v === true || s === 'SI' || s === 'SÍ' || s === 'S' || s === 'TRUE' || s === 'X' || s === '1';
}

function siNo_(v) { return esSi_(v) ? 'SI' : 'NO'; }

function llista_(v) {
  return text_(v).split(',').map(function (s) { return s.trim(); }).filter(function (s) { return s; });
}

/* Una data en UTC, com a 'YYYY-MM-DD'.

   Dona EXACTAMENT el mateix que Utilities.formatDate(d, 'UTC', 'yyyy-MM-dd')
   -- toISOString() ja va en UTC -- pero sense sortir a cridar cap servei
   de Google. provaDates() ho comprova lletra per lletra.

   Aixo importa molt mes del que sembla. dataISO_ es crida un cop per CADA
   fila de Registres quan es busca per on comencen els ultims 28 dies, i
   cada Utilities.formatDate es un salt fora del JavaScript que costa al
   voltant d'un mil.lisegon. Amb 58 jugadores x 2 formularis x 3 dies son
   unes 350 files noves cada setmana: pel desembre ja son uns quants
   segons per cada obertura del panell, i cada setmana que passa, mes. */
function utcISO_(d) {
  try {
    return d.toISOString().slice(0, 10);
  } catch (err) {
    // Una data impossible no pot tombar tota la crida per una cel.la.
    return '';
  }
}

/** Data com a 'YYYY-MM-DD', vingui com vingui del full. */
function dataISO_(v) {
  if (v instanceof Date) return utcISO_(v);
  var s = text_(v);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  if (/^\d{1,2}[\/-]\d{1,2}[\/-]\d{4}$/.test(s)) {
    var p = s.split(/[\/-]/);
    return p[2] + '-' + ('0' + p[1]).slice(-2) + '-' + ('0' + p[0]).slice(-2);
  }
  return s;
}

/** Suma dies a una data ISO, sempre en UTC per no dependre de l'horari d'estiu. */
function sumaDies_(iso, n) {
  var p = iso.split('-');
  var d = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])));
  d.setUTCDate(d.getUTCDate() + n);
  return utcISO_(d);
}

function codiDia_(iso) {
  var p = iso.split('-');
  var d = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])));
  return DIES_CODI[d.getUTCDay()];
}

function avuiISO_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

/* ------------------------------------------------------------------ *
 *  Configuracio i PIN                                                 *
 * ------------------------------------------------------------------ */

var _confCache = null;   // una sola lectura de Config per execucio

function configuracio_() {
  if (_confCache) return _confCache;
  var c = {};
  files_('config').forEach(function (f) {
    var k = text_(f.clau);
    if (k) c[k] = text_(f.valor);
  });
  _confCache = c;
  return c;
}

/* ------------------------------------------------------------------ *
 *  Entrar amb codi                                                    *
 * ------------------------------------------------------------------ */

/**
 * Un sol codi per a tothom. Es mira primer a Jugadores i despres a Usuaris,
 * i el full decideix quina pantalla obre l'app. Aixi ningu pot enviar dades
 * fent-se passar per una altra: escriure demana el codi de qui escriu.
 *
 * Retorna { ok:true, data:{ tipus, ... } } o { ok:false, error:'CODI' }.
 */
function entrar_(codi) {
  var props = PropertiesService.getScriptProperties();
  var fins = Number(props.getProperty('bloqueig_fins') || 0);
  if (fins && Date.now() < fins) {
    return json_({ ok: false, error: 'Massa intents. Torna-ho a provar en uns minuts.' });
  }

  codi = clauCodi_(codi);
  var trobat = null;

  if (codi) {
    var jug = jugadores_('', true).filter(function (j) { return clauCodi_(j.codi) === codi; })[0];
    if (jug) {
      trobat = {
        tipus: 'jugadora',
        jugadora: { id: jug.id, nom: jug.nom, dorsal: jug.dorsal, equip: jug.equip },
        tipus_sessio: tipusDeSessio_(),
        trams: TRAMS_MINUTS
      };
    } else {
      var u = usuariPerCodi_(codi);
      if (u) {
        trobat = { tipus: u.rol, usuari: u, trams: TRAMS_MINUTS };
      }
    }
  }

  if (trobat) {
    props.deleteProperty('errades');
    props.deleteProperty('errades_des_de');
    props.deleteProperty('bloqueig_fins');
    return json_({ ok: true, data: trobat });
  }

  var desDe = Number(props.getProperty('errades_des_de') || 0);
  var n = Number(props.getProperty('errades') || 0);
  if (!desDe || Date.now() - desDe > FINESTRA_MS) { desDe = Date.now(); n = 0; }
  n++;
  props.setProperty('errades_des_de', String(desDe));
  props.setProperty('errades', String(n));
  if (n >= MAX_ERRADES) props.setProperty('bloqueig_fins', String(Date.now() + FINESTRA_MS));
  return json_({ ok: false, error: 'CODI' });
}

/** L'usuari de l'staff que te aquest codi, o null. */
function usuariPerCodi_(codi) {
  /* Un codi buit no es de ningu. Sense aquesta linia, amb el pin_staff
     buit (o una fila d'Usuaris sense pin) una peticio sense codi entrava
     com a director i veia les dades de salut de tot el club. */
  if (!clauCodi_(codi)) return null;
  var trobat = null;
  var usuaris = [];
  try { usuaris = files_('usuaris'); } catch (err) { usuaris = []; }
  usuaris.forEach(function (u) {
    if (trobat || clauCodi_(u.pin) !== clauCodi_(codi)) return;
    var rol = text_(u.rol).toLowerCase();
    var esEntrenador = rol.indexOf('entrenador') === 0;
    trobat = {
      nom: text_(u.nom) || 'Sense nom',
      rol: esEntrenador ? 'entrenador' : 'director',
      equips: esEntrenador ? llista_(u.equips) : [],
      /* Qui esta provant les novetats. La columna mana per a tothom, el
         director inclos: si es volgues que el director les ves sempre, no
         hi hauria manera d'apagar-li-ho des del full, i l'interruptor
         perdria la gracia. */
      prova: esSi_(u.prova)
    };
  });
  /* El pin_staff de Config es NOMES la clau de la primera vegada: val
     mentre Usuaris no tingui cap fila amb pin, per no deixar ningu fora el
     dia que es munta el full.

     La condicio d'Usuaris buida hi ha de ser escrita. Abans el comentari ja
     deia aixo pero el codi no ho comprovava, i el pin_staff quedava com una
     clau mestra permanent de director: qui l'encertes veia les dades de
     dolor i d'estat de tot el club, encara que cada entrenador tingues la
     seva fila. I ve de fabrica valent '1234'. */
  var hiHaStaff = usuaris.filter(function (u) { return text_(u.pin); }).length > 0;
  if (!trobat && !hiHaStaff && clauCodi_(codi) === clauCodi_(configuracio_().pin_staff)) {
    /* Sense fila al full no hi ha on posar-li 'si', aixi que es queda amb
       el panell de sempre: val mes quedar-se curt que encendre-ho a algu
       sense voler. */
    trobat = { nom: 'Cos tecnic', rol: 'director', equips: [], prova: false };
  }
  return trobat;
}

/** La jugadora que te aquest codi, o null. Qualsevol escriptura hi passa. */
function jugadoraPerCodi_(codi) {
  codi = clauCodi_(codi);
  if (!codi) return null;
  return jugadores_('', true).filter(function (j) { return clauCodi_(j.codi) === codi; })[0] || null;
}

/** Tipus d'entrenament amb els seus minuts, tal com estan a Config. */
function tipusDeSessio_() {
  var cru = text_(configuracio_().tipus_sessio);
  if (!cru) cru = 'Pista:75';
  return cru.split(',').map(function (t) {
    var p = t.split(':');
    return { nom: text_(p[0]), minuts: num_(p[1]) || 0 };
  }).filter(function (t) { return t.nom && t.minuts; });
}

/* Els minuts del tipus de sessio mes curt que hi ha a Config. */
function minutsMinimsDeSessio_() {
  var t = tipusDeSessio_();
  if (!t.length) return 75;
  var min = 0;
  t.forEach(function (x) { if (!min || x.minuts < min) min = x.minuts; });
  return min || 75;
}

function minutsDelTipus_(nom) {
  nom = text_(nom);
  var t = tipusDeSessio_().filter(function (x) { return x.nom === nom; })[0];
  return t ? t.minuts : '';
}

/**
 * Dos codis iguals voldrien dir que algu entra fent-se passar per una altra
 * persona, i ningu se n'assabentaria. Com que ara els codis els escriu una
 * persona seguint un patro (inicial del nom + inicial del cognom + equip),
 * xocar es facil: dues "Clara B." del mateix equip donen el mateix codi.
 *
 * Retorna una llista de textos, un per cada codi repetit, a punt d'ensenyar.
 */
function codisRepetits_() {
  var qui = {};
  var apunta = function (codi, nom) {
    var k = clauCodi_(codi);
    if (!k) return;
    if (!qui[k]) qui[k] = [];
    qui[k].push(nom);
  };

  jugadores_('', false).forEach(function (j) { apunta(j.codi, j.nom || j.id); });
  try {
    files_('usuaris').forEach(function (u) {
      apunta(u.pin, text_(u.nom) || 'staff sense nom');
    });
  } catch (err) { /* encara sense pestanya */ }
  var pinStaff = configuracio_().pin_staff;
  if (text_(pinStaff)) apunta(pinStaff, 'pin_staff de Config');

  return Object.keys(qui).filter(function (k) { return qui[k].length > 1; })
    .sort()
    .map(function (k) { return k + ' \u2192 ' + qui[k].join(', '); });
}

/**
 * Codis de 4 xifres per a les jugadores que encara no en tinguin. No en
 * repeteix cap, ni dels que ja hi ha ni dels de l'staff: dos codis iguals
 * voldrien dir que una jugadora entra com una altra persona.
 */
function generaCodis_() {
  var sh = full_('jugadores');
  var caps = capcalera_(sh);
  var iCodi = caps.indexOf('codi'), iId = caps.indexOf('id');
  if (iCodi === -1 || iId === -1 || sh.getLastRow() < 2) return 0;

  var n = sh.getLastRow() - 1;
  var dades = sh.getRange(2, 1, n, caps.length).getValues();

  var usats = {};
  try {
    files_('usuaris').forEach(function (u) { if (text_(u.pin)) usats[clauCodi_(u.pin)] = true; });
  } catch (err) { /* encara sense pestanya */ }
  var pinStaff = clauCodi_(configuracio_().pin_staff);
  if (pinStaff) usats[pinStaff] = true;
  dades.forEach(function (f) { if (text_(f[iCodi])) usats[clauCodi_(f[iCodi])] = true; });

  var columna = [];
  var fets = 0;
  for (var i = 0; i < n; i++) {
    var actual = text_(dades[i][iCodi]);
    if (actual || !text_(dades[i][iId])) { columna.push([actual]); continue; }
    var codi = '';
    for (var intent = 0; intent < 500 && !codi; intent++) {
      var prova = String(Math.floor(1000 + Math.random() * 9000));
      if (!usats[prova]) codi = prova;
    }
    if (!codi) { columna.push([actual]); continue; }
    usats[codi] = true;
    columna.push([codi]);
    fets++;
  }
  if (fets) sh.getRange(2, iCodi + 1, n, 1).setValues(columna);
  return fets;
}

/* ------------------------------------------------------------------ *
 *  El que escriu l'entrenador                                         *
 * ------------------------------------------------------------------ */

/** Una fila per partit o entrenament. Clau: data + equip + tipus. */
function desaSessio_(p, usuari) {
  var data = dataISO_(p.data);
  var equip = text_(p.equip);
  var tipus = text_(p.tipus);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return json_({ ok: false, error: 'Data no valida.' });
  if (tipus !== 'partit' && tipus !== 'entrenament') return json_({ ok: false, error: 'Tipus no valid.' });
  var permesos = equipsPermesos_(usuari);
  if (permesos && permesos.indexOf(equip) === -1) {
    return json_({ ok: false, error: "Aquest equip no es teu." });
  }

  var sh = full_('sessions');
  var caps = capcalera_(sh);
  var nFila = trobaPerClaus_(sh, caps, [['data', data], ['equip', equip], ['tipus', tipus]]);

  /* El mateix que fa desaEntrenament_, pero a l'inreves.
     Aquesta pantalla i la de muntar la sessio comparteixen fila, i aquesta
     nomes governa la valoracio, l'objectiu i el comentari. Si escrivis la
     fila sencera, 'estat', 'minuts_total' i 'carrega' quedarien en blanc:
     una sessio confirmada amb exercicis deixaria de comptar nomes perque
     algu ha desat un comentari per l'altra banda. */
  var previ = {};
  if (nFila) {
    var vells = sh.getRange(nFila, 1, 1, caps.length).getValues()[0];
    caps.forEach(function (c, i) { previ[c] = vells[i]; });
  }
  function conserva(camp, nou) {
    if (nou !== '' && nou !== null && nou !== undefined) return nou;
    return previ[camp] === undefined ? '' : previ[camp];
  }

  var fila = {
    id: text_(p.id) || text_(previ.id) || Utilities.getUuid(),
    data: data,
    equip: equip,
    tipus: tipus,
    responsable: usuari ? usuari.nom : '',
    valoracio: num_(p.valoracio),
    objectiu: tipus === 'entrenament' ? siNo_(p.objectiu) : '',
    comentari: text_(p.comentari),
    timestamp: new Date().toISOString(),
    estat: conserva('estat', ''),
    minuts_total: conserva('minuts_total', ''),
    carrega: conserva('carrega', '')
  };
  var valors = caps.map(function (c) { return fila[c] === undefined ? '' : fila[c]; });
  if (nFila) sh.getRange(nFila, 1, 1, caps.length).setValues([valors]);
  else sh.getRange(sh.getLastRow() + 1, 1, 1, caps.length).setValues([valors]);

  return json_({ ok: true, data: { id: fila.id, actualitzat: !!nFila } });
}

/**
 * Minuts jugats per cada jugadora en un partit. Despres d'escriure'ls,
 * recalcula la carrega de les jugadores que ja havien contestat el partit:
 * la carrega d'un partit surt de creuar la seva duresa amb aquests minuts,
 * i les dues meitats no arriben alhora.
 */
function desaMinuts_(p, usuari) {
  var data = dataISO_(p.data);
  var equip = text_(p.equip);
  var llista = p.minuts || [];

  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return json_({ ok: false, error: 'Data no valida.' });
  var permesos = equipsPermesos_(usuari);
  if (permesos && permesos.indexOf(equip) === -1) {
    return json_({ ok: false, error: "Aquest equip no es teu." });
  }

  var sh = full_('minuts');
  var caps = capcalera_(sh);
  var jugs = {};
  jugadores_('', false).forEach(function (j) { jugs[j.id] = j; });

  var escrites = 0;
  llista.forEach(function (m) {
    var idJ = text_(m.id_jugadora);
    var tram = text_(m.tram);
    if (!idJ || !jugs[idJ]) return;

    var fila = {
      id: text_(m.id) || Utilities.getUuid(),
      data: data,
      equip: equip,
      id_jugadora: idJ,
      nom_jugadora: jugs[idJ].nom,
      minuts: tram ? minutsDelTram_(tram) : '',
      tram: tram,
      timestamp: new Date().toISOString()
    };
    var valors = caps.map(function (c) { return fila[c] === undefined ? '' : fila[c]; });
    // La clau porta l'equip: una jugadora de dos equips pot jugar dos partits
    // el mateix dia i cada entrenador ha de poder desar els seus minuts sense
    // esborrar els de l'altre.
    var nFila = trobaPerClaus_(sh, caps,
      [['data', data], ['equip', equip], ['id_jugadora', idJ]]);
    if (nFila) sh.getRange(nFila, 1, 1, caps.length).setValues([valors]);
    else sh.getRange(sh.getLastRow() + 1, 1, 1, caps.length).setValues([valors]);
    escrites++;
  });

  var recalculades = recalculaCarregaPartit_(data);
  return json_({ ok: true, data: { escrites: escrites, recalculades: recalculades } });
}

/** Posa minuts i carrega a les files de partit d'aquell dia. */
function recalculaCarregaPartit_(data) {
  var sh = full_('registres');
  if (sh.getLastRow() < 2) return 0;
  var caps = capcalera_(sh);
  var iData = caps.indexOf('data'), iMoment = caps.indexOf('moment'),
      iJug = caps.indexOf('id_jugadora'), iDuresa = caps.indexOf('duresa'),
      iMinuts = caps.indexOf('minuts'), iCarrega = caps.indexOf('carrega');
  if ([iData, iMoment, iJug, iDuresa, iMinuts, iCarrega].indexOf(-1) !== -1) return 0;

  // Suma, no l'ultim que trobi: pot haver jugat amb dos equips el mateix dia.
  var minutsPerJug = {};
  files_('minuts').forEach(function (m) {
    if (dataISO_(m.data) !== data) return;
    var n = num_(m.minuts);
    if (n === '') return;
    var idJ = text_(m.id_jugadora);
    minutsPerJug[idJ] = (minutsPerJug[idJ] || 0) + n;
  });

  var rang = sh.getRange(2, 1, sh.getLastRow() - 1, caps.length);
  var dades = rang.getValues();
  var canviades = 0;
  dades.forEach(function (f) {
    if (dataISO_(f[iData]) !== data || text_(f[iMoment]) !== 'partit') return;
    var mins = minutsPerJug[text_(f[iJug])];
    if (mins === undefined || mins === '') return;
    var duresa = num_(f[iDuresa]);
    f[iMinuts] = mins;
    f[iCarrega] = (duresa === '' ? '' : duresa * mins);
    canviades++;
  });
  if (canviades) rang.setValues(dades);
  return canviades;
}

/** Numero de fila que compleix totes les parelles columna/valor. */
function trobaPerClaus_(sh, caps, parelles) {
  if (sh.getLastRow() < 2) return 0;
  var dades = sh.getRange(2, 1, sh.getLastRow() - 1, caps.length).getValues();
  for (var i = 0; i < dades.length; i++) {
    var totes = true;
    for (var k = 0; k < parelles.length; k++) {
      var col = caps.indexOf(parelles[k][0]);
      if (col === -1) { totes = false; break; }
      var valor = dades[i][col];
      var esperat = parelles[k][1];
      var iguals = (parelles[k][0] === 'data')
        ? (dataISO_(valor) === esperat)
        : (text_(valor) === esperat);
      if (!iguals) { totes = false; break; }
    }
    if (totes) return i + 2;
  }
  return 0;
}

/**
 * Equips que pot veure aquest usuari. null vol dir tots; una llista buida,
 * cap. El filtratge es fa AQUI, al servidor: si es fes al mobil, qualsevol
 * podria canviar la peticio i veure els altres equips igualment.
 */
function equipsPermesos_(usuari) {
  return (usuari && usuari.rol === 'director') ? null : ((usuari && usuari.equips) || []);
}

/* ------------------------------------------------------------------ *
 *  Lectures                                                           *
 * ------------------------------------------------------------------ */

/**
 * Els equips d'una jugadora. La columna admet mes d'un separat per comes
 * ("U16, U17"): n'hi ha que entrenen amb dos equips i les han de veure els
 * dos cossos tecnics. Amb un sol equip funciona igual que sempre.
 */
function equipsDe_(f) { return llista_(f.equip); }

/** Que algun dels equips d'aquesta jugadora sigui a la llista. */
function teAlgunEquip_(equips, permesos) {
  for (var i = 0; i < equips.length; i++) {
    if (permesos.indexOf(equips[i]) !== -1) return true;
  }
  return false;
}

function jugadores_(equip, nomesActives) {
  return files_('jugadores')
    .filter(function (f) { return text_(f.id) && text_(f.nom); })
    .filter(function (f) { return !nomesActives || esSi_(f.activa); })
    .filter(function (f) { return !equip || equipsDe_(f).indexOf(equip) !== -1; })
    .map(function (f) {
      return {
        id: text_(f.id),
        nom: text_(f.nom),
        dorsal: text_(f.dorsal),
        // 'equip' es el text tal com esta al full, per ensenyar-lo;
        // 'equips' es la llista, per filtrar.
        equip: text_(f.equip),
        equips: equipsDe_(f),
        activa: esSi_(f.activa),
        // Nomes per a entrar_(): cap resposta de l'API l'ha de portar mai.
        codi: text_(f.codi)
      };
    });
}

/**
 * Registres del full. Amb 'desDe' (YYYY-MM-DD) nomes llegeix les files a
 * partir d'aquella data: amb 75 jugadores el full arriba a unes 18.000 files
 * per temporada i llegir-les totes per pintar una setmana no te sentit.
 *
 * Per trobar per on comencar es llegeix NOMES la columna de dates (una
 * columna en comptes de setze) i es busca la primera fila que hi entra.
 * Es busca de principi a fi a posta: si la cua d'un mobil puja un registre
 * endarrerit, les files no queden perfectament ordenades, i parant al primer
 * canvi ens deixariem files bones.
 */
function registresDesDe_(desDe) {
  var sh = full_('registres');
  var ultima = sh.getLastRow();
  if (ultima < 2) return [];

  var caps = capcalera_(sh);
  var inici = 2;

  if (desDe) {
    var iData = caps.indexOf('data');
    if (iData !== -1) {
      var dates = sh.getRange(2, iData + 1, ultima - 1, 1).getValues();
      inici = ultima + 1;
      for (var i = 0; i < dates.length; i++) {
        if (dataISO_(dates[i][0]) >= desDe) { inici = i + 2; break; }
      }
      if (inici > ultima) return [];
    }
  }

  return sh.getRange(inici, 1, ultima - inici + 1, caps.length).getValues().map(function (fila) {
    var o = {};
    caps.forEach(function (nom, k) { if (nom) o[nom] = fila[k]; });
    return o;
  });
}

function registres_(desDe) {
  return registresDesDe_(desDe)
    .filter(function (f) { return text_(f.id_jugadora) && dataISO_(f.data); })
    .map(function (f) {
      return {
        id: text_(f.id),
        id_jugadora: text_(f.id_jugadora),
        data: dataISO_(f.data),
        moment: text_(f.moment),
        son: num_(f.son),
        fatiga: num_(f.fatiga),
        anim: num_(f.anim),
        te_molestia: esSi_(f.te_molestia),
        zona_molestia: text_(f.zona_molestia),
        dolor: num_(f.dolor),
        limita: esSi_(f.limita),
        valoracio: num_(f.valoracio),
        duresa: num_(f.duresa),
        tipus_sessio: text_(f.tipus_sessio),
        minuts: num_(f.minuts),
        carrega: num_(f.carrega) || 0,
        comentari: text_(f.comentari),
        motiu: text_(f.motiu),
        timestamp: text_(f.timestamp),
        equip: text_(f.equip)
      };
    });
}

/* ------------------------------------------------------------------ *
 *  Escriptura de registres                                            *
 * ------------------------------------------------------------------ */

/**
 * Una unica fila per jugadora, dia i moment ('abans', 'despres', 'partit').
 * Si el mobil reenvia el mateix (cua offline, doble toc, dos dispositius),
 * s'actualitza la fila que ja hi ha en comptes d'afegir-ne una de nova.
 *
 * De qui es el registre ho diu el CODI, no el mobil: aixi ningu pot enviar
 * dades fent-se passar per una altra jugadora.
 */
function desaRegistre_(p, codi) {
  var jug = jugadoraPerCodi_(codi);
  if (!jug) return json_({ ok: false, error: 'CODI' });

  var idJ = jug.id;
  var data = dataISO_(p.data);
  var moment = text_(p.moment);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return json_({ ok: false, error: 'Data no valida: ' + data });
  if (['abans', 'despres', 'partit', 'baixa'].indexOf(moment) === -1) {
    return json_({ ok: false, error: 'Moment no valid: ' + moment });
  }

  /* El motiu nomes val a la baixa. 'alta' es la fila que la tanca: es desa
     com una baixa mes perque la clau del dia segueixi sent la mateixa i
     perque l'ordre dels dies quedi al full, llegible. */
  var motiu = (moment === 'baixa') ? text_(p.motiu).toLowerCase() : '';
  if (moment === 'baixa' && ['lesio', 'malaltia', 'altres', 'alta'].indexOf(motiu) === -1) {
    return json_({ ok: false, error: 'Motiu no valid: ' + motiu });
  }

  /* Amb quin equip. Nomes te sentit a 'despres': es el que permetra
     comparar la seva resposta amb la sessio que va muntar aquell entrenador.

     Qui te un sol equip no l'ha de triar mai: l'omplim nosaltres. Si arriba
     un equip que no es seu, s'ignora en comptes de rebutjar el registre: val
     mes guardar la resposta sense etiqueta que perdre-la.

     Pot arribar en blanc i es correcte: una resposta que s'havia quedat a la
     cua del mobil abans d'aquesta versio no en porta, i s'ha de poder desar
     igual. El dia que es comparin, les files sense equip son "el dia
     sencer", que es exactament el que volien dir. */
  var equip = '';
  if (moment === 'despres') {
    var seus = jug.equips && jug.equips.length ? jug.equips : [];
    var demanat = text_(p.equip);
    if (demanat && seus.indexOf(demanat) !== -1) equip = demanat;
    else if (seus.length === 1) equip = seus[0];
  }

  // La duresa arriba ja en escala 0-10 encara que la jugadora triï cares:
  // canviar l'escala partiria la comparacio amb les setmanes velles.
  var duresa = (moment === 'abans' || moment === 'baixa') ? '' : num_(p.duresa);
  var tipus = (moment === 'despres') ? text_(p.tipus_sessio) : '';
  var minuts = '';
  var carrega = '';

  if (moment === 'despres') {
    minuts = tipus ? minutsDelTipus_(tipus) : num_(p.minuts);
    if (minuts === '' || minuts === undefined) minuts = num_(p.minuts);
    if (duresa !== '' && minuts !== '') carrega = duresa * minuts;
  } else if (moment === 'partit') {
    // Els minuts els posa l'entrenador, i poden arribar abans o despres
    // que la jugadora contesti: si encara no hi son, la carrega queda en
    // blanc i desaMinuts_() la reomple quan arribin.
    minuts = minutsJugatsDe_(idJ, data);
    if (duresa !== '' && minuts !== '') carrega = duresa * minuts;
  }

  var fila = {
    id: text_(p.id) || Utilities.getUuid(),
    id_jugadora: idJ,
    nom_jugadora: jug.nom,
    data: data,
    moment: moment,
    son: moment === 'abans' ? num_(p.son) : '',
    fatiga: moment === 'abans' ? num_(p.fatiga) : '',
    anim: moment === 'abans' ? num_(p.anim) : '',
    te_molestia: (moment === 'abans' || moment === 'partit' || moment === 'baixa')
                 ? siNo_(p.te_molestia) : '',
    zona_molestia: text_(p.zona_molestia),
    dolor: num_(p.dolor),
    // Una baixa per lesio limita per definicio: si no, no seria una baixa.
    limita: (moment === 'baixa' && motiu === 'lesio') ? 'si' : siNo_(p.limita),
    valoracio: (moment === 'abans' || moment === 'baixa') ? '' : num_(p.valoracio),
    duresa: duresa,
    tipus_sessio: tipus,
    minuts: minuts,
    carrega: carrega,
    comentari: text_(p.comentari),
    motiu: motiu,
    timestamp: text_(p.timestamp) || new Date().toISOString(),
    equip: equip
  };

  var sh = full_('registres');
  var caps = capcalera_(sh);
  var valors = caps.map(function (n) { return fila[n] === undefined ? '' : fila[n]; });

  var nFila = trobaRegistre_(sh, caps, idJ, data, moment, equip);
  if (nFila) sh.getRange(nFila, 1, 1, caps.length).setValues([valors]);
  else sh.getRange(sh.getLastRow() + 1, 1, 1, caps.length).setValues([valors]);

  return json_({
    ok: true,
    data: { id: fila.id, carrega: carrega === '' ? null : carrega,
            minuts: minuts === '' ? null : minuts, actualitzat: !!nFila,
            equip: equip }
  });
}

/** Minuts que ha jugat una jugadora un dia, si l'entrenador ja els ha posat. */
function minutsJugatsDe_(idJ, data) {
  var total = '';
  try {
    files_('minuts').forEach(function (m) {
      if (text_(m.id_jugadora) !== idJ || dataISO_(m.data) !== data) return;
      var n = num_(m.minuts);
      if (n === '') return;
      // Si ha jugat amb dos equips el mateix dia, els minuts se sumen: la
      // duresa que ha posat ella es la del dia sencer.
      total = (total === '' ? 0 : total) + n;
    });
  } catch (err) { /* encara sense pestanya */ }
  return total;
}

/**
 * Les respostes de 'despres' d'un dia, com si fos una de sola.
 *
 * Els minuts i la carrega se sumen, perque el dia ha estat tot. La duresa
 * NO es la mitjana de les dues: es la que surt de dividir la carrega total
 * pels minuts totals, de manera que una sessio llarga i dura pesi mes que
 * una de curta i fluixa. Amb una sola resposta torna exactament el que hi
 * havia, per no canviar res a qui no dobla.
 */
function ajuntaSessions_(llista) {
  if (!llista || !llista.length) return null;
  if (llista.length === 1) return llista[0];

  var minuts = 0, carrega = 0, tipus = [], comentaris = [];
  llista.forEach(function (r) {
    minuts += Number(r.minuts) || 0;
    carrega += Number(r.carrega) || 0;
    var t = text_(r.tipus_sessio);
    if (t && tipus.indexOf(t) === -1) tipus.push(t);
    if (text_(r.comentari)) comentaris.push(text_(r.comentari));
  });

  var base = llista[0];
  return {
    id: base.id,
    id_jugadora: base.id_jugadora,
    data: base.data,
    moment: 'despres',
    duresa: minuts ? Math.round((carrega / minuts) * 10) / 10 : base.duresa,
    valoracio: base.valoracio,
    tipus_sessio: tipus.join(' + '),
    minuts: minuts,
    carrega: carrega,
    comentari: comentaris.join(' · '),
    // Dues sessions son de dos equips: cap dels dos tot sol descriu el dia.
    equip: ''
  };
}

/* Files que es miren de cop abans de plantejar-se llegir el full sencer.
   Amb 75 jugadores son unes 3 setmanes de registres. */
var FINESTRA_FILES = 1500;

/* equip buit NO vol dir "qualsevol": vol dir una resposta que no diu de quin
   equip era, i nomes pot actualitzar una altra que tampoc ho deia. Si pogues
   agafar la primera fila del dia, una resposta vella que s'hagues quedat a la
   cua del mobil esborraria l'etiqueta d'una sessio ja ben apuntada. */
function cercaRegistre_(sh, caps, primera, ultima, idJ, data, moment, equip) {
  if (ultima < primera) return 0;
  var iJ = caps.indexOf('id_jugadora'), iD = caps.indexOf('data'), iM = caps.indexOf('moment');
  var iE = caps.indexOf('equip');
  var dades = sh.getRange(primera, 1, ultima - primera + 1, caps.length).getValues();
  var senseEquip = 0;
  for (var i = 0; i < dades.length; i++) {
    if (text_(dades[i][iJ]) !== idJ) continue;
    if (dataISO_(dades[i][iD]) !== data) continue;
    if (text_(dades[i][iM]) !== moment) continue;

    // Sense la columna encara: com fins ara, una fila per dia i moment.
    if (iE === -1) return i + primera;

    var seu = text_(dades[i][iE]);
    if (seu === equip) return i + primera;

    /* Una fila d'abans que no deia de quin equip era. Es la mateixa sessio,
       aixi que s'actualitza i de pas queda etiquetada; nomes s'agafa si no
       apareix cap fila del mateix equip mes endavant. Aixo es el que fa que
       a qui te un sol equip, en corregir un dia antic, no li surti una fila
       nova al costat de la vella. */
    if (equip && !seu && !senseEquip) senseEquip = i + primera;
  }
  return senseEquip;
}

/**
 * Fila d'un registre, si ja hi es. Mira primer l'ultim tram del full, que es
 * on cau tot el que s'escriu: un registre sempre es d'avui o de fa pocs dies.
 * Nomes si no el troba I la data que busquem es mes antiga que aquell tram,
 * llegeix la resta. Aixi el cas de cada dia costa el mateix tant si el full
 * te 200 files com si en te 20.000, i no es perd mai la garantia d'una sola
 * fila per jugadora, dia i moment.
 */
function trobaRegistre_(sh, caps, idJ, data, moment, equip) {
  var ultima = sh.getLastRow();
  if (ultima < 2) return 0;

  var inici = Math.max(2, ultima - FINESTRA_FILES + 1);
  var trobat = cercaRegistre_(sh, caps, inici, ultima, idJ, data, moment, equip);
  if (trobat || inici === 2) return trobat;

  // Queda full per mirar: nomes val la pena si el registre es anterior a
  // la data mes antiga del tram que ja hem recorregut.
  var iD = caps.indexOf('data');
  var mesAntiga = '';
  sh.getRange(inici, iD + 1, ultima - inici + 1, 1).getValues().forEach(function (f) {
    var d = dataISO_(f[0]);
    if (d && (!mesAntiga || d < mesAntiga)) mesAntiga = d;
  });
  if (mesAntiga && data >= mesAntiga) return 0;

  return cercaRegistre_(sh, caps, 2, inici - 1, idJ, data, moment, equip);
}

/* ------------------------------------------------------------------ *
 *  Calculs de carrega                                                 *
 * ------------------------------------------------------------------ */

/** Suma de carregues d'una jugadora entre dues dates (incloses). */
function carregaEntre_(regs, idJ, desDe, finsA) {
  var t = 0, n = 0;
  regs.forEach(function (r) {
    if (r.id_jugadora !== idJ) return;
    if (r.data < desDe || r.data > finsA) return;
    if (r.moment !== 'despres' && r.moment !== 'partit') return;
    n++;
    t += Number(r.carrega) || 0;
  });
  return { total: t, sessions: n, hiHaDades: n > 0 };
}

/**
 * Carrega de cada jugadora i cada setmana, en UNA sola passada pels
 * registres. Abans, el panell demanava el ratio jugadora per jugadora i
 * cada ratio recorria la llista sencera quatre vegades: amb 57 jugadores
 * son 228 passades per pintar una setmana.
 *
 * Retorna { idJugadora: { dillunsISO: carrega } }.
 */
function carreguesPerSetmana_(regs) {
  var index = {};
  regs.forEach(function (r) {
    // El partit compta com una sessio mes: la seva carrega surt de la
    // duresa que posa la jugadora pels minuts que posa l'entrenador.
    if (r.moment !== 'despres' && r.moment !== 'partit') return;
    var dl = dillunsDe_(r.data);
    if (!dl) return;
    var meu = index[r.id_jugadora] || (index[r.id_jugadora] = {});
    // Tambe el nombre de sessions: sense saber-lo, la ratio acaba mesurant
    // quants formularis ha omplert i no quant ha entrenat.
    if (!meu[dl]) meu[dl] = { total: 0, sessions: 0 };
    meu[dl].total += (Number(r.carrega) || 0);
    meu[dl].sessions++;
  });
  return index;
}

/** Dilluns de la setmana d'una data ISO, sempre en UTC. */
function dillunsDe_(iso) {
  if (!/^\d{4}-\d{2}-\d{2}/.test(iso)) return '';
  var p = iso.split('-');
  var d = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])));
  return sumaDies_(iso, -((d.getUTCDay() + 6) % 7));
}

/**
 * El mateix que ratioDe_, pero llegint de l'index. Una setmana que no hi
 * consta es una setmana sense cap sessio registrada: no compta com a
 * referencia, igual que abans.
 */
function ratioAmbIndex_(index, idJ, dilluns) {
  var meu = index[idJ] || {};
  var aquesta = meu[dilluns] || { total: 0, sessions: 0 };
  var setmana = aquesta.total;

  /* Les quatre setmanes han de tenir prou sessions registrades. Sense
     aquesta condicio, una jugadora que passa d'un formulari a tres sembla
     que hagi triplicat l'entrenament: surten salts de x20 que no existeixen. */
  var finestra = [aquesta];
  for (var k = 1; k <= 3; k++) {
    finestra.push(meu[sumaDies_(dilluns, -7 * k)] || null);
  }
  var completes = finestra.every(function (x) {
    return x && x.sessions >= MIN_SESSIONS_RATIO;
  });
  if (!completes) {
    return { carrega_setmana: setmana, mitjana_previa: null, ratio: null,
             motiu: 'li falten sessions registrades' };
  }

  var mitjana = (finestra[1].total + finestra[2].total + finestra[3].total) / 3;
  return {
    carrega_setmana: setmana,
    mitjana_previa: Math.round(mitjana),
    ratio: mitjana > 0 ? Math.round((setmana / mitjana) * 100) / 100 : null,
    motiu: mitjana > 0 ? '' : 'sense carrega previa'
  };
}

/**
 * ratio = carrega d'aquesta setmana / mitjana de les 3 anteriors.
 * Amb menys de 3 setmanes previes amb dades no es calcula: una sola
 * setmana no es una referencia.
 */
function ratioDe_(regs, idJ, dilluns) {
  var aquesta = carregaEntre_(regs, idJ, dilluns, sumaDies_(dilluns, 6));
  var setmana = aquesta.total;

  // La mateixa porta que el panell i que l'informe de l'equip tecnic.
  var finestra = [aquesta], previes = [];
  for (var k = 1; k <= 3; k++) {
    var ini = sumaDies_(dilluns, -7 * k);
    var r = carregaEntre_(regs, idJ, ini, sumaDies_(ini, 6));
    finestra.push(r);
    previes.push(r.total);
  }
  var completes = finestra.every(function (x) { return x.sessions >= MIN_SESSIONS_RATIO; });
  if (!completes) {
    return { carrega_setmana: setmana, mitjana_previa: null, ratio: null,
             motiu: 'li falten sessions registrades' };
  }
  var mitjana = (previes[0] + previes[1] + previes[2]) / 3;
  return {
    carrega_setmana: setmana,
    mitjana_previa: Math.round(mitjana),
    ratio: mitjana > 0 ? Math.round((setmana / mitjana) * 100) / 100 : null,
    motiu: mitjana > 0 ? '' : 'sense càrrega prèvia'
  };
}

/* ------------------------------------------------------------------ *
 *  Les baixes                                                         *
 * ------------------------------------------------------------------ */

/* Dies a partir dels quals una baixa oberta es mes sospitosa que certa.
   No la tanca: nomes fa que surti marcada, perque algu hi pensi. */
var BAIXA_LLARGA = 14;

/**
 * Quins dies ha estat de baixa una jugadora, i si encara ho esta.
 *
 * Es calcula recorrent els dies en ordre, no mirant l'ultima fila: una
 * jugadora pot declarar la baixa al mati i acabar entrenant a la tarda, i
 * llavors aquell dia no es de baixa encara que la baixa segueixi oberta
 * per als dies de despres.
 *
 * Entrenar tanca la baixa. Es a posta: val mes que es tanqui sola que no
 * pas que quedi oberta perque ningu no se'n recorda.
 */
function baixesDe_(meus, desDe, finsA) {
  var perDia = {};
  meus.forEach(function (r) {
    var d = text_(r.data);
    if (!d || d < desDe || d > finsA) return;
    if (!perDia[d]) perDia[d] = { baixa: null, alta: false, entreno: false };
    var m = text_(r.moment);
    if (m === 'baixa') {
      if (text_(r.motiu).toLowerCase() === 'alta') perDia[d].alta = true;
      else perDia[d].baixa = r;
    } else if (m === 'abans' || m === 'despres' || m === 'partit') {
      perDia[d].entreno = true;
    }
  });

  var dies = {}, oberta = null;
  var d = desDe;
  /* Amb topall: si una data ve malament, sumaDies_() no avanca i el bucle
     no sortiria mai. Penjaria el panell de tot l'equip per una sola cel.la
     mal escrita. */
  var voltes = 0;
  while (d <= finsA && voltes++ < 400) {
    var x = perDia[d];
    if (x) {
      if (x.alta || x.entreno) oberta = null;
      if (x.baixa) {
        /* Si el motiu ve buit es compta com a 'altres'. El motiu es el que
           marca el dia, i amb un motiu buit tota la baixa desapareixia en
           silenci: ni sortia a la llista ni es marcava el dia. */
        oberta = { des: d, motiu: text_(x.baixa.motiu).toLowerCase() || 'altres',
                   zona: text_(x.baixa.zona_molestia), dolor: num_(x.baixa.dolor) };
      }
      if (oberta && !x.entreno) dies[d] = oberta.motiu;
    } else if (oberta) {
      dies[d] = oberta.motiu;
    }
    d = sumaDies_(d, 1);
  }
  return { dies: dies, oberta: oberta };
}


/** Quants dies fa, comptant tots dos extrems. */
function diesEntre_(desDe, finsA) {
  var n = 0, d = desDe;
  while (d < finsA && n < 400) { d = sumaDies_(d, 1); n++; }
  return n;
}


/* ------------------------------------------------------------------ *
 *  Els entrenaments que munta l'entrenador                             *
 * ------------------------------------------------------------------ */

/* Una sessio d'entrenament viu a dues pestanyes:
     Sessions           -> una fila: dia, equip, estat i el resum
     Exercicis sessio   -> una fila per exercici de la sessio

   La clau d'una sessio es data + equip + tipus 'entrenament', com a la
   resta del full: aixi tornar a desar el mateix dia corregeix en comptes
   d'afegir una sessio nova.

   La CARREGA es calcula AQUI, amb els pesos de la pestanya Exercicis, i
   no amb la copia que porta l'app. L'app en porta una per poder ensenyar
   la carrega prevista mentre es munta la sessio, encara que no hi hagi
   cobertura; si algun dia divergeixen, mana el full. */

var MAX_EXERCICIS = 40;     // un per si de cas: una sessio no en te quaranta


function desaEntrenament_(p, usuari) {
  var data = dataISO_(p.data);
  var equip = text_(p.equip);
  var estat = text_(p.estat).toLowerCase();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) {
    return json_({ ok: false, error: 'Data no valida.' });
  }
  if (estat !== 'previst' && estat !== 'fet') {
    return json_({ ok: false, error: 'Estat no valid: ha de ser previst o fet.' });
  }
  var permesos = equipsPermesos_(usuari);
  if (permesos && permesos.indexOf(equip) === -1) {
    return json_({ ok: false, error: "Aquest equip no es teu." });
  }

  var llista = (p.exercicis && p.exercicis.length) ? p.exercicis : [];
  if (!llista.length) return json_({ ok: false, error: 'La sessio no te cap exercici.' });
  if (llista.length > MAX_EXERCICIS) {
    return json_({ ok: false, error: 'Massa exercicis en una sessio.' });
  }

  /* Es valida TOT abans d'escriure res: val mes rebutjar la sessio sencera
     que no pas desar-ne mitja i deixar el full a mitges. */
  var cat = cataleg_();
  var net = [];
  for (var i = 0; i < llista.length; i++) {
    var x = llista[i] || {};
    var idEx = text_(x.exercici);
    var e = cat[idEx];
    if (!e) {
      return json_({ ok: false,
                     error: 'Exercici desconegut o retirat: "' + idEx + '".' });
    }
    var minuts = num_(x.minuts);
    if (!(minuts > 0) || minuts > 180) {
      return json_({ ok: false,
                     error: 'Minuts no valids a "' + e.nom + '": ' + x.minuts });
    }
    // Marcar competitiu un exercici que no ho admet no es cap error, pero
    // tampoc no suma res: el bonus es zero i prou.
    var comp = esSi_(x.competitiu) && e.bonus > 0;
    net.push({
      exercici: idEx,
      minuts: minuts,
      competitiu: comp,
      carrega: pesAplicat_(e, comp) * minuts
    });
  }

  var minutsTotal = 0, carregaTotal = 0;
  net.forEach(function (x) { minutsTotal += x.minuts; carregaTotal += x.carrega; });

  /* ---- la fila de Sessions ---- */
  var sh = full_('sessions');
  var caps = capcalera_(sh);
  var nFila = trobaPerClaus_(sh, caps, [['data', data], ['equip', equip],
                                        ['tipus', 'entrenament']]);

  /* Si la fila ja hi era, se'n llegeix tot abans de tocar-la. Dues raons:
     l'id s'ha de conservar (les files d'exercicis hi pengen i no s'han de
     quedar orfes) i, sobretot, la pantalla de "Dia d'entrenament" de
     sempre desa valoracio, objectiu i comentari EN AQUESTA MATEIXA FILA.
     Si els escrivissim buits, cada sessio que es munti esborraria el que
     l'entrenador hi hagues posat per l'altra banda. */
  var previ = {};
  if (nFila) {
    var vells = sh.getRange(nFila, 1, 1, caps.length).getValues()[0];
    caps.forEach(function (c, i) { previ[c] = vells[i]; });
  }

  var idSessio = text_(p.id) || text_(previ.id) || Utilities.getUuid();

  // Nomes s'escriu el que aquesta pantalla governa; la resta es queda.
  function conserva(camp, nou) {
    if (nou !== '' && nou !== null && nou !== undefined) return nou;
    return previ[camp] === undefined ? '' : previ[camp];
  }

  var fila = {
    id: idSessio,
    data: data,
    equip: equip,
    tipus: 'entrenament',
    responsable: usuari ? usuari.nom : '',
    valoracio: conserva('valoracio', num_(p.valoracio)),
    objectiu: conserva('objectiu', p.objectiu === undefined ? '' : siNo_(p.objectiu)),
    comentari: conserva('comentari', text_(p.comentari)),
    timestamp: new Date().toISOString(),
    estat: estat,
    minuts_total: minutsTotal,
    carrega: carregaTotal
  };
  var valors = caps.map(function (c) { return fila[c] === undefined ? '' : fila[c]; });
  if (nFila) sh.getRange(nFila, 1, 1, caps.length).setValues([valors]);
  else sh.getRange(sh.getLastRow() + 1, 1, 1, caps.length).setValues([valors]);

  /* ---- les files d'exercicis ---- */
  desaExercicisDeSessio_(idSessio, data, equip, net);

  return json_({
    ok: true,
    data: {
      id: idSessio, data: data, equip: equip, estat: estat,
      minuts: minutsTotal, carrega: carregaTotal,
      actualitzat: !!nFila
    }
  });
}


/** Deixa a "Exercicis sessio" exactament els exercicis que se li passen:
 *  esborra els que hi hagues d'aquesta sessio i escriu els nous. Si no es
 *  fes aixi, canviar els minuts d'un exercici deixaria les dues versions. */
function desaExercicisDeSessio_(idSessio, data, equip, net) {
  var sh = full_('sessio_exercicis');
  var caps = capcalera_(sh);
  var iSes = caps.indexOf('id_sessio');
  if (iSes === -1) throw new Error('Falta la columna id_sessio a "' + sh.getName() + '".');

  // De baix cap amunt: esborrar una fila mou les de sota.
  if (sh.getLastRow() > 1) {
    var dades = sh.getRange(2, iSes + 1, sh.getLastRow() - 1, 1).getValues();
    for (var i = dades.length - 1; i >= 0; i--) {
      if (text_(dades[i][0]) === idSessio) sh.deleteRow(i + 2);
    }
  }

  if (!net.length) return;
  var files = net.map(function (x) {
    var fila = {
      id: Utilities.getUuid(),
      id_sessio: idSessio,
      data: data,
      equip: equip,
      exercici: x.exercici,
      minuts: x.minuts,
      competitiu: siNo_(x.competitiu),
      carrega: x.carrega
    };
    return caps.map(function (c) { return fila[c] === undefined ? '' : fila[c]; });
  });
  sh.getRange(sh.getLastRow() + 1, 1, files.length, caps.length).setValues(files);
}


/** Els entrenaments d'una setmana, per al planificador: que hi ha cada dia,
 *  amb els seus exercicis i els totals. */
function getEntrenaments_(equip, dilluns, usuari) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dilluns)) {
    return json_({ ok: false, error: 'Setmana no valida.' });
  }
  var permesos = equipsPermesos_(usuari);
  if (permesos && permesos.indexOf(equip) === -1) {
    return json_({ ok: false, error: "Aquest equip no es teu." });
  }

  var fi = sumaDies_(dilluns, 6);
  var conf = configuracio_();

  // Les sessions de la setmana, i les 3 anteriors per poder comparar.
  var des4 = sumaDies_(dilluns, -21);
  var totes = [];
  try {
    files_('sessions').forEach(function (f) {
      if (text_(f.tipus) !== 'entrenament') return;
      if (text_(f.equip) !== equip) return;
      /* Sense estat no es una sessio muntada amb exercicis: es una fila de
         la pantalla de sempre, que nomes hi desava la valoracio i si
         s'havia complert l'objectiu. Si les comptessim, el planificador
         ensenyaria dies "amb pla" buits de zero minuts. */
      var estat = text_(f.estat).toLowerCase();
      if (estat !== 'previst' && estat !== 'fet') return;
      var d = dataISO_(f.data);
      if (d < des4 || d > fi) return;
      totes.push({
        id: text_(f.id), data: d, estat: estat,
        minuts: num_(f.minuts_total) || 0, carrega: num_(f.carrega) || 0,
        /* Com va anar la sessio. Viatja perque la pantalla del dia ho pugui
           ensenyar ja escrit: si no, l'entrenador obriria una sessio que ja
           havia comentat i la trobaria en blanc, i ho tornaria a escriure
           o pensaria que s'ha perdut. */
        valoracio: num_(f.valoracio),
        objectiu: text_(f.objectiu) ? esSi_(f.objectiu) : null,
        comentari: text_(f.comentari)
      });
    });
  } catch (err) { /* encara sense pestanya */ }

  // Els exercicis, nomes els de les sessions de la setmana que es mira.
  var deLaSetmana = {};
  totes.forEach(function (s) { if (s.data >= dilluns && s.data <= fi) deLaSetmana[s.id] = []; });
  try {
    files_('sessio_exercicis').forEach(function (f) {
      var id = text_(f.id_sessio);
      if (!deLaSetmana[id]) return;
      deLaSetmana[id].push({
        exercici: text_(f.exercici),
        minuts: num_(f.minuts) || 0,
        competitiu: esSi_(f.competitiu)
      });
    });
  } catch (err) { /* encara sense pestanya */ }

  var dies = {};
  totes.forEach(function (s) {
    if (s.data < dilluns || s.data > fi) return;
    dies[s.data] = { id: s.id, estat: s.estat, minuts: s.minuts, carrega: s.carrega,
                     valoracio: s.valoracio, objectiu: s.objectiu, comentari: s.comentari,
                     exercicis: deLaSetmana[s.id] || [] };
  });

  /* La mitjana de les 3 setmanes anteriors: nomes el que esta FET. Un pla
     no ha passat, i comptar-lo faria que la setmana que ve sembles mes
     carregada del que de debo ha estat cap setmana. */
  var previes = [];
  for (var k = 1; k <= 3; k++) {
    var ini = sumaDies_(dilluns, -7 * k);
    var aca = sumaDies_(ini, 6);
    var suma = 0;
    totes.forEach(function (s) {
      if (s.estat === 'fet' && s.data >= ini && s.data <= aca) suma += s.carrega;
    });
    previes.push(suma);
  }
  var ambDades = previes.filter(function (v) { return v > 0; });
  var mitjana = ambDades.length
    ? Math.round(ambDades.reduce(function (a, b) { return a + b; }, 0) / ambDades.length)
    : null;

  return json_({
    ok: true,
    data: {
      equip: equip, setmana: dilluns, dies: dies,
      mitjana_previa: mitjana,
      setmanes_previes: ambDades.length,
      pes_de_10: num_(conf.pes_de_10) || 14,
      minuts_exercici: num_(conf.minuts_exercici) || 10,
      /* La sessio mes curta que una jugadora pot dir que ha fet. Surt de
         'tipus_sessio' a Config, que es d'on ella tria. Per sota d'aixo la
         duresa prevista no te amb que comparar-se: ella no pot contestar
         "he fet 20 minuts". */
      minuts_minims: minutsMinimsDeSessio_()
    }
  });
}


/** El cataleg, per a l'app. L'app en porta una copia escrita a dins per
 *  poder funcionar sense cobertura; aixo permet que un canvi de pes al
 *  full li arribi sense haver de publicar una versio nova. */
function getCataleg_(usuari) {
  if (!usuari) return json_({ ok: false, error: 'CODI' });
  var cat = cataleg_();
  var llista = Object.keys(cat).map(function (id) {
    var e = cat[id];
    return { id: e.id, bloc: e.bloc, nom: e.nom, pes: e.pes, bonus: e.bonus };
  });
  return json_({ ok: true, data: {
    exercicis: llista,
    pes_de_10: num_(configuracio_().pes_de_10) || 14
  }});
}


/* ------------------------------------------------------------------ *
 *  Prova: les dates                                                    *
 * ------------------------------------------------------------------ */

/**
 * Comprova que haver tret Utilities.formatDate NO mou cap registre de
 * dia, i de passada mesura quant s'hi guanya.
 *
 * Es la prova que fa que el canvi es pugui publicar tranquil: si una
 * sola data sortis diferent, tots els registres d'aquell dia anirien a
 * parar al dia del costat.
 */
function provaDates() {
  var out = [];
  var problemes = 0;
  function diu(ok, t) { out.push((ok ? 'BE   ' : 'MAL  ') + t); if (!ok) problemes++; }

  /* Tres anys de dates, i de cada dia tres hores diferents: mitjanit, el
     migdia i les 23 h. Les hores son on es trencaria, si es trenques:
     una data a les 23 h d'un fus per davant d'UTC cau al dia anterior. */
  var mostres = [];
  var base = Date.UTC(2025, 0, 1);
  for (var i = 0; i < 1100; i++) {
    [0, 12, 23].forEach(function (h) {
      mostres.push(new Date(base + i * 86400000 + h * 3600000));
    });
  }
  // I els canvis d'hora, l'any de traspas i els finals d'any.
  ['2024-02-29', '2025-03-30', '2025-10-26', '2025-12-31', '2026-01-01'].forEach(function (s) {
    var p = s.split('-');
    [0, 1, 2, 22, 23].forEach(function (h) {
      mostres.push(new Date(Date.UTC(+p[0], +p[1] - 1, +p[2], h)));
    });
  });

  var diferents = 0, exemple = '';
  mostres.forEach(function (d) {
    var vell = Utilities.formatDate(d, 'UTC', 'yyyy-MM-dd');
    var nou = utcISO_(d);
    if (vell !== nou) {
      diferents++;
      if (!exemple) exemple = d.toISOString() + ' -> ' + vell + ' vs ' + nou;
    }
  });
  diu(diferents === 0, mostres.length + ' dates comprovades una per una, ' +
      diferents + ' diferents' + (exemple ? ' (' + exemple + ')' : ''));

  // Una data impossible no ha de tombar res.
  diu(utcISO_(new Date('aixo no es una data')) === '',
      'una data impossible torna buit en comptes de petar');

  // I que dataISO_ i sumaDies_ segueixin fent el que feien.
  diu(dataISO_(new Date(Date.UTC(2026, 11, 22))) === '2026-12-22',
      'dataISO_ amb un objecte Date: ' + dataISO_(new Date(Date.UTC(2026, 11, 22))));
  diu(dataISO_('2026-12-22') === '2026-12-22', 'dataISO_ amb text ISO');
  diu(dataISO_('22/12/2026') === '2026-12-22', 'dataISO_ amb text 22/12/2026');
  diu(sumaDies_('2026-12-22', 7) === '2026-12-29', 'sumaDies_ endavant');
  diu(sumaDies_('2026-01-01', -1) === '2025-12-31', 'sumaDies_ enrere, canviant d\'any');
  diu(sumaDies_('2026-03-28', 2) === '2026-03-30', 'sumaDies_ passant el canvi d\'hora');

  /* Quant costava i quant costa. Dos mil conversions son mes o menys les
     files que hi ha al full a mig desembre. */
  var n = 2000;
  var quan = new Date();
  var t0 = Date.now();
  for (var a = 0; a < n; a++) Utilities.formatDate(quan, 'UTC', 'yyyy-MM-dd');
  var msVell = Date.now() - t0;
  var t1 = Date.now();
  for (var b = 0; b < n; b++) utcISO_(quan);
  var msNou = Date.now() - t1;
  out.push('');
  out.push(n + ' conversions de data:');
  out.push('  com estava (Utilities.formatDate) : ' + msVell + ' ms');
  out.push('  com esta ara (utcISO_)            : ' + msNou + ' ms');

  // I el panell sencer, que es el que de debo es nota.
  out.push('');
  try {
    var t2 = Date.now();
    getPanell_('', dillunsDe_(avuiISO_()),
               { nom: 'Prova de temps', rol: 'director', equips: [], prova: true });
    out.push('El panell sencer, ara: ' + (Date.now() - t2) + ' ms');
  } catch (err) {
    out.push('El panell no s\'ha pogut mesurar: ' + (err && err.message ? err.message : err));
  }

  out.push('');
  out.push(problemes ? '>>> ' + problemes + ' cosa/es per mirar' : '>>> TOT BE');
  Logger.log(out.join('\n'));
}


/* ------------------------------------------------------------------ *
 *  Recalcular, el dia que s'ajustin els pesos                          *
 * ------------------------------------------------------------------ */

/* NO es crida des de l'app: s'executa a ma des de l'editor, i nomes quan
   s'han canviat pesos a la pestanya Exercicis.

   Pot fer-ho perque de cada exercici de cada sessio en guardem els
   INGREDIENTS (quin exercici, quants minuts, si era competitiu) i no
   nomes el resultat. Sense aixo, les setmanes d'abans i les de despres
   del canvi no es podrien comparar mai mes. */
function recalculaCarregues_() {
  var cat = cataleg_();
  var sh = full_('sessio_exercicis');
  var caps = capcalera_(sh);
  if (sh.getLastRow() < 2) { Logger.log('No hi ha cap exercici de sessio.'); return; }

  var iEx = caps.indexOf('exercici'), iMin = caps.indexOf('minuts');
  var iComp = caps.indexOf('competitiu'), iCar = caps.indexOf('carrega');
  var iSes = caps.indexOf('id_sessio');

  var dades = sh.getRange(2, 1, sh.getLastRow() - 1, caps.length).getValues();
  var canviades = 0, desconegudes = [], perSessio = {};

  for (var i = 0; i < dades.length; i++) {
    var idEx = text_(dades[i][iEx]);
    var e = cat[idEx];
    if (!e) { if (desconegudes.indexOf(idEx) === -1) desconegudes.push(idEx); continue; }
    var minuts = num_(dades[i][iMin]) || 0;
    var nova = pesAplicat_(e, dades[i][iComp]) * minuts;
    if (num_(dades[i][iCar]) !== nova) { dades[i][iCar] = nova; canviades++; }
    var idS = text_(dades[i][iSes]);
    perSessio[idS] = (perSessio[idS] || 0) + nova;
  }

  sh.getRange(2, 1, dades.length, caps.length).setValues(dades);

  // I el resum de cada sessio, que ha de quedar d'acord amb el detall.
  var shS = full_('sessions');
  var capsS = capcalera_(shS);
  var iIdS = capsS.indexOf('id'), iCarS = capsS.indexOf('carrega');
  if (shS.getLastRow() > 1 && iIdS >= 0 && iCarS >= 0) {
    var ds = shS.getRange(2, 1, shS.getLastRow() - 1, capsS.length).getValues();
    for (var j = 0; j < ds.length; j++) {
      var id = text_(ds[j][iIdS]);
      if (perSessio[id] !== undefined) ds[j][iCarS] = perSessio[id];
    }
    shS.getRange(2, 1, ds.length, capsS.length).setValues(ds);
  }

  Logger.log('Recalculades ' + canviades + ' files de ' + dades.length + '.' +
             (desconegudes.length
               ? '\nExercicis que ja no son al cataleg (NO tocats): ' + desconegudes.join(', ')
               : ''));
}

/* Prova d'anada i tornada de desaEntrenament_ i getEntrenaments_.

   Escriu una sessio de mentida amb data del 2020, la torna a llegir,
   comprova els numeros i DESPRES L'ESBORRA. No toca cap dada real: la
   data es tan antiga que no es pot confondre amb res, i al final no en
   queda rastre.

   S'executa a ma des de l'editor, no des de l'app. */
function provaEntrenament() {
  var DATA = '2020-01-01';
  var out = [];
  var problemes = 0;
  function diu(ok, t) { out.push((ok ? 'BE   ' : 'MAL  ') + t); if (!ok) problemes++; }

  var equip = llista_(configuracio_().equips)[0] || 'Sènior A';
  var jo = { nom: 'Prova automatica', rol: 'director', equips: [], prova: true };
  var idSessio = '';

  try {
    var cat = cataleg_();
    var ids = Object.keys(cat);
    if (ids.length < 3) {
      Logger.log('MAL  El cataleg te ' + ids.length + ' exercicis. Executa omplirCataleg().');
      return;
    }

    /* Es tria un exercici que NO pot ser competitiu i un que SI, per
       comprovar que el bonus se suma on toca i enlloc mes.

       El de sense bonus ha de tenir pes > 0: al cataleg hi ha la teoria,
       que pesa zero a posta, i si li tocava a ella aquesta prova
       multiplicaria per zero i no comprovaria absolutament res. */
    var sense = null, amb = null;
    ids.forEach(function (id) {
      if (!sense && cat[id].bonus === 0 && cat[id].pes > 0) sense = cat[id];
      if (!amb && cat[id].bonus > 0) amb = cat[id];
    });
    if (!sense || !amb) {
      Logger.log('MAL  Al cataleg hi ha d\'haver exercicis amb bonus i sense, ' +
                 'i els de sense bonus no poden pesar tots zero.');
      return;
    }

    var esperat = sense.pes * 10                      // 10 min, sense bonus
                + amb.pes * 20                        // 20 min, marcat NO competitiu
                + (amb.pes + amb.bonus) * 15;         // 15 min, marcat SI competitiu
    var minutsEsperats = 45;

    // ---- desar ----
    var r = JSON.parse(desaEntrenament_({
      data: DATA, equip: equip, estat: 'fet',
      exercicis: [
        { exercici: sense.id, minuts: 10, competitiu: 'si' },   // no admet bonus: no ha de sumar
        { exercici: amb.id,   minuts: 20, competitiu: 'no' },
        { exercici: amb.id,   minuts: 15, competitiu: 'si' }
      ]
    }, jo).getContent());

    diu(r.ok === true, 'desaEntrenament_ ha anat be' + (r.ok ? '' : ': ' + r.error));
    if (!r.ok) { Logger.log(out.join('\n')); return; }
    idSessio = r.data.id;
    diu(r.data.minuts === minutsEsperats,
        'minuts: ' + r.data.minuts + ' (esperat ' + minutsEsperats + ')');
    diu(r.data.carrega === esperat,
        'carrega: ' + r.data.carrega + ' (esperat ' + esperat + ')');
    diu(!!idSessio, 'id de la sessio: ' + (idSessio ? 'si' : 'NO'));

    // ---- tornar a desar el mateix dia: ha de corregir, no duplicar ----
    var r2 = JSON.parse(desaEntrenament_({
      data: DATA, equip: equip, estat: 'fet',
      exercicis: [{ exercici: sense.id, minuts: 30, competitiu: 'no' }]
    }, jo).getContent());
    diu(r2.ok && r2.data.actualitzat === true, 'tornar a desar actualitza en comptes de duplicar');
    diu(r2.ok && r2.data.id === idSessio, 'conserva el mateix id de sessio');
    diu(r2.ok && r2.data.carrega === sense.pes * 30,
        'la carrega es refa: ' + (r2.ok ? r2.data.carrega : '?') +
        ' (esperat ' + (sense.pes * 30) + ')');

    var shSE = full_('sessio_exercicis');
    var capsSE = capcalera_(shSE);
    var iSes = capsSE.indexOf('id_sessio');
    var quantes = 0;
    if (shSE.getLastRow() > 1) {
      shSE.getRange(2, iSes + 1, shSE.getLastRow() - 1, 1).getValues()
        .forEach(function (f) { if (text_(f[0]) === idSessio) quantes++; });
    }
    diu(quantes === 1, 'files d\'exercicis despres de refer: ' + quantes + ' (esperat 1)');

    // ---- llegir ----
    var g = JSON.parse(getEntrenaments_(equip, DATA, jo).getContent());
    diu(g.ok === true, 'getEntrenaments_ ha anat be' + (g.ok ? '' : ': ' + g.error));
    if (g.ok) {
      var d = g.data.dies[DATA];
      diu(!!d, 'el dia hi es a la resposta');
      if (d) {
        diu(d.estat === 'fet', 'estat: ' + d.estat);
        diu(d.exercicis.length === 1, 'exercicis llegits: ' + d.exercicis.length);
        diu(d.carrega === sense.pes * 30, 'carrega llegida: ' + d.carrega);
      }
      diu(g.data.pes_de_10 > 0, 'pes_de_10 que arriba a l\'app: ' + g.data.pes_de_10);
    }

    // ---- rebutjos que ha de fer ----
    var mal1 = JSON.parse(desaEntrenament_({ data: DATA, equip: equip, estat: 'fet',
      exercicis: [{ exercici: 'no-existeix', minuts: 10 }] }, jo).getContent());
    diu(mal1.ok === false, 'rebutja un exercici desconegut');

    var mal2 = JSON.parse(desaEntrenament_({ data: DATA, equip: equip, estat: 'fet',
      exercicis: [{ exercici: sense.id, minuts: 0 }] }, jo).getContent());
    diu(mal2.ok === false, 'rebutja 0 minuts');

    var mal3 = JSON.parse(desaEntrenament_({ data: DATA, equip: equip, estat: 'inventat',
      exercicis: [{ exercici: sense.id, minuts: 10 }] }, jo).getContent());
    diu(mal3.ok === false, 'rebutja un estat que no existeix');

    var mal4 = JSON.parse(desaEntrenament_({ data: DATA, equip: equip, estat: 'fet',
      exercicis: [] }, jo).getContent());
    diu(mal4.ok === false, 'rebutja una sessio sense exercicis');

    /* ---- que no s'empassi el que desa la pantalla de sempre ----
       La fila de Sessions la comparteixen les dues pantalles. Es simula
       que l'entrenador hi havia posat una valoracio i l'objectiu per
       l'altra banda, i es torna a desar la sessio: ho ha de respectar. */
    var shS = full_('sessions');
    var capsS = capcalera_(shS);
    var nF = trobaPerClaus_(shS, capsS, [['data', DATA], ['equip', equip],
                                         ['tipus', 'entrenament']]);
    diu(nF > 0, 'la fila de la sessio hi es');
    if (nF) {
      var iV = capsS.indexOf('valoracio'), iO = capsS.indexOf('objectiu');
      shS.getRange(nF, iV + 1).setValue(4);
      shS.getRange(nF, iO + 1).setValue('SI');

      var r3 = JSON.parse(desaEntrenament_({
        data: DATA, equip: equip, estat: 'fet',
        exercicis: [{ exercici: sense.id, minuts: 25, competitiu: 'no' }]
      }, jo).getContent());

      var ara = shS.getRange(nF, 1, 1, capsS.length).getValues()[0];
      diu(r3.ok === true, 'torna a desar amb valoracio ja posada');
      diu(num_(ara[iV]) === 4, 'conserva la valoracio: ' + ara[iV] + ' (esperat 4)');
      diu(esSi_(ara[iO]) === true, 'conserva l\'objectiu: ' + ara[iO] + ' (esperat SI)');
      diu(num_(ara[capsS.indexOf('carrega')]) === sense.pes * 25,
          'i actualitza la carrega igualment: ' + ara[capsS.indexOf('carrega')]);

      /* ---- i ara al reves: la pantalla del dia ho ha de poder ESCRIURE ----
         Els entrenadors de la prova ja no tenen el "Dia d'entrenament" al
         menu, aixi que si des d'aqui no es pogues escriure com ha anat la
         sessio, es perdria del tot. */
      var r4 = JSON.parse(desaEntrenament_({
        data: DATA, equip: equip, estat: 'fet',
        valoracio: 2, objectiu: 'no', comentari: 'Comentari de prova.',
        exercicis: [{ exercici: sense.id, minuts: 25, competitiu: 'no' }]
      }, jo).getContent());
      var ara2 = shS.getRange(nF, 1, 1, capsS.length).getValues()[0];
      diu(r4.ok === true, 'desa com ha anat des de la pantalla del dia');
      diu(num_(ara2[iV]) === 2, '  valoracio escrita: ' + ara2[iV] + ' (esperat 2)');
      diu(esSi_(ara2[iO]) === false, '  objectiu escrit: ' + ara2[iO] + ' (esperat NO)');
      diu(text_(ara2[capsS.indexOf('comentari')]) === 'Comentari de prova.',
          '  comentari escrit: ' + ara2[capsS.indexOf('comentari')]);
      diu(text_(ara2[capsS.indexOf('estat')]) === 'fet',
          '  i la sessio segueix comptant');

      /* I que getEntrenaments_ ho torni, perque la pantalla ho pugui
         ensenyar ja escrit en comptes de sortir en blanc. */
      var g2 = JSON.parse(getEntrenaments_(equip, DATA, jo).getContent());
      var dia2 = g2.ok && g2.data.dies ? g2.data.dies[DATA] : null;
      diu(!!dia2 && dia2.valoracio === 2 && dia2.objectiu === false &&
          dia2.comentari === 'Comentari de prova.',
          'getEntrenaments_ torna com ha anat' +
          (dia2 ? ' (valoracio ' + dia2.valoracio + ', objectiu ' + dia2.objectiu + ')' : ''));
    }

    /* ---- el panell ha de portar la sessio a dins ----
       L'1 de gener de 2020 era dimecres, o sigui que el dilluns d'aquella
       setmana es el 30 de desembre de 2019. */
    var pan = JSON.parse(getPanell_('', '2019-12-30', jo).getContent());
    diu(pan.ok === true, 'getPanell_ ha anat be' + (pan.ok ? '' : ': ' + pan.error));
    if (pan.ok) {
      var ent = pan.data.entrenaments;
      diu(!!ent, 'el panell porta els entrenaments');
      diu(!!(ent && ent[DATA]), 'hi es el dia ' + DATA);
      if (ent && ent[DATA]) {
        diu(ent[DATA].estat === 'fet', '  estat al panell: ' + ent[DATA].estat);
        diu(ent[DATA].carrega === sense.pes * 25,
            '  carrega al panell: ' + ent[DATA].carrega);
      }
      // I a qui no esta a la prova, no li ha d'arribar.
      var pan2 = JSON.parse(getPanell_('', '2019-12-30',
        { nom: 'Sense prova', rol: 'entrenador', equips: [equip], prova: false }).getContent());
      diu(pan2.ok && pan2.data.entrenaments === null,
          'a qui no esta a la prova no li arriben');
    }

  } catch (err) {
    diu(false, 'ha petat: ' + (err && err.message ? err.message : err));
  }

  // ---- netejar, passi el que passi ----
  try {
    var esborrades = esborraEntrenamentDeProva_(DATA, equip);
    out.push('');
    out.push('Netejat: ' + esborrades.sessions + ' sessio/ns i ' +
             esborrades.exercicis + ' fila/es d\'exercicis del ' + DATA + '.');
  } catch (err2) {
    out.push('');
    out.push('ATENCIO: no he pogut esborrar la sessio de prova del ' + DATA +
             ' (' + err2 + '). Esborra-la a ma.');
    problemes++;
  }

  out.push(problemes ? '>>> ' + problemes + ' cosa/es per mirar' : '>>> TOT BE');
  Logger.log(out.join('\n'));
}


/** Treu del full la sessio de prova i els seus exercicis. */
function esborraEntrenamentDeProva_(data, equip) {
  var fora = { sessions: 0, exercicis: 0 };
  var ids = [];

  var sh = full_('sessions');
  var caps = capcalera_(sh);
  var iD = caps.indexOf('data'), iE = caps.indexOf('equip'), iId = caps.indexOf('id');
  if (sh.getLastRow() > 1) {
    var dades = sh.getRange(2, 1, sh.getLastRow() - 1, caps.length).getValues();
    for (var i = dades.length - 1; i >= 0; i--) {
      if (dataISO_(dades[i][iD]) === data && text_(dades[i][iE]) === equip) {
        ids.push(text_(dades[i][iId]));
        sh.deleteRow(i + 2);
        fora.sessions++;
      }
    }
  }

  var shSE = full_('sessio_exercicis');
  var capsSE = capcalera_(shSE);
  var iSes = capsSE.indexOf('id_sessio'), iDa = capsSE.indexOf('data');
  if (shSE.getLastRow() > 1) {
    var d2 = shSE.getRange(2, 1, shSE.getLastRow() - 1, capsSE.length).getValues();
    for (var j = d2.length - 1; j >= 0; j--) {
      var coincideix = (iDa >= 0 && dataISO_(d2[j][iDa]) === data) ||
                       ids.indexOf(text_(d2[j][iSes])) !== -1;
      if (coincideix) { shSE.deleteRow(j + 2); fora.exercicis++; }
    }
  }
  return fora;
}

/* ------------------------------------------------------------------ *
 *  Que es fa amb una alerta                                            *
 * ------------------------------------------------------------------ */

/* Les alertes es calculen de zero cada cop que s'obre el panell, a partir
   del que han contestat les jugadores. No son files: son el resultat d'una
   suma. Per aixo, per poder dir "d'aquesta ja se n'ocupa algu", cal
   guardar la DECISIO en un altre lloc, i aquest lloc es la pestanya
   Alertes.

   El model es el minim que fa falta: una fila cada cop que algu decideix
   que es fa amb una jugadora. La targeta ensenya la decisio mes recent si
   es de fa menys de dies_alerta_oberta. No hi ha estats oberts ni tancats,
   perque no calen: si la jugadora deixa de tenir senyals, deixa de sortir
   a la llista i la decisio s'oblida sola. */

var OPCIONS_ALERTA = {
  jo:    { nom: 'Ho gestiono jo',      fet: 'Ho gestiona',          correu: 'cap' },
  fisio: { nom: 'Necessita fisio',     fet: 'Demanada la fisio',    correu: 'dt' },
  coord: { nom: 'Avisar coordinació',  fet: 'Avisada la coordinació', correu: 'tots' }
};


function desaAlerta_(p, usuari) {
  var idJ = text_(p.id_jugadora);
  var opcio = text_(p.opcio);

  if (!idJ) return json_({ ok: false, error: 'Falta la jugadora.' });
  if (!OPCIONS_ALERTA[opcio]) return json_({ ok: false, error: 'Opcio no valida: ' + opcio });

  // Nomes sobre jugadores que aquest usuari pot veure.
  var j = jugadores_('', false).filter(function (x) { return x.id === idJ; })[0];
  if (!j) return json_({ ok: false, error: 'No hi ha cap jugadora amb aquest id.' });
  var permesos = equipsPermesos_(usuari);
  if (permesos && !teAlgunEquip_(j.equips, permesos)) {
    return json_({ ok: false, error: "Aquesta jugadora no es del teu equip." });
  }

  var conf = configuracio_();
  var nota = text_(p.nota);
  if (nota.length > 500) nota = nota.slice(0, 500);

  var sh = full_('alertes');
  var caps = capcalera_(sh);
  var fila = {
    id: Utilities.getUuid(),
    data: avuiISO_(),
    id_jugadora: idJ,
    nom_jugadora: j.nom,
    equip: j.equip,
    opcio: opcio,
    qui: usuari ? usuari.nom : '',
    nota: nota,
    senyals: text_(p.senyals).slice(0, 500),
    timestamp: new Date().toISOString()
  };
  var valors = caps.map(function (c) { return fila[c] === undefined ? '' : fila[c]; });
  sh.getRange(sh.getLastRow() + 1, 1, 1, caps.length).setValues([valors]);

  /* El correu va DESPRES d'escriure la fila: si falla l'enviament, la
     decisio ja ha quedat guardada i l'entrenador no l'ha de tornar a
     prendre. Val mes un correu perdut que una decisio perduda. */
  var avis = enviaCorreuAlerta_(fila);

  return json_({ ok: true, data: {
    id: fila.id, data: fila.data, opcio: opcio,
    fet: OPCIONS_ALERTA[opcio].fet, qui: fila.qui,
    nom: fila.nom_jugadora, equip: llista_(fila.equip).join(', '),
    /* Que li passa i la nota de l'entrenador, per poder dir pel WhatsApp
       el mateix que diu el correu. Un avis que nomes diu el nom i
       "demanada la fisio" obliga el DT a obrir el correu per saber de que
       li parlen, i si no el te a ma no fa res fins l'endema. */
    senyals: fila.senyals, nota: fila.nota,
    correu: avis,
    /* Nomes si aquesta opcio avisa algu: si l'entrenador s'ho queda ell,
       no hi ha res a dir-li a ningu. */
    tel_dt: (OPCIONS_ALERTA[opcio].correu === 'cap') ? '' : text_(conf.tel_dt)
  }});
}


/* Es pot enviar DES d'aquesta adreca?
     'propi' -> es la del compte que executa: no cal dir res mes.
     'alies' -> hi esta donada d'alta com a "send mail as" verificat.
     ''      -> no es pot, i el correu sortira de l'adreca del compte.
   Gmail nomes deixa posar un remitent que ja estigui verificat al compte:
   no es pot escriure una adreca qualsevol i esperar que surti d'alla. */
function remitentValid_(adreca) {
  if (!adreca) return 'propi';
  var propi = '';
  try { propi = Session.getEffectiveUser().getEmail(); } catch (err) { propi = ''; }
  if (propi && adreca.toLowerCase() === propi.toLowerCase()) return 'propi';
  var alies = [];
  try { alies = GmailApp.getAliases(); } catch (err) { alies = []; }
  for (var i = 0; i < alies.length; i++) {
    if (String(alies[i]).toLowerCase() === adreca.toLowerCase()) return 'alies';
  }
  return '';
}


/** Diu quines adreces pot fer servir aquest compte com a remitent i si la
 *  que hi ha al Config val. S'executa a ma, no envia res. */
function provaRemitent() {
  var out = [];
  var propi = '';
  try { propi = Session.getEffectiveUser().getEmail(); } catch (err) { propi = '(no s\'ha pogut llegir)'; }
  out.push("L'script s'executa com a: " + propi);

  var alies = [];
  try { alies = GmailApp.getAliases(); } catch (err) {
    out.push("No s'han pogut llegir els alies: " + (err && err.message ? err.message : err));
  }
  out.push('Altres adreces donades d\'alta ("send mail as"): ' +
           (alies.length ? alies.join(', ') : 'cap'));

  var rem = text_(configuracio_().mail_remitent);
  out.push('');
  out.push("Al Config hi ha mail_remitent = " + (rem || '(buit)'));
  var v = remitentValid_(rem);
  if (v === 'propi') {
    out.push('BE   Els correus sortiran d\'aquesta adreca.');
  } else if (v === 'alies') {
    out.push('BE   Es un alies verificat: els correus sortiran d\'aqui.');
  } else {
    out.push('MAL  Aquesta adreca NO esta donada d\'alta en aquest compte.');
    out.push('     Els correus sortirien de ' + propi + '.');
    out.push('     Per arreglar-ho: Gmail > Configuracio > Comptes i importacio >');
    out.push('     "Envia un missatge com a" > Afegeix una altra adreca. Google hi');
    out.push('     enviara un codi de verificacio que cal introduir.');
  }
  var respon = text_(configuracio_().mail_respondre_a);
  out.push('');
  out.push('Les respostes aniran a: ' + (respon || "(res posat: a l'adreca del compte)") +
           (respon && v === 'alies' ? ' -- no cal, el remitent ja es el bo' : ''));
  Logger.log(out.join('\n'));
}


/** Envia el correu si l'opcio en demana. Torna que ha passat, per poder-ho
 *  dir a l'entrenador sense mentir-li. */
function enviaCorreuAlerta_(fila) {
  var o = OPCIONS_ALERTA[fila.opcio];
  if (!o || o.correu === 'cap') return 'no en calia cap';

  var conf = configuracio_();
  var dest = [];
  if (text_(conf.mail_dt)) dest.push(text_(conf.mail_dt));
  if (o.correu === 'tots' && text_(conf.mail_coordinador)) {
    dest.push(text_(conf.mail_coordinador));
  }
  if (!dest.length) return 'no hi ha cap adreca posada al Config';

  var assumpte = '[Carregues] ' + fila.nom_jugadora + ' — ' + o.nom;
  var cos =
    /* Els equips, separats amb coma i espai. Al full hi van sense espai
       ("U13,U14") i al correu quedava atapeit. Qui dobla amb dos equips es
       mes de la meitat del club, aixi que aixo surt sovint. */
    fila.nom_jugadora + ' (' + llista_(fila.equip).join(', ') + ')\n' +
    o.nom + '\n\n' +
    (fila.senyals ? 'Que li passa:\n' + fila.senyals + '\n\n' : '') +
    (fila.nota ? 'Nota de ' + fila.qui + ':\n' + fila.nota + '\n\n' : '') +
    'Ho ha enviat ' + fila.qui + ' el ' + fila.data + '.\n\n' +
    '--\nApp de carregues del Manresa CBF. Aquest correu s\'envia sol quan un ' +
    'entrenador decideix que cal fer amb una alerta.';

  /* El remitent. Si l'adreca del Config no esta verificada al compte, el
     correu s'envia igualment des de l'adreca del compte: val mes que
     arribi i que l'entrenador sapiga que ha sortit d'un altre lloc, que no
     pas que no surti. */
  var rem = text_(conf.mail_remitent);
  var mena = remitentValid_(rem);
  var opcions = {};
  if (mena === 'alies') opcions.from = rem;
  if (text_(conf.nom_remitent)) opcions.name = text_(conf.nom_remitent);
  /* Si el remitent no pot ser el del club, almenys que les respostes hi
     vagin. Sense aixo, contestar un avis enviaria el correu a la bustia
     personal de qui te l'script, i alla no el llegeix el club. */
  var respon = text_(conf.mail_respondre_a);
  if (respon && mena !== 'alies') opcions.replyTo = respon;

  try {
    GmailApp.sendEmail(dest.join(','), assumpte, cos, opcions);
    var quants = 'enviat a ' + dest.length + (dest.length === 1 ? ' adreca' : ' adreces');
    if (rem && !mena) {
      return quants + ', pero NO des de ' + rem + ' (no esta verificada: provaRemitent())';
    }
    return quants;
  } catch (err) {
    // No es llenca l'error: la fila ja hi es i el que s'ha decidit val.
    return 'NO s\'ha pogut enviar (' + (err && err.message ? err.message : err) + ')';
  }
}


/** La decisio mes recent de cada jugadora, si encara compta.
 *  Clau: l'id de la jugadora. */
function gestionsDAlertes_(dies) {
  var out = {};
  var limit = sumaDies_(avuiISO_(), -Math.abs(dies || 14));
  try {
    files_('alertes').forEach(function (f) {
      var d = dataISO_(f.data);
      if (!d || d < limit) return;
      var idJ = text_(f.id_jugadora);
      if (!idJ) return;
      var o = OPCIONS_ALERTA[text_(f.opcio)];
      // Es queda la mes recent; si empaten el dia, la ultima escrita.
      if (out[idJ] && out[idJ].data > d) return;
      out[idJ] = {
        data: d,
        opcio: text_(f.opcio),
        fet: o ? o.fet : text_(f.opcio),
        qui: text_(f.qui),
        nota: text_(f.nota),
        dies: diesEntre_(d, avuiISO_())
      };
    });
  } catch (err) { /* encara sense pestanya */ }
  return out;
}

/* Prova d'anada i tornada de desaAlerta_ i gestionsDAlertes_.
   Escriu decisions de mentida sobre la PRIMERA jugadora del full, les
   torna a llegir i DESPRES les esborra. No envia cap correu: fa servir
   l'opcio 'jo', que per disseny no n'envia cap.

   S'executa a ma des de l'editor. */
/* ------------------------------------------------------------------ *
 *  Prova: les portes d'entrada                                        *
 * ------------------------------------------------------------------ */

/**
 * Comprova que no s'hi pot entrar sense codi, i mira com de forts son els
 * codis que hi ha al full.
 *
 * No escriu res. Toca el comptador d'intents fallits del servei, pero el
 * deixa com estava: si no, provar-ho deixaria l'app bloquejada uns minuts
 * per a tothom.
 */
function provaEntrada() {
  var out = [];
  var problemes = 0;
  function diu(ok, t) { out.push((ok ? "BE   " : "MAL  ") + t); if (!ok) problemes++; }

  var props = PropertiesService.getScriptProperties();
  var COMPTADORS = ["errades", "errades_des_de", "bloqueig_fins"];
  var abans = {};
  COMPTADORS.forEach(function (k) { abans[k] = props.getProperty(k); });

  try {
    // ---- la porta principal: entrar sense codi ----
    var buits = ["", "   ", null, undefined, 0, false];
    buits.forEach(function (v) {
      var r = JSON.parse(entrar_(v).getContent());
      diu(r.ok === false, "entrar amb " + JSON.stringify(v) + ": no entra");
    });

    // ---- qui mira si ets del cos tecnic ----
    buits.forEach(function (v) {
      diu(usuariPerCodi_(v) === null,
          "usuariPerCodi_ amb " + JSON.stringify(v) + ": ningu");
    });

    // ---- i qui mira si ets una jugadora ----
    buits.forEach(function (v) {
      diu(jugadoraPerCodi_(v) === null,
          "jugadoraPerCodi_ amb " + JSON.stringify(v) + ": ningu");
    });

    // ---- escriure un registre sense codi ----
    var w = JSON.parse(desaRegistre_({
      data: "2000-01-04", moment: "despres", duresa: 5, minuts: 60
    }, "").getContent());
    diu(w.ok === false && w.error === "CODI", "desar un registre sense codi: rebutjat");

    // ---- un codi inventat ----
    diu(usuariPerCodi_("~no-existeix-enlloc~") === null, "un codi inventat: ningu");

    // ---- el pin_staff de Config ----
    var pin = text_(configuracio_().pin_staff);
    var usuaris = [];
    try { usuaris = files_("usuaris"); } catch (err) { usuaris = []; }
    var ambPin = usuaris.filter(function (u) { return text_(u.pin); }).length;
    out.push("");
    out.push("Usuaris amb pin al full: " + ambPin);
    if (ambPin && pin) {
      var p = usuariPerCodi_(pin);
      /* Si el pin_staff coincideix amb el pin d'algu del full, entrara per
         la seva fila i aixo es correcte. El que no ha de passar es que
         entri com a "Cos tecnic", que es la clau mestra. */
      diu(!p || p.nom !== "Cos tecnic",
          "el pin_staff ja no val com a clau mestra de director" +
          (p ? " (entra com a " + p.nom + ", que te fila propia)" : ""));
    } else if (!ambPin) {
      out.push("AVIS Usuaris no te cap pin: el pin_staff encara val, i ha de valer.");
    }

    // ---- com de forts son ----
    out.push("");
    out.push("Forca dels codis (no se n'escriu cap, nomes la mida):");
    if (pin) {
      diu(clauCodi_(pin) !== "1234",
          "  el pin_staff de Config ja no es el de fabrica" +
          (clauCodi_(pin) === "1234" ? " <<< CANVIA'L" : ""));
      out.push("  pin_staff: " + pin.length + " caracters");
    } else {
      out.push("  pin_staff: buit");
    }

    /* El que fa dolent un codi no es que sigui curt, es que sigui de xifres.
       Sis lletres i numeros en minuscula son 36^6, mes de dos mil milions de
       combinacions: amb 8 intents cada 5 minuts no s'endevina mai. Quatre
       xifres son 9.000, i amb 75 codis bons al full s'encerta en una tarda.
       Per aixo aqui es mira si hi ha lletres, i la llargada nomes dels que
       no en tenen. */
    var febles = [];
    var mesCurt = 0;
    usuaris.forEach(function (u) {
      var k = clauCodi_(u.pin);
      if (!k) return;
      if (!mesCurt || k.length < mesCurt) mesCurt = k.length;
      if (/^[0-9]+$/.test(k)) {
        /* Nomes xifres. Fins a 6 encara costaria mesos; de 5 cap avall es
           qüestio d'hores i cal canviar-lo. */
        febles.push(text_(u.nom) || 'sense nom');
      }
    });
    out.push("  staff: " + ambPin + " pins, el mes curt de " + mesCurt + " caracters");
    diu(febles.length === 0,
        "  cap pin d'staff nomes de xifres" +
        (febles.length ? ": " + febles.join(', ') + " <<< CANVIA'LS" : ""));

    var jugs = jugadores_("", true);
    var xifresJ = jugs.filter(function (j) { return /^[0-9]+$/.test(clauCodi_(j.codi)); }).length;
    out.push("  jugadores: " + jugs.length + " actives, " + xifresJ + " amb codi nomes de xifres");

    /* ---- rols que el full ensenya d'una manera i el codi llegeix d'una altra ----
       Qui mira el full veu la columna 'rol' i es pensa que hi diu el que hi
       diu. Pero usuariPerCodi_ nomes reconeix dues coses: si comenca per
       'entrenador' es entrenador, i TOT LA RESTA es director.

       O sigui que una fila que posi 'fisio', 'delegat', 'coordinadora',
       'Ent.' o que tingui la casella buida veu TOTES les jugadores del club,
       encara que al full sembli una altra cosa. Aixo no es pot veure mirant
       el full: nomes es veu llegint el codi. */
    var raros = [];
    usuaris.forEach(function (u) {
      if (!text_(u.pin)) return;
      var rol = text_(u.rol).toLowerCase();
      if (rol.indexOf('entrenador') !== 0 && rol.indexOf('director') !== 0) {
        raros.push((text_(u.nom) || 'sense nom') + ' (rol: "' + text_(u.rol) + '")');
      }
    });
    out.push("");
    diu(raros.length === 0,
        "cap fila amb un rol que el codi no entengui" +
        (raros.length ? "" : " (tots son entrenador o director)"));
    if (raros.length) {
      raros.forEach(function (x) { out.push("       " + x + " -> veu TOT el club"); });
      out.push("       Si no han de veure-ho tot, posa'ls 'entrenador' i els seus equips.");
    }

    // ---- cap codi repetit ----
    var repes = codisRepetits_();
    diu(repes.length === 0, "cap codi repetit al full" +
        (repes.length ? ": " + repes.join(" | ") : ""));

  } catch (err) {
    diu(false, "ha petat: " + (err && err.message ? err.message : err));
  }

  // ---- tornar el comptador com estava ----
  try {
    COMPTADORS.forEach(function (k) {
      if (abans[k] === null) props.deleteProperty(k);
      else props.setProperty(k, abans[k]);
    });
    out.push("");
    out.push("El comptador d'intents fallits ha quedat com estava.");
  } catch (err2) {
    out.push("");
    out.push("ATENCIO: no s'ha pogut restaurar el comptador d'intents.");
  }

  out.push("");
  out.push(problemes ? ">>> " + problemes + " COSA/ES PER MIRAR" : ">>> TOT BE");
  Logger.log(out.join('\n'));
}

/* ------------------------------------------------------------------ *
 *  Prova: les jugadores que doblen                                    *
 * ------------------------------------------------------------------ */

/**
 * Comprova que una jugadora de dos equips pot enviar la resposta de
 * despres per cada sessio sense que l'una esborri l'altra, i que a qui te
 * un sol equip no li canvia res.
 *
 * Escriu en una data de l'any 2000 i esborra les files al final: no toca
 * cap setmana de debo.
 */
function provaDoblar() {
  var out = [];
  var problemes = 0;
  function diu(ok, t) { out.push((ok ? 'BE   ' : 'MAL  ') + t); if (!ok) problemes++; }

  var DIA = '2000-01-03';

  /* Es neteja ABANS i tambe al final. Si una prova anterior va deixar
     alguna fila, la primera comprovacio ("es una fila nova") fallaria sense
     que hi hagues res espatllat, que es exactament el que despista. */
  try {
    var sobrants = netejaRegistresDelDia_(DIA);
    if (sobrants) {
      out.push('Fora ' + sobrants + ' fila/es que havien quedat de la prova anterior.');
      out.push('');
    }
  } catch (err0) {
    out.push('AVIS: no he pogut netejar el dia de prova abans de comencar.');
  }

  try {
    var jugs = jugadores_('', true);
    var dobla = jugs.filter(function (j) { return j.equips.length > 1 && text_(j.codi); })[0];
    var sola = jugs.filter(function (j) { return j.equips.length === 1 && text_(j.codi); })[0];

    if (!dobla) {
      out.push('AVIS No hi ha cap jugadora activa amb dos equips i codi al full.');
      out.push('     La part de doblar no s\'ha pogut provar. Per provar-la, posa');
      out.push('     dos equips separats per coma a la columna equip d\'una jugadora.');
    } else {
      var A = dobla.equips[0], B = dobla.equips[1];
      out.push('Jugadora de prova: ' + dobla.nom + ' (' + dobla.equips.join(' i ') + ')');

      // ---- la primera sessio ----
      var r1 = JSON.parse(desaRegistre_({
        data: DIA, moment: 'despres', duresa: 6, minuts: 75, equip: A
      }, dobla.codi).getContent());
      diu(r1.ok === true, 'desa la sessio del ' + A + (r1.ok ? '' : ': ' + r1.error));
      if (r1.ok) {
        diu(r1.data.equip === A, '  queda apuntada al ' + A + ': ' + r1.data.equip);
        diu(r1.data.actualitzat === false, '  es una fila nova');
      }

      // ---- la segona, el mateix dia, de l'altre equip ----
      var r2 = JSON.parse(desaRegistre_({
        data: DIA, moment: 'despres', duresa: 9, minuts: 120, equip: B
      }, dobla.codi).getContent());
      diu(r2.ok === true, 'desa la sessio del ' + B + (r2.ok ? '' : ': ' + r2.error));
      if (r2.ok) {
        diu(r2.data.actualitzat === false,
            '  NO ha trepitjat la del ' + A + ' (fila nova: ' +
            (r2.data.actualitzat ? 'no' : 'si') + ')');
      }

      // ---- corregir la primera: ha d'actualitzar, no afegir ----
      var r3 = JSON.parse(desaRegistre_({
        data: DIA, moment: 'despres', duresa: 7, minuts: 75, equip: A
      }, dobla.codi).getContent());
      diu(r3.ok === true && r3.data.actualitzat === true,
          'corregir la del ' + A + ' actualitza la fila que ja hi era');

      // ---- al full hi ha d'haver exactament dues files ----
      var seves = registres_(DIA).filter(function (r) {
        return r.id_jugadora === dobla.id && r.data === DIA && r.moment === 'despres';
      });
      diu(seves.length === 2, 'al full hi ha ' + seves.length + ' fila/es (esperades 2)');
      var equips = seves.map(function (r) { return r.equip; }).sort();
      diu(equips.join(',') === [A, B].sort().join(','),
          '  i son dels dos equips: ' + equips.join(' i '));

      // ---- un equip que no es seu no s'apunta ----
      var r4 = JSON.parse(desaRegistre_({
        data: DIA, moment: 'despres', duresa: 5, minuts: 60, equip: '~no-existeix~'
      }, dobla.codi).getContent());
      diu(r4.ok === true && r4.data.equip === '',
          'un equip que no es seu s\'ignora pero la resposta es desa');
      diu(r4.ok === true && r4.data.actualitzat === false,
          '  i no ha esborrat l\'etiqueta de cap sessio ja apuntada');

      // ---- com ho veu el panell: una sola casella ----
      var totes = registres_(DIA).filter(function (r) {
        return r.id_jugadora === dobla.id && r.data === DIA && r.moment === 'despres' && r.equip;
      });
      var junt = ajuntaSessions_(totes);
      diu(junt.minuts === 195, 'els minuts del dia se sumen: ' + junt.minuts + ' (esperat 195)');
      diu(junt.carrega === 7 * 75 + 9 * 120,
          'la carrega del dia se suma: ' + junt.carrega + ' (esperat ' + (7 * 75 + 9 * 120) + ')');
      // (7*75 + 9*120) / 195 = 8,2
      diu(junt.duresa === 8.2, 'la duresa del dia es la pesada pels minuts: ' +
          junt.duresa + ' (esperat 8,2)');
      diu(junt.equip === '', 'el dia sencer no es de cap equip tot sol');
    }

    // ---- i a qui te un sol equip, res de nou ----
    if (!sola) {
      out.push('AVIS Cap jugadora amb un sol equip i codi: aquesta part no s\'ha provat.');
    } else {
      var s1 = JSON.parse(desaRegistre_({
        data: DIA, moment: 'despres', duresa: 4, minuts: 75
      }, sola.codi).getContent());
      diu(s1.ok === true, 'desa la sessio de ' + sola.nom + ' sense dir cap equip');
      if (s1.ok) {
        diu(s1.data.equip === sola.equips[0],
            '  i l\'app no li ha hagut de preguntar: ' + s1.data.equip);
      }
      var s2 = JSON.parse(desaRegistre_({
        data: DIA, moment: 'despres', duresa: 8, minuts: 75
      }, sola.codi).getContent());
      diu(s2.ok === true && s2.data.actualitzat === true,
          '  i segueix tenint una sola fila per dia');
    }

    // ---- 'abans' no porta equip: es del dia, no d'un equip ----
    if (dobla) {
      var a1 = JSON.parse(desaRegistre_({
        data: DIA, moment: 'abans', son: 3, fatiga: 3, anim: 3,
        te_molestia: 'no', equip: dobla.equips[0]
      }, dobla.codi).getContent());
      diu(a1.ok === true && a1.data.equip === '',
          'el formulari d\'abans no s\'apunta a cap equip');
    }

  } catch (err) {
    diu(false, 'ha petat: ' + (err && err.message ? err.message : err));
  }

  // ---- netejar ----
  try {
    var fora = netejaRegistresDelDia_(DIA);
    out.push('');
    out.push('Netejat: ' + fora + ' fila/es de prova de la pestanya Registres.');
  } catch (err2) {
    out.push('');
    out.push('ATENCIO: no s\'han pogut esborrar les files de prova (' +
             (err2 && err2.message ? err2.message : err2) + ').');
    out.push('Busca la data ' + DIA + ' a Registres i esborra-les a ma.');
  }

  out.push('');
  out.push(problemes ? '>>> ' + problemes + ' COSA/ES PER MIRAR' : '>>> TOT BE');
  Logger.log(out.join('\n'));
}

/**
 * Esborra del full TOTES les files de registre d'un dia.
 *
 * Per data i no per id a proposit: quan es corregeix una resposta, la fila
 * es queda amb l'id del nou enviament, no amb el del primer. Netejant per
 * id, les files corregides es quedaven al full per sempre.
 *
 * Nomes es fa servir amb la data de prova de l'any 2000: cap dia de debo
 * pot caure alla.
 */
function netejaRegistresDelDia_(data) {
  var sh = full_('registres');
  var caps = capcalera_(sh);
  var iData = caps.indexOf('data');
  if (iData === -1 || sh.getLastRow() < 2) return 0;
  var dades = sh.getRange(2, iData + 1, sh.getLastRow() - 1, 1).getValues();
  var fora = 0;
  for (var i = dades.length - 1; i >= 0; i--) {
    if (dataISO_(dades[i][0]) === data) { sh.deleteRow(i + 2); fora++; }
  }
  return fora;
}

function provaAlertes() {
  var out = [];
  var problemes = 0;
  function diu(ok, t) { out.push((ok ? 'BE   ' : 'MAL  ') + t); if (!ok) problemes++; }

  var posades = [];
  try {
    var jugs = jugadores_('', true);
    if (!jugs.length) { Logger.log('MAL  No hi ha cap jugadora activa al full.'); return; }
    var j = jugs[0];
    var jo = { nom: 'Prova automatica', rol: 'director', equips: [], prova: true };

    // ---- desar una decisio ----
    var r = JSON.parse(desaAlerta_({
      id_jugadora: j.id, opcio: 'jo', nota: 'Nota de prova, s\'esborra sola.',
      senyals: 'Dolor que limita - prova'
    }, jo).getContent());
    diu(r.ok === true, 'desaAlerta_ ha anat be' + (r.ok ? '' : ': ' + r.error));
    if (!r.ok) { Logger.log(out.join('\n')); return; }
    posades.push(r.data.id);
    diu(r.data.fet === 'Ho gestiona', 'text de l\'estat: ' + r.data.fet);
    diu(r.data.correu === 'no en calia cap', 'correu: ' + r.data.correu);

    /* Els dos camps que fan que el WhatsApp pugui dir el mateix que el
       correu. Si no tornen, el boto del DT envia nomes el nom i la
       decisio, i ell ha d'obrir el correu per saber de que li parlen. */
    diu(r.data.senyals === 'Dolor que limita - prova',
        'els senyals tornen a l\'app: ' + (r.data.senyals || 'NO HI SON'));
    diu(String(r.data.nota).indexOf('Nota de prova') === 0,
        'la nota torna a l\'app: ' + (r.data.nota || 'NO HI ES'));

    // ---- tornar-la a llegir ----
    var g = gestionsDAlertes_(14);
    diu(!!g[j.id], 'la gestio hi es, per a ' + j.nom);
    if (g[j.id]) {
      diu(g[j.id].opcio === 'jo', '  opcio: ' + g[j.id].opcio);
      diu(g[j.id].qui === 'Prova automatica', '  qui: ' + g[j.id].qui);
      diu(g[j.id].dies === 0, '  dies: ' + g[j.id].dies + ' (esperat 0, es d\'avui)');
    }

    // ---- canviar de parer: mana la mes recent ----
    var r2 = JSON.parse(desaAlerta_({
      id_jugadora: j.id, opcio: 'fisio', nota: '', senyals: 'prova 2'
    }, jo).getContent());
    diu(r2.ok === true, 'segona decisio desada');
    if (r2.ok) {
      posades.push(r2.data.id);
      var g2 = gestionsDAlertes_(14);
      diu(g2[j.id] && g2[j.id].opcio === 'fisio',
          'mana la mes recent: ' + (g2[j.id] ? g2[j.id].opcio : '?'));
      diu(String(r2.data.correu).indexOf('enviat') === 0 ||
          String(r2.data.correu).indexOf('no hi ha cap adreca') === 0,
          'intent de correu: ' + r2.data.correu);
    }

    /* El telefon del DT. Sense aixo el boto de WhatsApp no surt, i
       l'avis nomes arriba al correu -- que un dissabte al vespre no mira
       ningu, que es justament el motiu del boto. */
    diu(!!(r2.data && r2.data.tel_dt),
        'telefon del DT per al WhatsApp: ' +
        ((r2.data && r2.data.tel_dt) || 'BUIT al Config (tel_dt) -> el boto no surt'));

    /* On va a parar l'avis de debo. No es un encert ni un error: es el
       que cal mirar abans de donar-ho als entrenadors, perque ells
       llegeixen "enviat al director esportiu" i es queden tranquils. */
    var c = configuracio_();
    out.push('');
    out.push('Qui rep l\'avis ara mateix:');
    out.push('  mail_dt          = ' + (text_(c.mail_dt) || '(buit)'));
    out.push('  mail_coordinador = ' + (text_(c.mail_coordinador) || '(buit)'));
    out.push('  tel_dt           = ' + (text_(c.tel_dt) || '(buit)'));
    out.push('');

    // ---- la finestra de dies ----
    var g0 = gestionsDAlertes_(0);
    diu(!!g0[j.id], 'amb finestra 0 encara compta (es d\'avui)');

    // ---- el que ha de rebutjar ----
    var mal1 = JSON.parse(desaAlerta_({ id_jugadora: j.id, opcio: 'inventada' }, jo).getContent());
    diu(mal1.ok === false, 'rebutja una opcio que no existeix');
    var mal2 = JSON.parse(desaAlerta_({ id_jugadora: 'no-existeix', opcio: 'jo' }, jo).getContent());
    diu(mal2.ok === false, 'rebutja una jugadora que no hi es');
    var mal3 = JSON.parse(desaAlerta_({ id_jugadora: j.id, opcio: 'jo' },
      { nom: 'D\'un altre equip', rol: 'entrenador', equips: ['~cap~'], prova: true }).getContent());
    diu(mal3.ok === false, 'rebutja una jugadora que no es del seu equip');

  } catch (err) {
    diu(false, 'ha petat: ' + (err && err.message ? err.message : err));
  }

  // ---- netejar ----
  try {
    var fora = esborraAlertesDeProva_(posades);
    out.push('');
    out.push('Netejat: ' + fora + ' fila/es de prova de la pestanya Alertes.');
  } catch (err2) {
    out.push('');
    out.push('ATENCIO: no he pogut esborrar les files de prova (' + err2 + ').');
    problemes++;
  }

  out.push(problemes ? '>>> ' + problemes + ' cosa/es per mirar' : '>>> TOT BE');
  Logger.log(out.join('\n'));
}


/** Treu de la pestanya Alertes les files que ha escrit la prova. */
function esborraAlertesDeProva_(ids) {
  if (!ids || !ids.length) return 0;
  var sh = full_('alertes');
  var caps = capcalera_(sh);
  var iId = caps.indexOf('id');
  if (iId === -1 || sh.getLastRow() < 2) return 0;
  var dades = sh.getRange(2, iId + 1, sh.getLastRow() - 1, 1).getValues();
  var fora = 0;
  for (var i = dades.length - 1; i >= 0; i--) {
    if (ids.indexOf(text_(dades[i][0])) !== -1) { sh.deleteRow(i + 2); fora++; }
  }
  return fora;
}

/* ------------------------------------------------------------------ *
 *  Panell del cos tecnic                                              *
 * ------------------------------------------------------------------ */

function getPanell_(equip, dilluns, usuari) {
  var conf = configuracio_();
  var llindar = num_(conf.llindar_carrega) || 1.3;
  var diesEntreno = llista_(conf.dies_recordatori);
  // La setmana que es mira i les 3 anteriors (pel ratio), amb un marge.
  var regs = registres_(sumaDies_(dilluns, -28));
  var indexCarregues = carreguesPerSetmana_(regs);
  // Nomes les jugadores que aquest usuari pot veure. Un entrenador sense
  // equips a la seva fila no en veu cap.
  var permesos = equipsPermesos_(usuari);
  var jugs = jugadores_(text_(equip), true).filter(function (j) {
    return !permesos || teAlgunEquip_(j.equips, permesos);
  });
  var avui = avuiISO_();

  var dies = [];
  for (var i = 0; i < 7; i++) dies.push(sumaDies_(dilluns, i));

  // Dies en que s'esperen respostes: els d'entrenament que ja han passat.
  var diesEsperats = dies.filter(function (d) {
    return (!diesEntreno.length || diesEntreno.indexOf(codiDia_(d)) !== -1) && d <= avui;
  });

  var alertes = [];
  var sensResposta = [];
  var baixes = [];
  var rebuts = 0;
  var esperats = 0;

  var filesJug = jugs.map(function (j) {
    var meus = regs.filter(function (r) { return r.id_jugadora === j.id; });
    var perDia = {};
    dies.forEach(function (d) {
      perDia[d] = { abans: null, despres: null, partit: null, sessions: [] };
    });

    // Cada moment al seu lloc: abans, despres i partit. Barrejar-los feia que
    // el registre del partit trepitges el d'abans d'aquell mateix dia.
    meus.forEach(function (r) {
      if (!perDia[r.data]) return;
      /* Una jugadora que dobla pot haver entrenat dos cops el mateix dia, un
         amb cada equip, i cada resposta es una fila. Es guarden totes i
         despres s'ajunten: si nomes es guardes l'ultima, la carrega d'una de
         les dues sessions desapareixeria del panell. */
      if (r.moment === 'despres') perDia[r.data].sessions.push(r);
      else if (r.moment === 'partit') perDia[r.data].partit = r;
      // Nomes 'abans' va a abans. Abans aqui hi queia tot el que no fos
      // despres ni partit, i amb les baixes aixo faria que un dia que no
      // ha entrenat comptes com si hagues omplert el formulari.
      else if (r.moment === 'abans') perDia[r.data].abans = r;
    });

    dies.forEach(function (d) { perDia[d].despres = ajuntaSessions_(perDia[d].sessions); });

    /* Les baixes es miren des de forca abans de la setmana que es veu (una
       baixa oberta fa tres setmanes segueix valent) i fins avui encara que
       s'estigui mirant una setmana passada, perque la llista de qui es de
       baixa ha de dir com estan ARA. */
    var fiBaixes = dies[6] > avui ? dies[6] : avui;
    var b = baixesDe_(meus, sumaDies_(dilluns, -28), fiBaixes);
    if (b.oberta && b.dies[avui]) {
      baixes.push({
        id_jugadora: j.id, jugadora: j.nom, equip: j.equip,
        motiu: b.oberta.motiu, zona: b.oberta.zona,
        dolor: b.oberta.dolor === '' ? null : b.oberta.dolor,
        des: b.oberta.des, dies: diesEntre_(b.oberta.des, avui) + 1
      });
    }

    /* Compliment. Els dies de baixa no es compten: una lesionada no ha
       fallat, i fins ara sortia igual que qui passa de l'app. */
    var meusDies = diesEsperats.filter(function (d) { return !b.dies[d]; });
    var teuRebuts = 0;
    meusDies.forEach(function (d) {
      if (perDia[d].abans) teuRebuts++;
      if (perDia[d].despres) teuRebuts++;
    });
    rebuts += teuRebuts;
    esperats += meusDies.length * 2;
    if (teuRebuts === 0 && meusDies.length) sensResposta.push(j.nom);

    /* Alerta vermella: dolor que limita. Tambe al formulari del dia de
       partit: si ho declara alla, abans no es mirava i no sortia res. */
    dies.forEach(function (d) {
      var a = (perDia[d].abans && perDia[d].abans.limita) ? perDia[d].abans
            : ((perDia[d].partit && perDia[d].partit.limita) ? perDia[d].partit : null);
      if (a && a.limita) {
        alertes.push({
          nivell: 'vermella',
          jugadora: j.nom,
          id_jugadora: j.id,
          titol: 'Dolor que limita',
          detall: (a.zona_molestia || 'zona sense indicar') +
                  (a.dolor !== '' ? ' · dolor ' + a.dolor + '/10' : '') + ' · ' + d
        });
      }
    });

    // Alerta taronja: fatiga alta dos cops seguits.
    // Compara respostes consecutives, NO dies consecutius del calendari:
    // entrenant dilluns, dimecres i divendres no hi ha mai dos dies seguits
    // amb resposta, i l'alerta no podria saltar mai.
    var ambResposta = dies.filter(function (d) { return perDia[d].abans; });
    for (var k = 1; k < ambResposta.length; k++) {
      var ah = perDia[ambResposta[k - 1]].abans, av = perDia[ambResposta[k]].abans;
      if (Number(ah.fatiga) >= 4 && Number(av.fatiga) >= 4) {
        alertes.push({
          nivell: 'taronja',
          jugadora: j.nom,
          id_jugadora: j.id,
          titol: 'Fatiga sostinguda',
          detall: 'cansament ' + ah.fatiga + ' i ' + av.fatiga + ' (' + ambResposta[k - 1] + ' i ' + ambResposta[k] + ')'
        });
        break;
      }
    }

    var c = ratioAmbIndex_(indexCarregues, j.id, dilluns);
    if (c.ratio !== null && c.ratio > llindar) {
      alertes.push({
        nivell: 'taronja',
        jugadora: j.nom,
        id_jugadora: j.id,
        titol: 'Salt de càrrega',
        detall: 'ratio ' + c.ratio + ' (llindar ' + llindar + ')'
      });
    }

    var cel = dies.map(function (d) {
      var a = perDia[d].abans, p = perDia[d].despres, pt = perDia[d].partit;

      // La carrega del dia es tot el que ha fet: entrenament i partit.
      var carrega = null;
      if (p || pt) carrega = (p ? (Number(p.carrega) || 0) : 0) + (pt ? (Number(pt.carrega) || 0) : 0);

      // La molestia pot venir del formulari d'abans o del de partit.
      var mol = (a && a.te_molestia) ? a : ((pt && pt.te_molestia) ? pt : null);

      /* El que ha escrit ella. Fins ara nomes es veia si aquell dia havia
         declarat una molestia; la resta es quedava al full sense llegir. */
      var comentaris = [];
      [['abans', a], ['despres', p], ['partit', pt]].forEach(function (parell) {
        var r = parell[1];
        if (r && text_(r.comentari)) {
          comentaris.push({ moment: parell[0], text: text_(r.comentari) });
        }
      });

      return {
        data: d,
        carrega: carrega,
        duresa: p ? p.duresa : (pt ? pt.duresa : null),
        minuts: p ? p.minuts : (pt ? pt.minuts : null),
        tipus_sessio: p ? p.tipus_sessio : '',
        /* El detall sessio per sessio, amb l'equip de cadascuna. Per a la
           majoria es una sola i l'equip hi sobra; per a qui dobla es l'unica
           manera que l'entrenador del U16 sapiga que aquella duresa de 8 era
           de l'entrenament del U18. */
        sessions: perDia[d].sessions.map(function (r) {
          return { equip: text_(r.equip), duresa: r.duresa, minuts: r.minuts,
                   carrega: Number(r.carrega) || 0, tipus_sessio: text_(r.tipus_sessio) };
        }),
        fatiga: a ? a.fatiga : null,
        son: a ? a.son : null,
        molestia: !!mol,
        // La zona i el dolor viatgen amb la cel·la perque el panell pugui
        // dir on fa mal sense haver d'obrir la fitxa de cada jugadora.
        zona: mol ? mol.zona_molestia : '',
        dolor: mol ? mol.dolor : null,
        limita: !!((a && a.limita) || (pt && pt.limita)),
        te_abans: !!a,
        te_despres: !!p,
        te_partit: !!pt,
        /* El dia que era de baixa deixa de ser una casella buida. Buida vol
           dir "no ha contestat", i no es el mateix que "no podia entrenar". */
        baixa: b.dies[d] || '',
        carrega_partit: pt ? (Number(pt.carrega) || 0) : null,
        comentaris: comentaris
      };
    });

    return {
      id: j.id, nom: j.nom, dorsal: j.dorsal, equip: j.equip, equips: j.equips,
      dies: cel,
      carrega_setmana: c.carrega_setmana,
      mitjana_previa: c.mitjana_previa,
      ratio: c.ratio,
      motiu_ratio: c.motiu
    };
  });

  return json_({
    ok: true,
    data: {
      setmana: dilluns,
      usuari: usuari,
      dies: dies,
      dies_esperats: diesEsperats,
      llindar: llindar,
      equips: llista_(conf.equips),
      jugadores: filesJug,
      /* Qui es de baixa ara mateix, de la mes recent a la mes antiga. Les
         que fa massa dies que duren van marcades: o encara hi son, o s'han
         quedat obertes perque la jugadora no ha tornat a entrar. */
      baixes: baixes.map(function (x) {
        x.llarga = x.dies > BAIXA_LLARGA;
        return x;
      }).sort(function (x, y) { return x.des < y.des ? 1 : (x.des > y.des ? -1 : 0); }),
      // Primer les vermelles: son les que demanen una decisio avui mateix.
      alertes: alertes.sort(function (a, b) { return a.nivell === b.nivell ? 0 : (a.nivell === 'vermella' ? -1 : 1); }),
      compliment: {
        esperats: esperats,
        rebuts: rebuts,
        percentatge: esperats ? Math.round((rebuts / esperats) * 100) : null,
        sense_resposta: sensResposta
      },
      /* Els entrenaments muntats d'aquesta setmana, nomes per a qui esta
         provant les novetats. Van DINS d'aquesta resposta i no en una
         crida a part: la del panell ja triga entre 10 i 17 segons, i
         demanar-ho per separat es notaria. Son un parell de KB.
         Aqui no hi van els exercicis de cada sessio: aixo nomes cal quan
         s'obre el planificador, i aleshores ja es demana alla. */
      entrenaments: (usuari && usuari.prova)
        ? entrenamentsDeLaSetmana_(permesos, dies[0], dies[6])
        : null,
      /* Que s'ha decidit fer amb cada jugadora, perque la targeta pugui
         dir "ja se n'ocupa algu" en comptes de tornar a cridar cada dia. */
      gestions: (usuari && usuari.prova)
        ? gestionsDAlertes_(num_(conf.dies_alerta_oberta) || 14)
        : null
    }
  });
}


/** Les sessions muntades entre dues dates, per dia. Nomes les que tenen
 *  estat: les files velles de la pantalla de sempre no son sessions amb
 *  exercicis i no han de sortir com a dies "amb pla" buits.
 *  equips null vol dir "tots" (el director). */
function entrenamentsDeLaSetmana_(equips, desDe, finsA) {
  var out = {};
  try {
    files_('sessions').forEach(function (f) {
      if (text_(f.tipus) !== 'entrenament') return;
      var estat = text_(f.estat).toLowerCase();
      if (estat !== 'previst' && estat !== 'fet') return;
      var equip = text_(f.equip);
      if (equips && equips.indexOf(equip) === -1) return;
      var d = dataISO_(f.data);
      if (d < desDe || d > finsA) return;
      out[d] = {
        id: text_(f.id), equip: equip, estat: estat,
        minuts: num_(f.minuts_total) || 0,
        carrega: num_(f.carrega) || 0
      };
    });
  } catch (err) { /* encara sense pestanya */ }
  return out;
}

/** Serie historica d'una jugadora. Nomes amb pin_staff. */
function getJugadoraStaff_(id, nSetmanes, usuari) {
  id = text_(id);
  var n = Math.min(Math.max(Number(nSetmanes) || 8, 1), 20);
  var j = jugadores_('', false).filter(function (x) { return x.id === id; })[0];
  if (!j) return json_({ ok: false, error: 'No hi ha cap jugadora amb aquest id.' });

  // Sense aquesta comprovacio, un entrenador podria demanar la fitxa de
  // qualsevol jugadora del club posant-hi l'id a ma.
  var permesos = equipsPermesos_(usuari);
  if (permesos && !teAlgunEquip_(j.equips, permesos)) {
    return json_({ ok: false, error: "Aquesta jugadora no es d'un equip teu." });
  }

  var avui = avuiISO_();
  var p = avui.split('-');
  var d = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])));
  var dilluns = sumaDies_(avui, -((d.getUTCDay() + 6) % 7));

  // Les setmanes que es demanen i 3 mes, que son les que necessita el ratio.
  // L'historial de molesties queda acotat a aquesta mateixa finestra.
  var regs = registres_(sumaDies_(dilluns, -7 * (n + 3)))
    .filter(function (r) { return r.id_jugadora === id; });

  var setmanes = [];
  for (var k = n - 1; k >= 0; k--) {
    var ini = sumaDies_(dilluns, -7 * k);
    var fi = sumaDies_(ini, 6);
    var dins = regs.filter(function (r) { return r.data >= ini && r.data <= fi; });
    var fat = dins.filter(function (r) { return r.moment === 'abans' && r.fatiga !== ''; });
    var son = dins.filter(function (r) { return r.moment === 'abans' && r.son !== ''; });
    var mitjana = function (arr, camp) {
      if (!arr.length) return null;
      var t = 0;
      arr.forEach(function (r) { t += Number(r[camp]); });
      return Math.round((t / arr.length) * 10) / 10;
    };
    var c = ratioDe_(regs, id, ini);
    setmanes.push({
      setmana: ini,
      carrega: c.carrega_setmana,
      ratio: c.ratio,
      fatiga: mitjana(fat, 'fatiga'),
      son: mitjana(son, 'son'),
      sessions: dins.filter(function (r) { return r.moment === 'despres'; }).length
    });
  }

  var molesties = regs
    .filter(function (r) { return r.te_molestia; })
    .sort(function (a, b) { return b.data.localeCompare(a.data); })
    .slice(0, 30)
    .map(function (r) {
      return { data: r.data, zona: r.zona_molestia, dolor: r.dolor, limita: r.limita, comentari: r.comentari };
    });

  /* Tot el que ha escrit, amb molestia o sense. Es el lloc on una jugadora
     pot dir una cosa important que no cap a cap casella. */
  var comentaris = regs
    .filter(function (r) { return text_(r.comentari); })
    .sort(function (a, b) { return b.data.localeCompare(a.data); })
    .slice(0, 30)
    .map(function (r) {
      return { data: r.data, moment: r.moment, text: text_(r.comentari),
               te_molestia: !!r.te_molestia };
    });

  // Sense el codi: es el que fa servir per entrar i no ha de viatjar mai.
  var fitxa = { id: j.id, nom: j.nom, dorsal: j.dorsal, equip: j.equip,
                equips: j.equips, activa: j.activa };
  return json_({ ok: true, data: { jugadora: fitxa, setmanes: setmanes,
                                   molesties: molesties, comentaris: comentaris } });
}

/* ------------------------------------------------------------------ *
 *  Entrada HTTP                                                       *
 * ------------------------------------------------------------------ */

function doGet() {
  return ContentService
    .createTextOutput('Càrregues MCBF — servei intern. Cal fer servir l\'app.')
    .setMimeType(ContentService.MimeType.TEXT);
}

/**
 * Una sola porta d'entrada.
 *
 * El pany (LockService) NOMES envolta les escriptures. Abans l'agafava tot,
 * i obrir el panell —que son uns 7 segons— deixava clavades totes les
 * jugadores que en aquell moment enviaven el seu registre. Amb 12 enviaments
 * alhora, l'ultim trigava 28 segons i un es perdia per temps d'espera.
 *
 * Quan el pany no s'allibera a temps es retorna 'ocupat', que el mobil
 * distingeix d'un error de debo: manté el registre a la cua i ho torna a
 * provar sol una estona despres, sense dir res a la jugadora.
 */
/**
 * Una sola porta d'entrada.
 *
 * El pany (LockService) NOMES envolta les escriptures. Abans l'agafava tot,
 * i obrir el panell —que son uns 7 segons— deixava clavades totes les
 * jugadores que en aquell moment enviaven el seu registre.
 *
 * Quan el pany no s'allibera a temps es retorna 'ocupat', que el mobil
 * distingeix d'un error de debo: manté el registre a la cua i ho torna a
 * provar sol una estona despres, sense dir res a la jugadora.
 */
function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents);
    var action = text_(body.action);
    var codi = text_(body.codi || body.pin_staff);

    /* ---- Entrar: l'unica accio que no demana res previ ---- */
    if (action === 'entrar') return entrar_(codi);

    /* ---- El que escriu la jugadora ---- */
    if (action === 'saveRegistre' || action === 'sync') {
      var lock = LockService.getScriptLock();
      try {
        lock.waitLock(25000);
      } catch (err) {
        return json_({ ok: false, ocupat: true,
                       error: 'El full esta ocupat. Es tornara a provar tot sol.' });
      }
      try {
        if (action === 'saveRegistre') return desaRegistre_(body.payload || {}, codi);
        return sync_(body.operacions, codi);
      } finally {
        lock.releaseLock();
      }
    }

    /* ---- La resta demana ser del cos tecnic ---- */
    var usuari = usuariPerCodi_(codi);
    if (!usuari) return json_({ ok: false, error: 'CODI' });

    if (action === 'saveSessio' || action === 'saveMinuts' ||
        action === 'saveEntrenament' || action === 'saveAlerta') {
      var pany = LockService.getScriptLock();
      try {
        pany.waitLock(25000);
      } catch (err) {
        return json_({ ok: false, ocupat: true,
                       error: 'El full esta ocupat. Torna-ho a provar.' });
      }
      try {
        if (action === 'saveSessio') return desaSessio_(body.payload || {}, usuari);
        if (action === 'saveEntrenament') return desaEntrenament_(body.payload || {}, usuari);
        if (action === 'saveAlerta') return desaAlerta_(body.payload || {}, usuari);
        return desaMinuts_(body.payload || {}, usuari);
      } finally {
        pany.releaseLock();
      }
    }

    switch (action) {
      case 'getPanell':   return getPanell_(body.equip, dataISO_(body.setmana), usuari);
      case 'getJugadora': return getJugadoraStaff_(body.id, body.n_setmanes, usuari);
      case 'getPartit':   return getPartit_(dataISO_(body.data), text_(body.equip), usuari);
      case 'getSessio':
        return getSessio_(dataISO_(body.data), text_(body.equip), text_(body.tipus), usuari);
      case 'getEntrenaments':
        return getEntrenaments_(text_(body.equip), dataISO_(body.setmana), usuari);
      case 'getCataleg':  return getCataleg_(usuari);
      case 'getResumSessions':
      case 'getResumPartits':
        return getResumPartits_(text_(body.equip), body.n, usuari);
      default:            return json_({ ok: false, error: 'Accio desconeguda: ' + action });
    }
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

/** Buida la cua d'un mobil: una sola espera de pany per a tots els registres. */
function sync_(operacions, codi) {
  var resultats = (operacions || []).map(function (op) {
    var r;
    try {
      r = JSON.parse(desaRegistre_(op.payload || {}, codi).getContent());
    } catch (err) {
      r = { ok: false, error: String(err && err.message ? err.message : err) };
    }
    return { opId: text_(op.opId), ok: !!r.ok, error: r.ok ? '' : (r.error || 'Error') };
  });
  return json_({ ok: true, data: { resultats: resultats } });
}

/**
 * El resum de partits: qui juga i quants minuts, partit a partit.
 *
 * No hi ha ni rival ni resultat a posta. Aixo va de repartiment de minuts i
 * de com ha anat el partit per dins, no de classificacio.
 *
 * Llegeix nomes 'Sessions' i 'Minuts'. Son pestanyes petites (una fila per
 * partit, una per jugadora i partit) comparades amb 'Registres', i per aixo
 * aquesta pantalla pot abastar tot el club sense la lentitud del panell.
 */
function getResumPartits_(equip, n, usuari) {
  /* Nomes la direccio tecnica. Amagar el boto al mobil no serveix de res:
     qualsevol amb un codi d'staff podria demanar-ho igualment. */
  if (!usuari || usuari.rol !== 'director') {
    return json_({ ok: false, error: "Aquest resum es nomes per a la direccio tecnica." });
  }
  var quants = Math.min(Math.max(num_(n) || 8, 1), 20);
  var permesos = equipsPermesos_(usuari);
  if (equip && permesos && permesos.indexOf(equip) === -1) {
    return json_({ ok: false, error: "Aquest equip no es teu." });
  }
  var potVeure = function (e) {
    if (!e) return false;
    if (equip) return e === equip;
    return !permesos || permesos.indexOf(e) !== -1;
  };

  /* Un partit es una data i un equip. Pot venir de 'Sessions' (l'entrenador
     ha dit com ha anat) o nomes de 'Minuts' (nomes n'ha posat els minuts). */
  var perEquip = {};
  var entrenaments = {};   // equip -> { data -> sessio }

  var apuntaEntreno = function (e, data, s) {
    if (!potVeure(e) || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return;
    if (!entrenaments[e]) entrenaments[e] = {};
    entrenaments[e][data] = { data: data, valoracio: num_(s.valoracio),
                              objectiu: text_(s.objectiu), comentari: text_(s.comentari),
                              responsable: text_(s.responsable) };
  };

  var apunta = function (e, data) {
    if (!potVeure(e) || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return null;
    if (!perEquip[e]) perEquip[e] = { partits: {}, minuts: {}, noms: {} };
    if (!perEquip[e].partits[data]) {
      perEquip[e].partits[data] = { data: data, valoracio: null, comentari: '' };
    }
    return perEquip[e].partits[data];
  };

  try {
    files_('sessions').forEach(function (s) {
      var tipus = text_(s.tipus);
      if (tipus === 'entrenament') {
        apuntaEntreno(text_(s.equip), dataISO_(s.data), s);
        return;
      }
      if (tipus !== 'partit') return;
      var p = apunta(text_(s.equip), dataISO_(s.data));
      if (!p) return;
      p.valoracio = num_(s.valoracio);
      p.comentari = text_(s.comentari);
    });
  } catch (err) { /* encara sense pestanya */ }

  var filesMinuts = [];
  try { filesMinuts = files_('minuts'); } catch (err) { filesMinuts = []; }
  filesMinuts.forEach(function (m) {
    var e = text_(m.equip), data = dataISO_(m.data), idJ = text_(m.id_jugadora);
    if (!apunta(e, data) || !idJ) return;
    perEquip[e].minuts[data + '|' + idJ] = {
      tram: text_(m.tram),
      minuts: num_(m.minuts) || (text_(m.tram) ? minutsDelTram_(text_(m.tram)) : 0)
    };
    if (text_(m.nom_jugadora)) perEquip[e].noms[idJ] = text_(m.nom_jugadora);
  });

  Object.keys(entrenaments).forEach(function (e) {
    if (!perEquip[e]) perEquip[e] = { partits: {}, minuts: {}, noms: {} };
  });
  var equips = Object.keys(perEquip).sort();
  var resultat = equips.map(function (e) {
    var dades = perEquip[e];

    /* Els ultims N, i despres en ordre cronologic: la graella es llegeix
       d'esquerra a dreta com el calendari. */
    var partits = Object.keys(dades.partits).sort().slice(-quants)
      .map(function (d) { return dades.partits[d]; });

    /* Les actives de la plantilla, mes qualsevol que hagi jugat i ja no hi
       sigui: si ha jugat minuts, ha de sortir al resum d'aquells partits. */
    var jugs = jugadores_(e, true).map(function (j) {
      return { id: j.id, nom: j.nom, dorsal: j.dorsal };
    });
    var teJa = {};
    jugs.forEach(function (j) { teJa[j.id] = true; });
    partits.forEach(function (p) {
      Object.keys(dades.noms).forEach(function (idJ) {
        if (teJa[idJ] || !dades.minuts[p.data + '|' + idJ]) return;
        teJa[idJ] = true;
        jugs.push({ id: idJ, nom: dades.noms[idJ], dorsal: '' });
      });
    });

    var maxim = 0;
    var files = jugs.map(function (j) {
      var total = 0, jugats = 0;
      var cel = partits.map(function (p) {
        var m = dades.minuts[p.data + '|' + j.id];
        if (!m || !m.minuts) return null;
        total += m.minuts;
        jugats++;
        if (m.minuts > maxim) maxim = m.minuts;
        return { tram: m.tram, minuts: m.minuts };
      });
      return { id: j.id, nom: j.nom, dorsal: j.dorsal, minuts: cel,
               total: total, jugats: jugats };
    });

    /* De mes a menys minuts: el que es vol veure d'un cop d'ull es qui es
       queda a baix de tot, no l'ordre dels dorsals. */
    files.sort(function (a, b) { return b.total - a.total || a.nom.localeCompare(b.nom); });

    /* Els ultims entrenaments, en ordre cronologic com els partits. */
    var seus = entrenaments[e] || {};
    var entrenos = Object.keys(seus).sort().slice(-quants).map(function (d) { return seus[d]; });

    return { equip: e, partits: partits, jugadores: files, maxim: maxim,
             entrenaments: entrenos };
  });

  return json_({ ok: true, data: { equips: resultat, n: quants } });
}

/**
 * El que l'entrenador ja va desar d'aquell dia, per poder-ho corregir en
 * comptes de tornar a comencar. La pantalla de partit ja ho feia; la
 * d'entrenament es quedava en blanc i no es podia ni repassar.
 */
function getSessio_(data, equip, tipus, usuari) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return json_({ ok: false, error: 'Data no valida.' });
  if (tipus !== 'partit' && tipus !== 'entrenament') {
    return json_({ ok: false, error: 'Tipus no valid.' });
  }
  var permesos = equipsPermesos_(usuari);
  if (permesos && permesos.indexOf(equip) === -1) {
    return json_({ ok: false, error: "Aquest equip no es teu." });
  }

  var sessio = null;
  try {
    files_('sessions').forEach(function (f) {
      if (dataISO_(f.data) === data && text_(f.equip) === equip && text_(f.tipus) === tipus) {
        sessio = { valoracio: num_(f.valoracio), objectiu: esSi_(f.objectiu),
                   te_objectiu: text_(f.objectiu) !== '', comentari: text_(f.comentari),
                   responsable: text_(f.responsable) };
      }
    });
  } catch (err) { /* encara sense pestanya */ }

  return json_({ ok: true, data: { data: data, equip: equip, tipus: tipus, sessio: sessio } });
}

/**
 * El que l'entrenador necessita per a la pantalla de partit d'un dia: les
 * seves jugadores i els minuts que ja hi hagi posats, per poder corregir-los
 * en comptes de tornar a començar.
 */
function getPartit_(data, equip, usuari) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return json_({ ok: false, error: 'Data no valida.' });
  var permesos = equipsPermesos_(usuari);
  if (permesos && permesos.indexOf(equip) === -1) {
    return json_({ ok: false, error: "Aquest equip no es teu." });
  }

  var jugs = jugadores_(equip, true).map(function (j) {
    return { id: j.id, nom: j.nom, dorsal: j.dorsal, equip: j.equip };
  });

  // Nomes els d'aquest equip: si no, a l'entrenador del U16 li sortirien ja
  // posats els minuts que hagues desat el del U17.
  var trams = {};
  try {
    files_('minuts').forEach(function (m) {
      if (dataISO_(m.data) === data && text_(m.equip) === equip) {
        trams[text_(m.id_jugadora)] = text_(m.tram);
      }
    });
  } catch (err) { /* encara sense pestanya */ }

  var sessio = null;
  try {
    files_('sessions').forEach(function (s) {
      if (dataISO_(s.data) === data && text_(s.equip) === equip && text_(s.tipus) === 'partit') {
        sessio = { valoracio: num_(s.valoracio), comentari: text_(s.comentari) };
      }
    });
  } catch (err) { /* encara sense pestanya */ }

  return json_({ ok: true, data: { data: data, equip: equip, jugadores: jugs,
                                   trams: trams, sessio: sessio, llista_trams: TRAMS_MINUTS } });
}
