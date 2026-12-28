// Teste da entrada com biometria: função "biometria" de verdade (Deno), SQL de verdade (Postgres local) e aparelho simulado pelo Chromium.
// Uso: sh teste-ponto.sh --so-criar && node teste-biometria.cjs   (DENO=caminho do deno, se não estiver no PATH)
const { chromium } = require('./destravado.cjs'); const { spawnSync, spawn } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.resolve(__dirname, '../../..'), PG = process.env.PONTO_PG || '/tmp/pontopg', OUT = '/tmp/ghtest'; fs.mkdirSync(OUT, { recursive: true });
const ORIGEM = 'http://localhost:8773';
const parado = (p, min = 61) => p.evaluate((m) => { const u = JSON.parse(localStorage.getItem('ara_dir_uso') || '{}'); u.em -= m * 6e4; localStorage.setItem('ara_dir_uso', JSON.stringify(u)); }, min);   // último uso há tantos minutos
const sql = (t) => { const r = spawnSync('psql', ['-q', '-At', '-h', PG, '-p', '5544', '-U', 'postgres', '-d', 'ponto', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose'], { input: t, encoding: 'utf8' }); if (r.status) { const m = r.stderr.match(/ERROR:\s+(\w{5}): (.*)/) || [0, 'XX', r.stderr]; throw Object.assign(new Error(m[2]), { code: m[1] }); } return r.stdout.trim(); };
const ADM = '00000000-0000-0000-0000-00000000000a', FORA = '00000000-0000-0000-0000-00000000000b', C1 = '10000000-0000-0000-0000-000000000001';
const lit = (v) => (v === null || v === undefined ? 'null' : typeof v === 'object' ? `'${JSON.stringify(v).replace(/'/g, "''")}'` : typeof v === 'number' || typeof v === 'boolean' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwtDe = (id) => `${b64({ alg: 'HS256' })}.${b64({ sub: id, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.c2ln`, jwt = jwtDe(ADM);
const chamar = (fn, a, papel, uid) => { const r = sql(`set role ${papel}; set request.jwt.claim.sub='${uid || ''}'; select to_json(public.${fn}(${Object.entries(a).map(([k, v]) => `${k} => ${lit(v)}`).join(', ')}))`); return r ? JSON.parse(r) : null; };
const recusa = (f) => { try { f(); return false; } catch (e) { return e.code === '42501'; } };
let ok = 0, falhas = 0; const chk = (n, c) => { console.log((c ? '✅ ' : '❌ ') + n); c ? ok++ : falhas++; };
const corpo = (q) => new Promise((f) => { let t = ''; q.on('data', (d) => { t += d; }).on('end', () => f(t)); });
const srv = http.createServer((q, s) => { let f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'Content-Type': /\.m?js$/.test(f) ? 'text/javascript' : f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); fs.createReadStream(f).pipe(s); }).listen(8773);
// Supabase simulado para a função: banco como service_role e o Auth.
const sessao = { access_token: jwt, refresh_token: 'rt', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user: { id: ADM, email: 'd@x.com', aud: 'authenticated', role: 'authenticated' } };
const codigos = new Set();
const sbSrv = http.createServer(async (q, s) => {
  const t = await corpo(q), j = (o, st = 200) => { s.writeHead(st, { 'Content-Type': 'application/json' }); s.end(JSON.stringify(o)); };
  if (q.headers.apikey !== 'servico') return j({}, 401);
  if (q.url === '/auth/v1/user') { try { return j({ id: JSON.parse(Buffer.from(q.headers.authorization.split('.')[1], 'base64url')).sub }); } catch (e) { return j({}, 401); } }
  if (q.url === '/auth/v1/admin/generate_link') { if (JSON.parse(t).email !== 'd@x.com') return j({}, 400); const c = 'cod' + codigos.size; codigos.add(c); return j({ hashed_token: c }); }
  try { j(chamar(q.url.split('/rpc/')[1], JSON.parse(t), 'service_role')); } catch (e) { j({ code: e.code, message: e.message }, 400); }
}).listen(8774);
const fn = spawn(process.env.DENO || 'deno', ['run', '-A', '--no-config', path.join(__dirname, 'biometria/index.ts')], { env: { ...process.env, NO_PROXY: '127.0.0.1,localhost', SUPABASE_URL: 'http://127.0.0.1:8774', SUPABASE_SERVICE_ROLE_KEY: 'servico', BIO_ORIGEM: ORIGEM, DENO_SERVE_ADDRESS: 'tcp:127.0.0.1:8775' }, stdio: ['ignore', 'pipe', 'pipe'] });
let log = ''; fn.stdout.on('data', (d) => { log += d; }); fn.stderr.on('data', (d) => { log += d; });
const bio = async (o) => (await fetch('http://127.0.0.1:8775/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o) })).json();
(async () => {
  sql(`do $$ begin create role service_role; exception when duplicate_object then null; end $$; grant usage on schema public to service_role; alter table auth.users add column encrypted_password text;`);
  sql(fs.readFileSync(path.join(__dirname, 'supabase-pops-login.sql'), 'utf8')); sql(fs.readFileSync(path.join(__dirname, 'supabase-leitura.sql'), 'utf8')); require('./textos-teste.cjs').carregar(sql); const arq = fs.readFileSync(path.join(__dirname, 'supabase-biometria.sql'), 'utf8'); sql(arq); sql(arq); chk('SQL roda duas vezes', true);
  sql(`insert into auth.users values ('${ADM}','d@x.com','h1'),('${FORA}','f@x.com','h2'); insert into admins values ('${ADM}','Dir'); insert into condominios (id,nome,latitude,longitude,raio_m) values ('${C1}','Residencial Jardins',-7.1195,-34.845,200);`);
  for (const n of ['Lia', 'Rui']) chamar('ponto_salvar_colaborador', { p_id: null, p_nome: n + ' Teste', p_usuario: n.toLowerCase(), p_senha: 'segredo1', p_condominio: C1, p_ativo: true, p_jornada: {} }, 'authenticated', ADM);
  chk('ninguém de fora usa as funções nem lê as chaves', ['anon', 'authenticated'].every((p) => recusa(() => chamar('bio_usar', { p_id: 'x', p_area: 'ponto', p_contador: 0, p_desafio: 1 }, p, ADM)) && recusa(() => chamar('bio_ler', { p_id: 'x', p_area: 'ponto' }, p, ADM)) && recusa(() => chamar('bio_conta', { p_area: 'ponto', p_conta: ADM }, p, ADM)) && recusa(() => chamar('bio_dono', { p_token: 'x' }, p, ADM)) && recusa(() => chamar('bio_salvar', { p_area: 'ponto', p_conta: ADM, p_id: 'x', p_chave: 'x', p_contador: 0, p_aparelho: '' }, p, ADM)) && recusa(() => sql(`set role ${p}; select * from bio_credenciais`))));
  for (let i = 0; i < 600 && !(await bio({ acao: 'desafio', area: 'ponto' }).catch(() => null)); i++) await new Promise((f) => setTimeout(f, 200));
  chk('ativar sem estar logado é recusado', (await bio({ acao: 'ativar', area: 'ponto', acesso: 'x' })).erro === 'sessao' && (await bio({ acao: 'ativar', area: 'diretoria' })).erro === 'sessao' && (await bio({ acao: 'ativar', area: 'diretoria', acesso: jwtDe(FORA) })).erro === 'sessao');

  const b = await chromium.launch({ args: ['--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9'] });
  const ctx = await b.newContext({ geolocation: { latitude: -7.11961, longitude: -34.845123, accuracy: 15 }, permissions: ['geolocation'], viewport: { width: 400, height: 860 } }); ctx.setDefaultTimeout(10000);
  const H = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' }; let ultimo = null, foraDoAr = false;
  await ctx.route('https://trnifuwkcrftwugjoprn.supabase.co/**', async (r) => {
    const q = r.request(), p = new URL(q.url()).pathname; if (q.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: { ...H, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (p === '/functions/v1/biometria') { if (foraDoAr) return r.abort(); const d = q.postDataJSON(); if (d.acao === 'entrar') ultimo = d; return r.fulfill({ headers: H, json: await bio(d) }); }
    if (p === '/auth/v1/token' && (q.postDataJSON() || {}).password === 'errada') return r.fulfill({ status: 400, headers: H, json: { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' } });
    if (p === '/auth/v1/token') return r.fulfill({ headers: H, json: sessao });
    if (p === '/auth/v1/verify') { const d = q.postDataJSON(); return codigos.delete(d.token_hash) && d.type === 'email' ? r.fulfill({ headers: H, json: sessao }) : r.fulfill({ status: 403, headers: H, json: { message: 'expirado' } }); }
    if (p.startsWith('/auth')) return r.fulfill({ status: 204, headers: H });
    if (p.startsWith('/rest/v1/') && !p.includes('/rpc/')) return r.fulfill({ headers: H, json: [] });
    const adm = (q.headers().authorization || '').includes(jwt);
    try { return r.fulfill({ headers: H, json: chamar(p.replace('/rest/v1/rpc/', ''), q.postDataJSON() || {}, adm ? 'authenticated' : 'anon', adm && ADM) }); } catch (e) { const f = e.code === '42883'; return r.fulfill({ status: f ? 404 : 400, headers: H, json: { code: f ? 'PGRST202' : e.code, message: e.message } }); }
  });
  const erros = []; const pg = global.PG = await ctx.newPage(); pg.on('pageerror', (e) => erros.push(e.message));
  const U = ORIGEM + '/pops/', foto = (n) => pg.screenshot({ path: `${OUT}/${n}.png`, fullPage: true });
  const senha = async (u, s = 'segredo1') => { await pg.fill('#pUsu', u); await pg.fill('#pSen', s); await pg.click('#pEntrar'); };
  const texto = () => pg.locator('#ponto').innerText();

  // 1. Aparelho sem biometria: tudo como antes
  await pg.goto(U + '#ponto'); await senha('lia'); await pg.waitForSelector('#pSair'); chk('sem biometria: entra direto, sem convite nem botão', !(await pg.locator('#pBio').isVisible()));
  await pg.click('#pSair'); await pg.waitForSelector('#pLogin'); chk('sem biometria: login só com senha', await pg.locator('#bioEntrar').count() === 0);
  // 2. Aparelho com biometria
  const cdp = await ctx.newCDPSession(pg); await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  const dedo = (v) => cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: v });
  await senha('lia'); await pg.waitForSelector('#bioSim'); await foto('b1-convite'); chk('largura', await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await pg.click('#bioNao'); await pg.waitForSelector('#pBio:visible'); await foto('b2-ponto'); chk('"Agora não": segue para o ponto e deixa o botão', /Ativar a biometria/.test(await pg.locator('#pBio').innerText()));
  await pg.click('#pSair'); await senha('lia'); await pg.waitForSelector('#pSair'); chk('"Agora não": não pergunta de novo no login seguinte', true);
  await pg.click('#pBio'); await dedo(false); await pg.click('#bioSim'); await pg.waitForSelector('#bioMsg .alert'); chk('digital recusada: explica e nada é gravado', /não foi ativada/.test(await texto()) && sql('select count(*) from bio_credenciais') === '0');
  await dedo(true); await pg.click('#bioSim'); await pg.waitForSelector('#bioFim'); await foto('b3-ativada'); await pg.click('#bioFim'); await pg.waitForSelector('#pBio:visible'); chk('ativou', /Desativar/.test(await pg.locator('#pBio').innerText()) && sql('select count(*) from bio_credenciais') === '1');
  await pg.reload(); await pg.waitForSelector('#pSair'); chk('fechar e abrir: continua conectado', true);
  await pg.click('#pSair'); await pg.waitForSelector('#bioEntrar'); await foto('b4-login'); chk('login mostra a biometria e a senha', /Como Lia Teste/.test(await texto()) && await pg.locator('#pSen').isVisible());
  await dedo(false); await pg.click('#bioEntrar'); await pg.waitForSelector('#bioMsg .alert'); chk('digital errada não entra', /Não consegui ler sua biometria/.test(await texto()) && !(await pg.evaluate(() => localStorage.getItem('ara_ponto')))); await dedo(true);
  await pg.click('#bioEntrar'); await pg.waitForSelector('#pSair'); chk('entrou com a biometria', /Olá, Lia/.test(await texto()));
  // 3. Servidor: resposta repetida ou alterada
  chk('a mesma resposta não vale duas vezes', (await bio(ultimo)).erro === 'assinatura');
  const uso = (d) => chamar('bio_usar', { p_id: ultimo.resposta.id, p_area: 'ponto', p_contador: 0, p_desafio: d }, 'service_role').ok, agora = Date.now(); chk('aparelho sem contador (iPhone): cada desafio vale uma vez', uso(agora) && !uso(agora) && !uso(agora - 1)); sql('update bio_credenciais set contador = 2, ultimo_desafio = 0');
  const falso = JSON.parse(JSON.stringify(ultimo)); falso.resposta.response.signature = Buffer.from(Buffer.from(falso.resposta.response.signature, 'base64url').map((x, i) => (i === 12 ? x ^ 1 : x))).toString('base64url'); chk('assinatura alterada não vale', (await bio(falso)).erro === 'assinatura');
  chk('chave do ponto não abre a diretoria', (await bio({ ...ultimo, area: 'diretoria' })).erro === 'revogada');
  // 4. Fora do ar: a senha continua
  await pg.click('#pSair'); await pg.waitForSelector('#bioEntrar'); foraDoAr = true; await pg.reload(); await pg.waitForSelector('#bioEntrar'); await pg.click('#bioEntrar'); await pg.waitForSelector('#bioMsg .alert'); await senha('lia'); await pg.waitForSelector('#pSair'); chk('serviço fora do ar: entra com a senha', true); foraDoAr = false;
  // 5. Troca de senha pelo colaborador
  await pg.click('#pSenha'); await pg.fill('#pAtual', 'segredo1'); await pg.fill('#pNova', 'segredo2'); await pg.fill('#pNova2', 'segredo2'); await pg.click('#pSalvar'); await pg.waitForSelector('#pFim'); chk('trocou a senha: pede para ativar de novo', /ative a biometria de novo/.test(await texto()));
  await pg.click('#pFim'); await pg.click('#bioSim'); await pg.click('#bioFim'); await pg.click('#pSair'); await pg.click('#bioEntrar'); await pg.waitForSelector('#pSair'); chk('ativou de novo e entrou', true);
  // 6. Diretoria troca a senha, ou desativa: a biometria cai
  const lia = sql("select id from ponto_colaboradores where usuario='lia'"), salvar = (s, at) => chamar('ponto_salvar_colaborador', { p_id: lia, p_nome: 'Lia Teste', p_usuario: 'lia', p_senha: s, p_condominio: C1, p_ativo: at }, 'authenticated', ADM);
  await pg.click('#pSair'); await pg.waitForSelector('#bioEntrar'); salvar('segredo3', true); await pg.click('#bioEntrar'); await pg.waitForSelector('.bio .alert'); await foto('b5-senha-mudou'); chk('senha nova dada pela diretoria desliga a biometria', /foi desligada/.test(await texto()));
  await pg.evaluate(() => localStorage.removeItem('ara_bio_nao_ponto')); await senha('lia', 'segredo3'); await pg.click('#bioSim'); await pg.click('#bioFim'); await pg.click('#pSair'); await pg.waitForSelector('#bioEntrar'); salvar('', false); await pg.click('#bioEntrar'); await pg.waitForSelector('.bio .alert'); chk('colaborador desativado não entra com a biometria', !(await pg.evaluate(() => localStorage.getItem('ara_ponto')))); salvar('', true);
  // 7. Outra pessoa no mesmo celular
  await senha('lia', 'segredo3'); await pg.click('#bioSim'); await pg.click('#bioFim'); await pg.click('#pSair'); await senha('rui'); await pg.waitForSelector('#bioSim'); chk('outra pessoa: avisa de quem é a biometria', /entra como Lia Teste/.test(await texto())); await pg.click('#bioNao'); await pg.click('#pSair');
  // 8. Assistente de POPs usa o mesmo login
  await pg.goto(U + '#pops'); await pg.waitForSelector('#ponto #bioEntrar'); await foto('b6-pops'); await pg.click('#ponto #bioEntrar'); await pg.waitForSelector('#convSair'); chk('Assistente de POPs entra com a biometria', /Olá, Lia/.test(await pg.locator('#conv').innerText()));
  await pg.goto(U + '#ponto'); await pg.waitForSelector('#pBio:visible'); await pg.click('#pBio'); await pg.waitForFunction(() => /^Ativar/.test(document.querySelector('#pBio').innerText)); await pg.waitForTimeout(500); chk('desativar desliga no servidor', sql('select count(*) from bio_credenciais where revogada_em is null and usada_em is not null and senha_ref = (select bio_conta(\'ponto\',colaborador_id)->>\'ref\')') === '0');
  // 9. Diretoria
  const travado0 = async () => await pg.locator('#dTrava').isVisible() && await pg.locator('[data-aba]').count() === 0;
  const dir = async () => { await pg.fill('#dEmail', 'd@x.com'); await pg.fill('#dSenha', 'x'); await pg.click('#dEntrar'); };
  await pg.goto(U + '#diretoria-operacional'); await pg.waitForSelector('#dLogin'); await dir(); await pg.waitForSelector('#bioSim'); await pg.click('#bioSim'); await pg.click('#bioFim'); await pg.waitForSelector('#dBio:visible'); await foto('b7-painel'); chk('diretoria ativou', /Desativar/.test(await pg.locator('#dBio').innerText()));
  // 10. Diretoria: até 1 hora fora do app, entra direto; depois, o painel trava
  const app = (fora) => pg.evaluate((v) => { Object.defineProperty(document, 'hidden', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, fora);
  const fora = async (min) => { await app(true); await parado(pg, min); await app(false); }, livre = () => pg.waitForSelector('#dTrava', { state: 'detached' });
  const travado = async () => await pg.locator('#dTrava').isVisible() && !(await pg.locator('[data-aba]').first().isVisible());
  await pg.click('[data-aba=condominios]'); await pg.fill('#dNovoNome', 'Meio digitado'); const antes = codigos.size;
  await dedo(false); await fora(0); chk('saiu e voltou logo: não trava', await pg.locator('#dTrava').count() === 0); await fora(59); chk('59 minutos fora: não trava', await pg.locator('#dTrava').count() === 0); await fora(59); chk('usou no meio: a hora recomeça', await pg.locator('#dTrava').count() === 0 && await pg.inputValue('#dNovoNome') === 'Meio digitado');
  await fora(61); await pg.waitForSelector('#tBio:enabled'); await foto('b9-travado'); chk('61 minutos fora: trava, e digital errada não destrava', await travado());
  await pg.click('#tBio'); await pg.waitForSelector('#tMsg .alert'); chk('explica quando não consegue ler', await travado()); await fora(0); await pg.waitForSelector('#tBio:enabled'); chk('mexer ou sair com o painel travado não destrava', await travado()); await dedo(true); await pg.click('#tBio'); await livre(); chk('digital certa destrava sem perder o que estava na tela', await pg.inputValue('#dNovoNome') === 'Meio digitado' && codigos.size === antes);
  await fora(0); chk('depois de destravar, a hora recomeça', await pg.locator('#dTrava').count() === 0); await parado(pg, 61); await pg.keyboard.press('Shift'); await livre(); chk('ao travar, a biometria é pedida sozinha', true);
  await pg.evaluate(() => { location.hash = 'ponto'; }); await fora(61); await pg.waitForTimeout(500); chk('em outra tela não aparece bloqueio nem pede a digital', !(await pg.locator('#dTrava').isVisible()) && await pg.locator('#dTrava').count() === 1); await pg.evaluate(() => { location.hash = 'diretoria-operacional'; }); await livre(); await pg.waitForSelector('#dSair');
  await dedo(false); await pg.reload(); await pg.waitForSelector('#dSair'); chk('fechou e abriu antes de 1 hora: entra direto', await pg.locator('#dTrava').count() === 0);
  await pg.evaluate(() => { location.hash = 'diretoria'; }); await pg.waitForSelector('#dir .opcao'); await fora(61); await pg.click('.opcao[href="#diretoria-operacional"]'); await pg.waitForSelector('#tBio:enabled'); chk('1 hora parado na escolha de área: pede ao entrar', await travado0());
  await pg.reload(); await pg.waitForSelector('#tBio:enabled'); chk('fechar e abrir não pula o bloqueio', await travado0()); await pg.click('#tUsar'); await foto('b10-senha'); await pg.fill('#tSenha', 'errada'); await pg.click('#tEntrar'); await pg.waitForSelector('text=Senha incorreta'); chk('senha errada não destrava', await travado0()); await pg.fill('#tSenha', 'x'); await pg.click('#tEntrar'); await pg.waitForSelector('#dSair'); chk('destrava com a senha', true);
  await parado(pg, -120); await pg.reload(); await pg.waitForSelector('#tBio:enabled'); chk('relógio do celular atrasado não abre o painel', await travado0()); await dedo(true); await pg.click('#tBio'); await pg.waitForSelector('#dSair'); await dedo(false);
  await fora(61); await pg.waitForSelector('#tBio:enabled'); await pg.click('#tSair'); await pg.waitForSelector('#dLogin'); chk('dá para sair pela tela travada', !(await pg.locator('#dTrava').isVisible()) && await pg.evaluate(() => !localStorage.getItem('ara_dir_uso'))); await fora(61); chk('sem ninguém conectado, não trava', await pg.locator('#dLogin').isVisible()); await dedo(true); await pg.click('#bioEntrar'); await pg.waitForSelector('#dSair');
  await pg.click('#dSair'); await pg.waitForSelector('#bioEntrar'); await foto('b8-diretoria'); await pg.click('#bioEntrar'); await pg.waitForSelector('#dSair'); chk('diretoria entrou com a biometria', true);
  await pg.click('#dSair'); await pg.waitForSelector('#bioEntrar'); sql(`update auth.users set encrypted_password='outra'`); await pg.click('#bioEntrar'); await pg.waitForSelector('.bio .alert'); chk('diretoria: senha nova desliga a biometria', true); await dir(); await pg.waitForSelector('#bioSim'); await pg.click('#bioSim'); await pg.click('#bioFim'); await pg.click('#dSair'); await pg.waitForSelector('#bioEntrar'); sql(`delete from admins`); await pg.click('#bioEntrar'); await pg.waitForSelector('.bio .alert'); chk('quem sai da diretoria perde a biometria', sql("select count(*) from bio_credenciais where area='diretoria'") === '0');
  chk('sem erros de JavaScript', erros.length === 0); if (erros.length) console.log(erros);
  console.log(`\n${ok} ok, ${falhas} falhas`); fn.kill(); await b.close(); srv.close(); sbSrv.close(); process.exitCode = falhas ? 1 : 0;
})().catch(async (e) => { console.error(global.PG && (await global.PG.locator('body').innerText()).slice(0, 900)); console.error(log.slice(-1500)); console.error(e); fn.kill(); process.exit(1); });
