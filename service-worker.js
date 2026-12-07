/* Puja el número de VERSIO cada cop que publiquis canvis: això fa que els
   mòbils esborrin la còpia antiga i es quedin només amb la nova. */
const VERSIO = 'v55';
/* Les caches son de tot el domini (manresacbf.github.io), i l'app de
   promocio hi te les seves. Nomes s'esborren les d'aquesta app. */
const PREFIX = 'rendiment-mcbf-';
const CACHE = PREFIX + VERSIO;

// L'app sencera es precarrega: al vestidor sovint no hi ha cobertura i el
// formulari s'ha de poder omplir igualment.
const APP = [
  './', './index.html', './app.js', './manifest.json',
  './icon-192.png', './icon-512.png', './icon-512-maskable.png',
  /* La demo tambe s'ha de poder ensenyar sense cobertura: es justament
     per a una sala amb mala wifi que existeix. */
  './dades-demo.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(APP)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // L'Apps Script va sempre a la xarxa: cap dada de salut es guarda a la
  // cache del navegador. El que cal conservar ja és al magatzem de l'app.
  if (url.origin !== self.location.origin) return;
  if (req.method !== 'GET') return;

  const esCodi = req.mode === 'navigate' || req.destination === 'document' ||
                 url.pathname.endsWith('.html') || url.pathname.endsWith('.js') ||
                 url.pathname.endsWith('/');

  if (esCodi) {
    /* Xarxa primer, amb la còpia local com a xarxa de seguretat, PERÒ amb
       un límit de temps.

       Sense el límit, una wifi connectada però morta — la d'un pavelló, la
       d'una sala de reunions — deixa l'app sense arrencar: la petició no
       falla mai, es queda penjada, i el .catch() no arriba a passar. El cas
       dolent no és quedar-se sense cobertura; és tenir-ne de mala.

       Si la xarxa arriba tard, la resposta igualment es desa: la pròxima
       vegada ja s'obrirà amb la versió nova. */
    const ESPERA = 1500;
    event.respondWith(
      caches.match(req).then((copia) => {
        const xarxa = fetch(req.url, { cache: 'no-store', credentials: 'same-origin' })
          .then((res) => {
            const guardar = res.clone();
            caches.open(CACHE).then((c) => c.put(req, guardar));
            return res;
          });

        // Sense còpia no hi ha alternativa: toca esperar la xarxa.
        if (!copia) return xarxa.catch(() => caches.match('./index.html'));

        return Promise.race([
          xarxa.catch(() => copia),
          new Promise((resol) => setTimeout(() => resol(copia), ESPERA))
        ]);
      })
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => cached || fetch(req).then((res) => {
      if (res.ok) {
        const copia = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copia));
      }
      return res;
    }))
  );
});
