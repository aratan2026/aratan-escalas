// Acesso da diretoria no link do GitHub, em duas áreas: Operacional (só a diretoria) e Contabilidade (diretoria e sócios).
// Login com e-mail e senha no Supabase,
// código da equipe, localização dos condomínios e envio de convenções/regimentos.
// bio*: funções de ../biometria.js, que já estão na página (entrada com a biometria).
// Gera pops/diretoria.js com: npm run build (nesta pasta).
import { createClient } from '@supabase/supabase-js';
import { lerPdf, dividirEmTrechos, pareceEscaneado, TIPOS_DOC } from './docs-lib.js';
import { abaColaboradores, abaRegistros, abaAvisos, abaDesvios, abaRegras } from './ponto-admin.js';
import { abaPainel, travado, CONGELADO } from './oper-painel.js';
import { abaLeitura } from './leitura-admin.js';
import { abaProvas } from './prova-admin.js';
import { abaProfissionais } from './prof-admin.js';
import { abaSolutions, pedirVisitas } from './solutions-admin.js';
import { abrirContabilidade, contabRota, pedirContas } from './contab-admin.js';
import { abaSocios, avisoEntradas } from './socio-admin.js';
import { abaNotificacoes, confirmar, desligar, desligarSocio } from './notificacoes.js';
import { cartaoLocal, ligarLocal, coordenadasDe } from './local-admin.js';
import { travaMontar, travar, travaDono } from './trava.js';
import { buscar, sessaoSemRede, lembrarSenha, esquecer, copiaDe, semInternet, limparVelhas, noAparelho, quemSou } from './rede.js';
import { ligarAlteracoes, enviarAlteracoes, temAlteracao, avisoRede } from './alteracoes.js';
import { ligarFila, sincronizar, temPendencia } from './solutions-envio.js';
export { coordenadasDe };

let sb, raiz, opts, aba = 'painel', novoCondo = null;
const ABAS = {
  painel: [ic('casa') + 'Painel', 'O dia da equipe em uma tela.'],
  solutions: [ic('predio') + 'Aratan Solutions', 'Registre a visita ao condomínio, responda ao diagnóstico e gere o relatório para o síndico.'],
  registros: [ic('relogio') + 'Registros de ponto', 'Veja a hora de entrada, almoço e saída de cada colaborador, com destaque para quem está no horário e quem está fora, e há quantos dias seguidos.'],
  notificacoes: [ic('sino') + 'Notificações', 'Receba no celular um aviso a cada ponto da equipe e quando um sócio investidor abrir a contabilidade ou enviar um comprovante.'],
  desvios: [ic('grafico') + 'Antecipações e atrasos', 'Relatório de quem bateu ponto antes ou depois do horário, com o aviso lido, o ciente e o motivo. Dá para salvar em PDF ou planilha.'],
  colaboradores: [ic('equipe') + 'Colaboradores', 'Cadastre a equipe: nome, usuário, senha, condomínio e jornada de trabalho. O mesmo login serve para o ponto e para a leitura de POPs.'],
  socios: [ic('carteira') + 'Sócios investidores', 'Cadastre o sócio, dê o acesso à contabilidade com a senha padrão e veja quando cada um abriu o painel.'],
  avisos: [ic('alerta') + 'Avisos do ponto', 'Tentativas de registrar fora do posto e registros que merecem conferência, como sinais de GPS falso.'],
  regras: [ic('ajustes') + 'Regras do horário', 'Defina a tolerância em minutos e o texto dos avisos que o colaborador lê quando bate ponto fora do horário.'],
  leitura: [ic('livro') + 'Leitura de POPs', 'Veja cada POP que o colaborador leu no aplicativo, com o dia e a hora, e quantos ele já leu.'],
  provas: [ic('trofeu') + 'Provinhas e ranking', 'Os pontos de cada colaborador nas provinhas dos POPs, as notas por dia e as perguntas, que você pode editar.'],
  profissionais: [ic('ferramenta') + 'Profissionais', 'Os prestadores de serviço validados. Supervisor e gerente pesquisam esta lista e recebem a indicação quando relatam um problema no Assistente de POPs.'],
  condominios: [ic('local') + 'Condomínios', 'Cadastre os condomínios e a localização. O ponto só é aceito dentro do raio definido aqui; quanto menor o raio, mais rígido.'],
  documentos: [ic('doc') + 'Convenções e regulamento', 'Envie a convenção e o regimento de cada condomínio. O PDF é lido uma vez e cada colaborador, ao entrar com o seu login, vê os artigos do condomínio em que está cadastrado.'],
  codigo: [ic('chave') + 'Código da equipe', 'O código que supervisores e gerentes digitam no Assistente de POPs para ver as regras do condomínio.'],
};
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dataBR = (iso) => new Date(iso).toLocaleDateString('pt-BR');
const SEM_TABELAS = 'O banco ainda não tem as tabelas das convenções. Rode o arquivo supabase-pops.sql no Supabase (SQL Editor) uma vez.';


