// Aba Aratan Solutions no acesso da diretoria: visita ao condomínio, perguntas do diagnóstico e relatório para o síndico.
// Cada visita guarda a própria cópia das perguntas: mudar a lista padrão não altera um relatório já feito.
// Enquanto a pessoa responde, tudo é salvo sozinho; sem internet, fica no aparelho e sobe quando a conexão volta.
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dataBR = (d) => (d ? d.split('-').reverse().join('/') : '');
const hoje = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const texto = (s) => esc(s).replace(/\n/g, '<br>');
const RESP = { sim: ['Tem', 'sSim'], parcial: ['Em parte', 'sPar'], nao: ['Não tem', 'sNao'], na: ['Não se aplica', 'sNa'] };
const falha = (r) => r === 'nao' || r === 'parcial';
const CAMPOS = ['condominio', 'endereco', 'sindico', 'contato', 'responsavel', 'data_visita', 'setor', 'resumo', 'conclusao', 'respostas'];
const chave = (id) => `ara_sol_${id}`;
const guardado = (id) => { try { return JSON.parse(localStorage.getItem(chave(id))); } catch { return null; } };
const guardar = (id, v) => { try { if (v) localStorage.setItem(chave(id), JSON.stringify(v)); else localStorage.removeItem(chave(id)); } catch { /* aparelho sem espaço: segue só com o banco */ } };

export const contar = (rs) => { const n = { sim: 0, parcial: 0, nao: 0, na: 0, falta: 0 }; rs.forEach((x) => { n[x.r || 'falta']++; }); return n; };
export const porArea = (rs) => { const m = new Map(); rs.forEach((x) => m.set(x.area, [...(m.get(x.area) || []), x])); return [...m]; };
// Setores: a visita pode cobrir um ou os dois. O que é do setor não escolhido fica guardado, mas não aparece nem conta.
const SETOR = { ambos: 'Para os dois setores', portaria: 'Portaria, Supervisão e Zeladoria', limpeza: 'Limpeza e Manutenção' }, SETORES = ['portaria', 'limpeza'];
const setorDe = (x) => (SETOR[x.setor] ? x.setor : 'ambos');
export const doSetor = (v) => v.respostas.filter((x) => setorDe(v) === 'ambos' || setorDe(x) === 'ambos' || setorDe(x) === v.setor);
// Com os dois setores, separa por setor e depois por assunto. Com um só, fica tudo junto.
export const porSetor = (v, xs = doSetor(v)) => (setorDe(v) === 'ambos' ? Object.keys(SETOR) : [v.setor]).map((s) => [s, porArea(setorDe(v) === 'ambos' ? xs.filter((x) => setorDe(x) === s) : xs)]).filter(([, as]) => as.length);
const daLista = (p) => ({ riscoSug: p.risco || '', titulo: p.titulo || '', proxima: p.proxima || '', seg: !!p.seguranca, setor: setorDe(p) });   // textos do relatório
const nova = (p) => ({ id: p.id, area: p.area, pergunta: p.pergunta, ajuda: p.ajuda, sugestao: p.recomendacao, ...daLista(p), ordem: p.ordem, r: '', obs: '', rec: null, urgente: false, risco: null, fotos: [] });
// Visita aberta acompanha a lista padrão, inclusive a correção do texto das perguntas, sem mexer nas respostas. rec nulo = ainda usa o texto sugerido.
export function juntar(rs, perguntas) {
  const lista = new Map(perguntas.map((p) => [p.id, p])), tem = new Set(rs.map((x) => x.id));
  const ficam = rs.filter((x) => x.r || x.obs || !lista.has(x.id) || lista.get(x.id).ativa).map((x) => { const p = lista.get(x.id); return !p ? x : !x.r && !x.obs ? nova(p) : { ...x, area: p.area, pergunta: p.pergunta, ajuda: p.ajuda, ...daLista(p), ordem: p.ordem }; });
  return [...ficam, ...perguntas.filter((p) => p.ativa && !tem.has(p.id)).map(nova)].sort((a, b) => a.ordem - b.ordem);
}
// Fotos: ficam no espaço privado da diretoria (documentos/solutions/<visita>/), reduzidas no aparelho antes de subir.
const MAX_FOTOS = 4;
async function reduzir(arq) {
  const img = await createImageBitmap(arq, { imageOrientation: 'from-image' }), k = Math.min(1, 1400 / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok, erro) => c.toBlob((b) => (b ? ok(b) : erro(new Error('foto'))), 'image/jpeg', 0.82));
}
async function enderecos(sb, caminhos) {
  if (!caminhos.length) return new Map();
  const { data } = await sb.storage.from('documentos').createSignedUrls(caminhos, 3600);
  return new Map((data || []).filter((x) => x.signedUrl).map((x) => [x.path, x.signedUrl]));
}
const fotosDe = (rs) => rs.flatMap((x) => x.fotos || []);
const recDe = (x) => (x.rec ?? x.sugestao ?? '').trim(), riscoDe = (x) => (x.risco ?? x.riscoSug ?? '').trim(), tituloDe = (x) => (x.titulo || x.pergunta).trim();
// O que é urgente ou envolve a segurança das pessoas nunca fica escondido do síndico: a providência sai no relatório.
const aberto = (x) => x.urgente || x.seg;
// Visita feita antes de existir o texto do risco: usa o da lista.
const completar = (v, ps) => ({ ...v, respostas: v.respostas.map((x) => { const p = x.titulo === undefined && ps.find((y) => y.id === x.id); return p ? { ...x, ...daLista(p) } : x.setor ? x : { ...x, setor: setorDe(ps.find((y) => y.id === x.id) || {}) }; }) });

export async function abaSolutions(el, sb, aviso = '') {
  const [v, p, c, a] = await Promise.all([
    sb.from('sol_visitas').select('*').order('data_visita', { ascending: false }).order('criado_em', { ascending: false }),
    sb.from('sol_perguntas').select('*').order('ordem').order('criado_em'),
    sb.from('condominios').select('nome, endereco').eq('ativo', true).order('nome'),
    sb.from('sol_responsaveis').select('nome, imagem, letra').order('id')]);
  const er = v.error || p.error || a.error;
  if (er) { const falta = /PGRST205|42P01/.test(er.code); el.innerHTML = `<div class="alert red"><b>${falta ? 'Falta ativar o Aratan Solutions no banco' : 'Erro ao carregar'}</b>${falta ? 'Rode o arquivo supabase-solutions.sql no Supabase (SQL Editor) uma vez e recarregue esta página.' : esc(er.message)}</div>`; return; }
  const X = { el, sb, visitas: v.data.map((x) => { const g = guardado(x.id); return completar(g && !x.concluida_em ? { ...x, ...g } : x, p.data); }), perguntas: p.data, condos: c.data || [], assinam: a.data || [] };
  telaLista(X, aviso);
}
const recarregar = (X, aviso) => { window.scrollTo(0, 0); return abaSolutions(X.el, X.sb, aviso); };

