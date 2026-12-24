// Teste da provinha e do ranking no navegador, com as funções SQL de verdade (Postgres local).
// Uso: sh teste-ponto.sh --so-criar && node teste-provinha.cjs
const { chromium } = require('playwright'); const { spawnSync } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.resolve(__dirname, '../../..'), PG = process.env.PONTO_PG || '/tmp/pontopg', OUT = '/tmp/ghtest'; fs.mkdirSync(OUT, { recursive: true });
const srv = http.createServer((q, s) => { let f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'Content-Type': /\.m?js$/.test(f) ? 'text/javascript' : f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); fs.createReadStream(f).pipe(s); }).listen(8769);
const sql = (t) => { const r = spawnSync('psql', ['-q', '-At', '-h', PG, '-p', '5544', '-U', 'postgres', '-d', 'ponto', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose'], { input: t, encoding: 'utf8', maxBuffer: 1e8 }); if (r.status) { const m = r.stderr.match(/ERROR:\s+(\w{5}): (.*)/) || [0, 'XX', r.stderr]; throw Object.assign(new Error(m[2]), { code: m[1] }); } return r.stdout.trim(); };
const ADM = '00000000-0000-0000-0000-00000000000a', C1 = '10000000-0000-0000-0000-000000000001';
const lit = (v) => (v === null || v === undefined ? 'null' : typeof v === 'object' ? `'${JSON.stringify(v).replace(/'/g, "''")}'` : typeof v === 'number' || typeof v === 'boolean' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = `${b64({ alg: 'HS256' })}.${b64({ sub: ADM, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.c2ln`;
let ok = 0, falhas = 0, offline = false; const chk = (n, c) => { console.log((c ? '✅ ' : '❌ ') + n); c ? ok++ : falhas++; };
(async () => {
  for (const f of ['supabase-leitura.sql', 'supabase-provinha.sql']) sql(fs.readFileSync(path.join(__dirname, f), 'utf8'));
  // Perguntas de mentira: as verdadeiras ficam só no banco. PERGUNTAS_SQL=arquivo usa a carga real.
  const POPS = JSON.parse(fs.readFileSync(path.join(__dirname, '../pops.json'), 'utf8')), C2 = '10000000-0000-0000-0000-000000000002';
  sql(`insert into auth.users values ('${ADM}','diretoria@aratan.com'); insert into admins values ('${ADM}','Dir'); insert into condominios (id,nome,latitude,longitude,raio_m) values ('${C1}','Residencial Jardins',-7.1195,-34.845,200),('${C2}','Edifício Atlântico Norte',-7.1195,-34.845,200);
    set request.jwt.claim.sub='${ADM}'; ${[['Roberto Silva', 'roberto', C1], ['Ana <b>Lima</b>', 'ana', C1], ['Maria Aparecida dos Santos Oliveira', 'maria', C2], ['João Pedro', 'joao', C2]].map(([n, u, c]) => `select ponto_salvar_colaborador(null,'${n}','${u}','segredo1','${c}',true);`).join('')} select leitura_liberar('${JSON.stringify(POPS).replace(/'/g, "''")}');`);
  sql(process.env.PERGUNTAS_SQL ? fs.readFileSync(process.env.PERGUNTAS_SQL, 'utf8') : "insert into prova_perguntas (code,pergunta,certa,erradas,explicacao,texto_hash) select v.code,'Pergunta de teste '||g||'?','Certa',array['Errada um','Errada dois','Errada três'],'Explicação.',v.hash from leitura_versoes v, generate_series(1,10) g");
  // Leitura e nota de outras pessoas, direto no banco
  const fazer = (u, certas) => sql(`do $$ declare tk text := ponto_entrar('${u}','segredo1')->>'token'; a jsonb; r jsonb; begin a := leitura_abrir(tk); update leitura_pendentes set aberto_em = now() - interval '4 minutes'; perform leitura_ciente(tk,(a->>'versao_id')::bigint,'x'); a := prova_abrir(tk);
    select jsonb_agg(case when n <= ${certas} then (e->>'certa')::int else ((e->>'certa')::int + 1) % 4 end order by n) into r from prova_provas p, jsonb_array_elements(p.questoes) with ordinality x(e, n) where p.id = (a->>'prova')::bigint; perform prova_corrigir(tk,(a->>'prova')::bigint,r); end $$`);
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
  const U = 'http://localhost:8769/pops/', foto = (n, full = true) => pg.screenshot({ path: `${OUT}/${n}.png`, fullPage: full }), txt = (s) => pg.locator(s).textContent();
  const largura = () => pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  fazer('ana', 4); fazer('maria', 5);
  await pg.goto(U + '#ranking'); await pg.waitForSelector('text=Entre para ver o ranking'); await pg.fill('#pUsu', 'roberto'); await pg.fill('#pSen', 'segredo1'); await pg.click('#pEntrar'); await pg.waitForSelector('.rk li'); chk('ranking sem provinha feita', /Faça a provinha de hoje/.test(await txt('#ponto h1')));
  await pg.goto(U + '#leitura'); await pg.waitForSelector('#lOk'); const cod = await txt('#ponto .code'); chk('POP diferente do da colega', cod !== sql("select code from leitura_cientes where usuario='ana'"));
  sql("update leitura_pendentes set aberto_em = now() - interval '4 minutes'"); await pg.evaluate(() => { const d = Date.now; Date.now = () => d() + 200000; document.getElementById('lFim').scrollIntoView(); }); await pg.waitForTimeout(700); await pg.check('#lLi'); await pg.click('#lOk');
  await pg.waitForSelector('#pvIr'); await foto('v1-ciente');
  await pg.goto(U); await pg.waitForSelector('#opLeitura.l-pend'); chk('início lembra da provinha', /provinha/.test(await txt('#opLeitura'))); await foto('v2-inicio');
  await pg.goto(U + '#ponto'); await pg.waitForSelector('#pLeitura .alert'); chk('ponto lembra da provinha', /provinha/.test(await txt('#pLeitura')));
  await pg.click('#pLeitura a'); await pg.click('#pvIr'); await pg.waitForSelector('#pvForm'); chk('5 perguntas, corrigir travado', (await pg.locator('.pv-q').count()) === 5 && await pg.locator('#pvOk').isDisabled()); await foto('v3-prova'); chk('largura da provinha', await largura());
  const certas = JSON.parse(sql("select jsonb_agg((e->>'certa')::int order by n) from prova_provas p, jsonb_array_elements(p.questoes) with ordinality x(e,n) where corrigida_em is null"));
  const marcar = (i, v) => pg.locator(`[name=q${i}][value="${v}"]`).check();
  for (let i = 0; i < 3; i++) await marcar(i, certas[i]);
  await pg.reload(); await pg.click('#pvIr'); await pg.waitForSelector('#pvForm'); chk('recarregar mantém as respostas', /Faltam 2/.test(await txt('#pvFalta')));
  await marcar(3, certas[3]); await marcar(4, (certas[4] + 1) % 4); await foto('v4-marcada', false);
  offline = true; await pg.click('#pvOk'); await pg.waitForSelector('#pvErro >> text=Sem internet'); offline = false; chk('sem internet não perde as respostas', await pg.locator('#pvOk').isEnabled());
  await pg.click('#pvOk'); await pg.waitForSelector('.pv-nota'); chk('nota 40, uma errada marcada', /40/.test(await txt('.pv-nota')) && (await pg.locator('.errada').count()) === 1 && (await pg.locator('.certa').count()) === 5); await foto('v5-resultado');
  await pg.click('a[href="#ranking"].primary'); await pg.waitForSelector('.rk li'); await foto('v6-ranking'); chk('empate divide o lugar; nome com HTML escapado', (await pg.locator('.rk li.p2').count()) === 2 && /Ana <b>/.test(await txt('.rk'))); chk('largura do ranking', await largura());
  chk('abre em Hoje, só quem fez', (await pg.locator('.rk li').count()) === 3 && /Ranking de hoje/.test(await txt('#ponto')));
  await pg.click('[data-rk=geral]'); chk('geral mostra todos', (await pg.locator('.rk li').count()) === 4 && /Ranking geral da Aratan/.test(await txt('#ponto'))); await foto('v7-geral');
  for (const k of ['semana', 'mes']) { await pg.click(`[data-rk=${k}]`); chk('aba ' + k, (await pg.locator('.rk li').count()) === 3); }
  chk('frase para cada nota, sem erro', await pg.evaluate(() => [0, 1, 2, 3, 4, 5].every(n => [1, 2, 3].every(p => provaFrase({ acertos: n, total: 5, prova: p }).length === 2)) && /Parabéns|máxima|100%/.test(provaFrase({ acertos: 5, total: 5, prova: 3 })[0])));
  await pg.evaluate(() => provaResultado({ pontos: 90, resultado: { prova: 3, code: 'POP-ARA-006', acertos: 5, total: 5, pontos: 50, questoes: [] } })); await foto('v11-parabens', false);
  await pg.goto(U + '#leitura'); await pg.waitForSelector('text=Provinha feita'); chk('não oferece de novo', (await pg.locator('#pvIr').count()) === 0); await foto('v8-feita');
  await pg.goto(U + '#diretoria'); await pg.fill('#dEmail', 'd@x.com'); await pg.fill('#dSenha', 'x'); await pg.click('#dEntrar'); await pg.click('[data-aba=provas]'); await pg.waitForSelector('.vPerg details'); await foto('v9-diretoria'); chk('largura da diretoria', await largura());
  await pg.click('.vPerg > details >> nth=0 >> summary >> nth=0'); await pg.click('.vPerg .cItem >> nth=0 >> summary'); await pg.locator('.vEd [name=p]').first().fill('Pergunta editada?'); await foto('v10-editar', false); await pg.locator('.vEd button').first().click(); await pg.waitForSelector('text=Pergunta salva'); chk('edita a pergunta', sql("select count(*) from prova_perguntas where pergunta='Pergunta editada?'") === '1');
  chk('sem erros de JavaScript', erros.length === 0); if (erros.length) console.log(erros);
  console.log(`\n${ok} ok, ${falhas} falhas`); await b.close(); srv.close(); process.exitCode = falhas ? 1 : 0;
})().catch(async (e) => { console.error(global.PG && (await global.PG.locator('body').innerText()).slice(0, 1500)); console.error(e); process.exit(1); });