// aberto = quem já confirmou que é a pessoa nesta visita: trocar de área não pede a senha de novo.
const AREAS = {
  operacional: { nome: 'Diretoria Operacional', icone: 'equipe', resumo: 'Colaboradores, ponto, POPs, condomínios e profissionais.', entrar: 'Entre com o e-mail e a senha da diretoria.' },
  contabilidade: { nome: 'Acesso Sócio Investidor', icone: 'grafico', resumo: 'Saldo, investimentos, lucro e prejuízo. Para sócios investidores e diretoria.', entrar: 'Sócio investidor: entre com o seu nome e a sua senha. Diretoria: use o e-mail.' },
};
let area = null, aberto = null;

function cliente(o) {
  if (!sb) { sb = createClient(o.url, o.key, { auth: { persistSession: true, storageKey: 'aratan-pops-diretoria' }, global: { fetch: buscar } }); sessaoSemRede(sb); ligarFila(sb); ligarAlteracoes(sb); limparVelhas().catch(() => {}); }
  return sb;
}
// O que ficou no aparelho sobe assim que o app abre com internet, mesmo sem entrar no painel.
export const enviarPendentes = (o) => { cliente(o); return Promise.all([sincronizar(sb), enviarAlteracoes()]); };
// Com internet, abre as telas por trás, uma de cada vez, para ficarem guardadas no aparelho. No máximo a cada 3 horas.
export async function precarregar(o) {
  const c = cliente(o), k = `preparado ${quemSou()}`, feito = await noAparelho('lidos', 'readonly', (l) => l.get(k)).catch(() => null);
  if (semInternet() || (feito && Date.now() - feito.em < 3 * 36e5)) return;
  const { data } = await c.auth.getSession(); if (!data.session) return;
  if (data.session.user.app_metadata?.papel === 'socio') { await c.rpc('fin_leitor'); await pedirContas(c, true); }
  else {
    const { data: adm } = await c.rpc('is_admin'); if (adm !== true) return;
    const fora = () => document.createElement('div');
    await pedirContas(c, false); await pedirCondominios(c); await pedirVisitas(c);
    for (const f of [abaRegistros, abaAvisos, abaDesvios, abaRegras, (e, s) => abaLeitura(e, s, o), abaProvas, abaProfissionais, abaPainel]) try { await f(fora(), c, () => {}); } catch { /* fica para a próxima */ }
  }
  await noAparelho('lidos', 'readwrite', (l) => l.put({ em: Date.now() }, k));
}
const pedirCondominios = (c) => Promise.all([
  c.from('condominios').select('id, nome, endereco, ativo, latitude, longitude, raio_m').order('nome'),
  c.from('documentos').select('*'),
  c.rpc('pops_codigo_definido'),
]);
// Chave de acesso atual, renovada se tiver vencido. Vazia = a pessoa não está mais dentro. Sem conexão, dá erro.
export async function acessoAtual(o) {
  const { data, error } = await cliente(o).auth.getSession();
  if (error && (error.name === 'AuthRetryableFetchError' || !error.status)) throw error;
  return data.session?.access_token || '';
}

