// Login da Diretoria: carrega o painel só quando alguém toca no botão (a equipe não baixa nada a mais).
(function(){
  const btn = document.getElementById("btnDir"), box = document.getElementById("dir");
  if (!btn || !box) return;
  let painel = null;
  const fechar = () => { document.body.classList.remove("modo-dir"); box.classList.add("hidden"); btn.textContent = "🔒 Login da Diretoria"; if (typeof convIniciar === "function") convIniciar(); };
  const abrir = async () => {
    document.body.classList.add("modo-dir"); box.classList.remove("hidden"); btn.textContent = "← Voltar ao assistente";
    if (painel) return;
    box.innerHTML = '<div class="card">Carregando o acesso da diretoria…</div>';
    try { painel = await import("./diretoria.js?v=__DIR_VER__"); painel.montar(box, { url: SB_URL, key: SB_KEY, voltar: fechar }); }
    catch (e) { painel = null; box.innerHTML = '<div class="alert red"><b>Não consegui abrir o acesso da diretoria</b>Verifique a internet e tente de novo. (' + esc(e.message) + ')</div>'; }
  };
  btn.onclick = () => document.body.classList.contains("modo-dir") ? fechar() : abrir();
  if (location.hash === "#diretoria") abrir();
})();
