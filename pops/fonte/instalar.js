// Convite para instalar o app no celular, logo que a pessoa abre o link.
// O navegador só abre a janela de instalação depois de um toque: por isso o convite tem o botão "Instalar agora".
// Onde o navegador não oferece a instalação automática (iPhone, por exemplo), o convite mostra o caminho.
(function(){
  const ua = navigator.userAgent, alvo = document.getElementById("instalarInicio");
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), android = /Android/.test(ua);
  const embutido = /FBAN|FBAV|Instagram|; wv\)/.test(ua); // navegador de dentro de outro app: não instala
  const aberto = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  if (!alvo || aberto) return;
  let folha = null, instalado = false;
  const DIA = 864e5, adiado = () => Date.now() - Number(localStorage.getItem("ara_instalar_depois") || 0) < DIA;
  const noInicio = () => document.body.classList.contains("modo-inicio") && !document.body.classList.contains("visitante"); // visitante do site não recebe convite
  const fechar = () => { if (folha) { folha.remove(); folha = null; } };
  const caminho = () => embutido ? `<p>Você abriu o link dentro de outro aplicativo. Toque em ${ic("menu")} no alto da tela, escolha <b>Abrir no navegador</b> e instale por lá.</p>`
    : ios ? `<ol><li>Toque em <b>Compartilhar</b> ${ic("partilhar")} no navegador.</li><li>Escolha <b>Adicionar à Tela de Início</b> ${ic("mais")}.</li><li>Toque em <b>Adicionar</b>.</li></ol>`
    : `<ol><li>Toque no menu ${ic("menu")} do navegador.</li><li>Escolha <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.</li><li>Confirme em <b>Instalar</b>.</li></ol>`;
  const cartao = () => { alvo.innerHTML = instalado ? "" : `<button class="instalar" type="button">${ic("baixar")}<span><b>Instalar o aplicativo</b><small>Fica na tela do celular, com o ícone da ARATAN.</small></span></button>`; if (!instalado) alvo.firstChild.onclick = () => window.__instalar ? instalar() : abrir(); };

  async function instalar(){
    const e = window.__instalar; if (!e) return abrir();
    window.__instalar = null; // cada convite do navegador só pode ser usado uma vez
    e.prompt(); const r = await e.userChoice;
    if (r.outcome === "accepted") return pronto();
    localStorage.setItem("ara_instalar_depois", Date.now()); fechar();
  }
  function pronto(){
    instalado = true; cartao(); fechar();
    alvo.innerHTML = `<div class="alert green" role="status"><b>Aplicativo a caminho</b>Em instantes o ícone da ARATAN aparece no seu celular. Da próxima vez, abra por ele.</div>`;
  }
  function abrir(){
    if (instalado) return;
    fechar();
    const direto = !!window.__instalar;
    folha = document.createElement("section"); folha.className = "folha"; folha.setAttribute("role", "dialog"); folha.setAttribute("aria-labelledby", "instT");
    folha.innerHTML = `<div class="folha-t"><img src="../assets/app-aratan-192.png" width="56" height="56" alt=""><div><h2 id="instT">Instale o app da ARATAN</h2><p>Abre direto pelo ícone, sem precisar procurar o link.</p></div></div>
      ${direto ? "" : caminho()}<div class="row">${direto ? `<button class="primary" type="button" data-sim>${ic("baixar")}Instalar agora</button>` : ""}<button class="ghost" type="button" data-nao>${direto ? "Agora não" : "Entendi"}</button></div>`;
    document.body.append(folha);
    if (direto) folha.querySelector("[data-sim]").onclick = instalar;
    folha.querySelector("[data-nao]").onclick = () => { localStorage.setItem("ara_instalar_depois", Date.now()); fechar(); };
  }
  // Sozinho, o convite só aparece na tela inicial: nunca por cima de um ponto ou de uma ocorrência.
  const oferecer = () => { if (!instalado && !folha && !adiado() && noInicio()) abrir(); };

  window.__oferecerInstalar = () => { if (alvo.firstChild && (ios || android)) oferecer(); }; // chamado depois do login
  window.addEventListener("aratan-instalavel", () => { cartao(); if (folha) abrir(); else if (android) oferecer(); });
  window.addEventListener("appinstalled", pronto);
  window.addEventListener("hashchange", () => { if (!noInicio()) fechar(); });
  if (window.__instalar) { cartao(); if (android) oferecer(); }
  else if (ios || android) setTimeout(async () => {
    if (window.__instalar) return;
    try { if (navigator.getInstalledRelatedApps && (await navigator.getInstalledRelatedApps()).length) return; } catch (e) { /* sem suporte: segue */ }
    if (window.__instalar || instalado) return;
    cartao(); oferecer();
  }, ios ? 600 : 3500); // no Android, dá tempo de o navegador oferecer a instalação automática
})();
