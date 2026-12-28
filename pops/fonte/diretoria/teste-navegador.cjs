const { chromium } = require('./destravado.cjs');
const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.resolve(__dirname, '../../..'); fs.mkdirSync('/tmp/ghtest', { recursive: true });
const srv = http.createServer((q, s) => { let f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'Content-Type': f.endsWith('.js') || f.endsWith('.mjs') ? 'text/javascript' : f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); fs.createReadStream(f).pipe(s); }).listen(8765);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (sub) => `${b64({ alg: 'HS256' })}.${b64({ sub, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.c2ln`;
const CONDOS = [{ id: 'c1', nome: 'Residencial Jardins', latitude: -7.1195, longitude: -34.845, raio_m: 300, docs: ['convencao'] }, { id: 'c2', nome: 'Edifício Mar Azul', latitude: -7.2, longitude: -34.9, raio_m: 300, docs: [] }];
const TRECHOS = [
  { tipo: 'convencao', referencia: 'Art. 12 (pág. 4)', secao: 'CAPÍTULO III – DAS PARTES COMUNS', texto: 'Art. 12. Qualquer rachadura, trinca ou dano estrutural nas partes comuns deve ser comunicado imediatamente ao síndico, que providenciará vistoria por engenheiro.' },
  { tipo: 'convencao', referencia: 'Art. 30 (pág. 9)', secao: 'CAPÍTULO VI – DOS ANIMAIS', texto: 'Art. 30. É permitida a permanência de animais domésticos de pequeno porte.' },
  { tipo: 'regulamento', referencia: 'Art. 210 (pág. 60)', secao: 'TÍTULO IV – DA MANUTENÇÃO', texto: 'Art. 210. O supervisor registrará toda patologia estrutural, como rachadura ou infiltração, com fotos e localização.' },
];
const estadoLogin = { ativo: false };
const log = { busca: [],  rpc: [], insert: [], upload: 0, update: [] };
let ok = 0, falhas = 0; const chk = (n, c) => { console.log((c ? '✅ ' : '❌ ') + n); c ? ok++ : falhas++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ geolocation: { latitude: -7.1197, longitude: -34.8452 }, permissions: ['geolocation'], viewport: { width: 420, height: 900 }, deviceScaleFactor: 1 });
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ body: PNG, contentType: 'image/png' }));
  const LUGARES = (q) => /Inexistente|^\d+$|Brumar|^Inn/i.test(q) ? [] : /^angra dos reis$/i.test(q) ? [{ display_name: 'Angra dos Reis, Rio de Janeiro', lat: '-23.0067', lon: '-44.3181', addresstype: 'city' }] : [{ display_name: 'Avenida Cabo Branco, 2000, João Pessoa, PB', lat: '-7.123456', lon: '-34.82' }, { display_name: 'Avenida Cabo Branco, Cabedelo, PB', lat: '-7.0', lon: '-34.8' }];
  await ctx.route('https://nominatim.openstreetmap.org/**', (r) => { const q = new URL(r.request().url()).searchParams.get('q'); log.busca.push(q); return r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: LUGARES(q) }); });
  await ctx.route('https://photon.komoot.io/**', (r) => { const q = new URL(r.request().url()).searchParams.get('q'); log.busca.push('photon:' + q); return r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { features: LUGARES(q).filter((x) => /Cabo Branco, 2000/.test(x.display_name)).map((x) => ({ properties: { name: 'Cabo Branco', city: 'João Pessoa', countrycode: 'BR' }, geometry: { coordinates: [Number(x.lon), Number(x.lat)] } })) } }); });
  await ctx.route('https://trnifuwkcrftwugjoprn.supabase.co/**', async (r) => {
    const u = new URL(r.request().url()); const p = u.pathname; const m = r.request().method();
    const body = r.request().postData() ? (() => { try { return JSON.parse(r.request().postData()); } catch { return null; } })() : null;
    if (m === 'OPTIONS') return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    const H = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' };
    if (p === '/rest/v1/rpc/pops_minhas_regras') { log.rpc.push(['minhas', body.p_token]); if (!estadoLogin.ativo) return r.fulfill({ status: 404, headers: H, json: { code: 'PGRST202', message: 'Could not find the function' } }); return r.fulfill({ headers: H, json: body.p_token === 'tok-joao' ? { ok: true, colaborador: 'João', condominio: { id: 'c1', nome: 'Residencial Jardins', docs: ['convencao'] }, trechos: TRECHOS } : { ok: false, erro: 'sessao', mensagem: 'Seu acesso expirou. Entre de novo.' } }); }
    if (p === '/rest/v1/rpc/ponto_entrar') return r.fulfill({ headers: H, json: body.p_usuario === 'joao' && body.p_senha === '123456' ? { ok: true, token: 'tok-joao' } : { ok: false, mensagem: 'Usuário ou senha incorretos.' } });
    if (p === '/rest/v1/rpc/pops_textos_ler') { const dentro = body.p_token === 'tok-joao' || /"sub":"adm"/.test(Buffer.from((r.request().headers().authorization || '').split('.')[1] || '', 'base64url').toString()); return r.fulfill({ headers: H, json: dentro ? { ok: true, pops: require('./textos-teste.cjs').POPS, orientacoes: {} } : { ok: false, erro: 'sessao' } }); }
    if (p === '/rest/v1/rpc/ponto_sair') { log.rpc.push(['sair']); return r.fulfill({ status: 204, headers: H, body: '' }); }
    if (p === '/rest/v1/rpc/pops_condominios') { log.rpc.push(['condos', body.p_codigo]); return body.p_codigo.toUpperCase() === 'ARATAN-2027' ? r.fulfill({ headers: H, json: CONDOS }) : r.fulfill({ status: 400, headers: H, json: { code: '28000', message: 'Código da equipe inválido.' } }); }
    if (p === '/rest/v1/rpc/pops_trechos') { log.rpc.push(['trechos', body.p_condominio]); return r.fulfill({ headers: H, json: body.p_condominio === 'c1' ? TRECHOS : TRECHOS.filter((t) => t.tipo === 'regulamento') }); }
    if (p === '/auth/v1/token') return body.password === 'senha123' ? r.fulfill({ headers: H, json: { access_token: jwt('adm'), refresh_token: 'rt', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user: { id: 'adm', email: 'diretoria@aratan.com', aud: 'authenticated', role: 'authenticated' } } }) : r.fulfill({ status: 400, headers: H, json: { error: 'invalid_grant', error_description: 'Invalid login credentials', msg: 'Invalid login credentials' } });
    if (p === '/rest/v1/rpc/is_admin') return r.fulfill({ headers: H, json: true });
    if (p === '/rest/v1/rpc/pops_codigo_definido') return r.fulfill({ headers: H, json: null });
    if (p === '/rest/v1/rpc/pops_definir_codigo') { log.rpc.push(['definir', body.p_codigo]); return r.fulfill({ status: 204, headers: H, body: '' }); }
    if (p === '/rest/v1/condominios' && m === 'GET') return r.fulfill({ headers: H, json: CONDOS.map(({ docs, ...c }) => ({ ...c, ativo: true, latitude: c.id === 'c2' ? null : c.latitude, longitude: c.id === 'c2' ? null : c.longitude })) });
    if (p === '/rest/v1/condominios' && m === 'POST') { log.insert.push(['condo', body]); return r.fulfill({ status: 201, headers: H, json: { id: 'c3' } }); }
    if (p === '/rest/v1/condominios' && m === 'PATCH') { log.update.push([u.search, body]); return r.fulfill({ status: 204, headers: H, body: '' }); }
    if (p === '/rest/v1/documentos' && m === 'GET') return r.fulfill({ headers: H, json: [] });
    if (p === '/rest/v1/documentos' && m === 'DELETE') return r.fulfill({ status: 204, headers: H, body: '' });
    if (p === '/rest/v1/documentos' && m === 'POST') { log.insert.push(['doc', body]); return r.fulfill({ status: 201, headers: H, json: { id: 'd1' } }); }
    if (p === '/rest/v1/trechos' && m === 'POST') { log.insert.push(['trechos', body.length]); return r.fulfill({ status: 201, headers: H, body: '' }); }
    if (p.startsWith('/storage/v1/object/documentos/')) { log.upload++; return r.fulfill({ headers: H, json: { Key: p } }); }
    if (p.startsWith('/rest/v1/rpc/ponto_')) return r.fulfill({ headers: H, json: p.endsWith('consultar') ? { registros: [], recusas: [] } : [] });
    console.log('não simulado', m, p); return r.fulfill({ status: 404, headers: H, json: {} });
  });
  const pg = await ctx.newPage(); const erros = []; pg.on('pageerror', (e) => erros.push(e.message));
  const pdf = await ctx.newPage(); await pdf.setContent([1,2,3,4,5].map((n) => `<p>Art. ${n}. ${'É dever do condômino conservar as partes comuns do edifício. '.repeat(8)}</p>`).join('')); await pdf.pdf({ path: '/tmp/ghtest/conv.pdf' }); await pdf.close();
  await pg.goto('http://localhost:8765/pops/');
  chk('início mostra as cinco opções', await pg.locator('.opcao').count() === 5 && !(await pg.locator('#relato').isVisible()));
  await pg.evaluate(() => { localStorage.setItem('ara_ponto', 'tok-joao'); }); await pg.reload(); await pg.click('.opcao[href="#pops"]');
  await pg.waitForSelector('#convCod'); chk('pede código da equipe', await pg.locator('#convCod').isVisible());
  await pg.fill('#convCod', 'errado'); await pg.click('#convForm button');
  await pg.waitForSelector('.conv-erro'); chk('código errado avisa', /inválido/.test(await pg.locator('.conv-erro').textContent()));
  await pg.fill('#convCod', 'aratan-2027'); await pg.click('#convForm button');
  await pg.waitForFunction(() => /Residencial Jardins/.test(document.querySelector('#conv').textContent) && /pelo GPS/.test(document.querySelector('#conv').textContent));
  chk('reconhece o condomínio pelo GPS', true);
  await pg.waitForFunction(() => window.CONV ? true : true); await pg.waitForTimeout(300);
  await pg.fill('#relato', 'Bloco 4, terceiro andar, encontrei uma rachadura próximo da coluna, perto do elevador'); await pg.click('#btn');
  await pg.waitForSelector('.doc-b');
  const txt = await pg.locator('#out').textContent();
  chk('mostra artigo da convenção junto do POP', /Art\. 12/.test(txt) && /Convenção do condomínio/.test(txt));
  chk('mostra artigo do Regulamento ARATAN', /Art\. 210/.test(txt));
  chk('não mostra artigo sem relação (animais)', !/Art\. 30/.test(txt));
  chk('empreendimento preenchido com o condomínio', (await pg.inputValue('#emp')) === 'Residencial Jardins');
  await pg.screenshot({ path: '/tmp/ghtest/1-supervisor.png', fullPage: true });
  await pg.selectOption('#convSel', 'c2'); await pg.waitForFunction(() => /Mar Azul/.test(document.querySelector('#conv').textContent));
  await pg.waitForTimeout(400);
  const txt2 = await pg.locator('#out').textContent();
  chk('troca manual de condomínio (sem convenção: só regulamento)', !/Art\. 12/.test(txt2) && /Art\. 210/.test(txt2));
  // Diretoria
  await pg.click('#btnDir'); await pg.waitForSelector('.opcao'); await pg.click('#btnDir'); await pg.click('.opcao[href="#diretoria-operacional"]'); await pg.waitForSelector('#dLogin');
  chk('abre tela de login da diretoria', true);
  await pg.fill('#dEmail', 'diretoria@aratan.com'); await pg.fill('#dSenha', 'x'); await pg.click('#dEntrar');
  await pg.waitForSelector('.dir-login .alert'); chk('senha errada avisa', /incorretos/.test(await pg.locator('.dir-login .alert').textContent()));
  await pg.fill('#dEmail', 'diretoria@aratan.com'); await pg.fill('#dSenha', 'senha123'); await pg.click('#dEntrar');
  await pg.click('[data-aba=codigo]'); await pg.waitForSelector('#dCodigo'); chk('entra no painel', /Diretoria Operacional/.test(await pg.locator('#dir').textContent()));
  await pg.fill('#dCod', 'ARATAN-2027'); await pg.click('#dCodForm button'); await pg.waitForSelector('#dCodigo .alert.green');
  chk('define código da equipe', log.rpc.some((x) => x[0] === 'definir' && x[1] === 'ARATAN-2027'));
  await pg.click('[data-aba=condominios]');
  const c2 = pg.locator('#loc-c2');
  await c2.locator('.lMapa.leaflet-container').waitFor(); chk('condomínio sem localização já abre o editor com mapa', await c2.locator('.lMapa.leaflet-container').isVisible());
  await c2.locator('.lLink').fill('https://maps.app.goo.gl/AbCdEf123');
  chk('link curto sozinho: explica e não inventa coordenadas', /link curto/.test(await c2.locator('.lMsg').textContent()));
  await c2.locator('.lLink').fill('Edifício Mar Azul\nAv. Cabo Branco, 2000, João Pessoa - PB\nhttps://maps.app.goo.gl/AbCdEf123');
  await c2.locator('.lRes button').first().waitFor();
  chk('link curto com nome/endereço: busca o endereço sozinho', log.busca.some((q) => /Cabo Branco/.test(q)));
  await c2.locator('.lRes button').first().click();
  chk('escolher endereço marca o ponto', /-7\.123456, -34\.82/.test(await c2.locator('.lMsg').textContent()));
  await c2.locator('.lMapa').scrollIntoViewIfNeeded(); const caixa = await c2.locator('.lMapa').boundingBox(); await pg.mouse.click(caixa.x + caixa.width / 2 + 40, caixa.y + caixa.height / 2);
  await c2.locator('xpath=ancestor::section[1]').screenshot({ path: '/tmp/ghtest/4-mapa.png' }); chk('tocar no mapa ajusta o ponto', /marcado no mapa/.test(await c2.locator('.lMsg').textContent()));
  await c2.locator('.lSalvar').click(); await pg.waitForTimeout(500);
  chk('salva o ponto ajustado no mapa', log.update.some((x) => /c2/.test(x[0]) && Math.abs(x[1].latitude + 7.1234) < 0.01 && x[1].latitude !== -7.123456));
  await c2.locator('.lBusca').fill('Rua Inexistente 999'); await c2.locator('.lBuscaF button').click(); await pg.waitForTimeout(300);
  chk('endereço não encontrado: orienta', /Não encontrei/.test(await c2.locator('.lMsg').textContent()));
  await c2.locator('.lBusca').fill('Brumar Inn Angra dos Reis'); await c2.locator('.lBuscaF button').click(); await pg.waitForTimeout(500);
  chk('nome que os mapas gratuitos não têm: leva o mapa para a cidade', /não têm o nome/.test(await c2.locator('.lMsg').textContent()) && /Angra dos Reis/.test(await c2.locator('.lMsg').textContent()) && log.busca.some((q) => q.startsWith('photon:Brumar')));
  await pg.fill('#dNovoNome', 'https://maps.app.goo.gl/xyz'); await pg.click('#dNovo button[type=submit]');
  chk('link no campo Nome: avisa', /só o nome/.test(await pg.locator('#dNovoMsg').textContent()));
  await pg.fill('#dNovoNome', 'Residencial Teste'); await pg.fill('#dNovoEnd', '-7.3, -34.95'); await pg.click('#dNovo button[type=submit]'); await pg.waitForTimeout(500);
  chk('cadastra condomínio novo (com coordenadas no endereço)', log.insert.some((x) => x[0] === 'condo' && x[1].nome === 'Residencial Teste' && x[1].latitude === -7.3));
  await pg.click('[data-aba=condominios]'); await pg.waitForSelector('#loc-c1');
  const c1 = pg.locator('#loc-c1'); await c1.locator('summary').click();
  await c1.locator('.lLink').fill('https://www.google.com/maps/place/Mar+Azul/@-7.2001,-34.9002,17z');
  chk('lê coordenadas do link longo do Google Maps', /-7.2001, -34.9002/.test(await c1.locator('.lMsg').textContent()));
  await pg.screenshot({ path: '/tmp/ghtest/3-local.png', fullPage: false });
  await c1.locator('.lSalvar').click(); await pg.waitForTimeout(500);
  log.update.push(['c2-dummy', {}]);
  await c2.locator('.lSalvar').click(); await pg.waitForTimeout(500);
  chk('salva localização do link', log.update.some((x) => x[1].latitude === -7.2001 && /c1/.test(x[0])));
  await pg.click('[data-aba=documentos]');
  await pg.setInputFiles('#doc-c1-convencao input[type=file]', '/tmp/ghtest/conv.pdf');
  await pg.waitForSelector('#doc-c1-convencao .dOk', { timeout: 20000 });
  chk('lê o PDF e separa os artigos', /separei \d+ artigos/.test(await pg.locator('#doc-c1-convencao').textContent()));
  await pg.screenshot({ path: '/tmp/ghtest/2-diretoria.png', fullPage: true });
  await pg.click('#doc-c1-convencao .dOk'); await pg.waitForSelector('#doc-c1-convencao .alert.green', { timeout: 10000 });
  chk('envia PDF, documento e artigos', log.upload === 1 && log.insert.some((x) => x[0] === 'doc' && x[1].condominio_id === 'c1' && x[1].tipo === 'convencao') && log.insert.some((x) => x[0] === 'trechos' && x[1] > 0));
  await pg.click('#btnDir'); await pg.waitForTimeout(300);
  chk('volta ao início', await pg.locator('.opcao').first().isVisible());
  // Login do colaborador (depois de rodar supabase-pops-login.sql): sem código da equipe.
  estadoLogin.ativo = true;
  await pg.evaluate(() => { localStorage.removeItem('ara_ponto'); localStorage.removeItem('ara_emp'); });
  await pg.goto('http://localhost:8765/pops/?v=2#pops'); await pg.waitForSelector('#convLogin');
  chk('diretoria: vê os POPs e pode entrar como colaborador para ver as regras', !(await pg.locator('#convCod').count()) && /acesso da diretoria/.test(await pg.locator('#conv').textContent()));
  await pg.fill('#relato', 'Cheiro de gás forte no hall do bloco B'); await pg.click('#btn'); await pg.waitForSelector('#pop');
  chk('diretoria: POP aparece', /POP-ARA-006/.test(await pg.locator('#out').textContent()) && !(await pg.locator('.doc-b').count()));
  await pg.fill('#convUsu', 'joao'); await pg.fill('#convSen', 'errada'); await pg.click('#convEntrar'); await pg.waitForSelector('#conv .conv-erro');
  chk('login: senha errada avisa', /incorretos/.test(await pg.locator('#conv .conv-erro').textContent()));
  await pg.fill('#convUsu', 'joao'); await pg.fill('#convSen', '123456'); await pg.click('#convEntrar');
  await pg.waitForFunction(() => /Residencial Jardins/.test(document.querySelector('#conv').textContent));
  chk('login: mostra o condomínio do cadastro', /Olá, João/.test(await pg.locator('#conv').textContent()) && (await pg.evaluate(() => localStorage.getItem('ara_ponto'))) === 'tok-joao');
  await pg.fill('#relato', 'Bloco 4, terceiro andar, encontrei uma rachadura próximo da coluna, perto do elevador'); await pg.click('#btn'); await pg.waitForSelector('.doc-b');
  chk('login: artigos da convenção junto do POP', /Art\. 12/.test(await pg.locator('#out').textContent()));
  await pg.goto('http://localhost:8765/pops/?v=3#pops'); await pg.waitForFunction(() => /Olá, João/.test(document.querySelector('#conv').textContent));
  chk('login: continua entrado ao reabrir (mesmo login do ponto)', true);
  await pg.evaluate(() => localStorage.removeItem('aratan-pops-diretoria')); await pg.click('#convSair'); await pg.waitForSelector('#pLogin');
  for (let i = 0; i < 20 && !log.rpc.some((x) => x[0] === 'sair'); i++) await pg.waitForTimeout(100);
  chk('login: sair volta a pedir login', log.rpc.some((x) => x[0] === 'sair'));
  await pg.evaluate(() => localStorage.setItem('ara_ponto', 'tok-velho')); await pg.goto('http://localhost:8765/pops/?v=4#pops'); await pg.waitForSelector('#ponto .alert.amber');
  chk('login: sessão vencida/desativado pede para entrar de novo', /expirou/.test(await pg.locator('#ponto .alert.amber').textContent()) && !(await pg.evaluate(() => localStorage.getItem('ara_ponto'))));
  chk('sem erros de JavaScript', erros.length === 0); if (erros.length) console.log(erros);
  console.log(`\n${ok} ok, ${falhas} falhas`);
  await b.close(); srv.close();
})();
