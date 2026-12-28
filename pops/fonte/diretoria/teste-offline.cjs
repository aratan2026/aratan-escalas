// Teste do ponto sem internet: app aberto pelo service worker, pontos guardados no aparelho e envio com o app fechado.
// Uso: sh teste-ponto.sh --so-criar && node teste-offline.cjs
const { chromium } = require('./destravado.cjs'); const { spawnSync } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.resolve(__dirname, '../../..'), PG = process.env.PONTO_PG || '/tmp/pontopg', OUT = '/tmp/ghtest'; fs.mkdirSync(OUT, { recursive: true });
const srv = http.createServer((q, s) => { if (q.method === 'POST') return rpcLocal(q, s); let f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'Content-Type': /\.m?js$/.test(f) ? 'text/javascript' : f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); fs.createReadStream(f).pipe(s); }).listen(8768);
const sql = (t) => { const r = spawnSync('psql', ['-q', '-At', '-h', PG, '-p', '5544', '-U', 'postgres', '-d', 'ponto', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose'], { input: t, encoding: 'utf8' }); if (r.status) { const m = r.stderr.match(/ERROR:\s+(\w{5}): (.*)/) || [0, 'XX', r.stderr]; throw Object.assign(new Error(m[2]), { code: m[1] }); } return r.stdout.trim(); };
const ADM = '00000000-0000-0000-0000-00000000000a', C1 = '10000000-0000-0000-0000-000000000001';
const lit = (v) => (v === null || v === undefined ? 'null' : typeof v === 'object' ? `'${JSON.stringify(v).replace(/'/g, "''")}'` : typeof v === 'number' || typeof v === 'boolean' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = `${b64({ alg: 'HS256' })}.${b64({ sub: ADM, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.c2ln`;
const chamar = (fn, a, adm) => { const r = sql(`set role ${adm ? 'authenticated' : 'anon'}; set request.jwt.claim.sub='${adm ? ADM : ''}'; select to_json(public.${fn}(${Object.entries(a).map(([k, v]) => `${k} => ${lit(v)}`).join(', ')}))`); return r ? JSON.parse(r) : null; };
// O service worker não passa pelas rotas da página: no teste, ele fala com este servidor.
const rpcLocal = (q, s) => { let t = ''; q.on('data', (d) => { t += d; }).on('end', () => { let st = 200, j; try { j = chamar(q.url.split('/rpc/')[1], JSON.parse(t)); } catch (e) { st = 400; j = { code: e.code, message: e.message }; } s.writeHead(st, { 'Content-Type': 'application/json' }); s.end(JSON.stringify(j)); }); };
let ok = 0, falhas = 0, offline = false; const chk = (n, c) => { console.log((c ? '✅ ' : '❌ ') + n); c ? ok++ : falhas++; };
(async () => {
  sql(`insert into auth.users values ('${ADM}','d@x'); insert into admins values ('${ADM}','Dir'); insert into condominios (id,nome,latitude,longitude,raio_m) values ('${C1}','Residencial Jardins',-7.1195,-34.845,200);`);
  const hm = (min) => new Date(Date.now() + min * 6e4).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
  for (const [n, j] of [['Lia', { entrada: hm(-30), saida: hm(1) }], ['Rui', {}]]) chamar('ponto_salvar_colaborador', { p_id: null, p_nome: n + ' Teste', p_usuario: n.toLowerCase(), p_senha: 'segredo1', p_condominio: C1, p_ativo: true, p_jornada: j }, true);
  // Nada do teste chega ao banco de verdade: a página usa a rota abaixo e o resto não resolve.
  const b = await chromium.launch({ args: ['--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9'] });
  const ctx = await b.newContext({ geolocation: { latitude: -7.21001, longitude: -34.84512, accuracy: 15 }, permissions: ['geolocation'], viewport: { width: 400, height: 860 } });
  const H = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' };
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
  const erros = [], U = 'http://localhost:8768/pops/'; let pg;
  const abrir = async (h) => { pg = global.PG = await ctx.newPage(); pg.on('pageerror', (e) => erros.push(e.message)); await pg.goto(U + h); };
  const foto = (n) => pg.screenshot({ path: `${OUT}/${n}.png`, fullPage: true });
  const rede = async (v) => { offline = !v; await ctx.setOffline(!v); };
  const texto = () => pg.evaluate(() => { const c = document.querySelector('#ponto').cloneNode(true); c.querySelectorAll('details').forEach((d) => d.remove()); return c.textContent; });
  const entrar = async (u) => { await pg.fill('#pUsu', u); await pg.fill('#pSen', 'segredo1'); await pg.click('#pEntrar'); await pg.waitForSelector('#pSair'); };
  const marcar = async (t, ciente) => { await pg.click(`[data-ponto=${t}]`); await pg.waitForSelector('#pOk', { timeout: 15000 }); const x = await texto(); if (ciente) { await pg.fill('#pMotivo', 'Chuva forte'); await pg.check('#pCiente'); await foto('o1-ciente'); } await pg.click('#pOk'); await pg.waitForSelector('#pFim', { timeout: 15000 }); const y = await texto(); await pg.click('#pFim'); await pg.waitForSelector('#pSair'); return x + y; };
  const dono = (n) => `colaborador_id = (select id from ponto_colaboradores where nome = '${n} Teste')`;
  const fila = () => pg.evaluate(async () => (await filaLer()).filter(filaFalta).length);

  // 1. Entra uma vez com internet
  await abrir(''); await pg.evaluate(() => navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready)); await pg.waitForFunction(() => navigator.serviceWorker.controller);
  await pg.goto(U + '#ponto'); await entrar('lia'); await pg.close();
  // 2. Sem internet: o app abre, confere o posto e guarda as quatro marcações
  await rede(false); await abrir('#ponto'); await pg.waitForSelector('#pSair'); chk('sem internet: o app abre no ponto', /Olá, Lia/.test(await texto()));
  await pg.click('[data-ponto=entrada]'); await pg.waitForSelector('#pDeNovo', { timeout: 15000 }); chk('sem internet: fora do posto continua bloqueado', /fora da área do Residencial Jardins \(a cerca de 10,1 km\)/.test(await texto()) && await fila() === 0); await pg.click('#pVoltar');
  await ctx.setGeolocation({ latitude: -7.11961, longitude: -34.845123, accuracy: 15 }); await pg.waitForSelector('#pSair');
  let t = await marcar('entrada', true); chk('sem internet: atraso mostra o aviso e pede ciente', /3[01] minutos depois do horário previsto/.test(t) && /Ponto registrado/.test(t)); await foto('o2-depois');
  await pg.reload(); await pg.waitForSelector('[data-ponto=almoco_saida].p-grande'); chk('fechou e abriu sem internet: o ponto continua lá', await fila() === 1);
  t += await marcar('almoco_saida'); t += await marcar('almoco_volta'); t += await marcar('saida'); t += await texto();
  await pg.waitForSelector('[data-ponto=entrada].p-grande'); chk('guarda as quatro marcações', await fila() === 4 && sql('select count(*) from ponto_registros') === '0');
  chk('o colaborador não vê aviso de internet', !/internet|conex/i.test(t));
  // 3. A internet volta com o app fechado: o service worker envia
  await pg.evaluate(() => filaMetaGuardar('servidor', { url: location.origin, chave: 'x' })); await pg.goto('about:blank');
  const cdp = await ctx.newCDPSession(pg); let reg = ''; cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => { reg = (e.registrations[0] || {}).registrationId || reg; }); await cdp.send('ServiceWorker.enable'); await pg.waitForTimeout(500);
  await rede(true); await cdp.send('ServiceWorker.dispatchSyncEvent', { origin: 'http://localhost:8768', registrationId: reg, tag: 'ponto-fila', lastChance: false });
  for (let i = 0; i < 50 && sql('select count(*) from ponto_registros') !== '4'; i++) await pg.waitForTimeout(100);
  chk('app fechado: envia quando a internet volta', sql('select count(*), count(distinct jornada), bool_and(offline), count(distinct chave_offline) from ponto_registros') === '4|1|t|4');
  chk('aviso, ciente e motivo chegam junto', sql(`select a.motivo, a.texto like '%3_ minutos depois%', a.ciente_em = r.momento from ponto_avisos a join ponto_registros r on r.id = a.registro_id`) === 'Chuva forte|t|t'); chk('sem alerta à toa', sql(`select count(*) from ponto_registros where alertas <> '{}'`) === '0');
  await pg.goto(U + '#ponto'); await pg.waitForSelector('#pSair'); chk('de volta com internet: histórico sem repetir', await pg.locator('.p-dia span').count() === 4 && await pg.evaluate(async () => (await filaLer()).length) === 0);
  // 4. Diretoria
  await pg.goto(U + '#diretoria-operacional'); await pg.fill('#dEmail', 'd@x.com'); await pg.fill('#dSenha', 'x'); await pg.click('#dEntrar'); await pg.click('[data-aba=registros]'); await pg.waitForSelector('.rJ'); chk('diretoria vê "sem internet" em cada marcação', await pg.locator('.semNet').count() === 4);
  await pg.locator('.rM button').first().click(); await pg.waitForSelector('.semNetD'); chk('detalhe explica e mostra o mapa', /chegaram ao sistema em/.test(await pg.locator('.semNetD').textContent()) && /-7\.11961,-34\.845123/.test(await pg.locator('.rLocal a').getAttribute('href'))); await foto('o3-diretoria');
  // 5. O acesso caiu enquanto estava sem internet: o ponto espera a pessoa entrar de novo
  await pg.goto(U + '#ponto'); await pg.waitForSelector('#pSair'); sql(`update ponto_registros set momento = momento - interval '2 days', recebido_em = recebido_em - interval '2 days'; update ponto_avisos set mostrado_em = mostrado_em where false`);
  await pg.reload(); await pg.waitForSelector('#pSair'); await rede(false); await marcar('entrada', true); sql('delete from ponto_sessoes'); await rede(true); await pg.reload(); await pg.waitForSelector('#pLogin'); chk('acesso caiu: pede login e não perde o ponto', await fila() === 1);
  await entrar('rui'); await pg.waitForTimeout(800); chk('outra pessoa entra: não leva o ponto da primeira', sql(`select count(*) from ponto_registros where ${dono('Rui')}`) === '0' && await fila() === 1);
  await pg.click('#pSair'); await pg.waitForSelector('#pLogin'); await entrar('lia'); for (let i = 0; i < 80 && await fila(); i++) await pg.waitForTimeout(100); chk('a dona entra: o ponto dela é enviado', sql(`select count(*) from ponto_registros where ${dono('Lia')}`) === '5');
  // 6. Sair com ponto guardado
  await rede(false); await marcar('almoco_saida'); await pg.click('#pSair'); await pg.waitForSelector('#pFicar'); await foto('o4-sair'); await pg.click('#pSairJa'); await pg.waitForSelector('#pLogin'); await rede(true);
  for (let i = 0; i < 80 && sql(`select count(*) from ponto_sessoes where ${dono('Lia')}`) !== '0'; i++) await pg.waitForTimeout(100);
  chk('saiu sem internet: envia o ponto e depois encerra o acesso', sql(`select count(*) from ponto_registros where ${dono('Lia')}`) === '6' && sql(`select count(*) from ponto_sessoes where ${dono('Lia')}`) === '0');
  await pg.waitForTimeout(500); chk('nada de quem saiu fica no aparelho', await pg.evaluate(async () => (await filaLer()).length) === 0 && await pg.evaluate(() => !localStorage.getItem('ara_ponto_sit')));
  chk('sem erros de JavaScript', erros.length === 0); if (erros.length) console.log(erros);
  console.log(`\n${ok} ok, ${falhas} falhas`); await b.close(); srv.close(); process.exitCode = falhas ? 1 : 0;
})().catch(async (e) => { console.error(global.PG && await global.PG.locator('#ponto').textContent().catch(() => '')); console.error(e); process.exit(1); });
