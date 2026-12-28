/* Service worker do assistente de POPs: funciona offline e busca a versão nova quando há internet */
importScripts('ponto-fila.js');
var CACHE = 'aratan-pops-v41';
var ARQUIVOS = ['./', 'index.html', 'manifest.webmanifest', 'ponto-fila.js', '../assets/app-aratan-192.png', '../assets/app-aratan-512.png', '../assets/logo-horizontal-branco.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ARQUIVOS); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf('aratan-pops-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// A internet voltou: manda os pontos guardados, mesmo com o app fechado (Android). Se falhar, o navegador tenta de novo.
self.addEventListener('sync', function (e) {
  if (e.tag === FILA_TAG) e.waitUntil(filaEnviar().then(function (r) { if (r.falhou) throw new Error('Tentar de novo'); }));
});
// Aviso de ponto para a diretoria. Todo aviso recebido tem de aparecer, senão o iPhone retira a permissão.
self.addEventListener('push', function (e) {
  var d = {}; try { d = e.data.json(); } catch (x) { /* sem texto: aviso genérico */ }
  e.waitUntil(self.registration.showNotification(d.titulo || 'Novo ponto registrado', { body: d.corpo || 'Abra o app da ARATAN para ver.', tag: d.tag, lang: 'pt-BR', icon: '../assets/app-aratan-192.png', badge: '../assets/aviso-96.png', data: { url: d.abrir === 'comprovantes' ? './#diretoria-contabilidade' : './#diretoria-operacional' + (d.abrir === 'socios' ? '/socios' : '') } }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = new URL((e.notification.data || {}).url || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(function (cs) {
    var c = cs.filter(function (x) { return x.url === url; })[0];
    return c ? c.focus() : self.clients.openWindow(url);
  }));
});
// Rede primeiro (sempre a versão mais nova); cache quando estiver sem internet ou com sinal tão fraco que não responde em 4 segundos
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin || /\/versao\.json$/.test(new URL(e.request.url).pathname)) return; // Supabase e outros sites: sempre direto na rede
  var guardado = function () { return caches.match(e.request); };
  // Página: sempre confere com o servidor, em vez de aceitar a cópia de até 10 minutos do navegador.
  var rede = (e.request.mode === 'navigate' ? fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }) : fetch(e.request)).then(function (r) {
    if (r.ok) { var copia = r.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, copia); }); }
    return r;
  });
  var demorou = new Promise(function (ok) { setTimeout(ok, 4000); }).then(guardado).then(function (r) { return r || rede; });
  // Sem internet logo depois de uma atualização: vale o painel da versão anterior, se o novo ainda não chegou ao aparelho.
  var anterior = function () { return /\/diretoria\.js$/.test(new URL(e.request.url).pathname) ? caches.match(e.request, { ignoreSearch: true }) : undefined; };
  e.respondWith(Promise.race([rede, demorou]).catch(function () { return guardado().then(function (r) { return r || anterior(); }).then(function (r) { return r || Response.error(); }); }));
});
