// Teste dos avisos da diretoria: gatilho e textos no Postgres local, painel e service worker no navegador.
// Uso: sh teste-ponto.sh --so-criar && node teste-notificacoes.cjs
// O pg_net e o serviço de push do navegador são simulados: nada sai deste computador.
const { chromium } = require('./destravado.cjs'); const { spawnSync } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.resolve(__dirname, '../../..'), PG = process.env.PONTO_PG || '/tmp/pontopg', OUT = '/tmp/ghtest'; fs.mkdirSync(OUT, { recursive: true });
const srv = http.createServer((q, s) => { let f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'Content-Type': /\.m?js$/.test(f) ? 'text/javascript' : f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); fs.createReadStream(f).pipe(s); }).listen(8771);
const parado = (p, min = 61) => p.evaluate((m) => { const u = JSON.parse(localStorage.getItem('ara_dir_uso') || '{}'); u.em -= m * 6e4; localStorage.setItem('ara_dir_uso', JSON.stringify(u)); }, min);   // último uso há tantos minutos
const sql = (t) => { const r = spawnSync('psql', ['-q', '-At', '-h', PG, '-p', '5544', '-U', 'postgres', '-d', 'ponto', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose'], { input: t, encoding: 'utf8' }); if (r.status) { const m = r.stderr.match(/ERROR:\s+(\w{5}): (.*)/) || [0, 'XX', r.stderr]; throw Object.assign(new Error(m[2]), { code: m[1] }); } return r.stdout.trim(); };
const ADM = '00000000-0000-0000-0000-00000000000a', C1 = '10000000-0000-0000-0000-000000000001', FORA = '00000000-0000-0000-0000-00000000000b';
const lit = (v) => (v === null || v === undefined ? 'null' : typeof v === 'object' ? `'${JSON.stringify(v).replace(/'/g, "''")}'` : typeof v === 'number' || typeof v === 'boolean' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = `${b64({ alg: 'HS256' })}.${b64({ sub: ADM, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.c2ln`;
const chamar = (fn, a, uid) => { const r = sql(`set role ${uid ? 'authenticated' : 'anon'}; set request.jwt.claim.sub='${uid || ''}'; select to_json(public.${fn}(${Object.entries(a).map(([k, v]) => `${k} => ${lit(v)}`).join(', ')}))`); return r ? JSON.parse(r) : null; };
const recusa = (f) => { try { f(); return false; } catch (e) { return e.code === '42501'; } };
let ok = 0, falhas = 0; const chk = (n, c) => { console.log((c ? '✅ ' : '❌ ') + n); c ? ok++ : falhas++; };
const CHAVE = require('crypto').createECDH('prime256v1').generateKeys('base64url');
(async () => {
  sql(`do $$ begin create role service_role; exception when duplicate_object then null; end $$; create schema net; create table net.saida (id serial, url text, body jsonb, headers jsonb);
    create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds int) returns bigint language sql as 'insert into net.saida (url, body, headers) values ($1, $2, $3) returning id::bigint';`);
  const arq = fs.readFileSync(path.join(__dirname, 'supabase-notificacoes.sql'), 'utf8').replace(/^create extension.*$/m, '');
  sql(arq); sql(arq); chk('SQL roda duas vezes', true);
  sql(`insert into auth.users values ('${ADM}','d@x'),('${FORA}','f@x'); insert into admins values ('${ADM}','Dir'); insert into condominios (id,nome,latitude,longitude,raio_m) values ('${C1}','Residencial Jardins',-7.1195,-34.845,200);`);
  chamar('ponto_salvar_colaborador', { p_id: null, p_nome: 'Bruna  de Souza Lima', p_usuario: 'bruna', p_senha: 'segredo1', p_condominio: C1, p_ativo: true, p_jornada: {} }, ADM);
  const tk = chamar('ponto_entrar', { p_usuario: 'bruna', p_senha: 'segredo1' }).token;
  const bater = (t) => chamar('ponto_registrar', { p_token: tk, p_tipo: t, p_lat: -7.11951, p_lng: -34.845, p_precisao: 10, p_aparelho: 'Teste' });
  const saida = () => JSON.parse(sql("select coalesce(json_agg(s order by id),'[]') from net.saida s")), limpar = () => sql('truncate net.saida; truncate ponto_registros cascade');
  chk('sem aparelho ligado, o ponto grava e nada é enviado', bater('entrada').ok && saida().length === 0); limpar();
  chk('só a diretoria ativa, testa e lê a chave', [undefined, FORA].every((u) => recusa(() => chamar('push_ativar', { p_endpoint: 'https://x', p_p256dh: 'a', p_auth: 'b', p_aparelho: '' }, u)) && recusa(() => chamar('push_chave', {}, u)) && recusa(() => chamar('push_testar', { p_endpoint: 'https://x' }, u))));
  chk('ninguém lê o segredo nem os aparelhos', ['push_config', 'push_aparelhos', 'push_envios'].every((t) => recusa(() => sql(`set role authenticated; set request.jwt.claim.sub='${ADM}'; select * from ${t}`))));
  sql(`update push_config set vapid_publica='${CHAVE}', vapid_privada='x'`);

  // Painel no navegador
  const b = await chromium.launch({ channel: 'chromium' });
  const ctx = await b.newContext({ permissions: ['notifications'], viewport: { width: 400, height: 860 } });
  const H = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' };
  await ctx.route('https://trnifuwkcrftwugjoprn.supabase.co/**', (r) => {
    const q = r.request(), p = new URL(q.url()).pathname; if (q.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: { ...H, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (p === '/auth/v1/token') return r.fulfill({ headers: H, json: { access_token: jwt, refresh_token: 'rt', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user: { id: ADM, email: 'd@x', aud: 'authenticated', role: 'authenticated' } } });
    if (p.startsWith('/auth')) return r.fulfill({ status: 204, headers: H });
    try { return r.fulfill({ headers: H, json: chamar(p.replace('/rest/v1/rpc/', ''), q.postDataJSON() || {}, (q.headers().authorization || '').includes(jwt) && ADM) }); } catch (e) { return r.fulfill({ status: 400, headers: H, json: { code: e.code, message: e.message } }); }
  });
  // Inscrição simulada: o serviço de push de verdade não existe no teste
  await ctx.addInitScript(() => {
    const K = 'teste-insc', faz = () => ({ endpoint: 'https://push.teste/abc', options: {}, toJSON: () => ({ keys: { p256dh: 'P', auth: 'A' } }), unsubscribe: async () => { localStorage.removeItem(K); return true; } });
    PushManager.prototype.getSubscription = async () => (localStorage.getItem(K) ? faz() : null);
    PushManager.prototype.subscribe = async (o) => { if (!o.userVisibleOnly || o.applicationServerKey.length !== 65) throw new Error('chave'); localStorage.setItem(K, '1'); return faz(); };
  });
  ctx.setDefaultTimeout(8000); const pg = global.PG = await ctx.newPage(); const erros = []; pg.on('pageerror', (e) => erros.push(e.message));
  const foto = (n) => pg.screenshot({ path: `${OUT}/${n}.png`, fullPage: true }), U = 'http://localhost:8771/pops/';
  const entrar = async () => { await pg.fill('#dEmail', 'd@x.com'); await pg.fill('#dSenha', 'x'); await pg.click('#dEntrar'); };
  await pg.goto(U + '#diretoria-operacional'); await entrar(); await pg.waitForSelector('#dSino button'); await foto('n1-painel');
  await pg.click('#dSino button'); await pg.waitForSelector('#nLigar'); await foto('n2-ativar');
  await pg.click('#nLigar'); await pg.waitForSelector('text=Aviso de teste enviado'); await foto('n3-ligado');
  chk('ativou e mandou o teste para este aparelho', sql('select ativo from push_aparelhos') === 't' && saida()[0].body.teste === 'https://push.teste/abc'); chk('largura', await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await parado(pg); await pg.reload(); await pg.fill('#tSenha', 'x'); await pg.click('#tEntrar'); await pg.waitForSelector('[data-aba=notificacoes]'); await pg.waitForTimeout(800); chk('já ligado: o lembrete some', (await pg.locator('#dSino button').count()) === 0);

  // As quatro marcações
  limpar(); for (const t of ['entrada', 'almoco_saida', 'almoco_volta', 'saida']) bater(t);
  const s = saida(); chk('quatro pontos, quatro avisos', s.map((x) => x.body.titulo).join('|') === 'Bruna Lima chegou ao condomínio|Bruna Lima foi almoçar|Bruna Lima voltou do almoço|Bruna Lima encerrou o serviço');
  chk('corpo com condomínio e hora, chamada com o segredo', s.every((x) => /^Residencial Jardins · \d\d:\d\d$/.test(x.body.corpo) && x.body.registro && x.headers['x-aratan-segredo'].length === 64)); console.log(s[0].body);
  bater('saida'); chk('toque repetido não avisa de novo', saida().length === 4);
  const txt = (campos) => { limpar(); return JSON.parse(sql(`insert into ponto_registros (jornada,colaborador_id,condominio_id,tipo,latitude,longitude,precisao_m,distancia_m,${Object.keys(campos)}) select 0,id,condominio_id,'entrada',0,0,1,1,${Object.values(campos)} from ponto_colaboradores returning push_texto(id)`) || 'null') || saida()[0].body; };
  chk('atraso no aviso', / · 12 min depois do horário$/.test(txt({ situacao: "'atrasado'", desvio_min: 12 }).corpo || saida()[0].body.corpo));
  txt({ offline: 'true', momento: "now() - interval '2 days'", alertas: "'{fora_da_area}'" }); chk('sem internet: hora certa, com a data, e fora da área', /· \d\d\/\d\d \d\d:\d\d · registrado sem internet · fora da área do condomínio: confira$/.test(saida()[0].body.corpo));
  limpar(); sql("alter function net.http_post(text,jsonb,jsonb,int) rename to quebrada"); chk('falha no envio não impede o ponto', bater('entrada').ok && sql('select count(*) from ponto_registros') === '1'); sql("alter function net.quebrada(text,jsonb,jsonb,int) rename to http_post");

  // Service worker: mostra a notificação e abre a diretoria
  await pg.evaluate(() => navigator.serviceWorker.ready);
  const cdp = await ctx.newCDPSession(pg); let reg; cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => { reg = e.registrations[0]?.registrationId ?? reg; }); await cdp.send('ServiceWorker.enable'); await pg.waitForTimeout(500);
  await cdp.send('ServiceWorker.deliverPushMessage', { origin: 'http://localhost:8771', registrationId: reg, data: JSON.stringify({ titulo: s[0].body.titulo, corpo: s[0].body.corpo, tag: 'ponto-1' }) }); await pg.waitForTimeout(800);
  const n = await pg.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((x) => [x.title, x.body, x.data.url, x.badge])); console.log(n);
  chk('notificação aparece no aparelho', n.length === 1 && n[0][0] === 'Bruna Lima chegou ao condomínio' && n[0][2] === './#diretoria-operacional');

  await pg.click('[data-aba=notificacoes]'); await pg.click('#nDesligar'); await pg.waitForSelector('#nLigar'); limpar(); bater('entrada'); chk('desligado: não envia', saida().length === 0);
  await pg.click('#nLigar'); await pg.waitForSelector('#nDesligar'); await pg.click('#dSair'); await pg.waitForSelector('#dLogin'); chk('sair da diretoria desliga este aparelho', sql('select ativo from push_aparelhos') === 'f');
  chk('sem erros de JavaScript', erros.length === 0); if (erros.length) console.log(erros);
  console.log(`\n${ok} ok, ${falhas} falhas`); await b.close(); srv.close(); process.exitCode = falhas ? 1 : 0;
})().catch(async (e) => { console.error(global.PG && (await global.PG.locator('body').innerText()).slice(0, 1200)); console.error(e); process.exit(1); });