export function montar(el, o) {
  raiz = document.createElement('div'); el.replaceChildren(raiz); opts = o;
  cliente(o); sb.auth.onAuthStateChange(() => setTimeout(acessoMudou));   // entrou ou saiu: destrava ou trava o resto do app
  travaMontar(sb, raiz, sair);
  document.addEventListener('visibilitychange', () => { if (document.hidden && !area && !bioUsando) aberto = null; });   // saiu do app na tela de escolha
  rota(location.hash);
}
// Chamada a cada mudança de endereço (#diretoria, #diretoria-operacional, #diretoria-contabilidade/...).
export function rota(h) {
  const nova = Object.keys(AREAS).find((k) => h.startsWith(`#diretoria-${k}`)) || null;
  const sub = nova === 'operacional' && h.split('/')[1]; if (ABAS[sub]) aba = sub;   // #diretoria-operacional/socios abre direto na aba
  if (nova && nova === area) { if (area === 'contabilidade') contabRota(); else if (ABAS[sub] && raiz.querySelector('#dConteudo')) carregar(); return; }
  if (document.body.classList.contains('travado')) aberto = null;
  area = nova; travaDono(null);
  if (area) { raiz.innerHTML = '<div class="card">Carregando…</div>'; iniciar(); } else telaEscolha();
}
function telaEscolha() {
  raiz.innerHTML = `<div class="topo dEsc"><h1>Acesso da diretoria</h1><p>Escolha a área que você quer abrir.</p></div>
    <div class="opcoes">${Object.entries(AREAS).map(([k, a]) => `<a class="opcao larga" href="#diretoria-${k}"><span class="op-i">${ic(a.icone)}</span><span><b>${a.nome}</b><small>${a.resumo}</small></span>${ic('seta').replace('class="ic"', 'class="ic op-s"')}</a>`).join('')}</div>`;
}

async function sair() {
  aberto = null; await desligar(sb); const { error } = await sb.auth.signOut();
  if (error) localStorage.removeItem('aratan-pops-diretoria');   // sem internet, sai do aparelho do mesmo jeito
  await esquecer(); if (raiz) telaLogin();
}
// "Sair" da tela inicial, com o painel aberto ou não.
export async function encerrar(o) { cliente(o); await sair(); }

async function iniciar(comSenha, entrou) {
  const minha = area, mudou = () => area !== minha;
  const { data } = await sb.auth.getSession(); if (mudou()) return;
  if (!data.session) return telaLogin();
  const { email, app_metadata: marca } = data.session.user;
  if (marca?.papel === 'socio') return iniciarSocio(marca.login || email, comSenha);   // marca gravada só pelo servidor (socio-acesso)
  // Abriu o app com o acesso já aberto: antes de mostrar qualquer coisa, confere quem é.
  if (!comSenha && !entrou && aberto !== email) return travar(email, (usouSenha) => iniciar(usouSenha, true));
  const { data: adm, error } = await sb.rpc('is_admin'); if (mudou()) return;
  if (error) { travaDono(email); return semRede(() => iniciar(comSenha, true)); }   // falha de conexão não encerra o acesso
  if (adm !== true) { await sb.auth.signOut(); return telaLogin('Este e-mail não tem acesso. Fale com a diretoria.'); }
  aberto = email; travaDono(email);
  const abrir = () => (area === 'contabilidade' ? abrirContabilidade(raiz, sb, { email, sair }) : telaPainel(email));
  if (comSenha) return bioConvidar(raiz, 'diretoria', data.session.access_token, email, abrir);
  abrir();
}
function semRede(deNovo) {
  raiz.innerHTML = '<section class="hero"><div class="alert amber" style="margin:0"><b>Não consegui abrir</b>Verifique a internet e tente de novo.</div><div class="row"><button class="primary" id="dDeNovo" type="button">Tentar de novo</button></div></section>';
  raiz.querySelector('#dDeNovo').onclick = deNovo;
}

// Sócio: login próprio, que só lê a contabilidade. Quem garante isso é o banco (fin_leitor); aqui só se monta a tela.
async function iniciarSocio(quem, comSenha) {
  const minha = area; travaDono(null); desligarSocio(sb);
  if (area === 'operacional') {
    raiz.innerHTML = `<section class="hero"><div class="kicker">Diretoria Operacional</div><h1>Esta área é só da diretoria</h1><div class="rule"></div><p class="lead">Você entrou como <b>${esc(quem)}</b>, um acesso de sócio investidor. O seu lugar é o Acesso Sócio Investidor.</p><div class="row"><a class="primary btnlink" href="#diretoria-contabilidade">Ir para o meu acesso</a><button class="ghost" id="dOutro" type="button">Entrar com outro acesso</button></div></section>`;
    raiz.querySelector('#dOutro').onclick = async () => { await sb.auth.signOut({ scope: 'local' }); telaLogin(); }; return;
  }
  const { data: leitor, error } = await sb.rpc('fin_leitor'); if (area !== minha) return;
  if (error) return semRede(() => iniciar());
  if (leitor !== true) { await sb.auth.signOut({ scope: 'local' }); return telaLogin('Seu acesso foi desligado ou a senha mudou. Fale com a diretoria.'); }
  abrirContabilidade(raiz, sb, { leitor: true, email: quem, comSenha, sair: async () => { const { error: e } = await sb.auth.signOut(); if (e) localStorage.removeItem('aratan-pops-diretoria'); await esquecer(); telaLogin(); } });
}

