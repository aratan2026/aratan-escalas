// Teste do ponto no navegador, com GPS simulado e as funções SQL de verdade (Postgres local).
// Uso: sh teste-ponto.sh --so-criar && node teste-ponto.cjs
const { chromium } = require('./destravado.cjs'); const { spawnSync } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.resolve(__dirname, '../../..'), PG = process.env.PONTO_PG || '/tmp/pontopg', OUT = '/tmp/ghtest'; fs.mkdirSync(OUT, { recursive: true });
const srv = http.createServer((q, s) => { let f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'Content-Type': /\.m?js$/.test(f) ? 'text/javascript' : f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); fs.createReadStream(f).pipe(s); }).listen(8766);
const parado = (p, min = 61) => p.evaluate((m) => { const u = JSON.parse(localStorage.getItem('ara_dir_uso') || '{}'); u.em -= m * 6e4; localStorage.setItem('ara_dir_uso', JSON.stringify(u)); }, min);   // último uso há tantos minutos
const sql = (t) => { const r = spawnSync('psql', ['-q', '-At', '-h', PG, '-p', '5544', '-U', 'postgres', '-d', 'ponto', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose'], { input: t, encoding: 'utf8' }); if (r.status) { const m = r.stderr.match(/ERROR:\s+(\w{5}): (.*)/) || [0, 'XX', r.stderr]; throw Object.assign(new Error(m[2]), { code: m[1] }); } return r.stdout.trim(); };
const ADM = '00000000-0000-0000-0000-00000000000a', C1 = '10000000-0000-0000-0000-000000000001';
const lit = (v) => (v === null || v === undefined ? 'null' : typeof v === 'object' ? `'${JSON.stringify(v).replace(/'/g, "''")}'` : typeof v === 'number' || typeof v === 'boolean' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = `${b64({ alg: 'HS256' })}.${b64({ sub: ADM, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.c2ln`;
let ok = 0, falhas = 0, offline = false; const chk = (n, c) => { console.log((c ? '✅ ' : '❌ ') + n); c ? ok++ : falhas++; };
(async () => {
  sql(`insert into auth.users values ('${ADM}','d@x'); insert into admins values ('${ADM}','Dir'); insert into condominios (id,nome,latitude,longitude,raio_m) values ('${C1}','Residencial Jardins',-7.1195,-34.845,200);`);
  const b = await chromium.launch();
  const ctx = await b.newContext({ geolocation: { latitude: -7.21001, longitude: -34.84512, accuracy: 15 }, permissions: ['geolocation'], viewport: { width: 400, height: 860 }, acceptDownloads: true });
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
      const fn = p.replace('/rest/v1/rpc/', ''), a = q.postDataJSON() || {};
      const s = sql(`${papel} select to_json(public.${fn}(${Object.entries(a).map(([k, v]) => `${k} => ${lit(v)}`).join(', ')}))`);
      return r.fulfill({ headers: H, json: s ? JSON.parse(s) : null });
    } catch (e) { return r.fulfill({ status: 400, headers: H, json: { code: e.code, message: e.message } }); }
  });
  const pg = global.PG = await ctx.newPage(); const erros = []; pg.on('pageerror', (e) => erros.push(e.message));
  const foto = (n) => pg.screenshot({ path: `${OUT}/${n}.png`, fullPage: true });
  await pg.goto('http://localhost:8766/pops/'); await foto('p1-inicio');
  // Diretoria cadastra o Roberto
  await pg.click('#btnDir'); await pg.click('.opcao[href="#diretoria-operacional"]'); await pg.fill('#dEmail', 'd@x.com'); await pg.fill('#dSenha', 'x'); await pg.click('#dEntrar');
  await pg.click('[data-aba=registros]'); await pg.waitForSelector('text=Nenhum registro nesse período'); chk('diretoria entra na aba de registros', true);
  await pg.click('[data-aba=colaboradores]'); const f = pg.locator('.cForm').first();
  await f.locator('[name=nome]').fill('Roberto <b>Silva</b>'); await f.locator('[name=usuario]').fill('Roberto'); await f.locator('[name=senha]').fill('segredo1'); await f.locator('[name=condo]').selectOption(C1); await f.locator('[name=cargo]').selectOption('supervisor'); await f.locator('button').click();
  await pg.waitForSelector('.alert.green'); chk('cadastra colaborador (e escapa HTML)', /Roberto <b>/.test(await pg.locator('.cItem summary').textContent())); chk('cargo aparece na lista e fica marcado', /Supervisor · Usuário/.test(await pg.locator('.cItem summary').textContent()) && await pg.locator('.cItem [name=cargo]').inputValue() === 'supervisor'); await foto('p2-colaboradores');
  // Colaborador
  await pg.goto('http://localhost:8766/pops/'); await pg.goto('http://localhost:8766/pops/#ponto');
  await pg.fill('#pUsu', 'roberto'); await pg.fill('#pSen', 'errada'); await pg.click('#pEntrar'); await pg.waitForSelector('#ponto .alert'); chk('senha errada avisa', /incorretos/.test(await pg.locator('#ponto').textContent()));
  await pg.fill('#pSen', 'segredo1'); await pg.click('#pEntrar'); await pg.waitForSelector('[data-ponto=entrada].p-grande'); chk('entra e sugere Entrada', true); chk('frase do dia abaixo do Olá', await pg.evaluate(() => document.querySelector('.p-frase blockquote').textContent === fraseDoDia(Date.now(), PONTO.sit.numero).texto && PONTO.sit.numero > 0)); await foto('p3-ponto');
  await pg.click('[data-ponto=entrada]'); await pg.waitForSelector('#pDeNovo', { timeout: 9000 }); chk('fora do condomínio: bloqueia', /fora da área/.test(await pg.locator('#ponto').textContent()) && sql('select count(*) from ponto_registros') === '0'); await foto('p4-fora');
  await ctx.setGeolocation({ latitude: -7.11961, longitude: -34.845123, accuracy: 15 });
  await pg.click('#pDeNovo'); await pg.waitForSelector('text=não está confiável', { timeout: 9000 }); chk('GPS falso que "teleporta" é bloqueado', true);
  sql("update ponto_recusas set momento = momento - interval '1 day'");
  const marcar = async (t, n) => { await pg.click(`[data-ponto=${t}]`); await pg.waitForSelector('#pOk', { timeout: 9000 }); if (n) await foto(n); await pg.click('#pOk'); };
  await pg.click('#pVoltar'); await pg.waitForSelector('[data-ponto=entrada]');
  await marcar('entrada', 'p5-confirma'); await pg.waitForSelector('#pFim', { timeout: 9000 }); chk('registra entrada com GPS', sql('select count(*) from ponto_registros where distancia_m < 200') === '1'); await foto('p6-ok');
  await pg.click('#pFim');
  await pg.waitForSelector('[data-ponto=almoco_saida].p-grande'); 
  offline = false; await pg.click('[data-ponto=almoco_saida]'); await pg.waitForSelector('#pOk', { timeout: 9000 }); offline = true; await pg.click('#pOk');
  await pg.waitForSelector('text=Ponto registrado', { timeout: 14000 }); chk('sem internet: registra no celular, sem avisar', !/internet/i.test(await pg.locator('#ponto').textContent()) && sql('select count(*) from ponto_registros') === '1'); offline = false; await pg.click('#pFim');
  await pg.waitForSelector('[data-ponto=almoco_volta].p-grande'); chk('volta a internet: envia sozinho', sql('select count(*), count(*) filter (where offline) from ponto_registros') === '2|1');
  for (const t of ['almoco_volta', 'saida']) { await pg.waitForSelector(`[data-ponto=${t}].p-grande`); await marcar(t); await pg.waitForSelector('#pFim', { timeout: 9000 }); await pg.click('#pFim'); }
  await pg.waitForSelector('[data-ponto=entrada].p-grande'); chk('quatro marcações na mesma jornada', sql('select count(*), count(distinct jornada) from ponto_registros') === '4|1'); await foto('p7-historico');
  { const troca = async (a, n, n2 = n) => { await pg.fill('#pAtual', a); await pg.fill('#pNova', n); await pg.fill('#pNova2', n2); await pg.click('#pSalvar'); };
    await pg.click('#pSenha'); await troca('segredo1', 'minhanova1', 'outra9999'); chk('senhas novas diferentes: avisa', /estão diferentes/.test(await pg.locator('#pSenMsg').textContent())); await foto('q9-senha');
    await ctx.route('**/rpc/ponto_trocar_senha', (r) => r.fulfill({ status: 404, headers: H, json: { code: 'PGRST202', message: 'x' } })); await troca('segredo1', 'minhanova1'); await pg.waitForSelector('text=ainda está sendo ativada'); chk('banco sem a troca de senha: avisa', true); await ctx.unroute('**/rpc/ponto_trocar_senha');
    await troca('errada', 'minhanova1'); await pg.waitForSelector('text=A senha atual não confere'); chk('senha atual errada: avisa', true);
    await troca('segredo1', 'minhanova1'); await pg.waitForSelector('text=Senha trocada'); await pg.click('#pFim'); await pg.waitForSelector('#pSair'); chk('troca a senha e continua dentro', true);
    await pg.click('#pSair'); await pg.fill('#pSen', 'segredo1'); await pg.click('#pEntrar'); await pg.waitForSelector('text=Usuário ou senha incorretos'); await pg.fill('#pSen', 'minhanova1'); await pg.click('#pEntrar'); await pg.waitForSelector('#pSair'); chk('só a senha nova entra', true); }
  // Jornada cadastrada pela diretoria: entrada daqui a 10 minutos
  const hm = (min) => new Date(Date.now() + min * 6e4).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
  sql("update ponto_registros set momento = momento - interval '3 days'");
  await parado(pg); await pg.goto('http://localhost:8766/pops/#diretoria-operacional'); await pg.fill('#tSenha', 'x'); await pg.click('#tEntrar'); await pg.waitForSelector('[data-aba=colaboradores]'); await pg.click('[data-aba=colaboradores]'); await pg.locator('.cItem summary').click();
  const ed = pg.locator('.cItem .cForm'); await ed.locator('[name=j_entrada]').fill(hm(10)); await ed.locator('[name=j_almoco_saida]').fill(hm(250)); await ed.locator('[name=j_almoco_volta]').fill(hm(310)); await ed.locator('[name=j_saida]').fill(hm(600)); await ed.locator('button[type=submit]').click();
  await pg.waitForSelector('.cItem .alert.green'); chk('diretoria cadastra a jornada', /Jornada \d\d:\d\d · /.test(await pg.locator('.cItem summary').textContent())); await foto('q1-jornada');
  await pg.goto('http://localhost:8766/pops/#ponto'); await pg.reload(); await pg.waitForSelector('#pLembrete .alert'); chk('lembrete de ponto antecipado na tela', /Ainda não está na hora/.test(await pg.locator('#pLembrete').textContent())); await foto('q2-lembrete');
  await pg.click('[data-ponto=entrada]'); await pg.waitForSelector('#pCiente', { timeout: 9000 }); chk('caixa de ciente aparece e trava o botão', await pg.locator('#pOk').isDisabled() && /antes do horário previsto/.test(await pg.locator('#ponto').textContent()));
  await pg.fill('#pMotivo', "Carona <i>d'água</i>"); await pg.check('#pCiente'); await foto('q3-ciente'); await pg.click('#pOk'); await pg.waitForSelector('#pFim', { timeout: 9000 }); chk('registra com ciente, motivo e hora real', /^antecipado\|-(9|10)\|t\|Carona <i>d'água<\/i>$/.test(sql('select r.situacao, r.desvio_min, a.ciente_em is not null, a.motivo from ponto_registros r join ponto_avisos a on a.registro_id = r.id'))); await pg.click('#pFim');
  // Passou da tolerância entre conferir e confirmar: mostra o aviso em vez de registrar
  sql(`update ponto_colaboradores set j_almoco_saida = '${hm(1)}'`); await pg.waitForSelector('[data-ponto=almoco_saida].p-grande'); await pg.click('[data-ponto=almoco_saida]'); await pg.waitForSelector('#pOk', { timeout: 9000 }); chk('no horário não pede ciente', await pg.locator('#pCiente').count() === 0);
  sql(`update ponto_colaboradores set j_almoco_saida = '${hm(-20)}'`); await pg.click('#pOk'); await pg.waitForSelector('#pCiente', { timeout: 9000 }); chk('aviso que surge na confirmação também pede ciente', /Ponto atrasado/.test(await pg.locator('#ponto').textContent())); await pg.click('#pCancel');
  await parado(pg); await pg.goto('http://localhost:8766/pops/#diretoria-operacional'); await pg.reload(); await pg.fill('#tSenha', 'x'); await pg.click('#tEntrar'); await pg.click('[data-aba=registros]'); await pg.waitForSelector('.rFora'); chk('registro destacado com recorrência', /1º dia fora do horário/.test(await pg.locator('.rFora').textContent()) && /1 de 1 dia/.test(await pg.locator('.rEvid').textContent()));
  await pg.locator('[data-fora]').click(); await pg.waitForSelector('.rLocal'); chk('detalhe mostra aviso, ciente e motivo (escapado)', /Motivo informado: Carona <i>/.test(await pg.locator('.rLocal').textContent())); chk('cargo nos registros', /Supervisor · Residencial/.test(await pg.locator('.rFora').textContent())); await foto('q4-registros');
  { sql(`update ponto_colaboradores set j_almoco_saida = '${hm(250)}'`); await pg.click('[data-aba=colaboradores]'); await pg.click('.cPes .cEd'); const e2 = pg.locator('.cPes .cForm'); await foto('q8-editar'); await e2.locator('[name=nome]').fill('Roberto <b>Souza</b>'); await e2.locator('[name=cargo]').selectOption('gerente'); await e2.locator('[type=submit]').click(); await pg.waitForSelector('.cPes .alert.green'); const st = await pg.locator('.cPes summary').textContent();
    chk('edita nome e cargo, sem perder a jornada', /Souza/.test(st) && /Gerente · Usuário/.test(st) && /Jornada \d\d/.test(st)); await pg.click('[data-aba=registros]'); await pg.waitForSelector('.rFora'); chk('registro antigo continua com o cargo da época', /Supervisor · Residencial/.test(await pg.locator('.rFora').textContent())); }
  await pg.selectOption('[name=ver]', 'certo'); await pg.click('.rF [type=submit]'); await pg.waitForSelector('text=Nenhum registro nesse período'); chk('filtro só no horário', true);
  await pg.click('[data-aba=desvios]'); await pg.waitForSelector('.dLista .cItem'); await foto('q5-relatorio'); await pg.click('.dPdf'); await pg.waitForSelector('#compr .cp-reg'); chk('cargo no relatório', /Supervisor/.test(await pg.locator('#compr').textContent())); await pg.pdf({ path: `${OUT}/relatorio.pdf`, format: 'A4', printBackground: true }); await pg.click('[data-fecha]');
  const [d2] = await Promise.all([pg.waitForEvent('download'), pg.click('.dCsv')]); chk('planilha do relatório', /Antecipado/.test(fs.readFileSync(await d2.path(), 'utf8')));
  await pg.click('[data-aba=regras]'); await pg.waitForSelector('.gForm'); await pg.fill('[name=tol]', '7'); await pg.click('.gForm [type=submit]'); await pg.waitForSelector('.gMsg .alert.green'); chk('salva as regras', sql('select tolerancia_min from ponto_regras') === '7'); await foto('q6-regras');
  await pg.click('[data-aba=colaboradores]'); await pg.locator('.cItem summary').click(); await pg.click('.cExc'); await foto('q7-excluir'); await pg.click('.cSim'); await pg.waitForSelector('.cFim'); chk('exclui e guarda o histórico', /histórico continua/.test(await pg.locator('.cFim').textContent()) && await pg.locator('.cItem').count() === 0 && sql('select count(*) from ponto_registros') === '5');
  sql("update ponto_registros set momento = momento + interval '3 days' where jornada = 1");
  sql("update ponto_registros set momento = momento - case tipo when 'entrada' then interval '9 hours' when 'almoco_saida' then interval '5 hours' when 'almoco_volta' then interval '4 hours' else interval '0' end");
  // Diretoria consulta
  await parado(pg); await pg.goto('http://localhost:8766/pops/#diretoria-operacional'); await pg.reload(); await pg.fill('#tSenha', 'x'); await pg.click('#tEntrar'); await pg.click('[data-aba=registros]'); await pg.waitForSelector('.rJ'); const jc = pg.locator('.rJ').filter({ hasText: 'Completa' }); const jt = await jc.textContent(); chk('jornada completa com 8h trabalhadas ' + (jt.match(/\d+h\d\d/) || ''), /8h0[01]|7h59/.test(jt));
  await jc.locator('.rM button').first().click(); await pg.waitForSelector('.rLocal'); chk('diretoria vê a localização e o mapa', /-7\.11961,-34\.845123/.test(await pg.locator('.rLocal a').getAttribute('href'))); await foto('p8-registros');
  const [d] = await Promise.all([pg.waitForEvent('download'), pg.click('.rCsv')]); chk('baixa a planilha', /Roberto/.test(fs.readFileSync(await d.path(), 'utf8')));
  await pg.click('[data-aba=avisos]'); await pg.waitForSelector('text=Possível GPS falso'); chk('avisos mostram as tentativas barradas', /fora da área/.test(await pg.locator('#dir').textContent())); await foto('p9-avisos');
  chk('não estoura a largura do celular', await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  // Banco ainda sem o ponto: mensagem clara
  await ctx.route('**/rpc/ponto_*', (r) => r.fulfill({ status: 404, headers: H, json: { code: 'PGRST202', message: 'x' } }));
  await pg.click('[data-aba=registros]'); await pg.waitForSelector('text=Falta ativar o ponto'); chk('avisa quando falta ativar o banco', true);
  chk('sem erros de JavaScript', erros.length === 0); if (erros.length) console.log(erros);
  console.log(`\n${ok} ok, ${falhas} falhas`); await b.close(); srv.close(); process.exitCode = falhas ? 1 : 0;
})().catch(async (e) => { console.error(global.PG && await global.PG.locator('#ponto').textContent()); console.error(e); process.exit(1); });
