// Teste da leitura diária no navegador, com as funções SQL de verdade (Postgres local).
// Uso: sh teste-ponto.sh --so-criar && node teste-leitura.cjs
const { chromium } = require('./destravado.cjs'); const { spawnSync } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.resolve(__dirname, '../../..'), PG = process.env.PONTO_PG || '/tmp/pontopg', OUT = '/tmp/ghtest'; fs.mkdirSync(OUT, { recursive: true });
const srv = http.createServer((q, s) => { let f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'Content-Type': /\.m?js$/.test(f) ? 'text/javascript' : f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); fs.createReadStream(f).pipe(s); }).listen(8767);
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
  const U = 'http://localhost:8767/pops/', foto = (n, full = true) => pg.screenshot({ path: `${OUT}/${n}.png`, fullPage: full }), txt = (s) => pg.locator(s).textContent();
  const entrar = async () => { await pg.fill('#pUsu', 'roberto'); await pg.fill('#pSen', 'segredo1'); await pg.click('#pEntrar'); };
  // Banco ainda sem a leitura: nada quebra
  await pg.goto(U + '#leitura'); await entrar(); await pg.waitForSelector('text=ainda está sendo ativada'); chk('sem o banco: avisa e não quebra', true);
  await pg.goto(U + '#ponto'); await pg.waitForSelector('[data-ponto=entrada].p-grande'); await pg.waitForTimeout(400); chk('sem o banco: ponto segue normal, sem lembrete', (await pg.locator('#pLeitura .alert').count()) === 0);
  spawnSync('psql', ['-q', '-h', PG, '-p', '5544', '-U', 'postgres', '-d', 'ponto', '-f', path.join(__dirname, 'supabase-leitura.sql'), '-f', path.join(__dirname, 'supabase-leitura.sql')]);
  require('./textos-teste.cjs').carregar(sql);
  await pg.goto(U + '#leitura'); await pg.reload(); await pg.waitForSelector('text=ainda não liberou'); chk('antes da aprovação não cobra leitura', true);
  // Diretoria aprova
  await pg.goto(U + '#diretoria-operacional'); await pg.fill('#dEmail', 'd@x.com'); await pg.fill('#dSenha', 'x'); await pg.click('#dEntrar'); await pg.click('[data-aba=leitura]');
  await pg.waitForSelector('.lLib'); chk('botão de liberar exige conferência', await pg.locator('.lLib').isDisabled()); await foto('l1-liberar');
  await pg.check('.lConf'); await pg.click('.lLib'); await pg.waitForSelector('text=0 de 2 leram'); chk('libera os 15 POPs', sql('select count(*) from leitura_versoes where vigente') === '15');
  // Colaborador
  await pg.goto(U); await pg.waitForSelector('#opLeitura.l-pend'); await foto('l2-inicio');
  await pg.click('.opcao[href="#ponto"]'); await pg.waitForSelector('#pLeitura .alert'); chk('ponto mostra o lembrete e continua liberado', await pg.locator('[data-ponto=entrada]').isEnabled());
  await pg.click('[data-ponto=entrada]'); await pg.waitForSelector('#pOk', { timeout: 9000 }); await pg.click('#pOk'); await pg.waitForSelector('#pFim', { timeout: 9000 }); await pg.waitForSelector('#pLeitura .alert'); chk('bateu a entrada: chama para o POP do dia', true); await foto('l3-ponto');
  await pg.click('#pLeitura a'); await pg.waitForSelector('#lOk'); chk('começa pelo POP de emergências', /POP-ARA-006/.test(await txt('#ponto .code'))); await foto('l4-leitura', false);
  chk('ciente travado no começo', await pg.locator('#lOk').isDisabled() && await pg.locator('#lLi').isDisabled());
  await pg.evaluate(() => document.getElementById('lFim').scrollIntoView()); await pg.waitForTimeout(700); chk('rolar rápido até o fim não libera', await pg.locator('#lLi').isDisabled()); await foto('l5-espera', false);
  await pg.evaluate(() => { const d = Date.now; Date.now = () => d() + 200000; }); await pg.waitForTimeout(700); await pg.check('#lLi'); await pg.click('#lOk');
  await pg.waitForSelector('#lErro'); chk('adiantar o relógio do celular não engana o servidor', /com calma/.test(await txt('#lErro')) && sql('select count(*) from leitura_cientes') === '0');
  sql("update leitura_pendentes set aberto_em = now() - interval '4 minutes'"); await pg.evaluate(() => { const d = Date.now; Date.now = () => d() + 200000; }); await pg.waitForTimeout(700);
  if (!(await pg.isChecked('#lLi'))) await pg.check('#lLi');
  offline = true; await pg.click('#lOk'); await pg.waitForTimeout(900); chk('sem internet: adiantar o relógio também não libera', /com calma/.test(await txt('#lErro')));
  await pg.evaluate(() => { const p = performance.now.bind(performance), d = Date.now; performance.now = () => p() + 4e5; Date.now = () => d() + 2e5; }); await pg.waitForTimeout(700); if (!(await pg.isChecked('#lLi'))) await pg.check('#lLi'); await pg.click('#lOk');
  await pg.waitForSelector('text=Guardado neste celular'); chk('sem internet guarda o ciente no celular', sql('select count(*) from leitura_cientes') === '0'); await foto('l6-guardado');
  offline = false; await pg.evaluate(() => window.dispatchEvent(new Event('online'))); await pg.waitForTimeout(1500); chk('internet voltou: grava o ciente sozinho', sql("select code, ciclo, nome, declaracao like '%sem internet%' from leitura_cientes") === 'POP-ARA-006|1|Roberto Silva|t'); await foto('l6-feito');
  await pg.click('#btnDir'); await pg.waitForTimeout(400); chk('início sem pendência', (await pg.locator('#opLeitura.l-pend').count()) === 0);
  // Diretoria consulta
  await parado(pg); await pg.goto(U + '#diretoria-operacional'); await pg.reload(); await pg.fill('#tSenha', 'x'); await pg.click('#tEntrar'); await pg.click('[data-aba=leitura]'); await pg.waitForSelector('text=1 de 2 leram'); chk('nome com HTML é escapado', /Ana <b>/.test(await txt('.lHoje'))); await foto('l7-diretoria');
  chk('não estoura a largura', await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const [d] = await Promise.all([pg.waitForEvent('download'), pg.click('.lCsv')]); chk('planilha', /POP-ARA-006/.test(fs.readFileSync(await d.path(), 'utf8')));
  await pg.click('[data-compr]'); await pg.waitForSelector('#compr'); chk('comprovante íntegro e com o texto', !/não confere/.test(await txt('#compr')) && /Proteger a própria integridade/.test(await txt('#compr'))); await foto('l8-comprovante', false);
  await pg.pdf({ path: `${OUT}/comprovante.pdf`, preferCSSPageSize: true, printBackground: false });
  await pg.click('[data-fecha]'); chk('fecha o comprovante', (await pg.locator('#compr').count()) === 0);
  chk('sem erros de JavaScript', erros.length === 0); if (erros.length) console.log(erros);
  console.log(`\n${ok} ok, ${falhas} falhas`); await b.close(); srv.close(); process.exitCode = falhas ? 1 : 0;
})().catch(async (e) => { console.error(global.PG && (await global.PG.locator('body').innerText()).slice(0, 1500)); console.error(e); process.exit(1); });
