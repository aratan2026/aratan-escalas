// Teste dos profissionais validados no navegador, com o SQL de verdade (Postgres local). Nomes e telefones de mentira.
// Uso: sh teste-ponto.sh --so-criar && node teste-profissionais.cjs
const { chromium } = require('./destravado.cjs'); const { spawnSync } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.resolve(__dirname, '../../..'), PG = process.env.PONTO_PG || '/tmp/pontopg', OUT = '/tmp/ghtest'; fs.mkdirSync(OUT, { recursive: true });
const srv = http.createServer((q, s) => { let f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'Content-Type': /\.m?js$/.test(f) ? 'text/javascript' : f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); fs.createReadStream(f).pipe(s); }).listen(8771);
const sql = (t) => { const r = spawnSync('psql', ['-q', '-At', '-h', PG, '-p', '5544', '-U', 'postgres', '-d', 'ponto', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose'], { input: t, encoding: 'utf8' }); if (r.status) { const m = r.stderr.match(/ERROR:\s+(\w{5}): (.*)/) || [0, 'XX', r.stderr]; throw Object.assign(new Error(m[2]), { code: m[1] }); } return r.stdout.trim(); };
const ADM = '00000000-0000-0000-0000-00000000000a', C1 = '10000000-0000-0000-0000-000000000001';
const lit = (v) => (v == null ? 'null' : Array.isArray(v) ? `array[${v.map(lit).join(',')}]::text[]` : typeof v === 'object' ? `'${JSON.stringify(v).replace(/'/g, "''")}'` : typeof v === 'boolean' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'), jwt = `${b64({ alg: 'HS256' })}.${b64({ sub: ADM, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.c2ln`;
let falhas = 0; const chk = (n, c) => { console.log((c ? '✅ ' : '❌ ') + n); if (!c) falhas++; };
(async () => {
  for (const f of ['supabase-leitura.sql', 'supabase-provinha.sql', 'supabase-pops-login.sql', 'supabase-profissionais.sql', 'supabase-profissionais.sql']) sql(fs.readFileSync(path.join(__dirname, f), 'utf8'));
  require('./textos-teste.cjs').carregar(sql);
  const P = [['Hidro Teste & Cia', '83999990001', ['Encanador', 'Caça vazamentos']], ['Beto <b>Vidros</b>', '83999990002', ['Vidraceiro']], ['Gesso Bom', '83999990003', ['Gesseiro']], ['Mantas PB', '83999990004', ['Manta asfáltica']], ['Pipa Água', '8332440005', ['Carro Pipa'], false], ['Sobe Desce', '83999990006', ['Elevadores']], ['Afina Som', '83999990007', ['Afinador de piano']], ...[1, 2, 3, 4].map((i) => [`Encanador ${i}`, `8399998000${i}`, ['Encanador', 'Eletricista']])];
  sql(`insert into auth.users values ('${ADM}','diretoria@aratan.com'); insert into admins values ('${ADM}','Dir'); insert into condominios (id,nome,latitude,longitude,raio_m) values ('${C1}','Residencial Jardins',-7.1195,-34.845,200); set request.jwt.claim.sub='${ADM}';
    select ponto_salvar_colaborador(null,'Sara Lima','sara','segredo1','${C1}',true,null,'supervisor'); select ponto_salvar_colaborador(null,'Caio Reis','caio','segredo1','${C1}',true,null,'colaborador');
    ${P.map(([n, t, s, z]) => `insert into prof_profissionais (nome,telefone,servicos,whatsapp) values (${lit(n)},${lit(t)},${lit(s)},${z !== false});`).join('')}`);
  const nega = (papel) => { try { return sql(`set role ${papel}; select count(*) from prof_profissionais`) === '0'; } catch (e) { return e.code === '42501'; } };
  sql("update prof_profissionais set telefone2='8332440099' where nome='Gesso Bom'");
  chk('sem login não lê a tabela', nega('anon')); chk('login que não é da diretoria não lê a tabela', nega('authenticated'));
  chk('sessão inválida não lista', JSON.parse(sql("set role anon; select prof_listar('x')")).erro === 'sessao');
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 390, height: 844 } }), H = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' };
  await ctx.addInitScript(() => { navigator.share = async (d) => { window.__enviado = d.text; }; localStorage.setItem('ara_instalar', '1'); });
  await ctx.route('https://trnifuwkcrftwugjoprn.supabase.co/**', (r) => {
    const q = r.request(), u = new URL(q.url()), p = u.pathname; if (q.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: { ...H, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (p === '/auth/v1/token') return r.fulfill({ headers: H, json: { access_token: jwt, refresh_token: 'rt', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user: { id: ADM, email: 'diretoria@aratan.com', aud: 'authenticated', role: 'authenticated' } } });
    if (p.startsWith('/auth')) return r.fulfill({ status: 204, headers: H });
    const adm = (q.headers().authorization || '').includes(jwt), papel = `set role ${adm ? 'authenticated' : 'anon'}; set request.jwt.claim.sub='${adm ? ADM : ''}';`;
    try {
      if (!p.includes('/rpc/')) {
        const t = p.replace('/rest/v1/', ''), id = (u.searchParams.get('id') || '').replace('eq.', ''), d = q.postDataJSON(), m = q.method();
        if (m === 'GET') return r.fulfill({ headers: H, json: JSON.parse(sql(`${papel} select coalesce(json_agg(x),'[]') from (select * from public.${t}${t === 'documentos' ? '' : ' order by nome'}) x`)) });
        sql(papel + (m === 'POST' ? `insert into ${t} (${Object.keys(d)}) values (${Object.values(d).map(lit)})` : m === 'PATCH' ? `update ${t} set ${Object.entries(d).map(([k, v]) => `${k}=${lit(v)}`)} where id='${id}'` : `delete from ${t} where id='${id}'`));
        return r.fulfill({ status: 204, headers: H });
      }
      const a = q.postDataJSON() || {}, s = sql(`${papel} select to_json(public.${p.split('/').pop()}(${Object.entries(a).map(([k, v]) => `${k} => ${lit(v)}`).join(', ')}))`);
      return r.fulfill({ headers: H, json: s ? JSON.parse(s) : null });
    } catch (e) { const f = e.code === '42883'; return r.fulfill({ status: f ? 404 : 400, headers: H, json: { code: f ? 'PGRST202' : e.code, message: e.message } }); }
  });
  const pg = await ctx.newPage(), erros = []; pg.on('pageerror', (e) => erros.push(e.message));
  const U = 'http://localhost:8771/pops/', foto = (n, fullPage = false) => pg.screenshot({ path: `${OUT}/${n}.png`, fullPage }), nomes = () => pg.locator('.pf-t b:visible').allTextContents();
  const largura = () => pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const relatar = async (t) => { await pg.fill('#relato', t); await pg.click('#btn'); await pg.waitForTimeout(350); };
  await pg.goto(U); await pg.waitForTimeout(400); await foto('f1-inicio', true);
  // Áreas que cada relato pede
  const A = await pg.evaluate((l) => l.map((t) => profAreasDoRelato(t).join('|')), ['Morador quer instalar blindex no banheiro', 'Infiltração no teto da garagem', 'Quero fazer um rebaixamento na sala', 'Cheiro de gás, vazamento de gás no hall', 'Rachadura próximo da coluna, perto do elevador', 'Síndico pediu as imagens da câmera da portaria', 'Vazamento de dados dos moradores', 'O portão elétrico parou', 'Preso no elevador', 'Moto parada no box da garagem', "Caixa d'água transbordando", 'Vou sair de férias']);
  const E = ['Vidraceiro e blindex', 'Infiltração e impermeabilização', 'Gesso, forro e rebaixamento', 'Gás', 'Engenharia e laudos', '', '', 'Portões e portas automáticas', 'Elevadores', '', "Água e caixa d'água", ''];
  E.forEach((e, i) => chk(`relato ${i + 1}: ${e || 'nenhuma'}${A[i] === e ? '' : ` (veio ${A[i]})`}`, A[i] === e));
  const F = await pg.evaluate(() => ['83 8800-0011', '(83) 98800-0012', '+55 83 3200-0013', '98800-0012', '0800 123 4567'].map(profFone)); chk('telefones', JSON.stringify(F) === JSON.stringify(['83988000011', '83988000012', '8332000013', null, '08001234567']));
  // Sem login, o relato só convida a entrar
  await pg.goto(U + '#pops'); await pg.waitForSelector('#pLogin'); chk('sem login não abre o assistente', !(await pg.locator('#relato').isVisible()));
  await pg.fill('#pUsu', 'sara'); await pg.fill('#pSen', 'segredo1'); await pg.click('#pEntrar'); await pg.waitForTimeout(700); const conv0 = pg.locator('.bio-convite .ghost'); if (await conv0.count()) await conv0.last().click(); await pg.waitForSelector('#relato:visible'); await relatar('Vazamento na pia do apto 302'); await pg.waitForSelector('#profRelato .pf'); chk('depois do login aparece no relato, até 3', (await nomes()).length === 3); chk('largura no relato', await largura());
  await pg.waitForTimeout(900); await pg.evaluate(() => scrollTo(0, document.getElementById('profRelato').offsetTop - 12)); await pg.waitForTimeout(300); await foto('f2-relato');
  const z = decodeURIComponent(await pg.locator('.pf-zap:visible').first().getAttribute('href')); chk('WhatsApp com o relato e o condomínio', z.startsWith('https://wa.me/558399998') && /Vazamento na pia do apto 302/.test(z) && /Residencial Jardins/.test(z) && /Unidade 302/.test(z));
  await pg.click('.pf-mais'); await pg.waitForSelector('#pfQ'); chk('ver todos já filtrado, com o relato', (await nomes()).length === 5 && (await pg.locator('.pf-rel').count()) === 1); await foto('f3-todos');
  await pg.click('#pfLimpa'); chk('mensagem sem o relato', !decodeURIComponent(await pg.locator('.pf-zap:visible').first().getAttribute('href')).includes('302'));
  await pg.goto(U + '#pops'); await relatar('Preciso de afinador de piano no salão'); chk('serviço fora das áreas', (await nomes()).join() === 'Afina Som');
  await relatar('Quero instalar blindex no banheiro'); chk('nome com HTML aparece como texto', (await nomes()).join() === 'Beto <b>Vidros</b>');
  await relatar('Rachadura na parede do bloco 2'); chk('sem profissional: avisa', /Ainda não há profissional/.test(await pg.textContent('#profRelato')));
  await relatar('Elevador quebrado e pessoa caiu da escada com hemorragia'); chk('risco de vida: profissionais depois do POP', await pg.evaluate(() => !!(document.getElementById('pop').compareDocumentPosition(document.getElementById('profRelato')) & 4)));
  await relatar('Vou sair de férias'); chk('relato sem serviço não mostra lista', (await pg.textContent('#profRelato')) === '');
  // Pesquisa
  await pg.goto(U + '#profissionais'); await pg.waitForSelector('#pfQ'); chk('entra pela aba com todos, sem relato', (await nomes()).length === P.length && (await pg.locator('.pf-rel').count()) === 0); chk('largura da pesquisa', await largura()); await foto('f4-pesquisa');
  for (const [t, n] of [['encanador', 5], ['vidraceiros', 1], ['vazamento', 5], ['mantas', 1], ['gesso', 1], ['pipa', 1], ['99990006', 1], ['xyz', 0]]) { await pg.fill('#pfQ', t); const v = (await nomes()).length; chk(`pesquisa "${t}": ${v}`, v === n); }
  await pg.fill('#pfQ', 'carro pipa'); chk('fixo sem WhatsApp: só ligar', (await pg.locator('.pf-zap:visible').getAttribute('href')) === 'tel:+558332440005'); await foto('f5-fixo');
  await pg.click('[data-prof]:visible'); chk('enviar contato', /Pipa Água[\s\S]*\(83\) 3244-0005/.test(await pg.evaluate(() => window.__enviado)));
  await pg.fill('#pfQ', 'rebaixamento'); chk('dois telefones', (await pg.locator('.pf-b a[href^=tel]:visible').count()) === 2 && (await nomes()).join() === 'Gesso Bom'); await foto('f8-dois');
  // Colaborador não vê
  await pg.evaluate(() => { localStorage.removeItem('ara_ponto'); }); await pg.reload(); await pg.fill('#pUsu', 'caio'); await pg.fill('#pSen', 'segredo1'); await pg.click('#pEntrar');
  await pg.waitForTimeout(700); const conv = pg.locator('.bio-convite .ghost'); if (await conv.count()) await conv.last().click();
  await pg.waitForSelector('text=Lista da Gerência e Supervisão'); chk('colaborador não vê a lista', (await nomes()).length === 0);
  await pg.goto(U + '#pops'); await pg.waitForTimeout(400); await relatar('Vazamento na pia'); chk('colaborador não vê no relato', (await pg.textContent('#profRelato')) === '');
  // Diretoria
  await pg.goto(U + '#diretoria-operacional'); await pg.waitForSelector('#dEmail'); await pg.fill('#dEmail', 'diretoria@aratan.com'); await pg.fill('#dSenha', 'x'); await pg.click('#dEntrar'); await pg.waitForTimeout(800); const cv = pg.locator('.bio-convite .ghost'); if (await cv.count()) await cv.last().click();
  await pg.click('[data-aba=profissionais]'); await pg.waitForSelector('.fL details'); chk('diretoria vê todos', (await pg.locator('.fL details').count()) === P.length); await foto('f6-diretoria', true);
  await pg.click('summary:has-text("Cadastrar profissional")'); const f = pg.locator('.fForm').first(); await f.locator('[name=nome]').fill('Novo Pintor'); await f.locator('[name=fone]').fill('8888-1234'); await f.locator('[name=serv]').fill('Pintor, Textura'); await f.locator('.primary').click(); chk('telefone sem DDD é recusado', /DDD/.test(await f.locator('.fMsg').textContent()));
  await f.locator('[name=fone]').fill('83 8888-1234'); await f.locator('.primary').click(); await pg.waitForSelector('text=Cadastrado'); chk('cadastra', sql("select telefone||array_to_string(servicos,'|') from prof_profissionais where nome='Novo Pintor'") === '83988881234Pintor|Textura');
  await pg.fill('.fQ', 'novo pintor'); await pg.click('.fL summary'); await pg.locator('.fL [name=ativo]').uncheck(); await foto('f7-editar', true); await pg.locator('.fL .primary').click(); await pg.waitForSelector('text=Alterado'); chk('esconde da lista', sql("select ativo from prof_profissionais where nome='Novo Pintor'") === 'f');
  await pg.click('.fL summary'); await pg.click('.fExc'); await pg.click('.fSim'); await pg.waitForSelector('text=foi excluído'); chk('exclui', sql("select count(*) from prof_profissionais where nome='Novo Pintor'") === '0');
  chk('sem erros na página' + (erros.length ? ': ' + erros.join(' | ') : ''), !erros.length);
  await b.close(); srv.close(); console.log(falhas ? `${falhas} falhas` : 'Tudo certo'); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
