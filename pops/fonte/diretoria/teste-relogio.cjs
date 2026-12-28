// Teste da hora do celular mudada para burlar o ponto sem internet. O relógio e o GPS do celular são simulados; o banco é de verdade.
// Uso: sh teste-ponto.sh --so-criar && node teste-relogio.cjs
const { chromium } = require('./destravado.cjs'); const { spawnSync } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.resolve(__dirname, '../../..'), PG = process.env.PONTO_PG || '/tmp/pontopg', OUT = '/tmp/ghtest'; fs.mkdirSync(OUT, { recursive: true });
const srv = http.createServer((q, s) => { if (q.method === 'POST') return rpcLocal(q, s); let f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'Content-Type': /\.m?js$/.test(f) ? 'text/javascript' : f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); fs.createReadStream(f).pipe(s); }).listen(8771);
const sql = (t) => { const r = spawnSync('psql', ['-q', '-At', '-h', PG, '-p', '5544', '-U', 'postgres', '-d', 'ponto', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose'], { input: t, encoding: 'utf8' }); if (r.status) { const m = r.stderr.match(/ERROR:\s+(\w{5}): (.*)/) || [0, 'XX', r.stderr]; throw Object.assign(new Error(m[2]), { code: m[1] }); } return r.stdout.trim(); };
const ADM = '00000000-0000-0000-0000-00000000000a', C1 = '10000000-0000-0000-0000-000000000001';
const lit = (v) => (v === null || v === undefined ? 'null' : typeof v === 'object' ? `'${JSON.stringify(v).replace(/'/g, "''")}'` : typeof v === 'number' || typeof v === 'boolean' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = `${b64({ alg: 'HS256' })}.${b64({ sub: ADM, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.c2ln`;
const chamar = (fn, a, adm) => { const r = sql(`set role ${adm ? 'authenticated' : 'anon'}; set request.jwt.claim.sub='${adm ? ADM : ''}'; select to_json(public.${fn}(${Object.entries(a).map(([k, v]) => `${k} => ${lit(v)}`).join(', ')}))`); return r ? JSON.parse(r) : null; };
// O service worker não passa pelas rotas da página: no teste, ele fala com este servidor.
const rpcLocal = (q, s) => { let t = ''; q.on('data', (d) => { t += d; }).on('end', () => { let st = 200, j; try { j = chamar(q.url.split('/rpc/')[1], JSON.parse(t)); } catch (e) { st = 400; j = { code: e.code, message: e.message }; } s.writeHead(st, { 'Content-Type': 'application/json' }); s.end(JSON.stringify(j)); }); };
let ok = 0, falhas = 0; const chk = (n, c) => { console.log((c ? '✅ ' : '❌ ') + n); c ? ok++ : falhas++; };
const MIN = 6e4;
// "desvio" = quanto o relógio do celular está errado. GPS "real" traz a hora dos satélites; sem isso, a leitura copia o relógio do celular.
const celular = () => {
  const D = Date, erro = () => { try { return Number(localStorage.getItem('desvio') || 0); } catch { return 0; } };
  window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + erro()); } static now() { return D.now() + erro(); } };
  let n = 0; const ts = {}, ler = (ok) => ok({ timestamp: localStorage.getItem('gps') === 'real' ? D.now() : Date.now(), coords: { latitude: -7.11961 - Math.random() * 1e-5, longitude: -34.845123 - Math.random() * 1e-5, accuracy: 15, altitude: 12 } });
  Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition: ler, watchPosition: (ok) => { ts[++n] = setInterval(() => ler(ok), 700); return n; }, clearWatch: (i) => clearInterval(ts[i]) } });
};
(async () => {
  sql(`insert into auth.users values ('${ADM}','d@x'); insert into admins values ('${ADM}','Dir'); insert into condominios (id,nome,latitude,longitude,raio_m) values ('${C1}','Residencial Jardins',-7.1195,-34.845,200);`);
  const nomes = ['Certo', 'Volta', 'Fechou', 'Satelite', 'Cega', 'Adianta', 'Errado'];
  for (const n of nomes) chamar('ponto_salvar_colaborador', { p_id: null, p_nome: n + ' Teste', p_usuario: n.toLowerCase(), p_senha: 'segredo1', p_condominio: C1, p_ativo: true, p_jornada: {} }, true);
  // Nada do teste chega ao banco de verdade: a página usa a rota abaixo e o resto não resolve.
  const b = await chromium.launch({ args: ['--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9'] });
  const novo = async () => { const ctx = await b.newContext({ geolocation: { latitude: -7.11961, longitude: -34.84512, accuracy: 15 }, permissions: ['geolocation'], viewport: { width: 400, height: 860 } });
  const H = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' };
  await ctx.addInitScript(celular); let offline = false;
  await ctx.route('https://trnifuwkcrftwugjoprn.supabase.co/**', (r) => {
    const q = r.request(), p = new URL(q.url()).pathname; if (q.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: { ...H, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (offline) return r.abort();
    if (p === '/auth/v1/token') return r.fulfill({ headers: H, json: { access_token: jwt, refresh_token: 'rt', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user: { id: ADM, email: 'd@x', aud: 'authenticated', role: 'authenticated' } } });
    if (p.startsWith('/auth')) return r.fulfill({ status: 204, headers: H });
    const adm = (q.headers().authorization || '').includes(jwt);
    if (p === '/rest/v1/condominios') return r.fulfill({ headers: H, json: JSON.parse(sql(`select json_agg(c) from condominios c`)) });
    if (p === '/rest/v1/documentos') return r.fulfill({ headers: H, json: [] });
    try { return r.fulfill({ headers: H, json: chamar(p.replace('/rest/v1/rpc/', ''), q.postDataJSON() || {}, adm) }); } catch (e) { return r.fulfill({ status: e.code === 'XX' || e.code === '42883' ? 404 : 400, headers: H, json: { code: e.code === '42883' ? 'PGRST202' : e.code, message: e.message } }); }
  });
  const pg = await ctx.newPage(); pg.on('pageerror', (e) => erros.push(e.message));
  return { ctx, pg, rede: (v) => { offline = !v; return ctx.setOffline(!v); } }; };
  const erros = [], U = 'http://localhost:8771/pops/';
  // Entra com internet, fica sem, e devolve os gestos do teste. ontem = a última conversa com o servidor foi ontem e o app não foi aberto desde então.
  const caso = async (nome, { desvio = 0, gps = '', ontem = false } = {}) => {
    const { pg, rede } = await novo(), hora = (min) => pg.evaluate((d) => { localStorage.setItem('desvio', d); return relogioVigiar(); }, min * MIN);
    await pg.goto(U); await pg.evaluate(([d, g]) => { localStorage.setItem('desvio', d); localStorage.setItem('gps', g); return navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready); }, [desvio * MIN, gps]); await pg.waitForFunction(() => navigator.serviceWorker.controller);
    await pg.goto(U + '#ponto'); await pg.reload(); await pg.fill('#pUsu', nome.toLowerCase()); await pg.fill('#pSen', 'segredo1'); await pg.click('#pEntrar'); await pg.waitForSelector('#pSair'); await pg.waitForTimeout(400);
    await rede(false);
    if (ontem) await pg.evaluate(async () => { const c = JSON.parse(localStorage.getItem('ara_ponto_sit')); c.sit.agora = new Date(Date.now() - 20 * 36e5).toISOString(); localStorage.setItem('ara_ponto_sit', JSON.stringify(c)); RELOGIO.hora -= 20 * 36e5; await filaMetaGuardar('vigia', { visto: Date.now() - 20 * 36e5, saltos: [] }); localStorage.setItem('desvio', -40 * 6e4); });
    const reabrir = async () => { await pg.reload(); await pg.waitForSelector('#pSair'); };
    const marcar = async () => { await pg.click('[data-ponto=entrada]'); await pg.waitForSelector('#pOk', { timeout: 15000 }); await pg.click('#pOk'); await pg.waitForSelector('#pFim', { timeout: 15000 }); };
    const enviar = async () => { await rede(true); await pg.evaluate(() => filaEnviar()); const r = sql(`select alertas @> '{relogio}', round(extract(epoch from now() - momento) / 60), relogio->>'corrigida', relogio->>'prova', jsonb_array_length(relogio->'saltos') from ponto_registros where colaborador_id = (select id from ponto_colaboradores where nome = '${nome} Teste')`).split('|'); return { mudou: r[0] === 't', ha: Number(r[1]), corr: r[2] === 'true', prova: r[3] === 'true', saltos: Number(r[4]), bruto: r.join('|') }; };
    return { pg, hora, reabrir, marcar, enviar };
  };
  const ver = (n, r, c) => { chk(n, c); if (!c) console.log('   ', r.bruto); };
  await Promise.all([
    (async () => { const c = await caso('Certo'); await c.marcar(); const r = await c.enviar(); ver('hora certa: sem alerta e hora conferida', r, !r.mudou && r.prova && r.ha === 0);
      await c.pg.reload(); await c.pg.waitForSelector('#pSair'); await c.pg.waitForTimeout(300); chk('depois do envio, a vigia recomeça limpa', await c.pg.evaluate(async () => (await relogioSaltos()).length) === 0); })(),
    (async () => { const c = await caso('Volta'); await c.hora(-40); await c.marcar(); await c.hora(0); const r = await c.enviar(); ver('voltou 40 min, marcou e pôs a hora certa antes do envio: marcado', r, r.mudou && !r.prova && r.saltos >= 1); })(),
    (async () => { const c = await caso('Fechou'); await c.pg.evaluate(() => localStorage.setItem('desvio', -40 * 6e4)); await c.reabrir(); await c.marcar(); await c.pg.evaluate(() => localStorage.setItem('desvio', 0)); await c.reabrir(); const r = await c.enviar(); ver('mesma coisa fechando o app a cada mudança: marcado', r, r.mudou && r.saltos >= 1); })(),
    (async () => { const c = await caso('Satelite', { gps: 'real', ontem: true }); await c.reabrir(); await c.marcar(); await c.pg.evaluate(() => localStorage.setItem('desvio', 0)); await c.reabrir(); const r = await c.enviar(); ver('mudou antes de abrir o app: o GPS desmente e a hora certa é gravada', r, r.mudou && r.corr && r.ha === 0); })(),
    (async () => { const c = await caso('Cega', { ontem: true }); await c.reabrir(); await c.marcar(); await c.pg.evaluate(() => localStorage.setItem('desvio', 0)); await c.reabrir(); const r = await c.enviar(); ver('LIMITE: mudou antes de abrir e o GPS não traz hora própria: não prova nem confirma', r, !r.mudou && !r.prova); })(),
    (async () => { const c = await caso('Adianta'); await c.pg.evaluate(() => localStorage.setItem('desvio', 40 * 6e4)); await c.reabrir(); await c.marcar(); await c.pg.evaluate(() => localStorage.setItem('desvio', 0)); await c.reabrir(); const r = await c.enviar(); ver('adiantou para sair mais cedo e voltou ao certo: marcado', r, r.mudou && r.ha === 0); })(),
    (async () => { const c = await caso('Errado', { desvio: 37 }); await c.marcar(); const r = await c.enviar(); ver('relógio sempre errado, sem mexer: hora certa e sem alerta', r, !r.mudou && r.ha === 0); })(),
  ]);
  // Diretoria
  const { pg } = await novo(); await pg.setViewportSize({ width: 400, height: 860 }); await pg.goto(U + '#diretoria-operacional'); await pg.fill('#dEmail', 'd@x.com'); await pg.fill('#dSenha', 'x'); await pg.click('#dEntrar'); await pg.click('[data-aba=registros]'); await pg.waitForSelector('.rJ');
  chk('diretoria vê "hora alterada" nos 4 casos', await pg.locator('.horaMud').count() === 4);
  const det = async (n) => { const c = pg.locator('.rJ', { hasText: n + ' Teste' }); await c.locator('[data-reg]').first().click(); const t = await c.locator('.rLocal').textContent(); await c.screenshot({ path: `${OUT}/r-${n}.png` }); return t; };
  chk('detalhe: hora corrigida pelo GPS', /ficou com a hora do GPS/.test(await det('Satelite'))); chk('detalhe: mudança percebida', /Mudança percebida: de .* para /.test(await det('Volta'))); chk('detalhe: hora conferida', /Hora conferida/.test(await det('Certo'))); chk('detalhe: sem sinal de alteração', /sem nenhum sinal/.test(await det('Cega')));
  chk('sem erros de JavaScript', erros.length === 0); if (erros.length) console.log(erros);
  console.log(`\n${ok} ok, ${falhas} falhas`); await b.close(); srv.close(); process.exitCode = falhas ? 1 : 0;
})().catch((e) => { console.error(e); process.exit(1); });
