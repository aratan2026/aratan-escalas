// Teste de quem pode ver os POPs: visitante, colaborador, diretoria e sócio, com as funções SQL de verdade (Postgres local).
// Uso: sh teste-ponto.sh --so-criar && POPS_JSON=... node teste-acesso.cjs
const { chromium } = require('./destravado.cjs'); const { spawnSync } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.resolve(__dirname, '../../..'), PG = process.env.PONTO_PG || '/tmp/pontopg', OUT = '/tmp/ghtest'; fs.mkdirSync(OUT, { recursive: true });
const srv = http.createServer((q, s) => { let f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'Content-Type': /\.m?js$/.test(f) ? 'text/javascript' : f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); fs.createReadStream(f).pipe(s); }).listen(8774);
const parado = (p, min = 61) => p.evaluate((m) => { const u = JSON.parse(localStorage.getItem('ara_dir_uso') || '{}'); u.em -= m * 6e4; localStorage.setItem('ara_dir_uso', JSON.stringify(u)); }, min);   // último uso há tantos minutos
const sql = (t) => { const r = spawnSync('psql', ['-q', '-At', '-h', PG, '-p', '5544', '-U', 'postgres', '-d', 'ponto', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose'], { input: t, encoding: 'utf8', maxBuffer: 1e8 }); if (r.status) { const m = r.stderr.match(/ERROR:\s+(\w{5}): (.*)/) || [0, 'XX', r.stderr]; throw Object.assign(new Error(m[2]), { code: m[1] }); } return r.stdout.trim(); };
const ADM = '00000000-0000-0000-0000-00000000000a', C1 = '10000000-0000-0000-0000-000000000001';
const lit = (v) => (v === null || v === undefined ? 'null' : typeof v === 'object' ? `'${JSON.stringify(v).replace(/'/g, "''")}'` : typeof v === 'number' || typeof v === 'boolean' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = `${b64({ alg: 'HS256' })}.${b64({ sub: ADM, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.c2ln`;
let ok = 0, falhas = 0, offline = false; const chk = (n, c) => { console.log((c ? '✅ ' : '❌ ') + n); c ? ok++ : falhas++; };
(async () => {
  sql(`insert into auth.users values ('${ADM}','diretoria@aratan.com'); insert into admins values ('${ADM}','Dir'); insert into condominios (id,nome,latitude,longitude,raio_m) values ('${C1}','Residencial Jardins',-7.1195,-34.845,200);
    set request.jwt.claim.sub='${ADM}'; select ponto_salvar_colaborador(null,'Roberto Silva','roberto','segredo1','${C1}',true); select ponto_salvar_colaborador(null,'Ana <b>Lima</b>','ana','segredo1','${C1}',true);`);
  const b = await chromium.launch();
  const ctx = await b.newContext({ geolocation: { latitude: -7.11961, longitude: -34.845123, accuracy: 15 }, permissions: ['geolocation'], viewport: { width: 400, height: 860 }, acceptDownloads: true });
  const H = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' };
  await ctx.route('https://trnifuwkcrftwugjoprn.supabase.co/**', (r) => {
    const q = r.request(), p = new URL(q.url()).pathname; if (q.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: { ...H, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (offline) return r.abort();
    if (p === '/auth/v1/token') return r.fulfill({ headers: H, json: { access_token: jwt, refresh_token: 'rt', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user: { id: ADM, email: 'diretoria@aratan.com', aud: 'authenticated', role: 'authenticated' } } });
    if (p.startsWith('/auth')) return r.fulfill({ status: 204, headers: H });
    const adm = (q.headers().authorization || '').includes(jwt), papel = `set role ${adm ? 'authenticated' : 'anon'}; set request.jwt.claim.sub='${adm ? ADM : ''}';`;
    try {
      const fn = p.replace('/rest/v1/rpc/', ''), a = q.postDataJSON() || {};
      const s = sql(`${papel} select to_json(public.${fn}(${Object.entries(a).map(([k, v]) => `${k} => ${lit(v)}`).join(', ')}))`);
      return r.fulfill({ headers: H, json: s ? JSON.parse(s) : null });
    } catch (e) { const f = e.code === '42883'; return r.fulfill({ status: f ? 404 : 400, headers: H, json: { code: f ? 'PGRST202' : e.code, message: e.message } }); }
  });
  const pg = global.PG = await ctx.newPage(); const erros = []; pg.on('pageerror', (e) => erros.push(e.message));
  const U = 'http://localhost:8774/pops/', foto = (n) => pg.screenshot({ path: `${OUT}/${n}.png`, fullPage: true }), vis = (s) => pg.locator(s).isVisible();
  const { POPS, carregar } = require('./textos-teste.cjs');
  for (const a of ['supabase-leitura.sql', 'supabase-pops-login.sql']) sql(fs.readFileSync(path.join(__dirname, a), 'utf8'));
  carregar(sql); carregar(sql);
  const ler = (papel, sub, tk) => JSON.parse(sql(`set role ${papel}; set request.jwt.claim.sub='${sub}'; select pops_textos_ler(${lit(tk)})`));
  // 1. O que é público
  const publico = ['index.html', 'diretoria.js', 'sw.js'].map((f) => fs.readFileSync(path.join(RAIZ, 'pops', f), 'utf8')).join('\n');
  const frases = POPS.flatMap((p) => [p.objetivo, ...p.etapas.map((e) => e[1]), ...p.seguranca]);
  chk('nenhum texto de POP nos arquivos da página', frases.length > 100 && !frases.some((f) => publico.includes(f)));
  // 2. O banco
  chk('banco: sem login não entrega nada', !ler('anon', '', null).ok && !('pops' in ler('anon', '', 'inventado')));
  chk('banco: login que não é da diretoria não entrega', !ler('authenticated', '00000000-0000-0000-0000-0000000000ff', null).ok);
  chk('banco: diretoria recebe os 15', ler('authenticated', ADM, null).pops.length === 15);
  let direto = ''; try { sql('set role anon; select * from pops_textos'); } catch (e) { direto = e.code; } chk('banco: tabela fechada', direto === '42501');
  // 3. Visitante
  await pg.goto(U); await pg.waitForTimeout(400); await foto('a1-visitante');
  chk('visitante: vê os 5 cartões, nenhum é link', await pg.locator('#inicio .opcao:visible').count() === 5 && await pg.locator('#inicio .opcao[href]').count() === 0 && !(await vis('.dock')));
  const c = await pg.locator('#inicio .opcao').first().boundingBox(); await pg.mouse.click(c.x + 40, c.y + 30); await pg.waitForTimeout(200); chk('visitante: tocar no cartão não faz nada', !(await pg.evaluate(() => location.hash)));
  await pg.locator('#inicio .opcao').first().focus().catch(() => {}); chk('visitante: teclado também não', !(await pg.evaluate(() => document.activeElement.classList.contains('opcao'))));
  chk('visitante: só os botões de entrada', (await pg.locator('#inicio a[href]:visible').evaluateAll((l) => l.map((a) => a.getAttribute('href')).join())) === '#entrar,#diretoria');
  for (const h of ['#pops', '#leitura', '#ranking', '#profissionais', '#ponto']) { await pg.goto(U + h); await pg.waitForSelector('#pLogin'); chk(`visitante em ${h}: só o login`, !(await vis('#relato')) && !(await vis('.dock'))); }
  await pg.goto(U + '?relato=cheiro%20de%20gas'); await pg.waitForSelector('#pLogin'); chk('visitante com link de relato: só o login', !(await vis('#out')));
  await pg.goto(U + '#pops'); await foto('a2-login-pops');
  await pg.evaluate(() => localStorage.setItem('ara_ponto', 'inventado')); await pg.goto(U + '?x=1#pops'); await pg.waitForSelector('#pLogin'); chk('acesso inventado: banco recusa e volta ao login', /expirou/i.test(await pg.locator('#ponto').innerText()) && await pg.evaluate(() => POPS.length === 0 && !localStorage.getItem('ara_ponto')));
  await pg.evaluate(() => localStorage.setItem('aratan-pops-diretoria', JSON.stringify({ access_token: 'x', expires_at: 9e9, user: { app_metadata: { papel: 'socio' } } }))); await pg.goto(U + '?x=2#pops'); await pg.waitForSelector('#pLogin'); chk('sócio investidor não abre os POPs', true); await pg.evaluate(() => localStorage.clear());
  // 4. Colaborador
  const entrar = async () => { await pg.fill('#pUsu', 'roberto'); await pg.fill('#pSen', 'segredo1'); await pg.click('#pEntrar'); await pg.waitForTimeout(700); const n = pg.locator('#bioNao'); if (await n.count()) await n.click(); };
  await pg.goto(U + '?x=3'); await pg.click('a[href="#entrar"]'); await entrar(); await pg.waitForSelector('#inicio .opcao[href="#pops"]'); await foto('a3-colaborador');
  chk('colaborador: volta ao início com tudo liberado', await pg.locator('#inicio .opcao[href]').count() === 5 && await vis('.dock') && !(await vis('.entrada')));
  await pg.click('.opcao[href="#pops"]'); await pg.waitForSelector('#relato'); await pg.fill('#relato', 'Cheiro de gás forte no hall do bloco B'); await pg.click('#btn'); await pg.waitForSelector('#pop'); chk('colaborador: POP indicado com o texto', (await pg.locator('#pop').innerText()).includes(POPS.find((p) => p.code === 'POP-ARA-006').etapas[0][1])); await pg.fill('#relato', 'Morador bêbado e agressivo brigando com faca, vítima desmaiou, incêndio no hall'); await pg.click('#btn'); await pg.waitForSelector('.emerg'); chk('orientações de risco e de abordagem chegam do banco', /Primeiro passo de teste/.test(await pg.locator('.emerg').innerText()) && /abordagem de teste/.test(await pg.locator('.abord').innerText())); chk('lista com os 15', /15 POPs/.test(await pg.textContent('#todosN')) && await pg.locator('#todos li').count() === 15); await foto('a4-pop');
  offline = true; await pg.reload(); await pg.waitForSelector('#relato'); await pg.fill('#relato', 'Cheiro de gás forte no hall'); await pg.click('#btn'); await pg.waitForSelector('#pop'); chk('sem internet: quem já entrou ainda consulta', true); offline = false;
  await pg.goto(U + '?relato=cheiro%20de%20gas%20no%20hall'); await pg.waitForSelector('#pop'); chk('link com relato funciona para quem entrou', true);
  await pg.goto(U + '#pops'); await pg.waitForSelector('#convSair'); await pg.click('#convSair'); await pg.waitForSelector('#pLogin'); chk('saiu: textos apagados do aparelho', await pg.evaluate(() => POPS.length === 0 && !localStorage.getItem('ara_pops') && !document.getElementById('out').innerHTML));
  await pg.goto(U + '?x=4#pops'); await entrar(); await pg.waitForSelector('#relato:visible'); chk('entrou pelo login dos POPs: abre direto', true);
  sql("update ponto_colaboradores set ativo = false where usuario = 'roberto'"); await pg.reload(); await pg.waitForSelector('#pLogin'); chk('colaborador desativado perde os POPs', !(await pg.evaluate(() => localStorage.getItem('ara_pops'))));
  // 5. Diretoria
  await pg.goto(U + '?x=5'); await pg.click('.entrada a[href="#diretoria"]'); await pg.click('#dir .opcao[href="#diretoria-operacional"]'); await pg.fill('#dEmail', 'd@x.com'); await pg.fill('#dSenha', 'x'); await pg.click('#dEntrar'); await pg.waitForTimeout(700); const n = pg.locator('#bioNao'); if (await n.count()) await n.click();
  await pg.waitForSelector('[data-aba=leitura]'); await pg.click('#btnDir'); await pg.waitForSelector('#inicio .opcao[href="#pops"]'); await pg.click('.opcao[href="#pops"]'); await pg.waitForSelector('#relato:visible'); await pg.waitForFunction(() => POPS.length === 15); chk('diretoria: abre os POPs', true);
  await parado(pg); await pg.goto(U + '#diretoria-operacional'); await pg.reload(); await pg.fill('#tSenha', 'x'); await pg.click('#tEntrar'); await pg.waitForSelector('#dSair'); await pg.click('#dSair'); await pg.waitForSelector('#dLogin'); await pg.goto(U + '#'); await pg.waitForTimeout(300); chk('diretoria saiu: início travado e textos apagados', await pg.locator('#inicio .opcao[href]').count() === 0 && !(await pg.evaluate(() => localStorage.getItem('ara_pops'))));
  // 6. Quem está conectado, na tela inicial
  await pg.goto(U + '#diretoria-operacional'); await pg.fill('#dEmail', 'd@x.com'); await pg.fill('#dSenha', 'x'); await pg.click('#dEntrar'); await pg.waitForTimeout(700); if (await n.count()) await n.click(); await pg.waitForSelector('#dSair');
  await pg.goto(U + '?x=6'); await pg.waitForSelector('#quemSair'); await pg.waitForTimeout(400); await foto('a5-conectado'); await pg.screenshot({ path: `${OUT}/a6-dobra.png` }); chk('início diz quem entrou e o botão muda', /entrou como Diretoria \(diretoria@aratan/.test(await pg.locator('#quem').innerText()) && /Painel da Diretoria/.test(await pg.locator('#btnDir').innerText()));
  await pg.click('#quemSair'); await pg.waitForSelector('body.visitante'); chk('sair pelo início trava tudo', await pg.locator('#inicio .opcao[href]').count() === 0 && !(await vis('#quem')) && /Login da Diretoria/.test(await pg.locator('#btnDir').innerText()) && !(await pg.evaluate(() => localStorage.getItem('aratan-pops-diretoria') || localStorage.getItem('ara_pops'))));
  await pg.click('.entrada a[href="#diretoria"]'); await pg.click('#dir .opcao[href="#diretoria-operacional"]'); await pg.waitForSelector('#dLogin'); chk('depois de sair, o painel pede a senha', true);
  sql("update ponto_colaboradores set ativo = true where usuario = 'roberto'; delete from ponto_sessoes"); await pg.goto(U + '?x=7#entrar'); await entrar(); await pg.waitForSelector('#quemSair'); chk('entrou: há um acesso no banco', sql('select count(*) from ponto_sessoes') === '1'); chk('colaborador vê o próprio nome', /entrou como (Roberto Silva|roberto)/.test(await pg.locator('#quem').innerText())); await pg.click('#quemSair'); await pg.waitForSelector('body.visitante'); await pg.waitForTimeout(600); chk('colaborador sai pelo início e o acesso é encerrado no banco', sql('select count(*) from ponto_sessoes') === '0');
  chk('não estoura a largura', await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  chk('sem erros de JavaScript', erros.length === 0); if (erros.length) console.log(erros);
  console.log(`\n${ok} ok, ${falhas} falhas`); await b.close(); srv.close(); process.exitCode = falhas ? 1 : 0;
})().catch((e) => { console.error(e); process.exit(1); });
