// Telas do link: início (#), assistente de POPs (#pops), POP do dia (#leitura), ranking (#ranking), ponto (#ponto) e diretoria (#diretoria).
// O painel da diretoria só é baixado quando alguém abre essa tela.
(function(){
  const btn = document.getElementById("btnDir"), box = document.getElementById("dir"), sub = document.getElementById("subTela");
  if (!btn || !box) return;
  const TITULOS = { inicio: "Início", pops: "Assistente de POPs", leitura: "POP do dia", ranking: "Ranking", ponto: "Ponto", dir: "Acesso Diretoria" };
  let painel = null, atual = "";
  const abrirDir = async () => {
    if (painel) return;
    box.innerHTML = '<div class="card">Carregando o acesso da diretoria…</div>';
    try { painel = await import("./diretoria.js?v=__DIR_VER__"); painel.montar(box, { url: SB_URL, key: SB_KEY, pops: POPS, popCompleto, voltar: () => { location.hash = ""; } }); }
    catch (e) { painel = null; box.innerHTML = '<div class="alert red"><b>Não consegui abrir o acesso da diretoria</b>Verifique a internet e tente de novo. (' + esc(e.message) + ')</div>'; }
  };
  const rota = () => {
    const h = location.hash.slice(1), q = new URLSearchParams(location.search);
    const tela = h === "ponto" ? "ponto" : h === "leitura" || h === "ranking" ? h : h === "diretoria" ? "dir" : h === "pops" || (!h && !atual && (q.get("q") || q.get("relato"))) ? "pops" : "inicio";
    if (tela === atual) return;
    if (atual === "ponto" || atual === "leitura" || atual === "ranking") { pontoParar(); leituraParar(); }
    atual = tela;
    document.body.classList.remove("modo-inicio", "modo-pops", "modo-ponto", "modo-dir"); document.body.classList.add("modo-" + (tela === "leitura" || tela === "ranking" ? "ponto" : tela));
    PONTO.destino = tela === "leitura" || tela === "ranking" ? tela : "ponto"; PONTO.pulou = false; // as três telas usam o mesmo login e a mesma área
    sub.textContent = TITULOS[tela]; btn.innerHTML = tela === "inicio" ? ic("cadeado") + "Login da Diretoria" : ic("voltar") + "Início";
    document.querySelectorAll(".dock a").forEach(a => a.dataset.tela === tela ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
    window.scrollTo(0, 0); relogioTique();
    if (tela === "pops") convIniciar(); else if (tela === "ponto" || tela === "leitura" || tela === "ranking") pontoAbrir(); else if (tela === "inicio") leituraInicio(); else if (tela === "dir") abrirDir();
  };
  btn.onclick = () => { location.hash = atual === "inicio" ? "diretoria" : ""; if (atual !== "inicio" && !location.hash) rota(); };
  window.addEventListener("hashchange", rota);
  rota();
})();
