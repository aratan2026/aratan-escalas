// Teste do convite de instalação (instalar.js) em Android, iPhone e computador simulados.
// Uso: node teste-instalar.cjs
const { chromium } = require('./destravado.cjs'); const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.resolve(__dirname, '../../..');
const srv = http.createServer((q, s) => { let f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'Content-Type': /\.m?js$/.test(f) ? 'text/javascript' : f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); fs.createReadStream(f).pipe(s); }).listen(8767);
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-A155M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const URL_APP = 'http://localhost:8767/pops/';
let ok = 0, falhas = 0; const chk = (n, c) => { console.log((c ? '✅ ' : '❌ ') + n); c ? ok++ : falhas++; };
(async () => {
  const b = await chromium.launch(), erros = [];
  const abrir = async (userAgent, hash = '') => { const c = await b.newContext({ viewport: { width: 393, height: 800 }, ...(userAgent ? { userAgent, isMobile: true, hasTouch: true } : {}) }); await c.route('**/*.supabase.co/**', (r) => r.abort()); const p = await c.newPage(); if (hash !== '#visita') await p.addInitScript(() => localStorage.setItem('ara_ponto', 'tok')); p.on('pageerror', (e) => erros.push(e.message)); await p.goto(URL_APP + hash); return p; };
  const convite = (p, outcome) => p.evaluate((o) => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => { window.__chamou = true; }; e.userChoice = Promise.resolve({ outcome: o }); window.dispatchEvent(e); }, outcome);
  const folhas = (p) => p.locator('.folha').count();
  await Promise.all([
    (async () => { const p = await abrir(ANDROID); await convite(p, 'accepted'); chk('Android: convite aparece na hora', await folhas(p) === 1); await p.click('[data-sim]'); await p.waitForSelector('#instalarInicio .alert.green'); chk('Android: "Instalar agora" chama o navegador e o convite some', await p.evaluate(() => window.__chamou) && await folhas(p) === 0); })(),
    (async () => { const p = await abrir(ANDROID); await convite(p, 'accepted'); await p.click('[data-nao]'); await p.reload(); await convite(p, 'accepted'); chk('"Agora não": não insiste no mesmo dia, mas deixa o botão no início', await folhas(p) === 0 && await p.locator('.instalar').count() === 1); await p.click('.instalar'); chk('botão do início instala', await p.evaluate(() => window.__chamou)); })(),
    (async () => { const p = await abrir(ANDROID, '#ponto'); await convite(p, 'accepted'); chk('não aparece por cima do ponto', await folhas(p) === 0); })(),
    (async () => { const p = await abrir(ANDROID); await p.waitForSelector('.folha', { timeout: 8000 }); chk('Android sem convite automático: mostra o caminho', /Adicionar à tela inicial/.test(await p.locator('.folha').textContent())); })(),
    (async () => { const p = await abrir(IPHONE); await p.waitForSelector('.folha'); chk('iPhone: mostra o caminho', /Adicionar à Tela de Início/.test(await p.locator('.folha').textContent())); })(),
    (async () => { const p = await abrir(ANDROID, '#visita'); await convite(p, 'accepted'); await p.waitForTimeout(4500); chk('visitante sem login: não convida', await folhas(p) === 0 && !(await p.locator('.instalar').isVisible())); await p.evaluate(() => { PONTO.token = 'tok'; localStorage.setItem('ara_ponto', 'tok'); acessoMudou(); }); chk('entrou: convida', await folhas(p) === 1); })(),
    (async () => { const p = await abrir(); await p.waitForTimeout(4500); chk('computador: não aparece sozinho', await folhas(p) === 0); })(),
  ]);
  chk('sem erros de JavaScript', erros.length === 0); if (erros.length) console.log(erros);
  console.log(`\n${ok} ok, ${falhas} falhas`); await b.close(); srv.close(); process.exitCode = falhas ? 1 : 0;
})().catch((e) => { console.error(e); process.exit(1); });