function telaLogin(msg = '') {
  travaDono(null); if (!area) return telaEscolha();
  const a = AREAS[area], porNome = area === 'contabilidade';
  raiz.innerHTML = `<section class="hero dir-login"><span class="op-i">${ic(a.icone)}</span>
    <h1>${a.nome}</h1><div class="rule"></div>
    <p class="lead">${a.entrar}</p>
    ${msg ? `<div class="alert red" style="margin:0 0 12px"><b>Não entrou</b>${esc(msg)}</div>` : ''}
    ${temPendencia() ? '<div class="alert amber" style="margin:0 0 12px"><b>Há uma visita guardada neste aparelho</b>Entre com internet para enviar as respostas e as fotos.</div>' : ''}
    ${temAlteracao() ? '<div class="alert amber" style="margin:0 0 12px"><b>Há alterações guardadas neste aparelho</b>Quem as fez precisa entrar com internet para enviar.</div>' : ''}
    ${bioBotao('diretoria')}<form id="dLogin" class="dir-form">
      <label>${porNome ? 'Nome ou e-mail' : 'E-mail'}<input id="dEmail" type="${porNome ? 'text' : 'email'}" autocomplete="username" ${porNome ? 'autocapitalize="words" spellcheck="false" ' : ''}required></label>
      <label>Senha<input id="dSenha" type="password" autocomplete="current-password" required></label>
      <div class="row"><button class="${bioLocal('diretoria') ? 'ghost' : 'primary'}" type="submit" id="dEntrar">Entrar</button><a class="ghost btnlink" href="#diretoria">Trocar de área</a></div>
    </form></section>`;
  bioLigarBotao(raiz, 'diretoria', async (r) => {
    const { error } = await sb.auth.verifyOtp({ token_hash: r.codigo, type: 'email' });
    if (error) throw new Error('Não consegui concluir a entrada. Tente de novo ou entre com a senha.');
    return iniciar(false, true);
  });
  raiz.querySelector('#dLogin').onsubmit = async (e) => {
    e.preventDefault();
    const b = raiz.querySelector('#dEntrar'); b.disabled = true; b.textContent = 'Entrando…';
    const quem = raiz.querySelector('#dEmail').value.trim(), senha = raiz.querySelector('#dSenha').value;
    if (porNome && !quem.includes('@')) {   // sócio: o nome e a senha são conferidos na função, que limita as tentativas
      const { data: r, error: f } = await sb.functions.invoke('socio-acesso', { body: { acao: 'entrar', login: quem, senha } });
      const erro = f || !r?.ok ? r?.erro || 'Não consegui entrar. Verifique a internet e tente de novo.' : (await sb.auth.setSession(r)).error?.message;
      if (erro) { telaLogin(erro); raiz.querySelector('#dEmail').value = quem; return; }
      return iniciar(true);
    }
    const { data, error } = await sb.auth.signInWithPassword({ email: quem, password: senha });
    if (error) return telaLogin(/invalid/i.test(error.message) ? 'E-mail ou senha incorretos.' : semInternet() || error.name === 'AuthRetryableFetchError' ? 'O primeiro acesso precisa de internet, para conferir a senha.' : error.message);
    lembrarSenha(data.user.email, senha);
    iniciar(true);
  };
}

