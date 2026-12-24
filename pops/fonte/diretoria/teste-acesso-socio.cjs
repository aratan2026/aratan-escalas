// Teste do login do sócio: função "socio-acesso" de verdade (Deno), SQL de verdade (Postgres local) e navegador. Nomes de mentira.
// Uso: sh teste-ponto.sh --so-criar && node teste-acesso-socio.cjs   (DENO=caminho do deno, se não estiver no PATH)
const { chromium } = require('playwright'); const { spawnSync, spawn } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.resolve(__dirname, '../../..'), PG = process.env.PONTO_PG || '/tmp/pontopg', OUT = '/tmp/ghtest', ORIGEM = 'http://localhost:8776'; fs.mkdirSync(OUT, { recursive: true });
const sql = (t) => { const r = spawnSync('psql', ['-q', '-At', '-h', PG, '-p', '5544', '-U', 'postgres', '-d', 'ponto', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose'], { input: t, encoding: 'utf8' }); if (r.status) { const m = r.stderr.match(/ERROR:\s+(\w{5}): (.*)/) || [0, 'XX', r.stderr]; throw Object.assign(new Error(m[2]), { code: m[1] }); } return r.stdout.trim(); };
const lit = (v) => (v == null ? 'null' : typeof v === 'boolean' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
let falhas = 0; const chk = (n, c) => { console.log((c ? '✅ ' : '❌ ') + n); if (!c) falhas++; };
const ADM = '00000000-0000-0000-0000-00000000000a', OUTRO = '00000000-0000-0000-0000-00000000000b', S1 = '20000000-0000-0000-0000-000000000001', S2 = '20000000-0000-0000-0000-000000000002', C1 = '10000000-0000-0000-0000-000000000001';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'), jwt = (sub) => `${b64({ alg: 'HS256' })}.${b64({ sub, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.c2ln`, dono = (a) => { try { return JSON.parse(Buffer.from(String(a).split('.')[1], 'base64url')).sub; } catch { return null; } };
const contas = new Map([['diretoria@aratan.com', { id: ADM, senha: 'x', meta: {} }], ['outro@x.com', { id: OUTRO, senha: 'x', meta: {} }]]);
const conta = (id) => [...contas].find(([, c]) => c.id === id), pessoa = ([email, c]) => ({ id: c.id, email, aud: 'authenticated', role: 'authenticated', app_metadata: c.meta });

// O Supabase de mentira: Auth em memória e banco de verdade, com o papel de quem chama.
function supabase(m, u, aut, d) {
  const tok = String(aut || '').replace('Bearer ', ''), servico = tok === 'servico', id = servico ? null : dono(tok), p = u.pathname;
  if (p === '/auth/v1/token') { const c = contas.get(d.email); return u.searchParams.get('grant_type') === 'password' && c && c.senha === d.password ? [200, { access_token: jwt(c.id), refresh_token: 'rt', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user: pessoa([d.email, c]) }] : [400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' }]; }
  if (p === '/auth/v1/user') { const c = id && conta(id); if (!c) return [403, { error_code: 'user_not_found' }]; if (m === 'PUT') c[1].senha = d.password; return [200, pessoa(c)]; }
  if (p === '/auth/v1/admin/users' && servico) { if (contas.has(d.email)) return [422, { error_code: 'email_exists' }]; const n = sql('select gen_random_uuid()'); sql(`insert into auth.users values ('${n}', ${lit(d.email)})`); contas.set(d.email, { id: n, senha: d.password, meta: d.app_metadata }); return [200, { id: n }]; }
  if (p.startsWith('/auth/v1/admin/users/') && servico && m === 'DELETE') { const c = conta(p.split('/').pop()); if (!c) return [404, {}]; contas.delete(c[0]); sql(`delete from auth.users where id='${c[1].id}'`); return [200, {}]; }
  if (p.startsWith('/auth')) return [204];
  const papel = servico ? 'set role service_role;' : `set role ${id ? 'authenticated' : 'anon'}; set request.jwt.claim.sub='${id || ''}';`;
  try {
    if (p.includes('/rpc/')) { const x = sql(`${papel} select to_json(public.${p.split('/').pop()}(${Object.entries(d || {}).map(([k, v]) => `${k} => ${lit(v)}`).join(', ')}))`); return [200, x ? JSON.parse(x) : null]; }
    const t = p.replace('/rest/v1/', ''), onde = [...u.searchParams].filter(([, v]) => v.startsWith('eq.')).map(([k, v]) => `${k}=${lit(v.slice(3))}`).join(' and ') || 'true';
    if (m === 'GET') return [200, JSON.parse(sql(`${papel} select coalesce(json_agg(x),'[]') from (select * from public.${t} where ${onde}) x`))];
    sql(papel + (m === 'POST' ? `insert into ${t} (${Object.keys(d)}) values (${Object.values(d).map(lit)})` : m === 'PATCH' ? `update ${t} set ${Object.entries(d).map(([k, v]) => `${k}=${lit(v)}`)} where ${onde}` : `delete from ${t} where ${onde}`)); return [204];
  } catch (e) { return [e.code === '42501' ? 403 : e.code === '23503' ? 409 : 400, { code: e.code === '42883' ? 'PGRST202' : e.code, message: e.message }]; }
}
const corpo = (q) => new Promise((ok) => { let t = ''; q.on('data', (x) => { t += x; }).on('end', () => ok(t ? JSON.parse(t) : undefined)); });
const api = http.createServer(async (q, s) => { const [st, j] = supabase(q.method, new URL(q.url, 'http://x'), q.headers.authorization, await corpo(q)); s.writeHead(st, { 'Content-Type': 'application/json' }); s.end(j === undefined ? undefined : JSON.stringify(j)); }).listen(8777);
const srv = http.createServer((q, s) => { let f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'Content-Type': /\.m?js$/.test(f) ? 'text/javascript' : f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); fs.createReadStream(f).pipe(s); }).listen(8776);
const fn = spawn(process.env.DENO || 'deno', ['run', '-A', '--no-config', path.join(__dirname, 'socio-acesso/index.ts')], { env: { ...process.env, NO_PROXY: '127.0.0.1,localhost', SUPABASE_URL: 'http://127.0.0.1:8777', SUPABASE_SERVICE_ROLE_KEY: 'servico', BIO_ORIGEM: ORIGEM, DENO_SERVE_ADDRESS: 'tcp:127.0.0.1:8778' }, stdio: ['ignore', 'pipe', 'pipe'] });
let logs = ''; fn.stderr.on('data', (x) => { logs += x; }); fn.stdout.on('data', (x) => { logs += x; });
const chamar = async (d, sub) => (await fetch('http://127.0.0.1:8778', { method: 'POST', headers: sub ? { Authorization: `Bearer ${jwt(sub)}` } : {}, body: JSON.stringify(d) })).json();

(async () => {
  sql(`do $$ begin create role service_role bypassrls; exception when duplicate_object then null; end $$; alter role service_role bypassrls; grant usage on schema public, auth, storage to service_role; grant select on storage.objects to authenticated;`);
  for (const a of ['supabase-leitura.sql', 'supabase-pops-login.sql', 'supabase-profissionais.sql', 'supabase-contabilidade.sql', 'supabase-contabilidade.sql']) sql(fs.readFileSync(path.join(__dirname, a), 'utf8'));
  sql(`insert into auth.users values ('${ADM}','diretoria@aratan.com'),('${OUTRO}','outro@x.com'); insert into admins values ('${ADM}','Dir'); insert into condominios (id,nome,endereco) values ('${C1}','Residencial Jardins','Rua Secreta, 1'); insert into fin_socios (id,nome) values ('${S1}','Ana Teste'),('${S2}','Bruno Exemplo');
    insert into fin_lancamentos (data,natureza,descricao,valor,socio_id,condominio_id,comprovante,pago) values (current_date-40,'aporte','Aporte inicial',1000,'${S1}',null,'financeiro/a.pdf',true),(current_date-5,'investimento','Computador',300,null,'${C1}','https://drive.google.com/x',true),(current_date+5,'despesa','Contador',90,null,null,'',false);
    insert into storage.objects values ('documentos','financeiro/a.pdf'),('documentos','aratan/regulamento.pdf'),('outro','financeiro/b.pdf');`);
  for (let i = 0; i < 100; i++) { try { await fetch('http://127.0.0.1:8778', { method: 'OPTIONS' }); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }

  // Função: quem pode chamar e o que ela recusa
  const novo = { acao: 'criar', socio: S1, email: 'Ana@Exemplo.com', senha: 'segredo123' };
  chk('sem login não cria', !(await chamar(novo)).ok); chk('login comum não cria', !(await chamar(novo, OUTRO)).ok); chk('nada foi criado', contas.size === 2);
  chk('e-mail inválido, senha curta e sócio inexistente', !(await chamar({ ...novo, email: 'ana' }, ADM)).ok && !(await chamar({ ...novo, senha: '1234567' }, ADM)).ok && !(await chamar({ ...novo, socio: C1 }, ADM)).ok && !(await chamar({ ...novo, socio: 'x&y' }, ADM)).ok);
  chk('e-mail da diretoria não é tomado', /já tem um acesso/.test((await chamar({ ...novo, email: 'diretoria@aratan.com' }, ADM)).erro) && conta(ADM)[1].senha === 'x');

  const b = await chromium.launch(), erros = [], H = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' };
  const abrir = async () => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); await ctx.addInitScript(() => { navigator.share = async (d) => { window.__enviado = d.text; }; localStorage.setItem('ara_instalar', '1'); });
    await ctx.route('https://trnifuwkcrftwugjoprn.supabase.co/**', async (rt) => {
      const q = rt.request(), u = new URL(q.url()); if (q.method() === 'OPTIONS') return rt.fulfill({ status: 200, headers: { ...H, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      if (u.pathname === '/functions/v1/socio-acesso') { const r = await fetch('http://127.0.0.1:8778', { method: 'POST', headers: { Authorization: q.headers().authorization }, body: q.postData() }); return rt.fulfill({ status: r.status, headers: { ...H, 'content-type': 'application/json' }, body: await r.text() }); }
      const [status, json] = supabase(q.method(), u, q.headers().authorization, q.postDataJSON()); return rt.fulfill({ status, headers: { ...H, 'content-type': 'application/json' }, body: json === undefined ? '' : JSON.stringify(json) });
    });
    const pg = await ctx.newPage(); pg.on('pageerror', (e) => erros.push(e.message)); await pg.goto(`${ORIGEM}/pops/#diretoria-contabilidade`); return pg;
  };
  const entrar = async (pg, e, s) => { await pg.fill('#dEmail', e); await pg.fill('#dSenha', s); await pg.click('#dEntrar'); }, foto = async (pg, n) => { await pg.waitForTimeout(250); await pg.screenshot({ path: `${OUT}/${n}.png`, fullPage: true }); }, largura = (pg) => pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

  // Diretoria cria o acesso pela tela
  const d = await abrir(); await entrar(d, 'diretoria@aratan.com', 'x'); await d.waitForTimeout(800); const cv = d.locator('.bio-convite .ghost'); if (await cv.count()) await cv.last().click();
  await d.click('[data-sub=socios]'); const f = d.locator(`.ctAForm[data-id="${S1}"]`); await d.locator(`[data-s="${S1}"] .ctAc summary`).click(); chk('senha sugerida', /^[a-z2-9]{10}$/.test(await f.locator('[name=senha]').inputValue())); await foto(d, 's1-criar');
  await f.locator('[name=email]').fill('Ana@Exemplo.com'); await f.locator('[name=senha]').fill('segredo123'); await f.locator('.primary').click(); await d.waitForSelector('.ctAviso:has-text("pronto")'); chk('acesso criado', sql('select email from fin_acessos') === 'ana@exemplo.com' && contas.get('ana@exemplo.com').meta.papel === 'socio'); await foto(d, 's2-pronto'); chk('largura', await largura(d));
  await d.click('.ctAEnv'); chk('mensagem para o sócio', /ana@exemplo\.com[\s\S]*segredo123/.test(await d.evaluate(() => window.__enviado)));

  // Sócio entra e só vê
  const s = await abrir(); await entrar(s, 'ana@exemplo.com', 'segredo123'); await s.waitForSelector('.ctSaldo'); chk('sócio vê o saldo e nenhuma outra aba', /700,00/.test(await s.textContent('.ctSaldo')) && (await s.locator('[data-aba]').count()) === 0); chk('sem botão de pagar', (await s.locator('[data-pagar], .ctAcoes').count()) === 0); chk('vê o próprio investimento e o nome', /1\.000,00/.test(await s.textContent('.ctEu')) && /Olá, Ana/.test(await s.textContent('.ctCab'))); await foto(s, 's3-resumo');
  await s.click('[data-sub=lancamentos]'); chk('sem formulário nem histórico', (await s.waitForSelector('.ctT-lancamentos'), await s.locator('.ctForm, .ctHist').count()) === 0 && (await s.locator('.ctL .ctIt').count()) === 3); await s.locator('.ctL .ctIt:has-text("Aporte inicial")').click(); await s.waitForSelector('.ctT-item [data-comp]'); chk('detalhe sem corrigir nem excluir', (await s.locator('.ctExc, .ctT-item .primary').count()) === 0); await foto(s, 's4-lanc'); chk('largura do sócio', await largura(s));
  await s.click('[data-sub=socios]'); await s.waitForSelector('.ctT-socios'); chk('sócios sem edição', (await s.locator('.ctSForm, .ctAForm').count()) === 0 && (await s.locator('[data-s]').count()) === 2 && /Ana Teste[\s\S]*Você/.test(await s.locator('[data-s]').first().textContent())); await foto(s, 's5-socios'); await s.click('[data-sub=entenda]'); await s.waitForSelector('.ctT-entenda'); await s.evaluate(() => { location.hash = '#diretoria-contabilidade/novo/receita'; }); await s.waitForSelector('.ctT-resumo'); chk('endereço de lançar não abre para o sócio', (await s.locator('.ctForm').count()) === 0);
  await s.goto(`${ORIGEM}/pops/#diretoria-operacional`); await s.waitForSelector('#dOutro'); chk('sócio não entra no operacional', (await s.locator('[data-aba]').count()) === 0); await foto(s, 's6-operacional'); await s.click('.primary[href="#diretoria-contabilidade"]'); await s.waitForSelector('.ctSaldo');
  await s.reload(); await s.waitForSelector('.ctSaldo'); chk('continua conectado, sem travar', (await s.locator('#dTrava').count()) === 0);

  // O banco recusa o resto, mesmo por fora da tela
  sql(`insert into fin_acessos values ('${OUTRO}','${S2}','outro@x.com')`); const id = contas.get('ana@exemplo.com').id, como = (q) => { try { return sql(`set role authenticated; set request.jwt.claim.sub='${id}'; ${q}`); } catch (e) { return e.code; } };
  chk('não grava', como("insert into fin_socios (nome) values ('x')") === '42501' && como("insert into fin_lancamentos (data,natureza,descricao,valor) values (current_date,'receita','x',1)") === '42501'); como("update fin_lancamentos set valor=1; delete from fin_lancamentos; update fin_socios set nome='x'"); chk('não altera nem exclui', sql("select count(*)||' '||sum(valor) from fin_lancamentos") === '3 1390.00' && sql("select count(*) from fin_socios where nome='x'") === '0');
  chk('não dá acesso a ninguém', como(`insert into fin_acessos values ('${ADM}','${S1}','x')`) === '42501' && !(await chamar({ ...novo, socio: S2, email: 'b@b.com' }, id)).ok && como(`insert into admins values ('${id}','x')`) === '42501');
  chk('não lê o restante', ['condominios', 'documentos', 'trechos', 'admins', 'fin_historico', 'prof_profissionais'].every((t) => como(`select count(*) from ${t}`) === '0') && ['ponto_colaboradores', 'ponto_registros', 'fin_planilha'].every((t) => como(`select count(*) from ${t}`) === '42501'));
  chk('do acesso, só a própria linha', como('select email from fin_acessos') === 'ana@exemplo.com'); chk('não chama as funções da diretoria', ['ponto_listar_colaboradores()', 'ponto_consultar(current_date,current_date,null)', 'ponto_ler_regras()'].every((x) => /^\w{5}$/.test(como(`select ${x}`))));
  chk('condomínio só pelo nome', /Jardins/.test(como('select fin_condominios()')) && !/Secreta/.test(como('select fin_condominios()'))); chk('só os comprovantes financeiros', como('select name from storage.objects') === 'financeiro/a.pdf');
  sql(`delete from fin_acessos where user_id='${OUTRO}'`); chk('login comum continua sem ver nada', sql(`set role authenticated; set request.jwt.claim.sub='${OUTRO}'; select (select count(*) from fin_lancamentos)||' '||coalesce(fin_condominios()::text,'nulo')||' '||(select count(*) from storage.objects)`) === '0 nulo 0');

  // Trocar a senha, senha nova pela diretoria e desligar
  await s.click('.ctCab .ctAv'); await s.locator('summary:has-text("Trocar minha senha")').click(); await s.fill('#dNovaSenha', 'outrasenha9'); await s.click('#dNova button'); await s.waitForSelector('text=Senha trocada'); chk('sócio troca a própria senha', contas.get('ana@exemplo.com').senha === 'outrasenha9');
  chk('senha nova pela diretoria derruba o acesso antigo', (await chamar({ ...novo, senha: 'terceira33' }, ADM)).ok && contas.get('ana@exemplo.com').id !== id && como('select count(*) from fin_lancamentos') === '0'); chk('troca de e-mail deixa um acesso só', (await chamar({ ...novo, email: 'ana2@exemplo.com' }, ADM)).ok && !contas.has('ana@exemplo.com') && sql('select string_agg(email,$$,$$) from fin_acessos') === 'ana2@exemplo.com');
  chk('e-mail ocupado não apaga o acesso atual', !(await chamar({ ...novo, email: 'outro@x.com' }, ADM)).ok && contas.has('ana2@exemplo.com'));
  await s.reload(); await s.waitForSelector('.dir-login'); chk('acesso antigo volta para o login', /desligado ou a senha mudou/.test(await s.textContent('.dir-login')));
  await d.reload(); await d.fill('#tSenha', 'x'); await d.click('#tEntrar'); await d.waitForSelector('.ctT-socios, .bio-convite'); if (await cv.count()) await cv.last().click(); await d.locator(`[data-s="${S1}"] summary:has-text("Editar sócio")`).click(); const ex = d.locator(`[data-s="${S1}"] .ctSExc`); await ex.click(); await ex.click(); await d.waitForSelector('text=Desligue o acesso antes');
  await d.locator(`[data-s="${S1}"] .ctAc summary`).click(); const x = d.locator(`[data-s="${S1}"] .ctADes`); await x.click(); await x.click(); await d.waitForSelector('.ctAviso:has-text("Acesso desligado")'); chk('desligar apaga o login', contas.size === 2 && sql('select count(*) from fin_acessos') === '0');
  chk('sem erros na página' + (erros.length ? ': ' + erros.join(' | ') : ''), !erros.length);
  await b.close(); console.log(falhas ? `${falhas} falhas` : 'Tudo certo'); fn.kill(); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error(e, logs); fn.kill(); process.exit(1); });
