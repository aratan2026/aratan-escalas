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
  const fazer = (u, certas) => sql(`do $$ declare tk text := ponto_entrar('${u}','segredo1')->>'token'; a jsonb; c int; begin a := leitura_abrir(tk); update leitura_pendentes set aberto_em = now() - interval '4 minutes'; perform leitura_ciente(tk,(a->>'versao_id')::bigint,'x'); a := prova_abrir(tk); a := prova_comecar(tk,(a->>'prova')::bigint,(a->>'rodada')::int);
    while a->>'fase' = 'pergunta' loop select (questoes->atual->>'certa')::int into c from prova_provas where id = (a->>'prova')::bigint;
      a := prova_responder(tk,(a->>'prova')::bigint,(a->>'rodada')::int,(a->>'n')::int,case when (a->>'n')::int < ${certas} then c else (c + 1) % 4 end,(a->>'n')::int + 1); end loop; end $$`);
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
  await pg.click('#pLeitura a'); await pg.click('#pvIr'); await pg.waitForSelector('text=Entendi, começar'); chk('aviso antes, sem mostrar pergunta', /não saia da provinha/.test(await txt('#ponto')) && (await pg.locator('.pv-o').count()) === 0); await foto('v3-aviso'); chk('largura do aviso', await largura());
  const prova = (c) => JSON.parse(sql(`select to_json(x) from (select ${c} v from prova_provas where corrigida_em is null) x`)).v;
  const saidas = () => +sql('select count(*) from prova_saidas');
  const sumir = (v) => pg.evaluate((h) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); }, v);
  const n = (i) => pg.waitForSelector(`text=Pergunta ${i} de 5`), marcar = (v) => pg.locator(`[name=q][value="${v}"]`).check(), tela = () => pg.locator('#pvForm legend').innerText();
  await sumir(true); await sumir(false); chk('sair do aviso não conta', saidas() === 0 && (await pg.locator('#pvOk').count()) === 1);
  await pg.click('#pvOk'); await n(1); chk('uma pergunta por vez, sem botão de voltar na primeira', (await pg.locator('.pv-q').count()) === 1 && await pg.locator('#pvOk').isDisabled() && (await pg.locator('#pvAnt').count()) === 0);
  chk('barra e botão de início somem na provinha', !(await pg.locator('.dock').isVisible()) && !(await pg.locator('#btnDir').isVisible())); await foto('v4-pergunta', false);
  const p1 = await tela(); await marcar(2); await pg.click('#pvOk'); await n(2); await pg.click('#pvAnt'); await n(1); chk('volta com a resposta marcada', (await tela()) === p1 && await pg.locator('[name=q][value="2"]').isChecked());
  await marcar(1); await pg.click('#pvOk'); await n(2); chk('muda a resposta', prova('respostas')[0] === 1);
  // 1ª saída: outro aplicativo
  await sumir(true); chk('a pergunta some ao sair', (await pg.locator('.pv-o').count()) === 0); await pg.waitForTimeout(400); chk('servidor avisado na hora', saidas() === 1);
  await sumir(false); await pg.waitForSelector('text=Você saiu da provinha'); chk('1ª saída: perguntas trocadas, mesmo POP', saidas() === 1 && prova('code') === cod.trim() && prova('ler') === false); await foto('v4b-saiu1');
  await pg.click('#pvOk'); await n(1); chk('pergunta diferente', (await tela()) !== p1);
  // 2ª saída: fechou e abriu de novo, sem o aviso chegar
  offline = true; await pg.reload().catch(() => {}); offline = false; await pg.goto(U + '#leitura'); await pg.reload(); await pg.waitForSelector('#pvIr'); await pg.click('#pvIr'); await pg.waitForSelector('text=Você saiu da provinha de novo');
  const novo = (await txt('#ponto .code')).trim(); chk('2ª saída: POP trocado', novo !== cod.trim() && prova('ler') && saidas() === 2 && prova('code') === novo); await foto('v4c-saiu2', false); chk('largura da leitura nova', await largura());
  await pg.goto(U); await pg.waitForSelector('#opLeitura.l-pend'); await pg.goto(U + '#leitura'); await pg.waitForSelector('text=O POP da provinha foi trocado'); await foto('v4d-cartao', false); await pg.click('#pvIr'); await pg.waitForSelector('#lOk');
  sql("update prova_provas set lendo_em = now() - interval '9 minutes' where corrigida_em is null"); await pg.evaluate(() => { const d = Date.now; Date.now = () => d() + 600000; document.getElementById('lFim').scrollIntoView(); }); await pg.waitForTimeout(700); await pg.check('#lLi'); await pg.click('#lOk');
  await pg.waitForSelector('text=Entendi, começar'); await pg.click('#pvOk'); await n(1); chk('provinha do POP novo', new RegExp(novo).test(await txt('#ponto .kicker')));
  // Ir para outra parte do aplicativo também conta
  await pg.evaluate(() => { location.hash = 'pops'; }); await pg.waitForTimeout(500); chk('outra tela do app conta como saída', saidas() === 3);
  await pg.goto(U + '#leitura'); await pg.click('#pvIr'); await pg.waitForSelector('text=Você saiu da provinha'); await pg.click('#pvOk'); await n(1);
  const certas = prova("(select jsonb_agg(e->'certa' order by n) from jsonb_array_elements(questoes) with ordinality x(e,n))");
  for (let i = 0; i < 4; i++) { await marcar(certas[i]); await pg.click('#pvOk'); await n(i + 2); }
  await marcar((certas[4] + 1) % 4); await foto('v4e-ultima', false);
  offline = true; await pg.click('#pvOk'); await pg.waitForSelector('#pvErro >> text=Sem internet'); offline = false; chk('sem internet não perde a resposta', await pg.locator('#pvOk').isEnabled());
  await pg.click('#pvOk'); await pg.waitForSelector('.pv-nota'); chk('nota 40, uma errada marcada', /40/.test(await txt('.pv-nota')) && (await pg.locator('.errada').count()) === 1 && (await pg.locator('.certa').count()) === 5); await foto('v5-resultado');
  await sumir(true); await sumir(false); chk('depois da nota, sair não conta', saidas() === 3 && (await pg.locator('.pv-nota').count()) === 1);
  await pg.click('a[href="#ranking"].primary'); await pg.waitForSelector('.rk li'); await foto('v6-ranking'); chk('empate divide o lugar; nome com HTML escapado', (await pg.locator('.rk li.p2').count()) === 2 && /Ana <b>/.test(await txt('.rk'))); chk('largura do ranking', await largura());
  chk('abre em Hoje, só quem fez', (await pg.locator('.rk li').count()) === 3 && /Ranking de hoje/.test(await txt('#ponto')));
  await pg.click('[data-rk=geral]'); chk('geral mostra todos', (await pg.locator('.rk li').count()) === 4 && /Ranking geral da Aratan/.test(await txt('#ponto'))); await foto('v7-geral');
  for (const k of ['semana', 'mes']) { await pg.click(`[data-rk=${k}]`); chk('aba ' + k, (await pg.locator('.rk li').count()) === 3); }
  chk('frase para cada nota, sem erro', await pg.evaluate(() => [0, 1, 2, 3, 4, 5].every(n => [1, 2, 3].every(p => provaFrase({ acertos: n, total: 5, prova: p }).length === 2)) && /Parabéns|máxima|100%/.test(provaFrase({ acertos: 5, total: 5, prova: 3 })[0])));
  await pg.evaluate(() => provaResultado({ pontos: 90, resultado: { prova: 3, code: 'POP-ARA-006', acertos: 5, total: 5, pontos: 50, questoes: [] } })); await foto('v11-parabens', false);
  await pg.goto(U + '#leitura'); await pg.waitForSelector('text=Provinha feita'); chk('não oferece de novo', (await pg.locator('#pvIr').count()) === 0); await foto('v8-feita');
  await pg.goto(U + '#diretoria-operacional'); await pg.fill('#dEmail', 'd@x.com'); await pg.fill('#dSenha', 'x'); await pg.click('#dEntrar'); await pg.click('[data-aba=provas]'); await pg.waitForSelector('.vPerg details'); chk('diretoria vê quem saiu e quantas vezes', /Roberto Silva \(Residencial Jardins\): 3 vezes/.test(await txt('.vNotas')) && /Saiu 3 vezes/.test(await txt('.vNotas')) && /POP trocado para/.test(await txt('.vNotas'))); await foto('v9-diretoria'); chk('largura da diretoria', await largura());
  await pg.click('.vPerg > details >> nth=0 >> summary >> nth=0'); await pg.click('.vPerg .cItem >> nth=0 >> summary'); await pg.locator('.vEd [name=p]').first().fill('Pergunta editada?'); await foto('v10-editar', false); await pg.locator('.vEd button').first().click(); await pg.waitForSelector('text=Pergunta salva'); chk('edita a pergunta', sql("select count(*) from prova_perguntas where pergunta='Pergunta editada?'") === '1');
  chk('sem erros de JavaScript', erros.length === 0); if (erros.length) console.log(erros);
  console.log(`\n${ok} ok, ${falhas} falhas`); await b.close(); srv.close(); process.exitCode = falhas ? 1 : 0;
})().catch(async (e) => { console.error(global.PG && (await global.PG.locator('body').innerText()).slice(0, 1500)); console.error(e); process.exit(1); });
