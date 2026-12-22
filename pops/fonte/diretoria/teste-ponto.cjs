// Teste do ponto no navegador, com câmera e GPS simulados e as funções SQL de verdade (Postgres local).
// Uso: sh teste-ponto.sh --so-criar && node teste-ponto.cjs
const { chromium } = require('playwright'); const { spawnSync } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.resolve(__dirname, '../../..'), PG = process.env.PONTO_PG || '/tmp/pontopg', OUT = '/tmp/ghtest'; fs.mkdirSync(OUT, { recursive: true });
const srv = http.createServer((q, s) => { let f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'Content-Type': /\.m?js$/.test(f) ? 'text/javascript' : f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); fs.createReadStream(f).pipe(s); }).listen(8766);
const sql = (t) => { const r = spawnSync('psql', ['-q', '-At', '-h', PG, '-p', '5544', '-U', 'postgres', '-d', 'ponto', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose'], { input: t, encoding: 'utf8' }); if (r.status) { const m = r.stderr.match(/ERROR:\s+(\w{5}): (.*)/) || [0, 'XX', r.stderr]; throw Object.assign(new Error(m[2]), { code: m[1] }); } return r.stdout.trim(); };
const ADM = '00000000-0000-0000-0000-00000000000a', C1 = '10000000-0000-0000-0000-000000000001';
const lit = (v) => (v === null || v === undefined ? 'null' : typeof v === 'object' ? `'${JSON.stringify(v)}'` : typeof v === 'number' || typeof v === 'boolean' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = `${b64({ alg: 'HS256' })}.${b64({ sub: ADM, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.c2ln`;
let ok = 0, falhas = 0, offline = false; const chk = (n, c) => { console.log((c ? '✅ ' : '❌ ') + n); c ? ok++ : falhas++; };
(async () => {
  sql(`insert into auth.users values ('${ADM}','d@x'); insert into admins values ('${ADM}','Dir'); insert into condominios (id,nome,latitude,longitude,raio_m) values ('${C1}','Residencial Jardins',-7.1195,-34.845,200);`);
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const ctx = await b.newContext({ geolocation: { latitude: -7.21001, longitude: -34.84512, accuracy: 15 }, permissions: ['geolocation', 'camera'], viewport: { width: 400, height: 860 }, acceptDownloads: true });
  const H = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' };
  await ctx.route('https://trnifuwkcrftwugjoprn.supabase.co/**', (r) => {
    const q = r.request(), p = new URL(q.url()).pathname; if (q.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: { ...H, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (offline) return r.abort();
    if (p === '/auth/v1/token') return r.fulfill({ headers: H, json: { access_token: jwt, refresh_token: 'rt', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user: { id: ADM, email: 'diretoria@aratan.com', aud: 'authenticated', role: 'authenticated' } } });
    if (p.startsWith('/auth')) return r.fulfill({ status: 204, headers: H });
    const adm = (q.headers().authorization || '').includes(jwt), papel = `set role ${adm ? 'authenticated' : 'anon'}; set request.jwt.claim.sub='${adm ? ADM : ''}';`;
    try {
      if (p === '/rest/v1/condominios') return r.fulfill({ headers: H, json: JSON.parse(sql(`${papel} select json_agg(c) from condominios c`)) });
      if (p === '/rest/v1/documentos') return r.fulfill({ headers: H, json: [] });
      if (p.endsWith('ponto_registrar')) sql("update ponto_fotos set foto_hash = gen_random_uuid()"); // a câmera simulada repete quadros
      const fn = p.replace('/rest/v1/rpc/', ''), a = q.postDataJSON() || {};
      const s = sql(`${papel} select to_json(public.${fn}(${Object.entries(a).map(([k, v]) => `${k} => ${lit(v)}`).join(', ')}))`);
      return r.fulfill({ headers: H, json: s ? JSON.parse(s) : null });
    } catch (e) { return r.fulfill({ status: 400, headers: H, json: { code: e.code, message: e.message } }); }
  });
  const pg = global.PG = await ctx.newPage(); const erros = []; pg.on('pageerror', (e) => erros.push(e.message));
  const foto = (n) => pg.screenshot({ path: `${OUT}/${n}.png`, fullPage: true });
  await pg.goto('http://localhost:8766/pops/'); await foto('p1-inicio');
  // Diretoria cadastra o Roberto
  await pg.click('#btnDir'); await pg.fill('#dEmail', 'd@x.com'); await pg.fill('#dSenha', 'x'); await pg.click('#dEntrar');
  await pg.waitForSelector('text=Nenhum registro nesse período'); chk('diretoria entra na aba de registros', true);
  await pg.click('[data-aba=colaboradores]'); const f = pg.locator('.cForm').first();
  await f.locator('[name=nome]').fill('Roberto <b>Silva</b>'); await f.locator('[name=usuario]').fill('Roberto'); await f.locator('[name=senha]').fill('segredo1'); await f.locator('[name=condo]').selectOption(C1); await f.locator('button').click();
  await pg.waitForSelector('.alert.green'); chk('cadastra colaborador (e escapa HTML)', /Roberto <b>/.test(await pg.locator('.cItem summary').textContent())); await foto('p2-colaboradores');
  // Colaborador
  await pg.goto('http://localhost:8766/pops/'); await pg.click('.opcao[href="#ponto"]');
  await pg.fill('#pUsu', 'roberto'); await pg.fill('#pSen', 'errada'); await pg.click('#pEntrar'); await pg.waitForSelector('#ponto .alert'); chk('senha errada avisa', /incorretos/.test(await pg.locator('#ponto').textContent()));
  await pg.fill('#pSen', 'segredo1'); await pg.click('#pEntrar'); await pg.waitForSelector('[data-ponto=entrada].p-grande'); chk('entra e sugere Entrada', true); await foto('p3-ponto');
  await pg.click('[data-ponto=entrada]'); await pg.waitForSelector('#pDeNovo', { timeout: 9000 }); chk('fora do condomínio: bloqueia antes da câmera', /fora da área/.test(await pg.locator('#ponto').textContent()) && sql('select count(*) from ponto_registros') === '0'); await foto('p4-fora');
  await ctx.setGeolocation({ latitude: -7.11961, longitude: -34.845123, accuracy: 15 });
  await pg.click('#pDeNovo'); await pg.waitForSelector('text=não está confiável', { timeout: 9000 }); chk('GPS falso que "teleporta" é bloqueado', true);
  sql("update ponto_recusas set momento = momento - interval '1 day'");
  const marcar = async (t, n) => { await pg.click(`[data-ponto=${t}]`); await pg.waitForSelector('#pFoto', { timeout: 9000 }); await pg.waitForFunction(() => document.getElementById('pVid').videoWidth > 0); await pg.click('#pFoto'); if (n) await foto(n); await pg.click('#pOk'); };
  await pg.click('#pVoltar'); await pg.waitForSelector('[data-ponto=entrada]');
  await marcar('entrada', 'p5-selfie'); await pg.waitForSelector('#pFim', { timeout: 9000 }); chk('registra entrada com selfie e GPS', sql('select count(*) from ponto_fotos') === '1'); await foto('p6-ok');
  chk('câmera desligada depois', await pg.evaluate(() => PONTO.stream === null)); await pg.click('#pFim');
  await pg.waitForSelector('[data-ponto=almoco_saida].p-grande'); 
  offline = false; await pg.click('[data-ponto=almoco_saida]'); await pg.waitForSelector('#pFoto', { timeout: 9000 }); await pg.waitForFunction(() => document.getElementById('pVid').videoWidth > 0); await pg.click('#pFoto'); offline = true; await pg.click('#pOk');
  await pg.waitForSelector('text=Sem internet', { timeout: 9000 }); offline = false; await pg.click('#pDeNovo'); await pg.waitForSelector('#pFim', { timeout: 9000 }); chk('sem internet avisa e reaproveita a selfie', sql('select count(*) from ponto_registros') === '2'); await pg.click('#pFim');
  for (const t of ['almoco_volta', 'saida']) { await pg.waitForSelector(`[data-ponto=${t}].p-grande`); await marcar(t); await pg.waitForSelector('#pFim', { timeout: 9000 }); await pg.click('#pFim'); }
  await pg.waitForSelector('[data-ponto=entrada].p-grande'); chk('quatro marcações na mesma jornada', sql('select count(*), count(distinct jornada) from ponto_registros') === '4|1'); await foto('p7-historico');
  sql("update ponto_registros set momento = momento - case tipo when 'entrada' then interval '9 hours' when 'almoco_saida' then interval '5 hours' when 'almoco_volta' then interval '4 hours' else interval '0' end");
  // Diretoria consulta
  await pg.goto('http://localhost:8766/pops/#diretoria'); await pg.waitForSelector('.rJ'); chk('jornada completa com 8h trabalhadas', /Completa/.test(await pg.locator('.rJ').textContent()) && /8h00|7h59/.test(await pg.locator('.rJ').textContent()));
  await pg.locator('.rM button').first().click(); await pg.waitForSelector('.rImg img'); await pg.waitForTimeout(200); chk('diretoria vê a selfie', await pg.evaluate(() => document.querySelector('.rImg img').naturalWidth > 100)); await foto('p8-registros');
  const [d] = await Promise.all([pg.waitForEvent('download'), pg.click('.rCsv')]); chk('baixa a planilha', /Roberto/.test(fs.readFileSync(await d.path(), 'utf8')));
  await pg.click('[data-aba=avisos]'); await pg.waitForSelector('text=Possível GPS falso'); chk('avisos mostram as tentativas barradas', /fora da área/.test(await pg.locator('#dir').textContent())); await foto('p9-avisos');
  chk('não estoura a largura do celular', await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  // Banco ainda sem o ponto: mensagem clara
  await ctx.route('**/rpc/ponto_*', (r) => r.fulfill({ status: 404, headers: H, json: { code: 'PGRST202', message: 'x' } }));
  await pg.click('[data-aba=registros]'); await pg.waitForSelector('text=Falta ativar o ponto'); chk('avisa quando falta ativar o banco', true);
  chk('sem erros de JavaScript', erros.length === 0); if (erros.length) console.log(erros);
  console.log(`\n${ok} ok, ${falhas} falhas`); await b.close(); srv.close(); process.exitCode = falhas ? 1 : 0;
})().catch(async (e) => { console.error(global.PG && await global.PG.locator('#ponto').textContent()); console.error(e); process.exit(1); });
