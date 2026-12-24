/* Service worker do assistente de POPs: funciona offline e busca a versão nova quando há internet */
var CACHE = 'aratan-pops-v14';
var ARQUIVOS = ['./', 'index.html', 'manifest.webmanifest', '../assets/icon-192.png', '../assets/icon-512.png', '../assets/logo-horizontal-branco.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ARQUIVOS); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf('aratan-pops-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// Rede primeiro (sempre a versão mais nova); cache quando estiver sem internet
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return; // Supabase e outros sites: sempre direto na rede
  e.respondWith(fetch(e.request).then(function (r) {
    var copia = r.clone();
    caches.open(CACHE).then(function (c) { c.put(e.request, copia); });
    return r;
  }).catch(function () { return caches.match(e.request); }));
});