// ---------- Lista de visitas ----------
function telaLista(X, aviso) {
  const ativas = X.perguntas.filter((p) => p.ativa).length;
  X.el.innerHTML = `${aviso}<section class="card"><details${X.visitas.length ? '' : ' open'}><summary>${ic('mais')}Nova visita</summary><form class="dir-form sNova" style="margin-top:12px">${quemAssina({}, X)}${dados({ data_visita: hoje() }, X)}${queSetor({})}<button class="primary" type="submit">Começar as perguntas</button><div class="sMsg" role="status"></div></form></details></section>
    <section class="card"><h2>Condomínios visitados</h2>${X.visitas.length ? X.visitas.map((v) => { const xs = doSetor(v), n = contar(xs), t = xs.length; return `<button class="sVis" type="button" data-v="${v.id}"><span><b>${esc(v.condominio)}</b><small>${dataBR(v.data_visita)}${v.sindico ? ` · Síndico(a): ${esc(v.sindico)}` : ''}</small>${setorDe(v) === 'ambos' ? '' : `<small>${SETOR[v.setor]}</small>`}<small>${v.concluida_em ? `${n.sim} em ordem · ${n.parcial} em parte · ${n.nao} em falta` : `${t - n.falta} de ${t} respondidas`}</small></span><span class="tag ${v.concluida_em ? 'tBom' : 'gold'}">${v.concluida_em ? 'Concluída' : 'Em andamento'}</span></button>`; }).join('') : '<p class="muted">Nenhuma visita ainda. Preencha os dados acima para começar a primeira.</p>'}</section>
    <button class="instalar sPerg" type="button">${ic('lista')}<span><b>Perguntas do diagnóstico</b><small>${ativas} em uso. Toque para adicionar, editar ou tirar.</small></span></button>`;
  X.el.querySelectorAll('[data-v]').forEach((b) => { b.onclick = () => telaVisita(X, X.visitas.find((v) => v.id === b.dataset.v)); });
  X.el.querySelector('.sPerg').onclick = () => { telaPerguntas(X); window.scrollTo(0, 0); };
  const f = X.el.querySelector('.sNova');
  f.onsubmit = async (e) => {
    e.preventDefault(); const b = f.querySelector('.primary'), l = { ...lerDados(f), responsavel: f.elements.responsavel?.value || '', setor: lerSetor(f) }, msg = f.querySelector('.sMsg');
    if (!l.condominio) { msg.innerHTML = '<div class="conv-erro">Escreva o nome do condomínio.</div>'; return; }
    if (!l.setor) { msg.innerHTML = '<div class="conv-erro">Escolha para qual setor são as perguntas. Pode marcar os dois.</div>'; return; }
    b.disabled = true; const { data, error } = await X.sb.from('sol_visitas').insert({ ...l, respostas: juntar([], X.perguntas) }).select('*').single(); b.disabled = false;
    if (error) { msg.innerHTML = `<div class="conv-erro">Não consegui criar a visita: ${esc(error.message)}</div>`; return; }
    X.visitas.unshift(data); telaVisita(X, data);
  };
  // Condomínio já cadastrado: aproveita o endereço.
  f.elements.condominio.onchange = () => { const c = X.condos.find((x) => x.nome === f.elements.condominio.value.trim()); if (c?.endereco && !f.elements.endereco.value) f.elements.endereco.value = c.endereco; };
}
// Quem assina: vem primeiro, porque define a assinatura no fim do relatório.
const quemAssina = (v, X) => `<fieldset class="sQuem"><legend>Quem faz o relatório</legend><div>${X.assinam.map((a) => `<label><input type="radio" name="responsavel" value="${esc(a.nome)}"${v.responsavel === a.nome ? ' checked' : ''} required>${esc(a.nome)}</label>`).join('')}</div></fieldset>`;
const queSetor = (v) => `<fieldset class="sQuem sSetor"><legend>Para qual setor são as perguntas? Pode marcar os dois.</legend><div>${SETORES.map((s) => `<label><input type="checkbox" name="setor" value="${s}"${v.setor === s || v.setor === 'ambos' ? ' checked' : ''}>${SETOR[s]}</label>`).join('')}</div></fieldset>`;
const lerSetor = (el) => { const m = [...el.querySelectorAll('.sSetor input:checked')].map((i) => i.value); return m.length === 2 ? 'ambos' : m[0] || ''; };
const optSetor = (s) => `<label>Setor<select name="setor">${Object.entries(SETOR).map(([k, t]) => `<option value="${k}"${k === s ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
const dados = (v, X) => `<label>Condomínio<input name="condominio" required maxlength="120" list="sCondos" autocomplete="off" value="${esc(v.condominio)}"></label><datalist id="sCondos">${X.condos.map((c) => `<option value="${esc(c.nome)}">`).join('')}</datalist>
  <label>Endereço (opcional)<input name="endereco" maxlength="200" autocomplete="off" value="${esc(v.endereco)}"></label>
  <label>Síndico(a) responsável<input name="sindico" maxlength="120" autocomplete="off" value="${esc(v.sindico)}"></label>
  <label>Contato do síndico (opcional)<input name="contato" maxlength="120" autocomplete="off" placeholder="Telefone ou e-mail" value="${esc(v.contato)}"></label>
  <label>Data da visita<input name="data_visita" type="date" required value="${esc(v.data_visita)}"></label>`;
const lerDados = (f) => Object.fromEntries(['condominio', 'endereco', 'sindico', 'contato', 'data_visita'].map((k) => [k, f.elements[k].value.trim()]));

// ---------- Visita ----------
function telaVisita(X, v) {
  const { el, sb } = X; let vez, fila = Promise.resolve(), mexeu = 0;
  const fechada = !!v.concluida_em, tinha = JSON.stringify(v.respostas); if (!fechada) v.respostas = juntar(v.respostas, X.perguntas);
  el.innerHTML = `<button class="sVolta" type="button">${ic('voltar')}Todas as visitas</button>
    <section class="card"><h2>${esc(v.condominio)}</h2><p class="muted">Visita de ${dataBR(v.data_visita)}</p>${quemAssina(v, X)}<div class="sQuemM" role="status"></div>${fechada ? '' : '<div class="l-barra"><i></i></div><p class="sProg"></p><p class="muted sSalvo" role="status"></p>'}
      ${fechada ? '' : `<details><summary>Dados do condomínio</summary><form class="dir-form sDados" style="margin-top:12px">${dados(v, X)}</form></details>`}</section>
    <section class="card sCxSet">${fechada ? `<p class="muted">Setor avaliado</p><p><b>${SETORES.filter((s) => v.setor === s || setorDe(v) === 'ambos').map((s) => SETOR[s]).join(' e ')}</b></p>` : `${queSetor({ setor: setorDe(v) })}<div class="sSetM" role="status"></div>`}</section>
    <div class="sAreas"></div>
    ${fechada ? '' : `<section class="card"><details><summary>${ic('mais')}Adicionar outra pergunta</summary><form class="dir-form sMais" style="margin-top:12px"><label>Assunto<input name="area" required maxlength="60" list="sAssuntos" autocomplete="off"></label><datalist id="sAssuntos">${porArea(v.respostas).map(([a]) => `<option value="${esc(a)}">`).join('')}</datalist><label>Pergunta<input name="pergunta" required maxlength="240" autocomplete="off"></label><div class="sMaisSet"></div><label class="cAtivo"><input type="checkbox" name="padrao" checked> Usar também nas próximas visitas</label><button class="ghost" type="submit">Adicionar pergunta</button><div class="sMsg" role="status"></div></form></details></section>
    <section class="card"><h2>Para fechar o relatório</h2><form class="dir-form sFim"><label>Resumo da visita (opcional)<textarea name="resumo" rows="3" placeholder="O que chamou atenção, em poucas linhas">${esc(v.resumo)}</textarea></label><label>Conclusão e próximos passos (opcional)<textarea name="conclusao" rows="3" placeholder="Ex.: por onde a Aratan propõe começar">${esc(v.conclusao)}</textarea></label></form></section>`}
    <section class="card sFinal">${fechada ? `<button class="primary sRel" type="button">${ic('doc')}Abrir o relatório</button> <div class="row"><button class="ghost sInt" type="button">${ic('cadeado')}Plano interno</button><button class="ghost sReabrir" type="button">Reabrir para corrigir</button><button class="ghost sExc" type="button">${ic('lixo')}Excluir</button></div>` : `<p class="muted sFalta"></p><button class="primary sConc" type="button">${ic('ok')}Concluir e abrir o relatório</button><div class="row"><button class="ghost sRel" type="button">Ver prévia</button><button class="ghost sInt" type="button">${ic('cadeado')}Plano interno</button><button class="ghost sExc" type="button">${ic('lixo')}Excluir</button></div>`}<div class="sMsg" role="status"></div></section>`;
  const $ = (s) => el.querySelector(s), msg = $('.sFinal .sMsg'), erro = (t) => { msg.innerHTML = `<div class="conv-erro">${esc(t)}</div>`; };

  // Grava uma vez de cada vez. O que não subiu continua guardado no aparelho.
  const gravar = (extra = {}) => { clearTimeout(vez); fila = fila.then(async () => {
    const m = mexeu, corpo = { ...Object.fromEntries(CAMPOS.map((k) => [k, v[k]])), ...extra, atualizado_em: new Date().toISOString() };
    const { data, error } = await sb.from('sol_visitas').update(corpo).eq('id', v.id).select('id');
    const ok = !error && data?.length === 1, s = $('.sSalvo');
    if (ok && m === mexeu) guardar(v.id, null);
    if (s) s.textContent = ok ? 'Tudo salvo.' : 'Ainda não salvou. As respostas estão guardadas neste aparelho e vão subir quando a internet voltar.';
    if (!ok && el.isConnected && !Object.keys(extra).length) { clearTimeout(vez); vez = setTimeout(gravar, 8000); }
    return ok;
  }).catch(() => false); return fila; };
  const mudou = () => { mexeu++; guardar(v.id, Object.fromEntries(CAMPOS.map((k) => [k, v[k]]))); const s = $('.sSalvo'); if (s) s.textContent = 'Salvando…'; clearTimeout(vez); vez = setTimeout(gravar, 900); progresso(); };
  const daCaixa = (d) => doSetor(v).filter((x) => x.area === d.dataset.area && (setorDe(v) !== 'ambos' || setorDe(x) === d.dataset.setor));
  const progresso = () => {
    if (fechada) return; const vis = doSetor(v), n = contar(vis), t = vis.length, f = t - n.falta;
    $('.l-barra i').style.width = `${t ? f / t * 100 : 0}%`; $('.sProg').innerHTML = `<b>${f} de ${t}</b> perguntas respondidas`;
    el.querySelectorAll('.sArea').forEach((d) => { const xs = daCaixa(d), q = xs.filter((x) => x.r).length; d.querySelector('.sCont').textContent = `${q} de ${xs.length}`; d.classList.toggle('sFeita', q === xs.length); });
    $('.sFalta').textContent = n.falta ? `${n.falta === 1 ? 'Falta 1 pergunta. Sem resposta, ela não sai' : `Faltam ${n.falta} perguntas. Sem resposta, elas não saem`} no relatório.` : 'Todas as perguntas foram respondidas.';
  };
  const comoTxt = (x) => (aberto(x) ? `Sai no relatório, porque ${x.urgente ? 'é urgente' : 'envolve a segurança das pessoas'}.` : 'Só a diretoria vê. O síndico recebe na implantação.');
  const extra = (x) => (!x.r ? '' : `<label>O que foi visto (opcional, sai no relatório)<textarea rows="2" data-k="obs" placeholder="Um exemplo do que você viu deixa o relatório mais convincente">${esc(x.obs)}</textarea></label>${falha(x.r) ? `<label class="cAtivo"><input type="checkbox" data-k="urgente"${x.urgente ? ' checked' : ''}> Marcar como urgente</label><details class="sTxt"><summary>Ver os textos sugeridos</summary><label>O que isso pode causar (sai no relatório)<textarea rows="3" data-k="risco">${esc(x.risco ?? x.riscoSug)}</textarea></label><label>Como resolver<span class="muted sComo">${comoTxt(x)}</span><textarea rows="3" data-k="rec">${esc(x.rec ?? x.sugestao)}</textarea></label></details>` : ''}<div class="sFotos">${(x.fotos || []).map((c) => `<span class="sFoto"><img data-foto="${esc(c)}" alt="Foto da visita"><button type="button" data-tira="${esc(c)}" aria-label="Tirar esta foto">${ic('lixo')}</button></span>`).join('')}${(x.fotos || []).length < MAX_FOTOS ? `<label class="sAddF" tabindex="0">${ic('mais')}Foto<input type="file" accept="image/*" multiple hidden></label>` : ''}</div><div class="sMsg" role="status"></div>`);
  const mostrarFotos = async (onde, caminhos) => { if (!caminhos.length) return; const m = await enderecos(sb, caminhos); onde.querySelectorAll('[data-foto]').forEach((i) => { const u = m.get(i.dataset.foto); if (u) i.src = u; }); };
  const enviarFotos = async (q, x, arqs) => {
    const cx = q.querySelector('.sExt'), m = () => cx.querySelector('.sMsg'); let erroF = ''; m().textContent = 'Enviando a foto…';
    for (const a of arqs.slice(0, MAX_FOTOS - (x.fotos || []).length)) {
      try { const b = await reduzir(a), c = `solutions/${v.id}/${crypto.randomUUID()}.jpg`, up = await sb.storage.from('documentos').upload(c, b, { contentType: 'image/jpeg' }); if (up.error) throw up.error; x.fotos = [...(x.fotos || []), c]; mudou(); }
      catch (e) { erroF = /foto|decode|source image/i.test(e.message) ? 'Não consegui abrir essa imagem. Tente uma foto em JPG ou PNG.' : 'A foto não subiu. Verifique a internet e envie de novo.'; }
    }
    if (arqs.length > MAX_FOTOS) erroF ||= `Cada pergunta aceita até ${MAX_FOTOS} fotos.`;
    cx.innerHTML = extra(x); mostrarFotos(cx, x.fotos || []); m().innerHTML = erroF ? `<div class="conv-erro">${erroF}</div>` : '';
  };
  const pintar = (abrir) => {
    const id = (s, a) => `${s}|${a}`, abertas = new Set([...el.querySelectorAll('.sArea[open]')].map((d) => id(d.dataset.setor, d.dataset.area))), grupos = porSetor(v), areas = grupos.flatMap(([s, as]) => as.map(([a, xs]) => [id(s, a), xs]));
    const tem = areas.some(([k]) => abertas.has(k)), primeira = areas.find(([, xs]) => xs.some((x) => !x.r))?.[0];
    $('.sAreas').innerHTML = grupos.map(([s, as]) => `${grupos.length > 1 ? `<h2 class="sGrupo">${SETOR[s]}</h2>` : ''}${as.map(([a, xs]) => `<section class="card"><details class="sArea" data-setor="${s}" data-area="${esc(a)}"${abertas.has(id(s, a)) || id(s, a) === abrir || (!tem && id(s, a) === primeira) ? ' open' : ''}><summary><b>${esc(a)}</b><span class="sCont">${fechada ? `${xs.filter((x) => x.r).length} de ${xs.length}` : ''}</span></summary>${xs.map((x) => { const i = v.respostas.indexOf(x);
      return fechada ? `<div class="sQ"><p><b>${esc(x.pergunta)}</b></p><span class="sTag ${x.r ? RESP[x.r][1] : ''}">${x.r ? RESP[x.r][0] : 'Sem resposta'}</span>${x.obs ? `<p>${texto(x.obs)}</p>` : ''}${x.fotos?.length ? `<div class="sFotos">${x.fotos.map((c) => `<span class="sFoto"><img data-foto="${esc(c)}" alt="Foto da visita"></span>`).join('')}</div>` : ''}</div>`
        : `<fieldset class="sQ" data-i="${i}"><legend>${esc(x.pergunta)}</legend>${x.ajuda ? `<p class="muted">${esc(x.ajuda)}</p>` : ''}<div class="sOp">${Object.entries(RESP).map(([k, [t, c]]) => `<label class="${c}"><input type="radio" name="q${i}" value="${k}"${x.r === k ? ' checked' : ''}>${t}</label>`).join('')}</div><div class="dir-form sExt">${extra(x)}</div></fieldset>`; }).join('')}${fechada ? '' : `<div class="row"><button class="ghost" type="button" data-prox>Próximo assunto</button><button class="conv-sair" type="button" data-nada>Este assunto não se aplica aqui</button></div>`}</details></section>`).join('')}`).join('');
    mostrarFotos($('.sAreas'), fotosDe(v.respostas));
    el.querySelectorAll('[data-prox]').forEach((b, i, todos) => { if (i === todos.length - 1) return b.remove(); b.onclick = () => { const ds = [...el.querySelectorAll('.sArea')]; ds[i].open = false; ds[i + 1].open = true; ds[i + 1].closest('.card').scrollIntoView({ block: 'start' }); ds[i + 1].querySelector('summary').focus({ preventScroll: true }); }; });
    // Só preenche o que está sem resposta: não apaga o que já foi avaliado.
    el.querySelectorAll('[data-nada]').forEach((b) => { b.onclick = () => { daCaixa(b.closest('.sArea')).forEach((x) => { if (!x.r) x.r = 'na'; }); mudou(); pintar(); }; });
    el.querySelectorAll('.sQ[data-i]').forEach((q) => { const x = v.respostas[q.dataset.i];
      q.onchange = (e) => { if (e.target.type === 'radio') { x.r = e.target.value; const cx = q.querySelector('.sExt'); cx.innerHTML = extra(x); mostrarFotos(cx, x.fotos || []); mudou(); } else if (e.target.type === 'file') { const arqs = [...e.target.files]; if (arqs.length) enviarFotos(q, x, arqs); } else if (e.target.dataset.k === 'urgente') { x.urgente = e.target.checked; q.querySelector('.sComo').textContent = comoTxt(x); mudou(); } };
      q.onclick = (e) => { const b = e.target.closest('[data-tira]'); if (!b) return; const c = b.dataset.tira; x.fotos = x.fotos.filter((y) => y !== c); b.closest('.sFoto').remove(); mudou(); sb.storage.from('documentos').remove([c]); };
      q.oninput = (e) => { const k = e.target.dataset.k; if (k === 'obs' || k === 'rec' || k === 'risco') { x[k] = e.target.value; mudou(); } }; });
    progresso();
  };
  pintar(); window.scrollTo(0, 0);
  $('.sVolta').onclick = async () => { if (vez && guardado(v.id)) await gravar(); recarregar(X); };
  $('.sRel').onclick = () => { if (!semAssinatura()) relatorio(sb, v, X.assinam); }; $('.sInt').onclick = () => relatorio(sb, v, X.assinam, true);
  $('.sExc').onclick = () => {
    msg.innerHTML = `<div class="alert red" role="alert"><b>Excluir a visita ao ${esc(v.condominio)}?</b>As respostas e as fotos são apagadas e não dá para desfazer.<div class="row"><button class="primary sDelS" type="button">Sim, excluir</button><button class="ghost sDelN" type="button">Cancelar</button></div></div>`;
    $('.sDelN').onclick = () => { msg.innerHTML = ''; };
    $('.sDelS').onclick = async () => { clearTimeout(vez); await fila; const { error } = await sb.from('sol_visitas').delete().eq('id', v.id); if (error) return erro(error.message); const fs = fotosDe(v.respostas); if (fs.length) await sb.storage.from('documentos').remove(fs); clearTimeout(vez); guardar(v.id, null); recarregar(X, `<div class="alert green"><b>Visita excluída</b>${esc(v.condominio)}</div>`); };
  };
  const semAssinatura = () => {
    if (!X.assinam.length || X.assinam.some((a) => a.nome === v.responsavel)) return false;
    $('.sQuemM').innerHTML = '<div class="conv-erro">Escolha quem faz o relatório para a assinatura sair.</div>';
    $('.sQuem').scrollIntoView({ block: 'center' }); return true;
  };
  // Numa visita concluída, trocar quem assina grava só o nome: as respostas não mudam.
  $('.sQuem').onchange = async (e) => {
    const antes = v.responsavel, m = $('.sQuemM'); v.responsavel = e.target.value; if (!fechada) return mudou();
    const { data, error } = await sb.from('sol_visitas').update({ responsavel: v.responsavel }).eq('id', v.id).select('id'), ok = !error && data?.length === 1;
    if (!ok) { v.responsavel = antes; el.querySelectorAll('.sQuem input').forEach((i) => { i.checked = i.value === antes; }); }
    m.innerHTML = ok ? '<p class="muted">Salvo. A assinatura já sai no relatório.</p>' : '<div class="conv-erro">Não consegui salvar. Verifique a internet e tente de novo.</div>';
  };
  if (fechada) { $('.sReabrir').onclick = async () => { const { error } = await sb.from('sol_visitas').update({ concluida_em: null }).eq('id', v.id); if (error) return erro(error.message); v.concluida_em = null; telaVisita(X, v); }; return; }
  const fd = $('.sDados'), ff = $('.sFim');
  fd.onsubmit = (e) => e.preventDefault(); fd.oninput = () => { const d = lerDados(fd); if (!d.condominio || !d.data_visita) return; Object.assign(v, d); mudou(); };
  const maisSetor = () => { $('.sMaisSet').innerHTML = setorDe(v) === 'ambos' ? optSetor('ambos') : ''; }; maisSetor();
  $('.sSetor').onchange = (e) => {
    const m = $('.sSetM'), novo = lerSetor(el);
    if (!novo) { e.target.checked = true; m.innerHTML = '<div class="conv-erro">Pelo menos um setor precisa ficar marcado.</div>'; return; }
    v.setor = novo; const g = v.respostas.filter((x) => x.r).length - doSetor(v).filter((x) => x.r).length;
    m.innerHTML = g ? `<p class="muted">${g === 1 ? 'Uma resposta do outro setor ficou guardada. Ela volta' : `${g} respostas do outro setor ficaram guardadas. Elas voltam`} se você marcar o setor de novo, e não ${g === 1 ? 'sai' : 'saem'} no relatório.</p>` : '';
    maisSetor(); mudou(); pintar();
  };
  ff.onsubmit = (e) => e.preventDefault(); ff.oninput = () => { v.resumo = ff.elements.resumo.value; v.conclusao = ff.elements.conclusao.value; mudou(); };
  $('.sMais').onsubmit = async (e) => {
    e.preventDefault(); const f = e.target, k = f.elements, area = k.area.value.trim(), pergunta = k.pergunta.value.trim(); if (!area || !pergunta) return;
    const setor = k.setor?.value || v.setor, o = Math.max(0, ...(X.perguntas.concat(v.respostas).filter((x) => x.area === area).map((x) => x.ordem))) || 1000; let p = { id: crypto.randomUUID(), setor, area, pergunta, ajuda: '', recomendacao: '', ordem: o, ativa: true };
    if (k.padrao.checked) { const { data, error } = await sb.from('sol_perguntas').insert({ setor, area, pergunta, ordem: o }).select('*').single(); if (error) { f.querySelector('.sMsg').innerHTML = `<div class="conv-erro">Não consegui adicionar: ${esc(error.message)}</div>`; return; } p = data; X.perguntas.push(p); }
    v.respostas = [...v.respostas, nova(p)].sort((a, b) => a.ordem - b.ordem); mudou(); f.reset(); pintar(`${setorDe(v) === 'ambos' ? setor : v.setor}|${area}`);
    f.querySelector('.sMsg').innerHTML = `<div class="alert green"><b>Pergunta adicionada</b>Está em "${esc(area)}", acima.</div>`;
  };
  $('.sConc').onclick = async (e) => {
    if (!doSetor(v).some((x) => x.r)) return erro('Responda pelo menos uma pergunta antes de concluir.');
    if (semAssinatura()) return erro('Escolha, no alto da visita, quem faz o relatório.');
    const b = e.target.closest('button'), em = new Date().toISOString(); b.disabled = true; const ok = await gravar({ concluida_em: em }); b.disabled = false;
    if (!ok) return erro('Não consegui concluir. Verifique a internet e tente de novo. As respostas estão guardadas neste aparelho.');
    clearTimeout(vez); guardar(v.id, null); v.concluida_em = em; telaVisita(X, v); relatorio(sb, v, X.assinam);
  };
  if (guardado(v.id) || tinha !== JSON.stringify(v.respostas)) gravar();
}

// ---------- Perguntas ----------
function telaPerguntas(X, aviso = '') {
  const { el, sb } = X, uso = X.perguntas.filter((p) => p.ativa), fora = X.perguntas.filter((p) => !p.ativa);
  const form = (p) => `<form class="dir-form sPF" data-id="${p?.id || ''}" style="margin-top:12px">${optSetor(p?.setor || 'ambos')}<label>Assunto<input name="area" required maxlength="60" list="sAssuntos" autocomplete="off" value="${esc(p?.area)}"></label><label>Pergunta<input name="pergunta" required maxlength="240" autocomplete="off" value="${esc(p?.pergunta)}"></label><label>O que observar (só a diretoria vê)<textarea name="ajuda" rows="2">${esc(p?.ajuda)}</textarea></label><label>Título no relatório<input name="titulo" maxlength="120" autocomplete="off" placeholder="Ex.: Plano de contingência" value="${esc(p?.titulo)}"></label><label>O que pode causar quando não tem (sai no relatório)<textarea name="risco" rows="3">${esc(p?.risco)}</textarea></label><label>Próxima etapa com a Aratan (sai no relatório, sem o passo a passo)<textarea name="proxima" rows="2">${esc(p?.proxima)}</textarea></label><label>Como resolver (só a diretoria vê)<textarea name="recomendacao" rows="3">${esc(p?.recomendacao)}</textarea></label><label class="cAtivo"><input type="checkbox" name="seguranca"${p?.seguranca ? ' checked' : ''}> Envolve a segurança das pessoas: o síndico vê como resolver</label><button class="primary" type="submit">${p ? 'Salvar' : 'Adicionar pergunta'}</button>${p ? `<button class="ghost" type="button" data-troca="${p.id}">${p.ativa ? 'Tirar das próximas visitas' : 'Usar nas visitas'}</button>` : ''}<div class="sMsg" role="status"></div></form>`;
  const item = (p) => `<details class="cItem cPes"><summary><span class="cEd" aria-hidden="true"></span><b>${esc(p.pergunta)}</b></summary>${form(p)}</details>`;
  el.innerHTML = `<button class="sVolta" type="button">${ic('voltar')}Todas as visitas</button>${aviso}<section class="card"><details><summary>${ic('mais')}Adicionar pergunta</summary>${form()}</details></section>
    <datalist id="sAssuntos">${porArea(X.perguntas).map(([a]) => `<option value="${esc(a)}">`).join('')}</datalist>
    ${porSetor({ setor: 'ambos' }, uso).map(([s, as]) => `<h2 class="sGrupo">${SETOR[s]}</h2>${as.map(([a, ps]) => `<section class="card"><h2>${esc(a)}</h2>${ps.map(item).join('')}</section>`).join('')}`).join('')}
    ${fora.length ? `<section class="card"><h2>Sugestões e perguntas fora de uso</h2><p class="muted">Não aparecem nas visitas. Toque em Usar para incluir.</p>${fora.map((p) => `<div class="sSug"><span><b>${esc(p.pergunta)}</b><small>${esc(p.area)} · ${SETOR[setorDe(p)]}</small></span><button class="ghost" type="button" data-troca="${p.id}">Usar</button></div>`).join('')}</section>` : ''}
    <p class="muted">Relatórios já concluídos não mudam.</p>`;
  const de = async (t) => { const { data, error } = await sb.from('sol_perguntas').select('*').order('ordem').order('criado_em'); if (!error) X.perguntas = data; telaPerguntas(X, `<div class="alert green" role="status"><b>${t}</b></div>`); };
  el.querySelector('.sVolta').onclick = () => recarregar(X);
  el.querySelectorAll('[data-troca]').forEach((b) => { b.onclick = async () => { const p = X.perguntas.find((x) => x.id === b.dataset.troca); b.disabled = true; const { error } = await sb.from('sol_perguntas').update({ ativa: !p.ativa }).eq('id', p.id); if (error) { b.disabled = false; b.insertAdjacentHTML('afterend', `<div class="conv-erro">${esc(error.message)}</div>`); return; } de(p.ativa ? 'Pergunta fora das próximas visitas' : 'Pergunta incluída nas visitas'); }; });
  el.querySelectorAll('.sPF').forEach((f) => { f.onsubmit = async (e) => {
    e.preventDefault(); const l = Object.fromEntries(['setor', 'area', 'pergunta', 'ajuda', 'recomendacao', 'risco', 'titulo', 'proxima'].map((k) => [k, f.elements[k].value.trim()])); l.seguranca = f.elements.seguranca.checked; if (!l.area || !l.pergunta) return;
    const id = f.dataset.id, antes = X.perguntas.find((x) => x.id === id); if (antes?.area !== l.area) l.ordem = Math.max(0, ...X.perguntas.filter((x) => x.area === l.area).map((x) => x.ordem)) || 1000;
    const { error } = id ? await sb.from('sol_perguntas').update(l).eq('id', id) : await sb.from('sol_perguntas').insert(l);
    if (error) { f.querySelector('.sMsg').innerHTML = `<div class="conv-erro">${esc(error.message)}</div>`; return; } de(id ? 'Pergunta alterada' : 'Pergunta adicionada');
  }; });
}

// ---------- Relatório para o síndico (mesmo papel timbrado dos outros) ----------
// interno = plano de ação completo, só para a diretoria. O do síndico mostra o que foi encontrado e o risco, e diz que o como fazer é a implantação.
async function relatorio(sb, v, assinam, interno = false) {
  const quem = assinam.find((a) => a.nome === v.responsavel);
  document.getElementById('compr')?.remove();
  const el = document.createElement('div'), tit = document.title, rs = doSetor(v).filter((x) => x.r), n = contar(rs), total = rs.length - n.na; el.id = 'compr';
  const selo = (r) => `<span class="sTag ${RESP[r][1]}">${RESP[r][0]}</span>`;
  // Urgentes primeiro, depois segurança das pessoas, depois o que não existe, depois o que existe em parte.
  const peso = (x) => (x.urgente ? 0 : x.seg ? 2 : 4) + (x.r === 'nao' ? 0 : 1), fazer = rs.filter((x) => falha(x.r)).sort((a, b) => peso(a) - peso(b));
  const comNota = porSetor(v, rs).map(([s, as]) => [s, as.map(([a, xs]) => [a, contar(xs)]).filter(([, c]) => c.sim + c.parcial + c.nao)]).filter(([, as]) => as.length), urg = rs.filter((x) => falha(x.r) && x.urgente).length;
  // Só entra como avaliado o setor que teve resposta. Com os dois, cada ponto diz de qual setor é.
  const avaliados = setorDe(v) === 'ambos' ? SETORES.filter((s) => rs.some((x) => x.setor === s && x.r !== 'na')) : [v.setor], dois = avaliados.length > 1;
  const onde = (x) => `${dois && setorDe(x) !== 'ambos' ? `${SETOR[x.setor]} · ` : ''}${esc(x.area)}`;
  const faixa = '<div class="cp-faixa"><b>ARATAN</b><span>GERENCIAMENTO E SUPERVISÃO • ARATAN SOLUTIONS</span></div>';
  const fotos = (x) => (x.fotos?.length ? `<div class="sFotos">${x.fotos.map((c) => `<span class="sFoto"><img data-foto="${esc(c)}" alt="Foto da visita"></span>`).join('')}</div>` : '');
  const folhaInterna = () => `<article class="cp sCp">${faixa}<div class="cp-corpo"><div class="alert red sAviso"><b>Uso interno da Aratan</b>Não envie ao cliente. É o plano completo, com o como resolver de cada ponto.</div>
      <h1>Plano de ação interno</h1><p><b>${esc(v.condominio)}</b>, visita de ${dataBR(v.data_visita)}</p>
      ${fazer.length ? `<ol class="steps">${fazer.map((x) => `<li>${x.urgente ? '<b class="tVerm">Urgente. </b>' : ''}<b>${esc(tituloDe(x))}</b> ${selo(x.r)}${x.obs.trim() ? `<br>${texto(x.obs.trim())}` : ''}${recDe(x) ? `<br>${texto(recDe(x))}` : '<br><span class="muted">Sem texto de como resolver.</span>'}<span class="who">${onde(x)}</span></li>`).join('')}</ol>` : '<p>Nenhum ponto para tratar.</p>'}</div></article>`;
  // Primeiro os urgentes, os de segurança e os que não existem, com destaque. O que existe em parte vai em tabela, para o relatório não cansar.
  const emOrdem = rs.filter((x) => x.r === 'sim'), destaque = fazer.filter((x) => aberto(x) || x.r === 'nao'), outros = fazer.filter((x) => !destaque.includes(x)), cor = { sim: 'rOk', parcial: 'rPar', nao: 'rNao' };
  const marca = (x) => `<span class="rSt ${cor[x.r]}">${{ sim: 'Tem', parcial: 'Em parte', nao: 'Não tem' }[x.r]}</span>`;
  const barraR = (c) => `<div class="rBar">${['sim', 'parcial', 'nao'].filter((k) => c[k]).map((k) => `<i class="${cor[k]}" style="flex:${c[k]}">${c[k]}</i>`).join('')}</div>`;
  const ponto = (x, i) => `<section class="rPt${x.urgente ? ' rUrgP' : ''}"><i class="rN">${i + 1}</i><div><h3>${esc(tituloDe(x))}</h3><p class="rTags">${x.urgente ? '<span class="rSt rUrg">Urgente</span>' : ''}${marca(x)}<span class="rArea">${onde(x)}</span></p>
      <dl>${x.obs.trim() ? `<dt>O que vimos</dt><dd>${texto(x.obs.trim())}</dd>` : ''}${riscoDe(x) ? `<dt>O risco</dt><dd>${texto(riscoDe(x))}</dd>` : ''}${aberto(x) && recDe(x) ? `<dt class="rJa">${x.urgente ? 'Providência imediata' : 'Providência'}</dt><dd class="rJa">${texto(recDe(x))}</dd>` : ''}<dt>Próxima etapa</dt><dd><b>${texto(x.proxima || 'Solução adequada ao condomínio, conduzida pela ARATAN.')}</b></dd></dl>${fotos(x)}</div></section>`;
  const folhaSindico = () => `<article class="cp sCp rel"><section class="rCapa"><div class="rFoto"><img src="../site/assets/fachada.jpg" alt=""></div><div class="rCapaL"><img src="../assets/logo-horizontal.png" alt="ARATAN Gerenciamento e Supervisão"></div>
      <div class="rCapaT"><p>ARATAN Solutions${v.concluida_em ? '' : '. Prévia, visita não concluída'}</p><h1>Diagnóstico operacional</h1><h2>${esc(v.condominio)}</h2></div>
      <dl>${[['Síndico(a)', v.sindico], ['Data da visita', dataBR(v.data_visita)], ['Visita feita por', v.responsavel], [dois ? 'Setores avaliados' : 'Setor avaliado', avaliados.map((s) => SETOR[s]).join(' e ')], ['Endereço', v.endereco]].filter(([, t]) => t).map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl></section>
    <section class="rPag"><h2>Resumo para o síndico</h2>
      ${total ? `<p class="rFrase">${fazer.length ? `${total === 1 ? 'O ponto avaliado precisa' : `De ${total} pontos avaliados, <b>${fazer.length} ${fazer.length === 1 ? 'precisa' : 'precisam'}</b>`} de atenção${urg ? `, e ${urg === 1 ? '1 é urgente' : `${urg} são urgentes`}` : ''}.` : 'Todos os pontos avaliados estão em ordem.'}</p>` : ''}
      ${v.resumo.trim() ? `<p>${texto(v.resumo.trim())}</p>` : ''}
      ${comNota.length ? `<div class="rGraf"><h3>Situação por assunto</h3><p class="rLeg">${[['sim', 'Em ordem', n.sim], ['parcial', 'Em parte', n.parcial], ['nao', 'Em falta', n.nao]].map(([k, t, q]) => `<span><i class="${cor[k]}"></i>${t}: <b>${q}</b></span>`).join('')}</p>${comNota.map(([s, as]) => `${comNota.length > 1 ? `<h4>${SETOR[s]}</h4>` : ''}${as.map(([a, c]) => `<div class="rLin"><span>${esc(a)}</span>${barraR(c)}</div>`).join('')}`).join('')}</div>` : ''}
      ${fazer.length > 3 ? `<div class="rIni"><h3>Por onde começar</h3><ol>${fazer.slice(0, 3).map((x) => `<li>${esc(tituloDe(x))}</li>`).join('')}</ol></div>` : ''}
      <p class="rNota">Este relatório mostra o que foi visto e informado na data da visita${n.na ? `. ${n.na === 1 ? 'Um item não se aplica' : `${n.na} itens não se aplicam`} a este condomínio e ${n.na === 1 ? 'ficou' : 'ficaram'} fora da conta` : ''}. ${avaliados.length === 1 ? `Só o setor de ${SETOR[avaliados[0]]} foi avaliado. ` : ''}Não substitui laudo técnico nem vistoria dos órgãos competentes.</p></section>
    ${destaque.length ? `<section class="rPag"><h2>Pontos prioritários</h2><p>O que é urgente ou envolve a segurança das pessoas já vem com a providência. Nos demais, o como resolver faz parte da implantação.</p>${destaque.map(ponto).join('')}</section>` : ''}
    ${outros.length ? `<section class="${destaque.length ? 'rSeg' : 'rPag'}"><h2>Já existe, mas precisa melhorar</h2><table class="rTab"><thead><tr><th>Ponto</th><th>O risco</th><th>Próxima etapa</th></tr></thead><tbody>${outros.map((x) => `<tr><td><b>${esc(tituloDe(x))}</b>${dois && setorDe(x) !== 'ambos' ? `<br><span class="rArea">${SETOR[x.setor]}</span>` : ''}${x.obs.trim() ? `<br>${texto(x.obs.trim())}` : ''}${fotos(x)}</td><td>${texto(riscoDe(x))}</td><td>${texto(x.proxima || 'Solução conduzida pela ARATAN.')}</td></tr>`).join('')}</tbody></table></section>` : ''}
    ${emOrdem.length ? `<section class="rSeg"><h2>O que já está em ordem</h2><ul class="rOks">${emOrdem.map((x) => `<li>${ic('ok')}<div><b>${esc(tituloDe(x))}</b>${x.obs.trim() ? `<br>${texto(x.obs.trim())}` : ''}${fotos(x)}</div></li>`).join('')}</ul></section>` : ''}
    <section class="rPag rFim">${fazer.length ? `<h2>O próximo passo</h2>
      <p class="rFrase">Este diagnóstico mostra onde o condomínio está vulnerável.</p>
      <p>Corrigir de forma duradoura exige método, treinamento e acompanhamento. A ARATAN já conhece os pontos críticos do seu condomínio e está pronta para conduzir a implantação. O passo a passo de cada solução não está neste relatório: ele é construído nessa etapa, junto com a equipe do condomínio.</p>
      <ol class="rEt"><li><b>Prioridades</b>A ordem dos trabalhos é definida com o síndico, começando pelo que é urgente.</li><li><b>Procedimentos</b>Os documentos são feitos para a realidade do condomínio.</li><li><b>Treinamento</b>Cada pessoa aprende o que fazer no próprio posto.</li><li><b>Acompanhamento</b>A ARATAN volta, confere o que está funcionando e corrige o que for preciso.</li></ol>` : `<h2>Conclusão</h2><p>Todos os pontos avaliados estão em ordem. Rotinas mudam com a equipe e com o tempo, e por isso vale repetir o diagnóstico periodicamente.</p>`}
      ${v.conclusao.trim() ? `<div class="rProp"><h3>${fazer.length ? 'O que propomos' : 'Próximos passos'}</h3><p>${texto(v.conclusao.trim())}</p></div>` : ''}
      ${fazer.length ? '<div class="rCta"><p>Vamos agendar a apresentação do plano de implantação?</p><span>aratangerenciamento.com.br</span></div>' : ''}
      <div class="cp-ass"><span>${quem ? `<i class="rAss" data-letra="${esc(quem.letra)}">${quem.imagem ? `<img data-foto="${esc(quem.imagem)}" alt="Assinatura de ${esc(quem.nome)}">` : esc(quem.nome)}</i>` : ''}<b>${esc(v.responsavel) || 'Responsável'}</b><br>ARATAN Gerenciamento e Supervisão</span><span>${esc(v.sindico) || 'Síndico(a)'}<br>Síndico(a), recebido em ____/____/______</span></div>
      <p class="rSlogan">A excelência de ser bem cuidado, todos os dias.</p></section></article>`;
  el.innerHTML = `<div class="cp-acoes"><button class="primary" type="button" data-imp>Imprimir ou salvar em PDF</button><button class="ghost" type="button" data-fecha>Fechar</button></div>
    ${interno ? folhaInterna() : folhaSindico()}`;
  document.body.append(el); document.body.classList.add('com-compr'); el.scrollTop = 0;
  const fechar = () => { el.remove(); document.body.classList.remove('com-compr'); window.removeEventListener('hashchange', fechar); };
  window.addEventListener('hashchange', fechar); el.querySelector('[data-fecha]').onclick = fechar;
  // As letras e a foto da capa precisam estar prontas antes de imprimir.
  const pronto = interno ? null : Promise.all([...['400 20px Gloock', '400 40px "Alex Brush"', '400 40px Sacramento', '500 16px Montserrat', '700 16px Montserrat'].map((x) => document.fonts.load(x)), ...[...el.querySelectorAll('.rCapa img')].map((i) => i.decode())]).catch(() => {});
  const imp = el.querySelector('[data-imp]'), caminhos = interno ? [] : [...fotosDe(rs), ...(quem?.imagem ? [quem.imagem] : [])];
  if (caminhos.length) {   // só libera a impressão com as fotos na tela
    imp.disabled = true; imp.textContent = 'Carregando as fotos…';
    const m = await enderecos(sb, caminhos).catch(() => new Map()); let faltou = 0;
    await Promise.all([...el.querySelectorAll('[data-foto]')].map(async (i) => { const u = m.get(i.dataset.foto); try { if (!u) throw 0; i.src = u; await i.decode(); } catch { faltou++; i.closest('.sFoto, .rAss').remove(); } }));
    imp.disabled = false; imp.textContent = 'Imprimir ou salvar em PDF';
    if (faltou) el.querySelector('.cp-acoes').insertAdjacentHTML('afterend', `<div class="alert amber sSemF"><b>${faltou === 1 ? '1 foto não carregou' : `${faltou} fotos não carregaram`}</b>Verifique a internet, feche e abra o relatório de novo antes de enviar.</div>`);
  }
  imp.onclick = async () => {
    await pronto; document.title = `${interno ? 'USO INTERNO - ' : ''}ARATAN Solutions - ${v.condominio.replace(/[\\/:*?"<>|]/g, ' ')} - ${v.data_visita}`; window.print(); setTimeout(() => { document.title = tit; }, 1000); };
}
