// Guarda todos os arquivos no aparelho. Ao mudar qualquer arquivo, mude VERSAO para o celular baixar de novo.
const VERSAO = 'contas-b53ad472b9';
const ARQUIVOS = ["./", "app.js", "calculo.js", "estilo.css", "icones/icone-180.png", "icones/icone-192.png", "icones/icone-512.png", "icones/icone-mascara-512.png", "index.html", "manifest.webmanifest", "offline.js"];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS.map(a => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('contas-') && k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSAO).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
