// Quem pode ver o quê: sem login, o app só mostra a vitrine da tela inicial, sem nada para tocar.
// O texto dos POPs não vem na página: o banco entrega (pops_textos_ler) só para colaborador ou diretoria com acesso válido.
// Quem entrou guarda uma cópia no aparelho, para consultar o POP numa emergência sem internet. Ela é apagada ao sair.
const POPS_CACHE = "ara_pops", DIR_SESSAO = "aratan-pops-diretoria";
const ACESSO = { quem: "", pedido: null };

function acessoDiretoria(){
  try { const s = JSON.parse(localStorage.getItem(DIR_SESSAO)); return s && s.user && (s.user.app_metadata || {}).papel !== "socio" ? s : null; } catch (e) { return null; }
}
const acessoLogado = () => !!(PONTO.token || acessoDiretoria());

function popsUsar(d, quem){
  ACESSO.quem = quem; POPS = d ? d.pops : []; BY = Object.fromEntries(POPS.map(p => [p.code, p]));
  const o = d && d.orientacoes || {}; PASSOS_ALTERADO = o.passos_alterado || []; PRIMEIROS_PASSOS = o.primeiros_passos || [];
  $("#todos").innerHTML = POPS.map(p => `<li><a href="#" data-pop="${p.code}"><b>${p.code.slice(4)}</b> · ${esc(p.title)}</a></li>`).join("");
  $("#todosN").textContent = `Ver todos os ${POPS.length} POPs`;
}

// O acesso da diretoria vence a cada hora; quem renova é o próprio painel.
async function acessoChaveDir(){
  const s = acessoDiretoria(); if (!s) return "";
  if (s.expires_at * 1000 > Date.now() + 60000) return s.access_token;
  return (await (await dirModulo()).acessoAtual({ url: SB_URL, key: SB_KEY })) || "";
}

// Busca os textos no banco. Devolve true, ou false quando ninguém tem acesso válido. Sem conexão, dá erro.
async function popsBuscar(){
  const token = PONTO.token;
  if (token) {
    const r = await convRpc("pops_textos_ler", { p_token: token });
    if (token !== PONTO.token) return acessoLogado() ? popsBuscar() : false;   // saiu ou trocou de pessoa no meio
    if (r.ok) return popsGuardar(r, token);
    convLimparLogin();
  }
  const chave = await acessoChaveDir();
  if (chave) {
    const r = await convRpc("pops_textos_ler", { p_token: null }, false, chave);
    if (r.ok && acessoDiretoria()) return popsGuardar(r, "dir");
  }
  return false;
}
function popsGuardar(r, quem){
  const d = { pops: r.pops, orientacoes: r.orientacoes }; popsUsar(d, quem);
  try { localStorage.setItem(POPS_CACHE, JSON.stringify({ quem, d })); } catch (e) {}
  return true;
}
function popsDoAparelho(){
  try { const c = JSON.parse(localStorage.getItem(POPS_CACHE)); if (c && c.d.pops.length && (c.quem === PONTO.token || (c.quem === "dir" && acessoDiretoria()))) { popsUsar(c.d, c.quem); return true; } } catch (e) {}
  return false;
}

