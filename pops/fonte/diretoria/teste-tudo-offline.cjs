// Teste do aplicativo inteiro sem internet: colaborador (POP do dia, ranking, profissionais, regras) e diretoria (consultas, lançamentos, comprovante, cadastros). Nomes e valores de mentira.
// Uso: sh teste-ponto.sh --so-criar && node teste-tudo-offline.cjs
const { chromium } = require('./destravado.cjs'); const { spawnSync } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.resolve(__dirname, '../../..'), PG = process.env.PONTO_PG || '/tmp/pontopg', OUT = '/tmp/ghtest'; fs.mkdirSync(OUT, { recursive: true });
const srv = http.createServer((q, s) => { let f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'Content-Type': /\.m?js$/.test(f) ? 'text/javascript' : f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); fs.createReadStream(f).pipe(s); }).listen(8781);
const sql = (t) => { const r = spawnSync('psql', ['-q', '-At', '-h', PG, '-p', '5544', '-U', 'postgres', '-d', 'ponto', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose'], { input: t, encoding: 'utf8', maxBuffer: 1e8 }); if (r.status) { const m = r.stderr.match(/ERROR:\s+(\w{5}): (.*)/) || [0, 'XX', r.stderr]; throw Object.assign(new Error(m[2]), { code: m[1] }); } return r.stdout.trim(); };
const ADM = '00000000-0000-0000-0000-00000000000a', C1 = '10000000-0000-0000-0000-000000000001', L1 = '30000000-0000-0000-0000-000000000001', L2 = '30000000-0000-0000-0000-000000000002';
const lit = (v) => (v == null ? 'null' : Array.isArray(v) && v.every((x) => typeof x === 'string') ? `array[${v.map(lit)}]::text[]` : typeof v === 'object' ? `'${JSON.stringify(v).replace(/'/g, "''")}'` : typeof v === 'number' || typeof v === 'boolean' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'), jwt = `${b64({ alg: 'HS256' })}.${b64({ sub: ADM, role: 'authenticated', exp: 4e9 })}.c2ln`;
let falhas = 0; const chk = (n, c) => { console.log((c ? '✅ ' : '❌ ') + n); if (!c) falhas++; };
(async () => {
  for (const a of ['supabase-leitura.sql', 'supabase-provinha.sql', 'supabase-pops-login.sql', 'supabase-profissionais.sql', 'supabase-contabilidade.sql', 'supabase-solutions.sql']) sql(fs.readFileSync(path.join(__dirname, a), 'utf8'));
  require('./textos-teste.cjs').carregar(sql); sql(fs.readFileSync(path.join(__dirname, 'supabase-so-pops.sql'), 'utf8')); sql('update app_config set so_pops = false');
  const pop = (n) => ({ code: `POP-ARA-90${n}`, title: `Teste ${n}`, objetivo: 'Texto de teste.', etapas: [['Porteiro', 'Fazer.']] });
  sql(`insert into auth.users values ('${ADM}','diretoria@aratan.com'); insert into admins values ('${ADM}','Dir'); insert into condominios (id,nome,latitude,longitude,raio_m) values ('${C1}','Residencial Jardins',-7.1195,-34.845,200);
    set request.jwt.claim.sub='${ADM}'; select ponto_salvar_colaborador(null,'Roberto Silva','roberto','segredo1','${C1}',true); update ponto_colaboradores set cargo='gerente'; select leitura_liberar('${JSON.stringify([1, 2, 3].map(pop))}');
    insert into prof_profissionais (nome, telefone, servicos) values ('Zeca Teste','83999990000','{Encanador}'); insert into fin_socios (nome) values ('Sócio A');
    insert into fin_lancamentos (id, data, natureza, descricao, valor, pago) values ('${L1}', current_date, 'despesa', 'Conta um', 50, false), ('${L2}', current_date, 'despesa', 'Conta dois', 70, true)`);
  sql('update leitura_versoes set vigente = vigente');
  // Banco: ciente dado sem internet
  const tk = JSON.parse(sql("select ponto_entrar('roberto','segredo1')")).token, off = (v, ab, ci, t = tk) => JSON.parse(sql(`select leitura_ciente_offline('${t}', jsonb_build_object('versao', ${v}, 'aberto', now() - interval '${ab}', 'ciente', now() - interval '${ci}'), now())`)), v1 = sql("select min(id) from leitura_versoes");
  const g = JSON.parse(sql(`select leitura_guardar('${tk}')`)); chk('banco: guarda os próximos sem abrir leitura', g.itens.length === 3 && g.itens[0].posicao === 1 && sql('select count(*) from leitura_pendentes') === '0');
  sql('begin; alter table leitura_versoes disable trigger all; update leitura_versoes set liberado_em = now() - interval \'60 days\'; alter table leitura_versoes enable trigger all; commit');
  chk('banco: recusa leitura curta, velha, versão inexistente e acesso falso', off(v1, '10 seconds', '0').erro === 'dados' && off(v1, '40 days', '39 days').erro === 'dados' && off(999, '5 minutes', '0').erro === 'dados' && off(v1, '5 minutes', '0', 'x').erro === 'sessao');
  chk('banco: ciente de ontem entra em ontem e não duplica', off(v1, '26 hours', '24 hours').ok && off(v1, '26 hours', '24 hours').repetido && sql("select count(*), bool_and(dia = leitura_hoje() - 1) from leitura_cientes") === '1|t');
  chk('banco: o de hoje continua pendente', JSON.parse(sql(`select leitura_situacao('${tk}')`)).pendente === true);

  const b = await chromium.launch(), ctx = await b.newContext({ geolocation: { latitude: -7.1195, longitude: -34.845, accuracy: 10 }, permissions: ['geolocation'], viewport: { width: 390, height: 844 }, serviceWorkers: 'block' }), H = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' }; let caiu = false, perde = ''; const arquivos = new Set(), pedidos = [];
  await ctx.addInitScript(() => localStorage.setItem('ara_instalar', '1'));
  await ctx.route('https://trnifuwkcrftwugjoprn.supabase.co/**', (rt) => {
    const q = rt.request(), u = new URL(q.url()), p = u.pathname, m = q.method(); if (m === 'OPTIONS') return rt.fulfill({ status: 200, headers: { ...H, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (caiu) return rt.abort();
    if (p === '/auth/v1/token') return rt.fulfill({ headers: H, json: { access_token: jwt, refresh_token: 'r', expires_in: 1e9, expires_at: 4e9, token_type: 'bearer', user: { id: ADM, email: 'diretoria@aratan.com', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01' } } });
    if (p.startsWith('/auth')) return rt.fulfill({ status: 204, headers: H });
    if (p.startsWith('/storage')) { const c = p.split('/documentos/')[1]; if (arquivos.has(c)) return rt.fulfill({ status: 400, headers: H, json: { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' } }); arquivos.add(c); if (perde === 'arquivo') { perde = ''; return rt.abort(); } return rt.fulfill({ headers: H, json: { Key: 'x', Id: 'x' } }); }
    const adm = (q.headers().authorization || '').includes(jwt), papel = `set role ${adm ? 'authenticated' : 'anon'}; set request.jwt.claim.sub='${adm ? ADM : ''}';`;
    if (m !== 'GET' && !p.includes('/rpc/')) pedidos.push(`${m} ${p} ${q.postData() || ''}`);
    try {
      if (p.includes('/rpc/')) { const x = sql(`${papel} select to_json(public.${p.split('/').pop()}(${Object.entries(q.postDataJSON() || {}).map(([k, v]) => `${k} => ${lit(v)}`).join(', ')}))`); return rt.fulfill({ headers: H, json: x ? JSON.parse(x) : null }); }
      const t = p.replace('/rest/v1/', ''), id = (u.searchParams.get('id') || '').replace('eq.', ''), um = (q.headers().accept || '').includes('vnd.pgrst.object');
      if (m === 'GET') return rt.fulfill({ headers: H, json: JSON.parse(sql(`${papel} select coalesce(json_agg(x),'[]') from (select * from public.${t}) x`)) });
      const ls = [].concat(q.postDataJSON() || {}), d = ls[0], ign = /ignore-duplicates/.test(q.headers().prefer || '');
      const x = JSON.parse(sql(`${papel} with z as (${m === 'POST' ? `insert into ${t} (${Object.keys(d)}) values ${ls.map((l) => `(${Object.keys(d).map((k) => lit(l[k]))})`)}${ign ? ' on conflict (id) do nothing' : ''}` : m === 'PATCH' ? `update ${t} set ${Object.entries(d).map(([k, v]) => `${k}=${lit(v)}`)} where id='${id}'` : `delete from ${t} where id='${id}'`} returning *) select coalesce(json_agg(z),'[]') from z`));
      if (perde === t) { perde = ''; return rt.abort(); }   // gravou, mas a resposta se perdeu
      return rt.fulfill({ headers: H, json: um ? x[0] : x });
    } catch (e) { return rt.fulfill({ status: e.code === '42883' ? 404 : e.code === '23505' ? 409 : 400, headers: H, json: { code: e.code === '42883' ? 'PGRST202' : e.code, message: e.message } }); }
  });
  const erros = [], pg = await ctx.newPage(), U = 'http://localhost:8781/pops/'; pg.setDefaultTimeout(9000); pg.on('pageerror', (e) => erros.push(e.message)); await pg.clock.install();
  const rede = async (v) => { caiu = !v; await ctx.setOffline(!v); }, t = (s) => pg.textContent(s), foto = (n) => pg.screenshot({ path: `${OUT}/${n}.png`, fullPage: true }), ir = (h) => pg.evaluate((x) => { location.hash = x; }, h);
  const ate = async (f, n = 100) => { for (let i = 0; i < n; i++) { try { if (await f()) return true; } catch { /* ainda não */ } await new Promise((ok) => setTimeout(ok, 100)); } return false; };
  const copias = () => pg.evaluate(() => new Promise((ok) => { const r = indexedDB.open('aratan-ponto'); r.onsuccess = () => { const q = r.result.transaction('meta').objectStore('meta').getAllKeys(); q.onsuccess = () => { r.result.close(); ok(q.result.filter((k) => /^copia:/.test(k)).length); }; }; }));

  // 1. Colaborador
  await pg.goto(U + '#ponto'); await pg.fill('#pUsu', 'roberto'); await pg.fill('#pSen', 'segredo1'); await pg.click('#pEntrar'); await pg.waitForSelector('[data-ponto=entrada]'); await ir(''); await pg.clock.runFor(5000);
  chk('com internet, prepara as telas sozinho', await ate(async () => (await copias()) === 6)); chk('preparar não abre a leitura', sql('select count(*) from leitura_pendentes') === '0');
  await rede(false); await ir('#leitura'); await pg.waitForSelector('#lOk'); chk('sem internet: abre o POP do dia', /Sem internet/.test(await t('#ponto')) && /POP-ARA-902/.test(await t('#ponto .code'))); await foto('o1-leitura');
  await pg.evaluate(() => document.getElementById('lFim').scrollIntoView()); await pg.clock.runFor(160000); await pg.check('#lLi'); await pg.click('#lOk'); await pg.waitForSelector('text=Guardado neste celular'); await foto('o2-ciente');
  await ir('#ranking'); await pg.waitForSelector('text=Esta é a cópia de'); chk('sem internet: ranking', /Roberto Silva/.test(await t('.rk'))); await foto('o3-ranking');
  await ir('#profissionais'); await pg.waitForSelector('.pfs'); chk('sem internet: profissionais', /Zeca Teste/.test(await t('.pfs')) && /cópia de/.test(await t('#ponto'))); await foto('o4-prof');
  await ir('#pops'); await pg.waitForTimeout(500); chk('sem internet: regras do condomínio continuam', await pg.evaluate(() => !CONV.erro && !!CONV.login)); await ir('');
  await rede(true); chk('voltou: o ciente sobe sozinho, com a hora da leitura', await ate(() => sql("select count(*) from leitura_cientes where dia = leitura_hoje() and declaracao like '%sem internet%'") === '1'));
  await pg.click('#quemSair'); await pg.waitForSelector('#opLeitura[aria-disabled]'); chk('ao sair, apaga as cópias', await ate(async () => (await copias()) === 0));

  // 2. Diretoria
  await ir('#diretoria-contabilidade'); await pg.waitForSelector('#dEmail'); await pg.fill('#dEmail', 'diretoria@aratan.com'); await pg.fill('#dSenha', 'segredo'); await pg.click('#dEntrar'); await pg.locator('.ctNav, .bio-convite .ghost').first().waitFor(); if (await pg.locator('.bio-convite .ghost').count()) await pg.locator('.bio-convite .ghost').last().click(); await pg.waitForSelector('.ctNav');
  await ir('#diretoria-operacional'); await pg.waitForSelector('.op'); await pg.clock.runFor(6000); chk('com internet, prepara as abas sozinho', await ate(() => pg.evaluate(() => new Promise((ok) => { const r = indexedDB.open('aratan-diretoria'); r.onsuccess = () => { const q = r.result.transaction('lidos').objectStore('lidos').getAllKeys(); q.onsuccess = () => { r.result.close(); ok(q.result.some((k) => /^preparado/.test(k))); }; }; }))));
  await rede(false); for (const [a, x] of [['registros', /Roberto Silva|Nenhum/], ['colaboradores', /Roberto Silva/], ['desvios', /./], ['leitura', /Roberto|1 de 1/], ['provas', /./], ['profissionais', /Zeca/], ['condominios', /Residencial Jardins/], ['documentos', /Residencial Jardins/], ['regras', /./], ['avisos', /./]]) {
    await pg.click(`[data-aba=${a}]`); chk(`sem internet: aba ${a}`, await ate(async () => { const s = await t('#dConteudo'); return x.test(s) && !/Carregando|ainda não foi aberta|Erro|Não consegui/.test(s); }, 40)); }
  await foto('o5-op');
  await pg.click('[data-aba=profissionais]'); const novo = async (n, f) => { await pg.waitForSelector('.fForm', { state: 'attached' }); await pg.evaluate(() => document.querySelectorAll('#dConteudo details').forEach((d) => { if (d.querySelector('.fForm')) d.open = true; })); await pg.fill('.fForm [name=nome]', n); await pg.fill('.fForm [name=fone]', f); await pg.fill('.fForm [name=serv]', 'Pintor, Gesseiro'); await pg.click('.fForm .primary'); await pg.waitForSelector('#dConteudo .alert.green'); };
  await novo('Beto Offline', '83988887777'); chk('sem internet: profissional novo aparece na lista', /Beto Offline/.test(await t('.fL')) && /1 alteração guardada/.test(await t('#dRede')));
  sql("insert into prof_profissionais (nome, telefone, servicos) values ('Repetido', '83977776666', '{Pintor}')"); await novo('Repetido', '83977776666');
  await pg.click('[data-aba=condominios]'); await pg.fill('#dNovoNome', 'Condomínio Novo'); await pg.click('#dNovo button'); chk('sem internet: condomínio novo', await ate(async () => /Condomínio Novo/.test(await t('#dConteudo .card:not(:last-child)'))));
  await ir('#diretoria-contabilidade/lancamentos'); await pg.waitForSelector('.ctNav'); chk('sem internet: contabilidade abre', await ate(async () => /Conta um/.test(await t('.ctC')) && /Sem internet/.test(await t('.ctRede'))));
  const lancar = async (d, v) => { await ir('#diretoria-contabilidade/novo/despesa'); await pg.waitForSelector('.ctT-novo .ctForm'); await pg.fill('[name=valor]', v); await pg.fill('[name=desc]', d); };
  await lancar('Tinta sem rede', '120,00'); await pg.setInputFiles('[name=arq]', { name: 'c.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 teste') }); await pg.click('.ctForm .primary'); await pg.waitForSelector('.ctT-lancamentos'); chk('sem internet: lançamento aparece na lista', /Tinta sem rede/.test(await t('.ctC')) && /5 alterações/.test(await t('.ctRede'))); await foto('o6-lanc');
  await ir(`#diretoria-contabilidade/corrigir/${L1}`); await pg.waitForSelector('.ctT-corrigir .ctForm'); await pg.fill('[name=desc]', 'Conta um corrigida'); await pg.click('.ctForm .primary'); await pg.waitForSelector('.ctT-lancamentos');
  chk('nada subiu ainda', !pedidos.some((x) => /Tinta|corrigida|Beto/.test(x)) && arquivos.size === 0);
  // Enquanto isso, outra pessoa mudou a mesma conta: o que ela fez não pode ser desfeito. E uma resposta se perde no caminho.
  sql(`update fin_lancamentos set pago = true, observacao = 'De outra pessoa' where id = '${L1}'`); perde = 'fin_lancamentos'; await rede(true); await pg.clock.runFor(21000);
  chk('voltou: lançamento e comprovante sobem uma vez só', await ate(async () => { await pg.clock.runFor(21000); return sql("select count(*), bool_and(comprovante like 'financeiro/%') from fin_lancamentos where descricao = 'Tinta sem rede'") === '1|t' && arquivos.size === 1; }));
  chk('só vai o que foi mudado', await ate(async () => { await pg.clock.runFor(21000); return sql(`select descricao, pago, observacao from fin_lancamentos where id = '${L1}'`) === 'Conta um corrigida|t|De outra pessoa'; }));
  chk('profissional e condomínio sobem', sql("select count(*) from prof_profissionais where nome = 'Beto Offline' and servicos = '{Pintor,Gesseiro}'") === '1' && sql("select count(*) from condominios where nome = 'Condomínio Novo'") === '1');
  await ate(async () => /não foi aceita/.test(await t('.ctRede'))); chk('o que o banco recusou aparece com o motivo', /Profissional Repetido.*já existe um cadastro igual/.test(await t('.ctRede')) && !/guardada/.test(await t('.ctRede'))); await foto('o7-recusa');
  await pg.click('.ctRede [data-desc]'); chk('dá para tirar o aviso', await ate(async () => !(await t('.ctRede')).includes('não foi aceita')) && await pg.evaluate(() => !localStorage.getItem('ara_dir_fila')));
  // Com internet, uma resposta perdida também não duplica
  await lancar('Resposta perdida', '10,00'); perde = 'fin_lancamentos'; await pg.click('.ctForm .primary'); await pg.waitForSelector('.ctT-lancamentos'); await pg.clock.runFor(21000); chk('resposta perdida com internet não duplica', await ate(async () => { await pg.clock.runFor(21000); return !(await pg.evaluate(() => localStorage.getItem('ara_dir_fila'))); }) && sql("select count(*) from fin_lancamentos where descricao = 'Resposta perdida'") === '1');
  chk('sem erros na página', !erros.length); if (erros.length) console.log(erros);
  await b.close(); srv.close(); console.log(falhas ? `${falhas} falha(s)` : 'Tudo certo'); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
