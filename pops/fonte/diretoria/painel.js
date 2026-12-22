// Acesso Diretoria no link do GitHub: login (e-mail e senha da diretoria no Supabase),
// código da equipe, localização dos condomínios e envio de convenções/regimentos.
// Gera pops/diretoria.js com: npm run build (nesta pasta).
import { createClient } from '@supabase/supabase-js';
import { lerPdf, dividirEmTrechos, pareceEscaneado, TIPOS_DOC } from './docs-lib.js';
import { abaColaboradores, abaRegistros, abaAvisos, abaDesvios, abaRegras } from './ponto-admin.js';
import { abaLeitura } from './leitura-admin.js';

let sb, raiz, opts, aba = 'registros';
const ABAS = {
  registros: ['⏱️ Registros de ponto', 'Veja a hora de entrada, almoço e saída de cada colaborador, com destaque para quem está no horário e quem está fora, e há quantos dias seguidos.'],
  desvios: ['📊 Antecipações e atrasos', 'Relatório de quem bateu ponto antes ou depois do horário, com o aviso lido, o ciente e o motivo. Dá para salvar em PDF ou planilha.'],
  colaboradores: ['👷 Colaboradores', 'Cadastre a equipe: nome, usuário, senha, condomínio e jornada de trabalho. O mesmo login serve para o ponto e para a leitura de POPs.'],
  avisos: ['⚠️ Avisos do ponto', 'Tentativas de registrar fora do posto e registros que merecem conferência, como sinais de GPS falso.'],
  regras: ['⚙️ Regras do horário', 'Defina a tolerância em minutos e o texto dos avisos que o colaborador lê quando bate ponto fora do horário.'],
  leitura: ['📖 Leitura de POPs', 'Cada colaborador lê um POP por dia e dá o ciente. Veja quem leu, quem falta e abra os comprovantes.'],
  condominios: ['📍 Condomínios', 'Cadastre os condomínios e a localização. O ponto só é aceito dentro do raio definido aqui; quanto menor o raio, mais rígido.'],
  documentos: ['📄 Convenções e regulamento', 'Envie a convenção e o regimento de cada condomínio. O PDF é lido uma vez e a equipe consulta os artigos sem custo.'],
  codigo: ['🔑 Código da equipe', 'O código que supervisores e gerentes digitam no Assistente de POPs para ver as regras do condomínio.'],
};
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dataBR = (iso) => new Date(iso).toLocaleDateString('pt-BR');
const SEM_TABELAS = 'O banco ainda não tem as tabelas das convenções. Rode o arquivo supabase-pops.sql no Supabase (SQL Editor) uma vez.';

