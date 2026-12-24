// Aba "Notificações": liga o aviso de cada ponto neste aparelho (Web Push). O texto e o envio ficam no servidor.
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ua = navigator.userAgent;
const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
const instalado = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const suporta = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const bytes = (b) => Uint8Array.from(atob(b.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const aparelho = () => (/iPhone/.test(ua) ? 'iPhone' : ios ? 'iPad' : /Android/.test(ua) ? 'Android' : 'Computador');
const inscricao = async () => { if (!suporta()) return null; const r = await navigator.serviceWorker.getRegistration(); return r ? r.pushManager.getSubscription() : null; };
const salvar = async (sb, s) => { const k = s.toJSON().keys; const { error } = await sb.rpc('push_ativar', { p_endpoint: s.endpoint, p_p256dh: k.p256dh, p_auth: k.auth, p_aparelho: aparelho() }); if (error) throw error; };

// Ao abrir o painel: se este aparelho já está ligado, confirma no servidor. Devolve se está ligado.
export async function confirmar(sb) {
  try {
    if (!suporta() || Notification.permission !== 'granted') return false;
    const s = await inscricao(); if (!s) return false;
    await salvar(sb, s); return true;
  } catch (e) { return false; }
}

// Ao sair da diretoria ou desligar: o aparelho para de receber.
export async function desligar(sb, rpc = 'push_desativar') {
  const s = await inscricao().catch(() => null); if (!s) return;
  await sb.rpc(rpc, { p_endpoint: s.endpoint }).then(() => {}, () => {});
  await s.unsubscribe().catch(() => {});
}

// Sócio investidor nunca recebe: se este aparelho já foi da diretoria, os avisos param aqui.
export const desligarSocio = (sb) => desligar(sb, 'fin_sem_avisos').catch(() => {});

async function ligar(sb, chave) {
  // A permissão tem de ser pedida logo no toque: o iPhone recusa se houver espera antes.
  if (await Notification.requestPermission() !== 'granted') throw new Error('bloqueada');
  await navigator.serviceWorker.register('sw.js');
  const r = await navigator.serviceWorker.ready;
  let s = await r.pushManager.getSubscription();
  const usada = s?.options?.applicationServerKey, nova = bytes(chave);
  if (usada && String(new Uint8Array(usada)) !== String(nova)) { await s.unsubscribe(); s = null; }
  s ||= await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: nova });
  await salvar(sb, s);
  return s;
}

const BLOQUEADA = `<div class="alert amber"><b>As notificações estão bloqueadas neste aparelho</b>${ios ? 'Abra <b>Ajustes</b> do iPhone, toque em <b>Notificações</b>, escolha <b>ARATAN</b> e ligue <b>Permitir Notificações</b>.' : 'Abra as configurações do celular, entre em <b>Aplicativos</b>, escolha <b>ARATAN</b> (ou o navegador) e ligue as <b>Notificações</b>. No navegador, toque no cadeado ao lado do endereço e permita as notificações.'} Depois volte aqui.</div>`;

export async function abaNotificacoes(alvo, sb, mudou) {
  const { data: chave, error } = await sb.rpc('push_chave');
  const ligado = !error && await confirmar(sb);
  mudou(ligado);
  if (!alvo.isConnected) return;
  let corpo;
  if (error || !chave) corpo = `<div class="alert red"><b>Não consegui abrir as notificações</b>${esc(error ? error.message : 'O servidor ainda não está pronto.')} Tente de novo em instantes.</div>`;
  else if (!suporta()) corpo = ios && !instalado()
    ? `<div class="alert info"><b>No iPhone, primeiro coloque o app na Tela de Início</b><ol><li>Toque em <b>Compartilhar</b> ${ic('partilhar')} no navegador.</li><li>Escolha <b>Adicionar à Tela de Início</b> ${ic('mais')}.</li><li>Abra a ARATAN pelo ícone novo, entre na diretoria e volte nesta aba.</li></ol>Precisa do iOS 16.4 ou mais novo.</div>`
    : '<div class="alert amber"><b>Este navegador não recebe notificações</b>Abra o link no Chrome do celular ou instale o aplicativo da ARATAN.</div>';
  else if (ligado) corpo = `<div class="alert green"><b>${ic('ok')} Ligadas neste aparelho</b>Você recebe um aviso a cada ponto e quando um sócio abre a contabilidade, mesmo com o app fechado.</div>
    <div class="row"><button class="primary" type="button" id="nTeste">Enviar aviso de teste</button><button class="ghost" type="button" id="nDesligar">Desligar neste aparelho</button></div>`;
  else if (Notification.permission === 'denied') corpo = BLOQUEADA;
  else corpo = `<div class="row"><button class="primary" type="button" id="nLigar">${ic('sino')}Ativar notificações</button></div><p class="muted">O celular vai perguntar se permite. Toque em <b>Permitir</b>.</p>`;
  alvo.innerHTML = `<section class="card"><div class="kicker">Avisos no celular</div><h3>Cada ponto da equipe e cada acesso de sócio, na hora</h3>
    <ul class="nEx"><li><b>Bruna Lima chegou ao condomínio</b><span>Residencial Jardins · 07:02</span></li><li><b>Bruna Lima foi almoçar</b><span>Residencial Jardins · 12:00</span></li><li><b>Bruna Lima voltou do almoço</b><span>Residencial Jardins · 13:01</span></li><li><b>Bruna Lima encerrou o serviço</b><span>Residencial Jardins · 17:24</span></li><li><b>Carlos Souza abriu a contabilidade</b><span>Acesso Sócio Investidor · 18:10</span></li></ul>
    ${corpo}<div id="nMsg" role="status"></div>
    <p class="muted" style="margin-bottom:0">Ative em cada celular da diretoria que deve receber. Quem sai da diretoria no app deixa de receber, e o sócio investidor nunca recebe. Se o colaborador estiver sem internet, o aviso chega quando o ponto dele for enviado, com a hora certa.</p></section>`;
  const msg = (h) => { const m = alvo.querySelector('#nMsg'); if (m) m.innerHTML = h; };
  const testar = async (endpoint) => { const { error: e } = await sb.rpc('push_testar', { p_endpoint: endpoint }); msg(e ? `<div class="conv-erro">${esc(e.message)}</div>` : '<p class="muted">Aviso de teste enviado. Ele chega em alguns segundos.</p>'); };
  const no = (id, f) => { const b = alvo.querySelector(id); if (b) b.onclick = async () => { b.disabled = true; try { await f(); } finally { b.disabled = false; } }; };
  no('#nLigar', async () => {
    try { const s = await ligar(sb, chave); await abaNotificacoes(alvo, sb, mudou); await testar(s.endpoint); }
    catch (e) { msg(e.message === 'bloqueada' ? (Notification.permission === 'denied' ? BLOQUEADA : '<p class="muted">Você não permitiu. Toque em Ativar notificações quando quiser.</p>') : `<div class="conv-erro">Não consegui ativar: ${esc(e.message)}</div>`); }
  });
  no('#nTeste', async () => testar((await inscricao()).endpoint));
  no('#nDesligar', async () => { await desligar(sb); await abaNotificacoes(alvo, sb, mudou); });
}
