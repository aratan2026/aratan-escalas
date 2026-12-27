// O app instalado fica aberto em segundo plano e voltava na tela antiga. Aqui ele pergunta se há versão nova e se atualiza sozinho.
// Só recarrega onde nada se perde: nunca no meio de um ponto, da leitura, da provinha, de um relato ou de um cadastro. Nesses casos, mostra um botão.
// Os pontos guardados sem internet ficam no aparelho (fila.js) e não dependem da página: recarregar não os apaga.
const VERSAO = "__VERSAO__", VERSAO_EM = "__VERSAO_EM__";
(function(){
  const el = document.getElementById("versao"), dizer = t => { el.textContent = `Versão de ${VERSAO_EM}${t}`; }; dizer("");
  let nova = "", vendo = false;
  const modo = m => document.body.classList.contains("modo-" + m), tem = s => !!document.querySelector(s);
  // Recarregar durante a provinha contaria como saída dela: lá nem o botão aparece.
  const naProva = () => modo("ponto") && tem("#pvForm");
  const livre = () => !bioUsando && (modo("inicio") || (modo("ponto") && tem("#ponto #pSair")) || (modo("pops") && !$("#relato").value && !$("#out").innerHTML));
  const tentou = () => { try { return sessionStorage.getItem("ara_versao") === nova; } catch (e) { return true; } };

  async function trocar(pedido){
    // Traz a página nova para o aparelho antes de recarregar; se ela ainda não chegou ao servidor mais próximo, fica para a próxima.
    const r = await fetch("./", { cache: "reload" }); if (!r.ok || !(await r.text()).includes(`VERSAO = "${nova}"`)) return;
    if (!pedido && !livre()) return aviso();
    try { sessionStorage.setItem("ara_versao", nova); } catch (e) {}
    location.reload();
  }
  function aviso(){
    let b = document.getElementById("atualizar");
    if (!nova || naProva()) { if (b) b.remove(); return; }
    if (b) return;
    b = document.createElement("button"); b.id = "atualizar"; b.type = "button"; b.innerHTML = `${ic("baixar")}Atualizar o aplicativo`;
    b.onclick = () => trocar(true).catch(() => {}); document.body.append(b);
  }
  async function agir(){ if (!nova) return; if (livre() && !tentou()) await trocar(); else aviso(); }
  async function ver(){
    if (vendo || document.hidden || navigator.onLine === false) return; vendo = true;
    try {
      const r = await fetch("versao.json?t=" + Date.now(), { cache: "no-store" });
      if (r.ok) { const v = (await r.json()).v; nova = v && v !== VERSAO ? v : ""; dizer(nova ? "" : " · atualizado"); await agir(); }
    } catch (e) { /* sem conexão: tenta na próxima */ } finally { vendo = false; }
    if ("serviceWorker" in navigator) navigator.serviceWorker.getRegistration().then(r => r && r.update()).catch(() => {});
  }
  document.addEventListener("visibilitychange", ver); window.addEventListener("online", ver);
  window.addEventListener("hashchange", () => setTimeout(() => agir().catch(() => {}), 300));   // voltou ao início: momento bom para trocar
  setInterval(ver, 10 * 6e4); setTimeout(ver, 1500);
})();
