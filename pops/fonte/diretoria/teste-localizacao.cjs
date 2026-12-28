// Teste do pedido de localização (localizacao.js), com o GPS e a permissão do celular simulados.
// Uso: node teste-localizacao.cjs
const { chromium } = require('./destravado.cjs'); const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.resolve(__dirname, '../../..'), OUT = '/tmp/ghtest'; fs.mkdirSync(OUT, { recursive: true });
const srv = http.createServer((q, s) => { let f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'Content-Type': /\.m?js$/.test(f) ? 'text/javascript' : f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); fs.createReadStream(f).pipe(s); }).listen(8769);
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-A155M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
let ok = 0, falhas = 0; const chk = (n, c) => { console.log((c ? '✅ ' : '❌ ') + n); c ? ok++ : falhas++; };
// Celular simulado: permissao (prompt, granted, denied), ligada (GPS do aparelho) e o que a pessoa responde quando ele pergunta.
const celular = (c) => {
  window.cel = Object.assign({ pedidos: 0 }, c); const ouvir = [];
  window.mudar = (p) => { cel.permissao = p; ouvir.forEach((f) => f()); };
  navigator.permissions.query = async () => ({ get state() { return cel.permissao; }, addEventListener: (_, f) => ouvir.push(f) });
  const ler = (bom, ruim) => setTimeout(() => {
    if (cel.permissao === 'prompt') { cel.pedidos++; if (cel.responde) mudar(cel.responde); }
    if (cel.permissao !== 'granted') return ruim({ code: 1 });
    if (!cel.ligada) return ruim({ code: cel.erro || 2 });
    bom({ timestamp: Date.now(), coords: { latitude: -7.11961, longitude: -34.845123, accuracy: 15, altitude: null } });
  }, 50);
  Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition: ler, watchPosition: (a, b) => { ler(a, b); return 1; }, clearWatch() {} } });
};
(async () => {
  const b = await chromium.launch(), erros = [];
  const abrir = async (c, userAgent = ANDROID) => {
    const ctx = await b.newContext({ viewport: { width: 393, height: 800 }, userAgent, isMobile: true, hasTouch: true }), H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    await ctx.route('**/*.supabase.co/**', (r) => { const fn = r.request().url().split('/rpc/')[1];
      r.fulfill({ headers: H, json: fn === 'ponto_situacao' ? { ok: true, nome: 'Lia Teste', numero: 1, agora: new Date().toISOString(), tolerancia: 5, jornada: null, condominio: 'Jardins', posto: { lat: -7.1195, lng: -34.845, raio: 200 }, textos: {}, proximo: 'entrada', registros: [] } : fn === 'ponto_checar' ? { ok: true, condominio: 'Jardins' } : { ok: false } }); });
    await ctx.addInitScript(celular, c); await ctx.addInitScript(() => localStorage.setItem('ara_ponto', 't'));
    const p = await ctx.newPage(); p.on('pageerror', (e) => erros.push(e.message)); await p.goto('http://localhost:8769/pops/#ponto'); await p.waitForSelector('#pSair'); await p.waitForTimeout(400); return p;
  };
  const cartao = (p) => p.locator('#pLocal').textContent(), foto = (p, n) => p.screenshot({ path: `${OUT}/${n}.png` });
  await Promise.all([
    (async () => { const p = await abrir({ permissao: 'granted', ligada: true }); chk('ligada e permitida: não aparece nada', await cartao(p) === ''); })(),
    (async () => { const p = await abrir({ permissao: 'prompt', ligada: true, responde: 'granted' }); chk('nunca permitiu: pede sozinho ao abrir e o cartão some', await p.evaluate(() => cel.pedidos) === 1 && await cartao(p) === ''); })(),
    (async () => { const p = await abrir({ permissao: 'prompt', ligada: true }); chk('fechou o pedido sem responder: o cartão fica', /Permita a localização/.test(await cartao(p))); await foto(p, 'l1-pedir'); await p.evaluate(() => { cel.responde = 'granted'; }); await p.click('#pLocal button'); await p.waitForTimeout(400); chk('botão pede de novo e libera', await cartao(p) === ''); })(),
    (async () => { const p = await abrir({ permissao: 'granted', ligada: false }); chk('aparelho desligado: avisa e mostra o caminho', /parece desligada/.test(await cartao(p)) && /Deslize o dedo/.test(await cartao(p))); await foto(p, 'l2-desligada');
      await p.click('[data-ponto=entrada]'); await p.waitForSelector('#pDeNovo', { timeout: 11000 }); chk('registrar com ela desligada: explica como ligar', /parece desligada/.test(await p.locator('#ponto').textContent()) && await p.locator('.passos li').count() === 3); await foto(p, 'l3-erro');
      await p.evaluate(() => { cel.ligada = true; }); await p.click('#pDeNovo'); await p.waitForSelector('#pOk', { timeout: 6000 }); chk('ligou e tentou de novo: segue para confirmar', true); })(),
    (async () => { const p = await abrir({ permissao: 'granted', ligada: false, erro: 1 }); chk('recusou ligar o aparelho: trata como desligada', /parece desligada/.test(await cartao(p))); await p.evaluate(() => { cel.ligada = true; document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForTimeout(400); chk('ligou nas configurações e voltou: o cartão some sozinho', await cartao(p) === ''); })(),
    (async () => { const p = await abrir({ permissao: 'denied', ligada: true }); chk('bloqueada: mostra o caminho das permissões', /bloqueada/.test(await cartao(p)) && /Permissões/.test(await cartao(p))); await foto(p, 'l4-bloqueada'); await p.evaluate(() => mudar('granted')); await p.waitForTimeout(400); chk('liberou nas permissões: o cartão some sozinho', await cartao(p) === ''); })(),
    (async () => { const p = await abrir({ permissao: 'denied', ligada: true }, IPHONE); chk('iPhone: caminho dos Ajustes', /Serviços de Localização/.test(await cartao(p))); })(),
    (async () => { const p = await abrir({ permissao: 'granted', ligada: false, erro: 3 }); chk('sinal só demorando: não acusa de desligada', await cartao(p) === ''); })(),
  ]);
  chk('sem erros de JavaScript', erros.length === 0); if (erros.length) console.log(erros);
  console.log(`\n${ok} ok, ${falhas} falhas`); await b.close(); srv.close(); process.exitCode = falhas ? 1 : 0;
})().catch((e) => { console.error(e); process.exit(1); });
