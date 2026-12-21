/* Service worker do Gerador de Escalas: funciona offline e busca a versão nova quando há internet */
var CACHE = 'aratan-escala-v4';
var ARQUIVOS = ['./', 'index.html', 'estilo.css', 'app.js', 'regras.js', 'jarvis-escala.js', 'jarvis/jarvis.js', 'manifest.webmanifest',
  'vendor/jspdf.umd.min.js', 'vendor/jspdf.plugin.autotable.min.js',
  'assets/logo-horizontal.png', 'assets/logo-horizontal-branco.png', 'assets/simbolo.png', 'assets/marca-dagua.png',
  'assets/icon-192.png', 'assets/icon-512.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ARQUIVOS); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf('aratan-escala-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// Rede primeiro (sempre a versão mais nova); cache quando estiver sem internet
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(function (r) {
    var copia = r.clone();
    caches.open(CACHE).then(function (c) { c.put(e.request, copia); });
    return r;
  }).catch(function () { return caches.match(e.request); }));
});