// A cada troca de tela: destrava ou trava a tela inicial e apaga os textos de quem saiu.
function acessoPintar(){
  const dentro = acessoLogado(), antes = document.body.classList.contains("visitante");
  document.body.classList.toggle("visitante", !dentro);
  document.querySelectorAll("#inicio .opcao").forEach(a => {
    if (!a.dataset.para) a.dataset.para = a.getAttribute("href");
    const trava = telaTravada(a.dataset.para.slice(1)); a.classList.toggle("travada", trava);
    if (dentro && !trava) { a.setAttribute("href", a.dataset.para); a.removeAttribute("aria-disabled"); }
    else { a.removeAttribute("href"); a.setAttribute("aria-disabled", "true"); }   // link sem endereço: não recebe toque nem teclado
  });
  travaPintar();
  if (!PONTO.token) convApagarCopias();
  if (!dentro) {
    localStorage.removeItem(POPS_CACHE); popsUsar(null, "");
    $("#out").innerHTML = ""; $("#relato").value = ""; window.__ultimoResultado = null;
  } else {
    acessoQuem();
    if (antes && window.__oferecerInstalar) window.__oferecerInstalar();
    if (PONTO.token && !POPS.length && !popsDoAparelho()) popsPedir().catch(() => {});   // deixa os POPs prontos para uma emergência sem internet
  }
}
// Quem está conectado, no alto da tela inicial: sem isso, quem já entrou acha que o app está aberto a todos.
function acessoQuem(){
  const s = acessoDiretoria(), c = PONTO.token ? pontoCache() : null, nomes = [];
  if (s) nomes.push(`Diretoria${s.user.email ? ` (${s.user.email})` : ""}`);
  if (PONTO.token) nomes.push(c && c.sit.nome || localStorage.getItem("ara_ponto_usu") || "Colaborador");
  $("#quem").innerHTML = `${ic("ok")}<span><b>Você entrou como ${esc(nomes.join(" e "))}</b><small>Quem não entrou vê tudo com cadeado.</small></span><button type="button" id="quemSair">Sair</button>`;
  $("#quemSair").onclick = acessoSair;
}
async function acessoSair(){
  if (PONTO.token && navigator.onLine === false) { PONTO.saindo = true; location.hash = "ponto"; return setTimeout(() => pontoSair()); }   // sem internet, o ponto pede confirmação antes
  const b = $("#quemSair"); b.disabled = true; b.textContent = "Saindo…";
  if (acessoDiretoria()) {
    try { await (await dirModulo()).encerrar({ url: SB_URL, key: SB_KEY }); } catch (e) { /* sem conexão: sai do aparelho do mesmo jeito */ }
    localStorage.removeItem(DIR_SESSAO);
  }
  if (PONTO.token) { const t = PONTO.token; convLimparLogin(); pontoEncerrar(t); }
  acessoMudou(); aratanRota(); window.scrollTo(0, 0);
}
// A cada entrada ou saída: além disso, tira do Assistente de POPs quem ficou sem acesso.
function acessoMudou(){ acessoPintar(); if (!acessoLogado() && document.body.classList.contains("modo-pops")) aratanRota(); }
const popsPedir = () => ACESSO.pedido || (ACESSO.pedido = popsBuscar().finally(() => { ACESSO.pedido = null; }));

// Tela do Assistente de POPs: usa a cópia do aparelho na hora e confere o acesso no banco em seguida.
async function popsAbrir(){
  const el = $("#popsEstado"), main = document.querySelector("main");
  const pronto = () => { main.classList.remove("sem-pops"); el.innerHTML = ""; estudoPintar(); relatoDoLink(); };
  if (POPS.length || popsDoAparelho()) pronto();
  else { main.classList.add("sem-pops"); el.innerHTML = `<section class="hero">Carregando os POPs…</section>`; }
  try {
    const ok = await popsPedir();
    if (!document.body.classList.contains("modo-pops")) return;
    if (ok) return pronto();
    localStorage.removeItem(DIR_SESSAO); PONTO.aviso = "Seu acesso expirou. Entre de novo."; acessoMudou();
  } catch (e) {
    if (POPS.length) return;
    el.innerHTML = `<section class="hero"><div class="alert amber" style="margin:0"><b>Não consegui carregar os POPs</b>Verifique a internet e tente de novo. Em caso de risco, ligue 190, 192 ou 193.</div><div class="row"><button class="primary" id="popsDeNovo" type="button">Tentar de novo</button></div></section>`;
    $("#popsDeNovo").onclick = popsAbrir;
  }
}

// Relato que chegou por link (?relato= ou ?q=): só depois que os POPs estão na tela, e uma vez.
function relatoDoLink(){
  const p = new URLSearchParams(location.search), q = p.get("q") || p.get("relato");
  if (!q || ACESSO.relato) return;
  ACESSO.relato = true; $("#relato").value = q; render(); if (window.__jarvisResponder) window.__jarvisResponder();
}