export function coordenadasDe(texto) {
  const t = decodeURIComponent(String(texto || ''));
  const m = t.match(/@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/) || t.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/)
    || t.match(/[?&](?:q|ll|query)=(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/) || t.match(/^\s*(-?\d{1,2}\.\d+)\s*[,;\s]\s*(-?\d{1,3}\.\d+)\s*$/);
  if (!m) return null;
  const lat = Number(m[1]), lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

export function montar(el, o) {
  raiz = el; opts = o;
  sb = createClient(o.url, o.key, { auth: { persistSession: true, storageKey: 'aratan-pops-diretoria' } });
  iniciar();
}

async function iniciar() {
  const { data } = await sb.auth.getSession();
  if (!data.session) return telaLogin();
  const { data: adm, error } = await sb.rpc('is_admin');
  if (error || adm !== true) { await sb.auth.signOut(); return telaLogin('Este acesso é só da diretoria. Entre com um e-mail cadastrado como diretoria.'); }
  telaPainel(data.session.user.email);
}

function telaLogin(msg = '') {
  raiz.innerHTML = `<section class="hero dir-login">
    <div class="kicker">Gerência e Supervisão</div><h1>Acesso Diretoria</h1><div class="rule"></div>
    <p class="lead">Entre com o e-mail e a senha da diretoria.</p>
    ${msg ? `<div class="alert red" style="margin:0 0 12px"><b>Não entrou</b>${esc(msg)}</div>` : ''}
    <form id="dLogin" class="dir-form">
      <label>E-mail<input id="dEmail" type="email" autocomplete="username" required></label>
      <label>Senha<input id="dSenha" type="password" autocomplete="current-password" required></label>
      <div class="row"><button class="primary" type="submit" id="dEntrar">Entrar</button><button class="ghost" type="button" id="dVoltar">Voltar ao início</button></div>
    </form></section>`;
  raiz.querySelector('#dVoltar').onclick = opts.voltar;
  raiz.querySelector('#dLogin').onsubmit = async (e) => {
    e.preventDefault();
    const b = raiz.querySelector('#dEntrar'); b.disabled = true; b.textContent = 'Entrando…';
    const { error } = await sb.auth.signInWithPassword({ email: raiz.querySelector('#dEmail').value.trim(), password: raiz.querySelector('#dSenha').value });
    if (error) return telaLogin(/invalid/i.test(error.message) ? 'E-mail ou senha incorretos.' : error.message);
    iniciar();
  };
}

async function telaPainel(email) {
  raiz.innerHTML = `<section class="hero"><div class="dir-top"><div><div class="kicker">Gerência e Supervisão</div><h1>Acesso Diretoria</h1></div>
    <div class="dir-user"><span>${esc(email)}</span><button class="ghost" id="dSair" type="button">Sair</button></div></div><div class="rule"></div>
    <p class="lead" style="margin-bottom:0">Escolha uma aba. Cada uma cuida de um assunto.</p></section>
    <div class="abas" role="tablist">${Object.entries(ABAS).map(([k, [t]]) => `<button type="button" role="tab" data-aba="${k}">${t}</button>`).join('')}</div><p class="aba-exp" id="dExp"></p>
    <div id="dConteudo"></div>`;
  raiz.querySelectorAll('[data-aba]').forEach((b) => { b.onclick = () => { aba = b.dataset.aba; carregar(); }; });
  raiz.querySelector('#dSair').onclick = async () => { await sb.auth.signOut(); telaLogin(); };
  await carregar();
}

async function carregar() {
  const minha = aba;
  raiz.querySelectorAll('[data-aba]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.aba === minha)));
  raiz.querySelector('#dExp').textContent = ABAS[minha][1];
  // Cada aba desenha no próprio elemento: uma resposta atrasada não sobrescreve a aba atual.
  const alvo = document.createElement('div'); alvo.innerHTML = '<div class="card">Carregando…</div>';
  raiz.querySelector('#dConteudo').replaceChildren(alvo);
  if (minha === 'registros') return abaRegistros(alvo, sb);
  if (minha === 'avisos') return abaAvisos(alvo, sb);
  if (minha === 'desvios') return abaDesvios(alvo, sb);
  if (minha === 'regras') return abaRegras(alvo, sb);
  if (minha === 'leitura') return abaLeitura(alvo, sb, opts);
  const [c, d, k] = await Promise.all([
    sb.from('condominios').select('id, nome, endereco, ativo, latitude, longitude, raio_m').order('nome'),
    sb.from('documentos').select('*'),
    sb.rpc('pops_codigo_definido'),
  ]);
  if (!alvo.isConnected) return;
  if (c.error && /latitude/.test(c.error.message)) { alvo.innerHTML = `<div class="alert red"><b>Falta um passo no Supabase</b>${SEM_TABELAS}</div>`; return; }
  if (c.error) { alvo.innerHTML = `<div class="alert red"><b>Erro ao carregar</b>${esc(c.error.message)}</div>`; return; }
  const semTabelas = !!d.error || !!k.error;
  const docs = d.data || [];
  const condos = (c.data || []).filter((x) => x.ativo);
  if (minha === 'colaboradores') return abaColaboradores(alvo, sb, condos);
  alvo.innerHTML = (semTabelas ? `<div class="alert red"><b>Falta um passo no Supabase</b>${SEM_TABELAS}</div>` : '')
    + (minha === 'codigo' ? cartaoCodigo(k.data) : '')
    + (minha === 'documentos' ? [null, ...condos].map((x) => cartaoDocs(x, docs)).join('') : '')
    + (minha === 'condominios' ? condos.map(cartaoLocal).join('') + `<section class="card"><div class="kicker">Novo condomínio</div><form id="dNovo" class="conv-f"><input id="dNovoNome" placeholder="Nome do condomínio" required><button class="ghost" type="submit">Cadastrar</button></form></section>` : '');
  if (minha === 'codigo') return ligarCodigo();
  if (minha === 'documentos') {
    [null, ...condos].forEach((x) => (x ? ['convencao', 'regimento'] : ['regulamento']).forEach((t) => ligarEnvio(x, t, docs)));
    return;
  }
  condos.forEach((x) => ligarLocal(x));
  alvo.querySelector('#dNovo').onsubmit = async (e) => {
    e.preventDefault();
    const nome = alvo.querySelector('#dNovoNome').value.trim(); if (!nome) return;
    const { error } = await sb.from('condominios').insert({ nome });
    if (error) return alert('Não consegui cadastrar: ' + error.message);
    carregar();
  };
}

function cartaoCodigo(definidoEm) {
  return `<section class="card" id="dCodigo"><div class="kicker">Código da equipe</div>
    <h3>${definidoEm ? `Definido em ${dataBR(definidoEm)}` : 'Ainda não definido'}</h3>
    <p class="muted">Supervisores e gerentes digitam este código uma vez no assistente para ver as regras do condomínio. Troque o código quando alguém sair da equipe. Mínimo de 6 caracteres; maiúsculas e minúsculas não fazem diferença.</p>
    <form class="conv-f" id="dCodForm"><input id="dCod" placeholder="${definidoEm ? 'Novo código' : 'Ex.: ARATAN-2027'}" autocomplete="off" minlength="6" required><button class="primary" type="submit">${definidoEm ? 'Trocar código' : 'Definir código'}</button></form>
    <div class="dMsg"></div></section>`;
}
function ligarCodigo() {
  const box = raiz.querySelector('#dCodigo');
  box.querySelector('#dCodForm').onsubmit = async (e) => {
    e.preventDefault();
    const v = box.querySelector('#dCod').value.trim();
    const { error } = await sb.rpc('pops_definir_codigo', { p_codigo: v });
    box.querySelector('.dMsg').innerHTML = error ? `<div class="conv-erro">${esc(error.message)}</div>` : `<div class="alert green" style="margin-top:10px"><b>Código salvo</b>Passe para a equipe: <b>${esc(v.toUpperCase())}</b></div>`;
    if (!error) { box.querySelector('h3').textContent = `Definido em ${dataBR(new Date())}`; box.querySelector('#dCod').value = ''; }
  };
}

function cartaoLocal(condo) {
  return `<section class="card"><div class="kicker">Condomínio</div><h3>${esc(condo.nome)}</h3>${`<div class="dLocal" id="loc-${condo.id}">
      <div class="muted">${condo.latitude != null ? `📍 Localização cadastrada (${condo.latitude.toFixed(5)}, ${condo.longitude.toFixed(5)} · raio de ${condo.raio_m || 300} m)` : '⚠️ Sem localização: o app não reconhece este condomínio pelo GPS e ninguém consegue registrar ponto aqui.'}</div>
      <details><summary class="dLink">${condo.latitude != null ? 'Alterar localização' : 'Cadastrar localização'}</summary>
        <div class="conv-f"><input class="lLink" placeholder="Cole o link do Google Maps ou as coordenadas (ex.: -7.1195, -34.8450)"></div>
        <div class="conv-f"><button class="ghost lGps" type="button">📍 Estou no condomínio: usar minha localização</button>
        <label class="muted" style="display:flex;align-items:center;gap:6px">Raio <input class="lRaio" type="number" min="50" max="3000" step="50" value="${condo.raio_m || 300}" style="width:90px;min-width:0"> m</label>
        <button class="primary lSalvar" type="button">Salvar localização</button></div><div class="lMsg muted"></div></details></div>`}</section>`;
}

function cartaoDocs(condo, docs) {
  const id = condo ? condo.id : 'aratan';
  const tipos = condo ? ['convencao', 'regimento'] : ['regulamento'];
  const local = condo ? '' : '<div class="muted">Vale para todos os condomínios. Aparece junto do POP nas consultas.</div>';
  return `<section class="card"><div class="kicker">${condo ? 'Condomínio' : 'ARATAN'}</div><h3>${esc(condo ? condo.nome : 'Regulamento Interno da ARATAN')}</h3>${local}
    ${tipos.map((t) => { const a = docs.find((d) => d.tipo === t && (condo ? d.condominio_id === condo.id : d.condominio_id == null));
      return `<div class="doc-linha" id="doc-${id}-${t}"><div><b>${TIPOS_DOC[t]}</b><div class="muted">${a ? `${esc(a.nome_arquivo)} · ${a.total_trechos} artigos · enviado em ${dataBR(a.enviado_em)}` : 'Ainda não enviado'}</div></div>
        <label class="ghost btnlink dEnviar">${a ? 'Substituir PDF' : 'Enviar PDF'}<input type="file" accept="application/pdf,.pdf" hidden></label><div class="dEstado"></div></div>`; }).join('')}</section>`;
}

function ligarLocal(condo) {
  const box = raiz.querySelector(`#loc-${condo.id}`); if (!box) return;
  const msg = box.querySelector('.lMsg'); let coord = null;
  box.querySelector('.lLink').oninput = (e) => {
    coord = coordenadasDe(e.target.value);
    msg.textContent = !e.target.value ? '' : coord ? `Coordenadas: ${coord.lat}, ${coord.lng}` : 'Não achei as coordenadas nesse link. No Google Maps, toque e segure no condomínio e copie os números que aparecem (ex.: -7.1195, -34.8450).';
  };
  box.querySelector('.lGps').onclick = () => {
    if (!navigator.geolocation) { msg.textContent = 'Este aparelho não informa a localização.'; return; }
    msg.textContent = 'Buscando sua localização…';
    navigator.geolocation.getCurrentPosition((p) => {
      coord = { lat: Number(p.coords.latitude.toFixed(6)), lng: Number(p.coords.longitude.toFixed(6)) };
      box.querySelector('.lLink').value = `${coord.lat}, ${coord.lng}`;
      msg.textContent = `Localização capturada (precisão de ${Math.round(p.coords.accuracy)} m). Toque em Salvar.`;
    }, () => { msg.textContent = 'Não consegui a localização. Permita o acesso no navegador ou cole o link do Google Maps.'; }, { enableHighAccuracy: true, timeout: 15000 });
  };
  box.querySelector('.lSalvar').onclick = async () => {
    const raio = Math.max(50, Math.min(3000, Number(box.querySelector('.lRaio').value) || 300));
    const upd = { raio_m: raio };
    if (coord) Object.assign(upd, { latitude: coord.lat, longitude: coord.lng });
    else if (condo.latitude == null) { msg.textContent = 'Cole o link do Google Maps ou use sua localização antes de salvar.'; return; }
    const { error } = await sb.from('condominios').update(upd).eq('id', condo.id);
    if (error) { msg.textContent = 'Erro ao salvar: ' + error.message; return; }
    carregar();
  };
}

function ligarEnvio(condo, tipo, docs) {
  const id = condo ? condo.id : 'aratan';
  const box = raiz.querySelector(`#doc-${id}-${tipo}`); if (!box) return;
  const est = box.querySelector('.dEstado');
  const atual = docs.find((d) => d.tipo === tipo && (condo ? d.condominio_id === condo.id : d.condominio_id == null));
  const input = box.querySelector('input[type=file]');
  const info = (h) => { est.innerHTML = h; };
  input.onchange = async () => {
    const arquivo = input.files?.[0]; input.value = '';
    if (!arquivo) return;
    if (!/\.pdf$/i.test(arquivo.name)) return info('<div class="conv-erro">Envie o arquivo em PDF.</div>');
    let paginas;
    try {
      info('<div class="muted">Abrindo o PDF…</div>');
      paginas = await lerPdf(arquivo, (i, n) => info(`<div class="muted">Lendo página ${i} de ${n}…</div>`));
    } catch (er) { return info(`<div class="conv-erro">Não consegui ler o PDF: ${esc(er.message)}</div>`); }
    if (pareceEscaneado(paginas)) return info('<div class="conv-erro">Este PDF parece escaneado (foto do papel): não tem texto para ler. Peça ao condomínio a versão digital, ou abra o arquivo no Google Drive com Google Docs (ele faz o OCR), baixe como PDF e envie de novo.</div>');
    const trechos = dividirEmTrechos(paginas);
    const nome = trechos[0]?.referencia.startsWith('Art.') ? 'artigos' : 'trechos';
    info(`<div class="alert info" style="margin-top:8px"><b>Li ${paginas.length} páginas e separei ${trechos.length} ${nome}.</b>Confira os primeiros:
      <ul>${trechos.slice(0, 3).map((t) => `<li><b>${esc(t.referencia)}</b>: ${esc(t.texto.slice(0, 140))}…</li>`).join('')}</ul>
      <div class="row"><button class="primary dOk" type="button">Salvar${atual ? ' e substituir o anterior' : ''}</button><button class="ghost dCancel" type="button">Cancelar</button></div></div>`);
    est.querySelector('.dCancel').onclick = () => info('');
    est.querySelector('.dOk').onclick = async () => {
      try {
        info('<div class="muted">Enviando o arquivo…</div>');
        const caminho = `${id}/${tipo}.pdf`;
        const up = await sb.storage.from('documentos').upload(caminho, arquivo, { upsert: true, contentType: 'application/pdf' });
        if (up.error) throw up.error;
        let del = sb.from('documentos').delete().eq('tipo', tipo);
        del = condo ? del.eq('condominio_id', condo.id) : del.is('condominio_id', null);
        const { error: eDel } = await del; if (eDel) throw eDel;
        const { data: doc, error: eDoc } = await sb.from('documentos').insert({ condominio_id: condo ? condo.id : null, tipo, nome_arquivo: arquivo.name, caminho, paginas: paginas.length, total_trechos: trechos.length }).select('id').single();
        if (eDoc) throw eDoc;
        for (let i = 0; i < trechos.length; i += 300) {
          info(`<div class="muted">Salvando ${nome} ${i + 1} a ${Math.min(i + 300, trechos.length)} de ${trechos.length}…</div>`);
          const { error } = await sb.from('trechos').insert(trechos.slice(i, i + 300).map((t) => ({ ...t, documento_id: doc.id, condominio_id: condo ? condo.id : null, tipo })));
          if (error) throw error;
        }
        await carregar();
        const novo = raiz.querySelector(`#doc-${id}-${tipo} .dEstado`);
        if (novo) novo.innerHTML = `<div class="alert green" style="margin-top:8px"><b>Pronto</b>${trechos.length} ${nome} salvos. A equipe já consulta este documento.</div>`;
      } catch (er) {
        info(`<div class="conv-erro">Erro ao salvar: ${esc(er.message)}${/relation|does not exist|schema cache/i.test(er.message) ? ` (${SEM_TABELAS})` : ''}</div>`);
      }
    };
  };
}
