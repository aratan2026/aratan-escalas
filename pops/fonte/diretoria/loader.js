// Telas do link: início (#), assistente de POPs (#pops), POP do dia (#leitura), ranking (#ranking), profissionais validados (#profissionais), ponto (#ponto) e diretoria (#diretoria, com as áreas #diretoria-operacional e #diretoria-contabilidade).
// O painel da diretoria só é baixado quando alguém abre essa tela.
const dirModulo = () => import("./diretoria.js?v=__DIR_VER__");
(function(){
  const btn = document.getElementById("btnDir"), box = document.getElementById("dir"), sub = document.getElementById("subTela");
  if (!btn || !box) return;
  const TITULOS = { inicio: "Início", entrar: "Entrar", pops: "Assistente de POPs", leitura: "POP do dia", ranking: "Ranking", profissionais: "Profissionais", ponto: "Ponto", dir: "Diretoria" };
  const COM_LOGIN = ["entrar", "ponto", "leitura", "ranking", "profissionais"]; // usam o mesmo login e a mesma área
  let painel = null, atual = "";
  const abrirDir = async () => {
    if (painel) return;
    box.innerHTML = '<div class="card">Carregando o acesso da diretoria…</div>';
    try { painel = await dirModulo(); painel.montar(box, { url: SB_URL, key: SB_KEY, popCompleto, voltar: () => { location.hash = ""; } }); }
    catch (e) { painel = null; box.innerHTML = '<div class="alert red"><b>Não consegui abrir o acesso da diretoria</b>Verifique a internet e tente de novo. (' + esc(e.message) + ')</div>'; }
  };
  const botao = () => { btn.innerHTML = atual !== "inicio" ? ic("voltar") + "Início" : acessoDiretoria() ? ic("equipe") + "Painel da Diretoria" : ic("cadeado") + "Login da Diretoria"; };
  const rota = mudouTrava => {
    const h = location.hash.slice(1), q = new URLSearchParams(location.search);
    acessoPintar();
    let tela = COM_LOGIN.includes(h) ? h : /^diretoria(-|$)/.test(h) ? "dir" : h === "pops" || (!h && !atual && (q.get("q") || q.get("relato"))) ? "pops" : "inicio";
    if (telaTravada(tela) && !PONTO.saindo) { tela = "inicio"; history.replaceState(null, "", location.pathname + location.search + "#"); }
    const semLogin = tela === "pops" && !acessoLogado(); if (semLogin) tela = "entrar";   // POP só para quem entrou
    if (tela === "entrar") PONTO.destino = semLogin ? "pops" : "entrar";
    document.body.classList.toggle("modo-contab", h.startsWith("diretoria-contabilidade"));
    if (tela === "dir" && painel && painel.rota) painel.rota(location.hash);
    if (tela === atual) { if (mudouTrava === true && tela === "pops") convIniciar(); if (mudouTrava === true && tela === "inicio") leituraInicio(); return botao(); }
    if (COM_LOGIN.includes(atual)) { pontoParar(); leituraParar(); }
    atual = tela;
    document.body.classList.remove("modo-inicio", "modo-pops", "modo-ponto", "modo-dir"); document.body.classList.add("modo-" + (COM_LOGIN.includes(tela) ? "ponto" : tela));
    if (tela !== "entrar") PONTO.destino = COM_LOGIN.includes(tela) ? tela : "ponto"; PONTO.pulou = false;
    sub.textContent = TITULOS[tela]; botao();
    document.querySelectorAll(".dock a").forEach(a => a.dataset.tela === tela ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
    window.scrollTo(0, 0); relogioTique();
    if (tela === "pops") { popsAbrir(); convIniciar(); } else if (COM_LOGIN.includes(tela)) pontoAbrir(); else if (tela === "inicio") leituraInicio(); else if (tela === "dir") abrirDir();
  };
  // Diretoria: deixa o painel e as imagens do relatório no aparelho, para abrir sem internet, e envia o que ficou guardado de uma visita.
  const preparar = async () => {
    if (!acessoDiretoria() || navigator.onLine === false) return;
    if (Object.keys(localStorage).some(k => k.startsWith("ara_sol") || k === "ara_dir_fila")) dirModulo().then(m => m.enviarPendentes({ url: SB_URL, key: SB_KEY })).catch(() => {});
    if (!window.caches || !navigator.serviceWorker || !navigator.serviceWorker.controller) return;
    const js = "diretoria.js?v=__DIR_VER__", letras = ["gloock", "montserrat-500", "montserrat-700"].map(n => `../site/fonts/${n}.woff2`);
    for (const u of [js, "assinatura-alex-brush.woff2", "assinatura-sacramento.woff2", "../assets/logo-horizontal.png", "../site/assets/fachada.jpg", ...letras]) if (!await caches.match(u)) await fetch(u);
    for (const n of await caches.keys()) { const c = await caches.open(n); for (const r of await c.keys()) if (/\/diretoria\.js\?v=/.test(r.url) && !r.url.endsWith(js)) await c.delete(r); }
    (await dirModulo()).precarregar({ url: SB_URL, key: SB_KEY, popCompleto }).catch(() => {});
  };
  setTimeout(() => convPreparar().catch(() => {}), 4000); window.addEventListener("online", () => convPreparar().catch(() => {}));
  setTimeout(() => preparar().catch(() => {}), 1500); window.addEventListener("online", () => preparar().catch(() => {}));
  btn.onclick = () => { location.hash = atual === "inicio" ? "diretoria" : ""; if (atual !== "inicio" && !location.hash) rota(); };
  window.addEventListener("hashchange", rota); window.aratanRota = rota;
  rota();
})();
