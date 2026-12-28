// Teste da atualização automática: o app fica aberto numa versão antiga, o servidor publica outra e a pessoa volta ao app.
// Uso: node teste-atualizar.cjs
const { chromium } = require('./destravado.cjs'); const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.resolve(__dirname, '../../..'), ATUAL = JSON.parse(fs.readFileSync(path.join(RAIZ, 'pops/versao.json'), 'utf8')).v;
let no = 'a'.repeat(12), atraso = 0, atrasada = false, paginas = 0;   // versão que o servidor entrega; demora da página; versao.json na frente da página
const srv = http.createServer((q, s) => {
  let p = decodeURIComponent(q.url.split('?')[0]), f = path.join(RAIZ, p); if (f.endsWith('/')) f += 'index.html'; if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); }
  const tipo = /\.m?js$/.test(f) ? 'text/javascript' : f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream';
  const manda = (c) => { s.writeHead(200, { 'Content-Type': tipo, 'Cache-Control': 'max-age=600' }); s.end(c); };   // como o GitHub Pages
  if (p === '/pops/versao.json') return manda(JSON.stringify({ v: no }));
  if (p === '/pops/' || p === '/pops/index.html') { paginas++; const c = fs.readFileSync(f, 'utf8').replaceAll(ATUAL, atrasada ? 'velha0000000' : no).replace('location.protocol === "https:"', 'true'); return setTimeout(() => manda(c), atraso); }
  manda(fs.readFileSync(f));
}).listen(8775);
let ok = 0, falhas = 0; const chk = (n, c) => { console.log((c ? '✅ ' : '❌ ') + n); c ? ok++ : falhas++; };
(async () => {
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 393, height: 800 } }), erros = [];
  await ctx.route('**/*.supabase.co/**', (r) => { const n = r.request().url().split('/').pop(); if (n === 'ponto_registrar_offline') return r.abort(); return r.fulfill({ headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, json: n === 'pops_textos_ler' ? { ok: true, pops: [], orientacoes: {} } : { ok: true, trechos: [], condominio: { nome: 'X', docs: [] } } }); });
  const pg = await ctx.newPage(); pg.on('pageerror', (e) => erros.push(e.message)); const U = 'http://localhost:8775/pops/';
  const v = () => pg.evaluate(() => VERSAO), voltar = () => pg.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
  const espera = async (alvo) => { for (let i = 0; i < 30; i++) { try { if (await v() === alvo) return true; } catch (e) {} await pg.waitForTimeout(200); } return false; };
  await pg.goto(U); await pg.evaluate(() => navigator.serviceWorker.ready); await pg.waitForTimeout(500); await pg.reload(); await pg.waitForFunction(() => /atualizado/.test(document.getElementById('versao').textContent)); chk('versão aparece no início', true);
  no = 'b'.repeat(12); await voltar(); chk('app aberto no início: voltou e trocou sozinho', await espera(no));
  await pg.waitForTimeout(2200); const n = paginas; await voltar(); await pg.waitForTimeout(800); chk('já na versão nova: não recarrega de novo', paginas === n);
  // No meio de uma tarefa
  await pg.evaluate(() => { localStorage.setItem('ara_ponto', 'tok'); PONTO.token = 'tok'; acessoMudou(); location.hash = 'pops'; }); await pg.waitForSelector('#relato:visible'); await pg.fill('#relato', 'texto que não pode sumir');
  const velha = no; no = 'c'.repeat(12); await voltar(); await pg.waitForSelector('#atualizar'); await pg.waitForTimeout(700); chk('relato escrito: não recarrega, só mostra o botão', await v() === velha && await pg.inputValue('#relato') === 'texto que não pode sumir'); await pg.screenshot({ path: '/tmp/ghtest/at1.png' });
  await pg.evaluate(() => { location.hash = ''; }); chk('voltou ao início: troca', await espera(no));
  await pg.waitForTimeout(1800); no = 'd'.repeat(12);
  await pg.evaluate(() => { location.hash = 'ponto'; }); await pg.waitForTimeout(500);
  for (const [nome, html, botao] of [['confirmando o ponto', '<button id="pOk">Registrar</button>', true], ['lendo o POP do dia', '<button id="lOk">Ciente</button>', true], ['na provinha', '<form id="pvForm"></form>', false]]) {
    await pg.evaluate((h) => { pontoParar(); const a = document.getElementById('atualizar'); if (a) a.remove(); document.getElementById('ponto').innerHTML = h; }, html); await voltar(); await pg.waitForTimeout(700);
    chk(`${nome}: não recarrega${botao ? '' : ' e não mostra o botão'}`, await v() === 'c'.repeat(12) && (await pg.locator('#atualizar').count() === 1) === botao); }
  // Ponto guardado sem internet continua no aparelho
  await pg.evaluate(async () => { await filaGuardar({ numero: 1, token: 't', dados: { chave: 'k1' } }); }); await pg.evaluate(() => { const p = document.getElementById('ponto'); p.innerHTML = '<button id="pSair">Sair</button>'; });
  await voltar(); chk('tela do ponto parada: troca', await espera(no)); chk('ponto guardado sem internet continua guardado', (await pg.evaluate(async () => (await filaLer()).some((i) => i.dados.chave === 'k1'))));
  // Servidor com a página atrasada: não entra em repetição
  await pg.evaluate(() => { location.hash = ''; }); await pg.waitForTimeout(1800); no = 'e'.repeat(12); atrasada = true; await voltar(); await pg.waitForTimeout(900); const m = paginas; await pg.waitForTimeout(1500); chk('página nova ainda não chegou: espera sem ficar recarregando', paginas === m && await v() === 'd'.repeat(12));
  atrasada = false; await voltar(); chk('chegou: troca', await espera(no));
  // Sinal fraco: abre com a cópia guardada e se corrige sozinho
  await pg.waitForTimeout(1800); no = 'f'.repeat(12); atraso = 5000; await pg.goto(U + '?s=1').catch(() => {}); atraso = 0; await pg.goto(U); chk('abriu de novo: vem a versão nova, sem esperar os 10 minutos do navegador', await espera(no));
  chk('sem erros de JavaScript', erros.length === 0); if (erros.length) console.log(erros);
  console.log(`\n${ok} ok, ${falhas} falhas`); await b.close(); srv.close(); process.exitCode = falhas ? 1 : 0;
})().catch((e) => { console.error(e); process.exit(1); });
