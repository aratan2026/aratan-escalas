// Teste da aba Contabilidade no navegador, com o SQL de verdade (Postgres local). Nomes e valores de mentira.
// Uso: sh teste-ponto.sh --so-criar && node teste-contabilidade.cjs
const { chromium } = require('playwright'); const { spawnSync } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.resolve(__dirname, '../../..'), PG = process.env.PONTO_PG || '/tmp/pontopg', OUT = '/tmp/ghtest'; fs.mkdirSync(OUT, { recursive: true });
const srv = http.createServer((q, s) => { let f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'Content-Type': /\.m?js$/.test(f) ? 'text/javascript' : f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); fs.createReadStream(f).pipe(s); }).listen(8772);
const sql = (t) => { const r = spawnSync('psql', ['-q', '-At', '-h', PG, '-p', '5544', '-U', 'postgres', '-d', 'ponto', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose'], { input: t, encoding: 'utf8' }); if (r.status) { const m = r.stderr.match(/ERROR:\s+(\w{5}): (.*)/) || [0, 'XX', r.stderr]; throw Object.assign(new Error(m[2]), { code: m[1] }); } return r.stdout.trim(); };
const ADM = '00000000-0000-0000-0000-00000000000a', OUTRO = '00000000-0000-0000-0000-00000000000b', C1 = '10000000-0000-0000-0000-000000000001';
const lit = (v) => (v == null ? 'null' : typeof v === 'boolean' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'), jwt = `${b64({ alg: 'HS256' })}.${b64({ sub: ADM, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.c2ln`;
let falhas = 0; const chk = (n, c) => { console.log((c ? '✅ ' : '❌ ') + n); if (!c) falhas++; };
const mes = (n) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + n); return d.toISOString().slice(0, 7); };
(async () => {
  const L = await import('./contab-lib.js');
  // Contas
  chk('lê valores', JSON.stringify(['1.500,00', 'R$ 49,50', '1500', '1.500', '10.5', '0', 'abc', '-3', '1,234'].map(L.lerValor)) === JSON.stringify([1500, 49.5, 1500, 1500, 10.5, null, null, null, null]));
  const f = (natureza, valor, data, o = {}) => ({ natureza, valor, data, pago: true, em_bens: false, projeto: '', socio_id: null, categoria: '', condominio_id: null, ...o });
  const ex = [f('aporte', 100.1, '2026-01-05', { socio_id: 'a', projeto: 'P' }), f('aporte', 200.2, '2026-01-06', { socio_id: 'b', projeto: 'P' }), f('investimento', 150.15, '2026-03-01', { projeto: 'P' }), f('receita', 500, '2026-03-02'), f('despesa', 700, '2026-03-03'), f('retirada', 10, '2026-03-04', { socio_id: 'a' }), f('aporte', 9999, '2026-01-01', { socio_id: 'a', em_bens: true }), f('despesa', 5555, '2026-04-01', { pago: false })];
  const r = L.resumo(ex); chk('saldo ignora bens e previstos', r.saldo === 10010 + 20020 - 15015 + 50000 - 70000 - 1000); chk('prejuízo só da operação', r.resultado === -20000); chk('falta recuperar investimento e prejuízo', r.aRecuperar === 15015 + 20000);
  chk('saldo do mês inclui os anteriores', L.resumo(ex, '2026-02').saldo === 30030 && L.resumo(ex, '2026-02').entrou === 0); chk('meses sem movimento aparecem', L.porMes(ex).map((m) => m.mes).join() === '2026-01,2026-02,2026-03' && L.porMes(ex)[2].saldo === r.saldo);
  const s = L.porSocio(ex, [{ id: 'a', nome: 'A' }, { id: 'b', nome: 'B' }]); chk('gasto do projeto dividido na proporção', s.find((x) => x.id === 'a').destinos[0].usado === 5005 && s.find((x) => x.id === 'b').destinos[0].usado === 10010); chk('escala redonda', L.escala(-442.87, 1500).join() === '-500,0,500,1000,1500');

  for (const a of ['supabase-leitura.sql', 'supabase-pops-login.sql', 'supabase-contabilidade.sql', 'supabase-contabilidade.sql']) sql(fs.readFileSync(path.join(__dirname, a), 'utf8'));
  sql(`insert into auth.users values ('${ADM}','diretoria@aratan.com'),('${OUTRO}','outro@x.com'); insert into admins values ('${ADM}','Dir'); insert into condominios (id,nome) values ('${C1}','Residencial Jardins');`);
  const como = (papel, id, q) => { try { return sql(`set role ${papel}; set request.jwt.claim.sub='${id}'; ${q}`); } catch (e) { return e.code; } };
  sql("insert into fin_socios (nome) values ('Teste RLS')");
  for (const t of ['fin_socios', 'fin_lancamentos', 'fin_historico', 'fin_planilha']) chk(`${t}: sem login não lê`, como('anon', '', `select count(*) from ${t}`) === '42501');
  chk('login comum não lê nem grava', como('authenticated', OUTRO, 'select count(*) from fin_socios') === '0' && como('authenticated', OUTRO, "insert into fin_socios (nome) values ('x')") === '42501');
  chk('diretoria lê', como('authenticated', ADM, 'select count(*) from fin_socios') === '1'); chk('histórico não aceita escrita', como('authenticated', ADM, 'delete from fin_historico') === '42501');
  sql("insert into fin_planilha (id, chave_hash) values (1, encode(sha256('segredo'::bytea),'hex'))"); chk('planilha: chave certa e errada', sql("select fin_ler_planilha('segredo')") === '[]' && sql("select fin_ler_planilha('x') is null") === 't' && sql('select fin_ler_planilha(null) is null') === 't'); chk('planilha: ninguém chama pelo app', como('authenticated', ADM, "select fin_ler_planilha('segredo')") === '42501');
  sql('delete from fin_socios; truncate fin_historico');

  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true }), H = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' }; let enviados = 0;
  await ctx.addInitScript(() => { navigator.share = async (d) => { window.__enviado = d.text; }; localStorage.setItem('ara_instalar', '1'); });
  await ctx.route('https://trnifuwkcrftwugjoprn.supabase.co/**', (rt) => {
    const q = rt.request(), u = new URL(q.url()), p = u.pathname; if (q.method() === 'OPTIONS') return rt.fulfill({ status: 200, headers: { ...H, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (p === '/auth/v1/token') return rt.fulfill({ headers: H, json: { access_token: jwt, refresh_token: 'rt', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user: { id: ADM, email: 'diretoria@aratan.com', aud: 'authenticated', role: 'authenticated' } } });
    if (p.startsWith('/auth')) return rt.fulfill({ status: 204, headers: H });
    if (p.startsWith('/storage')) { enviados++; return rt.fulfill({ headers: H, json: { Key: 'x', Id: 'x' } }); }
    const papel = `set role authenticated; set request.jwt.claim.sub='${ADM}';`;
    try {
      if (!p.includes('/rpc/')) {
        const t = p.replace('/rest/v1/', ''), id = (u.searchParams.get('id') || '').replace('eq.', ''), d = q.postDataJSON(), m = q.method();
        if (m === 'GET') return rt.fulfill({ headers: H, json: JSON.parse(sql(`${papel} select coalesce(json_agg(x),'[]') from (select * from public.${t} order by ${t === 'fin_lancamentos' ? 'data desc, criado_em desc, id' : t === 'fin_historico' ? 'id desc' : '1'}) x`)) });
        sql(papel + (m === 'POST' ? [].concat(d).map((x) => `insert into ${t} (${Object.keys(x)}) values (${Object.values(x).map(lit)});`).join('') : m === 'PATCH' ? `update ${t} set ${Object.entries(d).map(([k, v]) => `${k}=${lit(v)}`)} where id='${id}'` : `delete from ${t} where id='${id}'`));
        return rt.fulfill({ status: 204, headers: H });
      }
      const a = q.postDataJSON() || {}, x = sql(`${papel} select to_json(public.${p.split('/').pop()}(${Object.entries(a).map(([k, v]) => `${k} => ${lit(v)}`).join(', ')}))`);
      return rt.fulfill({ headers: H, json: x ? JSON.parse(x) : null });
    } catch (e) { const n = e.code === '42883'; return rt.fulfill({ status: n ? 404 : e.code === '23503' ? 409 : 400, headers: H, json: { code: n ? 'PGRST202' : e.code, message: e.message } }); }
  });
  const pg = await ctx.newPage(), erros = []; pg.on('pageerror', (e) => erros.push(e.message));
  const foto = async (n) => { await pg.waitForTimeout(250); await pg.screenshot({ path: `${OUT}/${n}.png`, fullPage: true }); }, sub = async (k) => { await pg.click(`[data-sub=${k}]`); await pg.waitForSelector(`.ctT-${k}`); }, largura = () => pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  sql("insert into fin_socios (nome) values ('Ana <b>Teste</b>'),('Bruno Exemplo')");   // o cadastro pela tela está em teste-acesso-socio.cjs
  await pg.goto('http://localhost:8772/pops/#diretoria'); await pg.waitForSelector('#dir .opcao'); chk('tela de escolha com as duas áreas', (await pg.locator('#dir .opcao b').allTextContents()).join() === 'Diretoria Operacional,Acesso Sócio Investidor'); await foto('k0-escolha'); await pg.click('.opcao[href="#diretoria-contabilidade"]'); await foto('k0-login'); await pg.fill('#dEmail', 'diretoria@aratan.com'); await pg.fill('#dSenha', 'x'); await pg.click('#dEntrar'); await pg.waitForTimeout(800); const cv = pg.locator('.bio-convite .ghost'); if (await cv.count()) await cv.last().click();
  await pg.waitForSelector('.ctVazio'); chk('começa vazia, sem inventar números', !/R\$/.test(await pg.textContent('.ctC')));
  // Sócios
  await sub('socios');
  chk('sócios na tela, HTML como texto', sql('select count(*) from fin_socios') === '2' && (await pg.locator('.ctC h2 b').count()) === 0);
  // Lançamentos pelo formulário
  const lancar = async (n, v, desc, o = {}) => {
    await pg.goto(`http://localhost:8772/pops/#diretoria-contabilidade/novo/${n}`); const g = pg.locator('.ctForm'); await pg.waitForSelector(`.ctT-novo [name=nat][value=${n}]`, { state: 'attached' }); if (o.proj || o.rep || o.link || o.condo || o.bens) await g.locator('.ctExtra summary').click();
    await g.locator('[name=valor]').fill(v); await g.locator('[name=desc]').fill(desc); if (o.data) await g.locator('[name=data]').fill(o.data); if (o.pago) await g.locator('.ctSeg label').nth(1).click();
    for (const k of ['cat', 'proj', 'rep', 'link']) if (o[k]) await g.locator(`[name=${k}]`).fill(o[k]); for (const k of ['socio', 'quem', 'condo']) if (o[k]) await g.locator(`[name=${k}]`).selectOption(o[k]); if (o.bens) await g.locator('[name=bens]').check(); if (o.arq) await g.locator('[name=arq]').setInputFiles(o.arq);
    await g.locator('.primary').click(); if (o.erro) { await pg.waitForSelector('.ctForm .conv-erro'); return pg.locator('.ctForm .conv-erro').first().textContent(); } await pg.waitForSelector(`.ctAviso:has-text("${desc}")`);
  };
  chk('valor inválido é recusado', /1\.500,00/.test(await lancar('despesa', '12,345', 'Errado', { erro: 1 }))); chk('pago no futuro é recusado', /futuro/.test(await lancar('despesa', '10', 'Errado', { data: `${mes(2)}-01`, erro: 1 })));
  fs.writeFileSync('/tmp/ghtest/nota.pdf', '%PDF-1.4');
  await lancar('aporte', '20.000,00', 'Aporte inicial', { socio: { label: 'Ana <b>Teste</b>' }, proj: 'Implantação', data: `${mes(-5)}-03` });
  await lancar('investimento', '8.450,90', 'Computadores', { cat: 'Equipamentos e móveis', proj: 'Implantação', data: `${mes(-5)}-10`, arq: '/tmp/ghtest/nota.pdf' }); chk('comprovante enviado', enviados === 1 && /^financeiro\/.+\.pdf$/.test(sql("select comprovante from fin_lancamentos where descricao='Computadores'")));
  await lancar('investimento', '600', 'Uniformes', { cat: 'Uniformes', proj: 'Uniformes', data: `${mes(-4)}-10`, quem: { label: 'Bruno Exemplo, do próprio bolso' } }); chk('sócio pagou do bolso: vira aporte e gasto', sql("select string_agg(natureza||valor, ',' order by natureza) from fin_lancamentos where descricao='Uniformes'") === 'aporte600.00,investimento600.00');
  await lancar('aporte', '10.000', 'Móveis do sócio', { socio: { label: 'Bruno Exemplo' }, bens: 1, data: `${mes(-5)}-04` });
  for (const [m, rec, desp] of [[-4, '', '5.200'], [-3, '4.000', '6.100,55'], [-2, '9.000', '6.300'], [-1, '12.500', '6.410,20']]) { if (rec) await lancar('receita', rec, `Mensalidade ${m}`, { cat: 'Mensalidade de condomínio', condo: C1, data: `${mes(m)}-05` }); await lancar('despesa', desp, `Folha ${m}`, { cat: 'Salários e encargos', condo: C1, data: `${mes(m)}-06` }); }
  await lancar('despesa', '900', 'Contador', { cat: 'Contador e jurídico', pago: '0', rep: '3', data: `${mes(1)}-28` }); chk('repete nos meses seguintes', sql("select count(*) from fin_lancamentos where descricao='Contador' and not pago") === '4');
  await lancar('retirada', '500', 'Lucro dividido', { socio: { label: 'Ana <b>Teste</b>' }, data: `${mes(-1)}-20` });
  const esperado = 2000000 - 845090 - 520000 + 400000 - 610055 + 900000 - 630000 + 1250000 - 641020 - 50000;
  await sub('resumo'); chk('saldo na tela', (await pg.textContent('.ctSaldo strong')) === L.reais(esperado)); chk('largura do resumo', await largura()); await foto('k1-resumo');
  await sub('novo'); await foto('k5-tipos'); chk('pergunta o que aconteceu', (await pg.locator('.ctFatos a').count()) === 5); await pg.goBack(); await pg.waitForSelector('.ctT-resumo .ctAlvo'); chk('voltar do celular volta de tela', true); await pg.locator('.ctAlvo').first().click(); chk('tocar no mês mostra os valores', /20\.000,00/.test(await pg.textContent('.ctDet')) && /8\.450,90/.test(await pg.textContent('.ctDet')));
  await pg.selectOption('.ctPer', mes(-4)); chk('período muda tudo: prejuízo do mês', /Prejuízo/.test(await pg.textContent('.ctNum')) && /5\.200,00/.test(await pg.textContent('.ctNum'))); await foto('k2-mes'); await pg.selectOption('.ctPer', '');
  await pg.click('.ctEnv'); const txt = await pg.evaluate(() => window.__enviado); chk('resumo para enviar', /Saldo em caixa/.test(txt) && !/<|\*\*/.test(txt.replace('Ana <b>Teste</b>', '').replace('Ana *Teste*', '')));
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('.ctCsv')]); const planilha = fs.readFileSync(await dl.path(), 'utf8'); chk('planilha com todos os lançamentos', planilha.split('\r\n').length === 1 + Number(sql('select count(*) from fin_lancamentos')) && planilha.includes('"20000,00"'));
  await pg.click('.ctPdf'); await pg.waitForSelector('#compr .ctLogo'); await pg.pdf({ path: `${OUT}/k-relatorio.pdf`, preferCSSPageSize: true, printBackground: false }); await pg.click('[data-fecha]');
  await pg.locator('[data-pagar]').first().click(); await pg.waitForSelector('.ctAviso:has-text("Baixado")'); chk('marcar como pago', sql("select count(*) from fin_lancamentos where descricao='Contador' and pago") === '1');
  await sub('socios'); chk('largura dos sócios', await largura()); chk('onde investiu', /Implantação/.test(await pg.textContent('[data-s]')) && /8\.450,90 já usados/.test(await pg.textContent('[data-s]'))); await foto('k3-socios');
  // Parte paga em verde, parte que falta em vermelho; depois de confirmada, vira verde
  await lancar('aporte', '42,50', 'Metade da estampa', { socio: { label: 'Ana <b>Teste</b>' }, proj: 'Estampa', data: `${mes(0)}-01` });
  await lancar('aporte', '43,50', 'Outra metade da estampa', { socio: { label: 'Bruno Exemplo' }, proj: 'Estampa', data: `${mes(0)}-01`, pago: '0' });
  await sub('socios'); const cart = (n) => pg.locator(`[data-s]:has-text("${n}") .ctDes:has-text("Estampa")`);
  chk('pago em verde, sem parecer que falta', /Pago/.test(await cart('Ana').textContent()) && /Valor recebido/.test(await cart('Ana').textContent()) && (await cart('Ana').locator('.tPago').count()) === 1);
  chk('parte que falta fica pendente em vermelho', /43,50[\s\S]*Pendente/.test(await cart('Bruno').textContent()) && (await cart('Bruno').locator('.tPend').evaluate((e) => getComputedStyle(e).backgroundColor)) === 'rgb(179, 38, 30)'); chk('largura com os selos', await largura()); await foto('k3-pendente');
  await sub('resumo'); await foto('k1-pendente'); await pg.locator('.ctPrev:has-text("Outra metade") [data-pagar]').click(); await pg.waitForSelector('.ctAviso:has-text("Baixado")'); await sub('socios'); chk('confirmado vira pago', (await cart('Bruno').locator('.tPago').count()) === 1 && (await pg.locator('.ctC .tPend').count()) === 0);
  sql("delete from fin_lancamentos where projeto='Estampa'; delete from fin_historico where antes->>'projeto'='Estampa'"); await pg.reload(); await pg.locator('#tSenha').fill('x'); await pg.click('#tEntrar'); await pg.locator('.ctT-socios, .bio-convite').first().waitFor(); if (await cv.count()) await cv.last().click(); await pg.waitForSelector('.ctT-socios');
  await sub('entenda'); await foto('k4-entenda');
  // Editar, excluir e histórico
  await sub('resumo'); await pg.click('.ctAcoes a:has-text("Investi")'); await pg.waitForSelector('.ctSug button'); await pg.click('.ctSug button:has-text("Uniformes")'); chk('sugestão preenche a categoria', (await pg.inputValue('[name=cat]')) === 'Uniformes'); await foto('k5-form'); chk('largura do formulário', await largura()); await sub('lancamentos'); await pg.fill('.ctQ', 'computad'); chk('pesquisa', (await pg.locator('.ctL .ctIt').count()) === 1);
  await pg.click('.ctL .ctIt'); await pg.waitForSelector('.ctT-item'); await foto('k6-item'); await pg.click('text=Corrigir'); await pg.waitForSelector('.ctT-corrigir'); const g = pg.locator('.ctForm'); chk('editar mostra o valor', (await g.locator('[name=valor]').inputValue()) === '8.450,90'); await g.locator('[name=valor]').fill('8.500'); await g.locator('.primary').click(); await pg.waitForSelector('.ctAviso:has-text("Alterado")'); chk('editar mantém o comprovante', /^8500.00\|financeiro/.test(sql("select valor||'|'||comprovante from fin_lancamentos where descricao='Computadores'")));
  await pg.click('.ctL .ctIt:has-text("Computadores")'); await pg.click('.ctExc'); await pg.click('.ctSim'); await pg.waitForSelector('.ctAviso:has-text("Excluído")'); chk('exclui', sql("select count(*) from fin_lancamentos where descricao='Computadores'") === '0');
  await pg.click('.ctHist summary'); await pg.waitForSelector('.ctHist .aL'); const h = await pg.textContent('.ctHist'); chk('histórico guarda antes e depois', /Excluído/.test(h) && /8\.450,90[\s\S]*Ficou:[\s\S]*8\.500,00/.test(h) && sql(`select count(*) from fin_historico where por='${ADM}'`) === '3'); await foto('k6-lista');
  await pg.click('.ctFil [data-n=receita]'); chk('filtro por tipo', (await pg.locator('.ctL .ctIt').count()) === 3); await pg.click('.ctFil [data-n=""]');
  // Trocar de área: sem pedir a senha de novo; a Contabilidade não aparece no Operacional
  await pg.click('.ctCab .ctAv'); await foto('k8-conta'); await pg.click('a[href="#diretoria-operacional"]'); await pg.waitForSelector('[data-aba=colaboradores]'); chk('operacional sem a contabilidade', (await pg.locator('[data-aba=contabilidade]').count()) === 0 && (await pg.locator('#dTrava').count()) === 0); await pg.click('a:has-text("Trocar de área")'); await pg.click('.opcao[href="#diretoria-contabilidade"]'); await pg.waitForSelector('.ctT-resumo');
  await pg.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); chk('sair do app trava a contabilidade da diretoria', (await pg.locator('#dTrava').count()) === 1 && !(await pg.isVisible('.ctC'))); await pg.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
  await pg.evaluate(() => { location.hash = '#diretoria'; }); await pg.waitForSelector('#dir .opcao'); chk('na escolha não fica travado', (await pg.locator('#dTrava').count()) === 0); await pg.click('.opcao[href="#diretoria-contabilidade"]'); await pg.waitForSelector('#tSenha'); chk('voltar para a área pede a senha', true); await pg.fill('#tSenha', 'x'); await pg.click('#tEntrar'); await pg.waitForSelector('.ctT-resumo, .bio-convite'); if (await cv.count()) await cv.last().click(); await pg.waitForSelector('.ctT-resumo');
  await pg.setViewportSize({ width: 1100, height: 900 }); await foto('k7-largo');
  // Diretor fora das telas: some o nome e o aporte em bens; o dinheiro que passou pelo caixa fica, e o saldo não muda
  await pg.setViewportSize({ width: 390, height: 844 }); sql("insert into fin_lancamentos (data,natureza,descricao,valor,socio_id) select current_date,'retirada','Lucro do diretor',100,id from fin_socios where nome='Bruno Exemplo'"); const recarregar = async (h, alvo) => { await pg.evaluate((x) => { location.hash = x; }, h); await pg.reload(); await pg.locator('#tSenha').fill('x'); await pg.click('#tEntrar'); await pg.locator(`${alvo}, .bio-convite`).first().waitFor(); if (await cv.count()) await cv.last().click(); await pg.waitForSelector(alvo); };
  await recarregar('#diretoria-contabilidade', '.ctT-resumo'); const antes = await pg.textContent('.ctSaldo strong'); await sub('socios'); chk('antes: os dois e os bens', (await pg.locator('.ctC [data-s]').count()) === 2 && /10\.000,00 em bens/.test(await pg.textContent('.ctSaldo')));
  await pg.click('a[href="#diretoria-operacional/socios"]'); const fb = pg.locator('.cItem:has-text("Bruno Exemplo")'); await fb.locator('summary').click(); await fb.locator('[name=investidor]').uncheck(); await foto('k9-ficha'); await fb.locator('.sDados .primary').click(); await pg.waitForSelector('.cItem .tag:has-text("Fora da contabilidade")'); chk('cadastro guarda a escolha', sql("select string_agg(nome, ',') from fin_socios where investidor") === 'Ana <b>Teste</b>');
  await recarregar('#diretoria-contabilidade', '.ctT-resumo'); chk('saldo não muda', (await pg.textContent('.ctSaldo strong')) === antes); await pg.click('.ctEnv'); await pg.click('.ctPdf'); await pg.waitForSelector('#compr .ctLogo'); const rel = await pg.textContent('#compr'); await pg.click('[data-fecha]'); await sub('socios'); const so = await pg.textContent('.ctC'); await foto('k9-socios'); await sub('lancamentos'); const la = await pg.textContent('.ctL');
  chk('sem o nome e sem os bens no resumo, no relatório, nos sócios e nos lançamentos', [await pg.evaluate(() => window.__enviado), rel, so, la].every((t) => !/Bruno|Móveis do sócio|em bens/.test(t))); chk('o dinheiro dele aparece como Diretoria', /Lucro do diretor[\s\S]*Diretoria/.test(la) && /Lucro do diretor \(Diretoria\)/.test(rel)); chk('porcentagem só entre investidores', /100%/.test(so));
  sql("update fin_planilha set chave_hash = encode(sha256('k'::bytea),'hex'); insert into fin_planilha (chave_hash) select encode(sha256('k'::bytea),'hex') where not exists (select 1 from fin_planilha)"); const pl = sql("select fin_ler_planilha('k')"); chk('planilha do Drive igual', !/Bruno|Móveis do sócio/.test(pl) && /"Diretoria"/.test(pl));
  chk('sem erros na página' + (erros.length ? ': ' + erros.join(' | ') : ''), !erros.length);
  await b.close(); srv.close(); console.log(falhas ? `${falhas} falhas` : 'Tudo certo'); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