async function telaPainel(email) {
  raiz.innerHTML = `<div class="op"><nav class="abas" role="tablist" aria-label="Áreas da Diretoria Operacional">${Object.entries(ABAS).map(([k, [t]]) => `<button type="button" role="tab" data-aba="${k}">${t}</button>`).join('')}</nav>
    <div class="opMain"><div class="dir-top opCab"><div><small>Gerência e Supervisão</small><h1>Diretoria Operacional</h1></div>
    <div class="dir-user"><span>${esc(email)}</span><a class="ghost btnlink" href="#diretoria">Trocar de área</a><button class="ghost" id="dBio" type="button" hidden></button><button class="ghost" id="dSair" type="button">Sair</button></div></div>
    <div id="dRede" role="status"></div><div id="dEnt"></div><div id="dSino"></div><p class="aba-exp" id="dExp"></p><div id="dConteudo"></div></div></div>`;
  raiz.querySelectorAll('[data-aba]').forEach((b) => { b.onclick = () => { aba = b.dataset.aba; carregar(); }; });
  raiz.querySelector('#dSair').onclick = sair;
  // Sem internet: diz de quando são os dados e abre direto na visita, que é o que dá para fazer na rua.
  avisoRede(raiz.querySelector('#dRede'), 'As visitas do Aratan Solutions funcionam normalmente. Lançamentos, profissionais e localização de condomínio também podem ser feitos.', carregar);
  if ((semInternet() || copiaDe()) && aba === 'painel') aba = 'solutions';
  confirmar(sb).then(convidar);
  const ent = raiz.querySelector('#dEnt'), olhar = () => { if (!document.hidden && ent.isConnected && aba !== 'socios') avisoEntradas(ent, sb, () => { ent.innerHTML = ''; aba = 'socios'; carregar(); raiz.querySelector('#dExp').scrollIntoView(); }); };
  olhar(); const vez = setInterval(() => (ent.isConnected ? olhar() : clearInterval(vez)), 60e3);   // com o painel aberto, o aviso chega em até 1 minuto
  // O acesso da diretoria se renova sozinho: pega o atual na hora de usar.
  const acesso = async () => (await sb.auth.getSession()).data.session?.access_token;
  bioAjuste(raiz.querySelector('#dBio'), 'diretoria', acesso, email, async () => { const a = await acesso(); if (!a) return telaLogin(); bioConvidar(raiz, 'diretoria', a, email, () => telaPainel(email), true); });
  // Com o login do colaborador ativo no banco (pops_minhas_regras), o código da equipe não é mais usado: some a aba.
  sb.rpc('pops_minhas_regras', { p_token: '' }).then(({ error }) => {
    if (error) return;
    raiz.querySelector('[data-aba=codigo]')?.remove();
    if (aba === 'codigo') { aba = 'condominios'; carregar(); }
  });
  await carregar(); setTimeout(() => precarregar(opts).catch(() => {}), 5000);
}

// Enquanto este aparelho não recebe os avisos, o painel lembra no alto da tela.
function convidar(ligado) {
  const el = raiz.querySelector('#dSino'); if (!el) return;
  el.innerHTML = ligado || aba === 'notificacoes' ? '' : `<button class="instalar" type="button">${ic('sino')}<span><b>Ativar notificações</b><small>Saiba na hora cada ponto da equipe e cada acesso de sócio.</small></span></button>`;
  if (el.firstChild) el.firstChild.onclick = () => { aba = 'notificacoes'; el.innerHTML = ''; carregar(); };
}

