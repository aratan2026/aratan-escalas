// Teste da trava "só POPs" e do estudo dos POPs, com as funções SQL de verdade (Postgres local). Nomes de mentira.
// Uso: sh teste-ponto.sh --so-criar && POPS_JSON=... node teste-so-pops.cjs
const { chromium } = require('playwright'); const { spawnSync } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.resolve(__dirname, '../../..'), PG = process.env.PONTO_PG || '/tmp/pontopg', OUT = '/tmp/ghtest'; fs.mkdirSync(OUT, { recursive: true });
const srv = http.createServer((q, s) => { let f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'Content-Type': /\.m?js$/.test(f) ? 'text/javascript' : f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); fs.createReadStream(f).pipe(s); }).listen(8785);
const sql = (t) => { const r = spawnSync('psql', ['-q', '-At', '-h', PG, '-p', '5544', '-U', 'postgres', '-d', 'ponto', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose'], { input: t, encoding: 'utf8', maxBuffer: 1e8 }); if (r.status) { const m = r.stderr.match(/ERROR:\s+(\w{5}): (.*)/) || [0, 'XX', r.stderr]; throw Object.assign(new Error(m[2]), { code: m[1] }); } return r.stdout.trim(); };
const ADM = '00000000-0000-0000-0000-00000000000a', C1 = '10000000-0000-0000-0000-000000000001';
const lit = (v) => (v == null ? 'null' : typeof v === 'object' ? `'${JSON.stringify(v).replace(/'/g, "''")}'` : typeof v === 'number' || typeof v === 'boolean' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'), jwt = `${b64({ alg: 'HS256' })}.${b64({ sub: ADM, role: 'authenticated', exp: 4e9 })}.c2ln`;
let falhas = 0; const chk = (n, c) => { console.log((c ? '✅ ' : '❌ ') + n); if (!c) falhas++; };
// Um pedido à API, como o PostgREST faz: papel, caminho, conferência e função.
const pedir = (adm, fn, a) => { const x = sql(`set role ${adm ? 'authenticated' : 'anon'}; set request.jwt.claim.sub='${adm ? ADM : ''}'; set request.path='/rpc/${fn}'; do $$ begin perform public.app_conferir_pedido(); end $$; select to_json(public.${fn}(${Object.entries(a).map(([k, v]) => `${k} => ${lit(v)}`).join(', ')}))`); return x ? JSON.parse(x) : null; };
const erro = (f) => { try { f(); return ''; } catch (e) { return e.code; } };
(async () => {
  for (const a of ['supabase-leitura.sql', 'supabase-provinha.sql', 'supabase-pops-login.sql', 'supabase-profissionais.sql', 'supabase-contabilidade.sql']) sql(fs.readFileSync(path.join(__dirname, a), 'utf8'));
  const { POPS, carregar } = require('./textos-teste.cjs'); carregar(sql);
  for (let i = 0; i < 2; i++) sql(fs.readFileSync(path.join(__dirname, 'supabase-so-pops.sql'), 'utf8'));
  sql(`insert into auth.users values ('${ADM}','diretoria@aratan.com'); insert into admins values ('${ADM}','Dir'); insert into condominios (id,nome,latitude,longitude,raio_m) values ('${C1}','Residencial Jardins',-7.1195,-34.845,200);
    set request.jwt.claim.sub='${ADM}'; select ponto_salvar_colaborador(null,'Roberto <b>Silva</b>','roberto','segredo1','${C1}',true); select ponto_salvar_colaborador(null,'Ana Lima','ana','segredo1','${C1}',true); select leitura_liberar(${lit(POPS)})`);
  const n = () => Number(sql('select count(*) from pops_leituras')), trava = (v) => sql(`update app_config set so_pops = ${v}`);

  // 1. Banco
  const tk = pedir(false, 'ponto_entrar', { p_usuario: 'ana', p_senha: 'segredo1' }).token, T = { p_token: tk };
  chk('banco: travado, recusa as funções do colaborador', ['leitura_situacao', 'leitura_abrir', 'prova_situacao', 'prova_abrir', 'prova_ranking', 'prof_listar', 'pops_minhas_regras'].every((f) => erro(() => pedir(false, f, T)) === 'PT403') && erro(() => pedir(false, 'ponto_registrar', { ...T, p_tipo: 'entrada', p_lat: -7.1195, p_lng: -34.845, p_precisao: 5, p_aparelho: 'x', p_leituras: [] })) === 'PT403');
  chk('banco: travado, entrar e ler os POPs funcionam', pedir(false, 'pops_textos_ler', T).pops.length === 15 && pedir(false, 'ponto_situacao', T).ok);
  chk('banco: a diretoria não é afetada', erro(() => pedir(true, 'pops_minhas_regras', { p_token: '' })) === '' && pedir(true, 'leitura_consultar', { p_de: '2026-01-01', p_ate: '2026-01-02', p_colaborador: null }).total === 15);
  trava(false); chk('banco: destravado, tudo volta', pedir(false, 'leitura_situacao', T).ok && pedir(false, 'prova_ranking', T).ok && pedir(false, 'app_funcoes', {}).so_pops === false); trava(true);
  const ag = new Date().toISOString(), d = (o) => ({ chave: crypto.randomUUID(), code: 'POP-ARA-001', segundos: 150, lido: ag, ...o }), reg = (x, t = tk, a = ag) => pedir(false, 'pops_leitura_registrar', { p_token: t, p_dados: x, p_agora: a });
  chk('banco: recusa leitura curta, POP inexistente, velha e acesso falso', reg(d({ segundos: 5 })).erro === 'dados' && reg(d({ code: 'POP-X' })).erro === 'dados' && reg(d({ code: '_orientacoes' })).erro === 'dados' && reg(d({ lido: '2020-01-01T00:00:00Z' })).erro === 'dados' && reg(d(), 'x').erro === 'sessao' && n() === 0);
  const x = d(); chk('banco: envio repetido não duplica', reg(x).ok && reg(x).ok && n() === 1);
  const atras = new Date(Date.now() - 36e5).toISOString(); reg(d({ code: 'POP-ARA-002', lido: atras }), tk, atras); chk('banco: corrige o relógio errado do celular', sql("select abs(extract(epoch from now() - lido_em)) < 30 from pops_leituras where code = 'POP-ARA-002'") === 't');
  chk('banco: só a diretoria consulta', erro(() => pedir(false, 'pops_leituras_consultar', { p_de: '2026-01-01', p_ate: '2030-01-01' })) === '42501' && erro(() => sql('set role anon; select * from pops_leituras')) === '42501' && erro(() => sql('set role anon; update app_config set so_pops=false')) === '42501');
  sql('delete from pops_leituras');

  const b = await chromium.launch(), H = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' }, erros = [], negados = []; let caiu = false;
  const contexto = async () => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' }); await ctx.addInitScript(() => localStorage.setItem('ara_instalar', String(Date.now())));
    await ctx.route('https://trnifuwkcrftwugjoprn.supabase.co/**', (rt) => {
      const q = rt.request(), p = new URL(q.url()).pathname; if (q.method() === 'OPTIONS') return rt.fulfill({ status: 200, headers: { ...H, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      if (caiu) return rt.abort();
      if (p === '/auth/v1/token') return rt.fulfill({ headers: H, json: { access_token: jwt, refresh_token: 'r', expires_in: 1e9, expires_at: 4e9, token_type: 'bearer', user: { id: ADM, email: 'diretoria@aratan.com', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01' } } });
      if (p.startsWith('/auth')) return rt.fulfill({ status: 204, headers: H });
      const adm = (q.headers().authorization || '').includes(jwt), fn = p.split('/').pop();
      try { if (!p.includes('/rpc/')) return rt.fulfill({ headers: H, json: JSON.parse(sql(`set role authenticated; set request.jwt.claim.sub='${ADM}'; select coalesce(json_agg(x),'[]') from public.${fn} x`)) }); return rt.fulfill({ headers: H, json: pedir(adm, fn, q.postDataJSON() || {}) }); }
      catch (e) { if (e.code === 'PT403') negados.push(fn); return rt.fulfill({ status: e.code === 'PT403' ? 403 : e.code === '42883' ? 404 : 400, headers: H, json: { code: e.code === '42883' ? 'PGRST202' : e.code, message: e.message } }); }
    });
    const pg = await ctx.newPage(); pg.setDefaultTimeout(9000); pg.on('pageerror', (e) => erros.push(e.message)); await pg.clock.install(); return { ctx, pg };
  };
  const { ctx, pg } = await contexto(), U = 'http://localhost:8785/pops/', t = (s) => pg.innerText(s), foto = (m, g = pg) => g.screenshot({ path: `${OUT}/${m}.png`, fullPage: true }), ir = (h) => pg.evaluate((y) => { location.hash = y; }, h);
  const ate = async (f, k = 80) => { for (let i = 0; i < k; i++) { try { if (await f()) return true; } catch { /* ainda não */ } await new Promise((ok) => setTimeout(ok, 100)); } return false; };
  const ler = async (code) => { await pg.click(`#estudo [data-pop="${code}"]`); await pg.waitForSelector('#estFim .alert'); };
  const fim = () => pg.evaluate(() => document.getElementById('estFim').scrollIntoView({ block: 'center' }));

  // 2. Colaborador travado
  await pg.goto(U + '#ponto'); await pg.waitForSelector('body.visitante'); chk('link direto do ponto cai no início', !(await pg.locator('#pLogin').count()));
  await pg.click('.entrada a[href="#entrar"]'); await pg.fill('#pUsu', 'roberto'); await pg.fill('#pSen', 'segredo1'); await pg.click('#pEntrar'); await pg.waitForSelector('body.modo-inicio #quemSair'); await pg.clock.runFor(6000);
  chk('início: só os POPs abrem', (await pg.locator('#inicio .opcao[href]').count()) === 1 && (await pg.locator('#inicio .opcao.travada').count()) === 4 && (await pg.getAttribute('#inicio .opcao[href]', 'href')) === '#pops'); chk('menu de baixo: início e POPs', (await pg.locator('.dock a:visible').count()) === 2); chk('aviso da trava', await pg.isVisible('.so-trava')); await foto('s1-inicio');
  let abriu = false; for (const h of ['ponto', 'leitura', 'ranking', 'profissionais']) { await ir(h); await pg.waitForTimeout(150); if (!(await pg.isVisible('#inicio'))) abriu = true; } chk('endereço digitado não abre função travada', !abriu);
  await ir('pops'); await pg.waitForSelector('#estudo .est li'); chk('lista de estudo com os 15 POPs', (await pg.locator('.est li').count()) === 15 && /0 de 15 lidos/.test(await t('#estudo'))); chk('sem regras do condomínio', (await pg.innerHTML('#conv')) === ''); await foto('s2-lista');
  // 3. Leitura
  await ler('POP-ARA-006'); await foto('s3-leitura'); await pg.clock.runFor(160000); chk('sem chegar ao fim, não registra', n() === 0 && /Leia até o fim/.test(await t('#estFim')));
  await fim(); await pg.clock.runFor(1500); chk('chegou ao fim: registra', await ate(async () => { await pg.clock.runFor(200); return n() === 1 && /Leitura registrada/.test(await t('#estFim')); })); await foto('s4-registrada');
  await pg.clock.runFor(200000); chk('a mesma leitura não registra duas vezes', n() === 1); await pg.click('#estVoltar'); chk('a lista marca o lido', await ate(async () => /1 de 15 lidos/.test(await t('#estudo'))));
  await ler('POP-ARA-005'); await fim(); await pg.clock.runFor(10000); chk('passou correndo: pede calma e não registra', n() === 1 && /Leia com calma/.test(await t('#estFim'))); await pg.click('#estVoltar'); await pg.clock.runFor(200000); chk('fechou antes: não registra', n() === 1);
  // 4. Relato
  await pg.fill('#relato', 'Bloco 4, cheiro de gás forte no hall'); await pg.click('#btn'); await pg.waitForSelector('#pop'); chk('relato: indica o POP, sem registro para enviar nem profissionais', !(await pg.locator('#copiar').count()) && !(await t('#profRelato')) && /190|193/.test(await t('#out'))); await foto('s5-relato');
  await pg.click('#out button[data-pop]'); await pg.waitForSelector('#estFim'); chk('do relato, abre o POP completo', true); await pg.click('#estVoltar');
  // 5. Sem internet
  caiu = true; await ctx.setOffline(true); await ler('POP-ARA-010'); await fim(); chk('sem internet: guarda no celular', await ate(async () => { await pg.clock.runFor(2000); return /guardada neste celular/.test(await t('#estFim')); }) && n() === 1); await foto('s6-offline');
  await ir(''); await pg.waitForSelector('#quemSair'); await pg.click('#quemSair'); await pg.waitForSelector('#pFicar'); chk('sair sem internet pede confirmação', /estudando os POPs/.test(await t('#ponto'))); await pg.click('#pFicar'); await pg.waitForSelector('#inicio:visible'); chk('continuar conectado volta ao início', !(await pg.locator('body.visitante').count()));
  caiu = false; await ctx.setOffline(false); chk('a internet voltou: envia sozinho', await ate(async () => { await pg.clock.runFor(1000); return n() === 2; }));
  chk('o app travado não pede função travada', negados.length === 0); if (negados.length) console.log(negados);
  // 6. Diretoria
  const dir = (await contexto()).pg; await dir.setViewportSize({ width: 390, height: 844 }); await dir.goto(U + '#diretoria-operacional'); await dir.fill('#dEmail', 'd@x.com'); await dir.fill('#dSenha', 'x'); await dir.click('#dEntrar'); await dir.locator('.opD, .bio-convite .ghost').first().waitFor(); const cv = dir.locator('.bio-convite .ghost'); if (await cv.count()) await cv.last().click(); await dir.waitForSelector('.opD');
  const td = (s) => dir.innerText(s); chk('painel: mostra as leituras de hoje', /2\s*POPs lidos hoje/i.test(await td('.opD .ctSaldo')) && /POP-ARA-006/.test(await td('.opD')) && /POP-ARA-010/.test(await td('.opD'))); await foto('s7-painel', dir);
  const P = await td('.opD'); chk('painel congelado: sem atraso, falta de registro, horas nem ranking', /congelados/.test(P) && !/Atrasos hoje|Sem registro|Passou da hora|Pontualidade|Quem está onde|bateram a entrada|sem jornada|Ranking|undefined|NaN/.test(P));
  for (const a of ['registros', 'desvios', 'avisos']) { await dir.click(`[data-aba=${a}]`); chk(`aba ${a} abre para a diretoria, com o aviso`, await ate(async () => /Ponto travado para a equipe/.test(await td('#dConteudo')) && (await dir.locator('#dConteudo .card').count()) > 0 && !/Carregando/.test(await td('#dConteudo')))); }
  await dir.click('[data-aba=leitura]'); await dir.waitForSelector('.esL .aL'); const L = await td('.esL'); chk('aba: quem, qual POP, quando e quantos', /Roberto <b>Silva<\/b>/.test(L) && /2 de 15/.test(L) && /0 de 15/.test(L) && /às \d\d:\d\d/.test(L)); await dir.waitForSelector('.lTrava .alert'); await dir.waitForTimeout(400); await foto('s8-aba', dir); chk('cabe no celular', await dir.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  sql(`insert into pops_leituras (chave, colaborador_id, nome, condominio, code, titulo, lido_em, segundos) select gen_random_uuid(), id, nome, 'Residencial Jardins', 'POP-ARA-001', 'T', now(), 99 from ponto_colaboradores where usuario='ana'`); chk('aba aberta: leitura nova aparece sozinha', await ate(async () => { await dir.clock.runFor(61000); return /POP-ARA-001/.test(await td('.esL .aL')); }, 20));
  const [bx] = await Promise.all([dir.waitForEvent('download'), dir.click('.esCsv')]); chk('planilha', /POP-ARA-010/.test(fs.readFileSync(await bx.path(), 'utf8')));
  // 6b. Diretoria com acesso total, com a trava ligada para a equipe
  sql(`insert into prof_profissionais (nome, telefone, servicos) values ('Zeca Teste','83999990000','{Encanador}'); with d as (insert into documentos (condominio_id, tipo, nome_arquivo, caminho) values ('${C1}', 'convencao', 'x.pdf', 'x') returning id) insert into trechos (documento_id, condominio_id, tipo, referencia, secao, texto, ordem) select id, '${C1}', 'convencao', 'Art. 77', '', 'Vazamento de gás: avisar o síndico.', 1 from d`);
  const ird = async (h) => { await dir.evaluate((y) => { location.hash = y; }, h); }; await ird(''); await dir.waitForSelector('body.modo-inicio #quemSair');
  chk('diretoria: tudo aberto no início', (await dir.locator('#inicio .opcao[href]').count()) === 5 && !(await dir.locator('.travada').count()) && (await dir.locator('.dock a:visible').count()) === 5 && /acesso total da diretoria/.test(await td('.so-trava'))); await foto('d1-inicio', dir);
  await ird('ranking'); chk('diretoria: ranking', await ate(async () => /Como está a equipe/.test(await td('#ponto')) && /Ana Lima/.test(await td('.rk')) && !/Seus pontos|\(você\)/.test(await td('#ponto')))); await foto('d2-ranking', dir);
  await ird('profissionais'); chk('diretoria: profissionais', await ate(async () => /Zeca Teste/.test(await td('.pfs'))));
  await ird('pops'); await dir.waitForSelector('#convDir'); await dir.selectOption('#convDir', C1); await dir.waitForFunction(() => CONV.condo && !CONV.carregando); await dir.fill('#relato', 'Vazamento na garagem, cheiro de gás forte'); await dir.click('#btn'); chk('diretoria: regras do condomínio, registro e profissionais no relato', await ate(async () => /Art\. 77/.test(await td('#out')) && (await dir.locator('#copiar').count()) === 1 && /Zeca/.test(await td('#profRelato')))); await foto('d3-relato', dir);
  await ird('ponto'); await dir.waitForSelector('#pLogin'); chk('diretoria: o ponto explica que é de um cadastro', /liberada para você/.test(await td('#ponto'))); await foto('d4-ponto', dir);
  await dir.fill('#pUsu', 'ana'); await dir.fill('#pSen', 'segredo1'); await dir.click('#pEntrar'); const cb = dir.locator('.bio-convite .ghost'); await ate(async () => (await dir.locator('[data-ponto=entrada]').count()) || (await cb.count())); if (await cb.count()) await cb.last().click(); await dir.waitForSelector('[data-ponto=entrada]'); chk('diretoria com um cadastro: o ponto abre', true);
  await dir.context().grantPermissions(['geolocation']); await dir.context().setGeolocation({ latitude: -7.1195, longitude: -34.845, accuracy: 5 }); await dir.click('[data-ponto=entrada]'); chk('e confere o local, sem recusa do banco', await ate(async () => { await dir.clock.runFor(1000); return dir.locator('#pOk').count(); }) && negados.length === 0);
  await ird('leitura'); chk('e o POP do dia abre', await ate(async () => (await dir.locator('#lOk').count()) === 1)); await ird('');
  chk('o colaborador continua travado', erro(() => pedir(false, 'prova_ranking', T)) === 'PT403' && erro(() => pedir(false, 'prof_listar', T)) === 'PT403' && erro(() => pedir(false, 'pops_regras_diretoria', { p_condominio: null })) === '42501'); await pg.reload(); await pg.waitForSelector('#quemSair'); chk('no celular dele, só os POPs', (await pg.locator('#inicio .opcao[href]').count()) === 1);
  const outro = '00000000-0000-0000-0000-00000000000b'; chk('sócio não passa pela trava', erro(() => sql(`insert into auth.users values ('${outro}','s@x.com'); set role authenticated; set request.jwt.claim.sub='${outro}'; set request.path='/rpc/prof_listar'; select app_conferir_pedido()`)) === 'PT403');
  await dir.click('#quemSair'); await dir.waitForSelector('body.visitante'); chk('diretoria saiu: volta a travar', !(await dir.locator('#inicio .opcao[href]').count()));
  await dir.goto(U + '#diretoria-operacional'); await dir.fill('#dEmail', 'd@x.com'); await dir.fill('#dSenha', 'x'); await dir.click('#dEntrar'); await ate(async () => { if (await cv.count()) await cv.last().click(); return dir.locator('.opD').isVisible(); });
  // 7. Destravar e travar de novo, sem publicar o app
  trava(false); await pg.reload(); await ir(''); chk('destravou: tudo volta sozinho', await ate(async () => (await pg.locator('#inicio .opcao[href]').count()) === 5)); await ir('ponto'); await pg.waitForSelector('[data-ponto=entrada]'); chk('destravado: o ponto abre', true);
  await dir.reload(); await ate(async () => { if (await dir.locator('#tSenha').isVisible()) { await dir.fill('#tSenha', 'x'); await dir.click('#tEntrar'); } return dir.locator('.opD').isVisible(); }); chk('destravado: o painel volta com o horário', await ate(async () => { await dir.clock.runFor(61000); return /Atrasos hoje/.test(await td('.opD')) && !/congelados/.test(await td('.opD')); }, 20)); await dir.click('[data-aba=registros]'); chk('destravado: a aba de registros volta', await ate(() => dir.locator('.rF').count()));
  trava(true); await pg.evaluate(() => window.dispatchEvent(new Event('online'))); chk('travou com o ponto aberto: volta ao início', await ate(async () => (await pg.isVisible('#inicio')) && (await pg.locator('.travada').count()) === 4));
  await pg.click('#quemSair'); await pg.waitForSelector('body.visitante'); chk('sair funciona', true); chk('não estoura a largura', await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  chk('sem erros de JavaScript', erros.length === 0); if (erros.length) console.log(erros);
  console.log(falhas ? `${falhas} falhas` : 'Tudo certo'); await b.close(); srv.close(); process.exitCode = falhas ? 1 : 0;
})().catch((e) => { console.error(e); process.exit(1); });