async function carregar() {
  const minha = aba;
  raiz.querySelectorAll('[data-aba]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.aba === minha)));
  const op = raiz.querySelector('.op'), fila = op.querySelector('.abas'), b = fila.querySelector(`[data-aba=${minha}]`); op.classList.toggle('opIni', minha === 'painel');
  if (b && fila.scrollWidth > fila.clientWidth) fila.scrollLeft = b.offsetLeft - 14;   // no celular, as abas viram uma fila que rola para o lado
  raiz.querySelector('#dExp').textContent = minha === 'painel' ? '' : ABAS[minha][1];
  // Cada aba desenha no próprio elemento: uma resposta atrasada não sobrescreve a aba atual.
  const alvo = document.createElement('div'); alvo.innerHTML = '<div class="card">Carregando…</div>';
  raiz.querySelector('#dConteudo').replaceChildren(alvo);
  if (minha === 'painel') return abaPainel(alvo, sb, (k) => { aba = k; carregar(); window.scrollTo(0, 0); });
  // Ponto travado: as abas de horário ficam congeladas. As regras continuam abertas, para deixar tudo pronto antes de ativar.
  if (['registros', 'desvios', 'avisos'].includes(minha) && travado()) { alvo.innerHTML = CONGELADO; return; }
  if (minha === 'registros') return abaRegistros(alvo, sb);
  if (minha === 'avisos') return abaAvisos(alvo, sb);
  if (minha === 'notificacoes') return abaNotificacoes(alvo, sb, convidar);
  if (minha === 'desvios') return abaDesvios(alvo, sb);
  if (minha === 'regras') return abaRegras(alvo, sb);
  if (minha === 'leitura') return abaLeitura(alvo, sb, opts);
  if (minha === 'socios') { raiz.querySelector('#dEnt').innerHTML = ''; return abaSocios(alvo, sb); }
  if (minha === 'provas') return abaProvas(alvo, sb);
  if (minha === 'solutions') return abaSolutions(alvo, sb);
  if (minha === 'profissionais') return abaProfissionais(alvo, sb);
  const [c, d, k] = await pedirCondominios(sb);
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
    + (minha === 'condominios' ? condos.map(cartaoLocal).join('') + `<section class="card"><div class="kicker">Novo condomínio</div><form id="dNovo" class="dir-form" style="max-width:none"><label>Nome do condomínio<input id="dNovoNome" placeholder="Ex.: Residencial Jardins" required></label><label>Endereço (opcional, ajuda a achar no mapa)<input id="dNovoEnd" placeholder="Ex.: Rua das Flores, 120, Manaíra, João Pessoa"></label><div><button class="primary" type="submit">Cadastrar condomínio</button></div><div id="dNovoMsg"></div></form><p class="muted" style="margin-bottom:0">Depois de cadastrar, marque a localização: não precisa estar no condomínio.</p></section>` : '');
  if (minha === 'codigo') return ligarCodigo();
  if (minha === 'documentos') {
    [null, ...condos].forEach((x) => (x ? ['convencao', 'regimento'] : ['regulamento']).forEach((t) => ligarEnvio(x, t, docs)));
    return;
  }
  condos.forEach((x) => ligarLocal(alvo, sb, x, carregar));
  if (novoCondo) { const el = alvo.querySelector(`#loc-${novoCondo}`); novoCondo = null; if (el) { el.closest('.card').scrollIntoView({ behavior: 'smooth', block: 'start' }); const q = el.querySelector('.lBusca'); if (q.value) el.querySelector('.lBuscaF').requestSubmit(); } }
  alvo.querySelector('#dNovo').onsubmit = async (e) => {
    e.preventDefault();
    const m = alvo.querySelector('#dNovoMsg');
    const nome = alvo.querySelector('#dNovoNome').value.trim(); if (!nome) return;
    if (/https?:\/\/|www\./i.test(nome)) { m.innerHTML = '<div class="conv-erro">No campo Nome vai só o nome do condomínio. O link ou o endereço vão no campo de baixo, ou na localização depois de cadastrar.</div>'; return; }
    const end = alvo.querySelector('#dNovoEnd').value.trim();
    const linha = { nome };
    const c = coordenadasDe(end);
    if (c) Object.assign(linha, { latitude: c.lat, longitude: c.lng }); else if (end && !/https?:\/\//i.test(end)) linha.endereco = end;
    const { data, error } = await sb.from('condominios').insert(linha).select('id').single();
    if (error) { m.innerHTML = `<div class="conv-erro">Não consegui cadastrar: ${esc(error.message)}</div>`; return; }
    novoCondo = data.id;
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

function cartaoDocs(condo, docs) {
  const id = condo ? condo.id : 'aratan';
  const tipos = condo ? ['convencao', 'regimento'] : ['regulamento'];
  const local = condo ? '' : '<div class="muted">Vale para todos os condomínios. Aparece junto do POP nas consultas.</div>';
  return `<section class="card"><div class="kicker">${condo ? 'Condomínio' : 'ARATAN'}</div><h3>${esc(condo ? condo.nome : 'Regulamento Interno da ARATAN')}</h3>${local}
    ${tipos.map((t) => { const a = docs.find((d) => d.tipo === t && (condo ? d.condominio_id === condo.id : d.condominio_id == null));
      return `<div class="doc-linha" id="doc-${id}-${t}"><div><b>${TIPOS_DOC[t]}</b><div class="muted">${a ? `${esc(a.nome_arquivo)} · ${a.total_trechos} artigos · enviado em ${dataBR(a.enviado_em)}` : 'Ainda não enviado'}</div></div>
        <label class="ghost btnlink dEnviar">${a ? 'Substituir PDF' : 'Enviar PDF'}<input type="file" accept="application/pdf,.pdf" hidden></label><div class="dEstado"></div></div>`; }).join('')}</section>`;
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
