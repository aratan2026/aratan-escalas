// Localização ligada? Confere ao abrir o ponto e pede para ligar. A leitura daqui só serve para saber se funciona: não é guardada nem enviada.
// O site não liga a localização sozinho: ele faz o pedido, e o celular mostra a janela dele. Se a pessoa já bloqueou, o celular não deixa pedir de novo, e a tela mostra o caminho.
const localEstado = async () => { try { return (await navigator.permissions.query({ name: "geolocation" })).state; } catch (e) { return "prompt"; } };
// Erro 1 com a permissão dada: a pessoa liberou o site, mas não ligou a localização do aparelho.
const localMotivo = async codigo => { const p = codigo === 1 ? await localEstado() : ""; return codigo === 2 || p === "granted" ? "desligada" : p === "prompt" ? "pedir" : p === "denied" ? "bloqueada" : ""; };
const localTestar = () => new Promise(ok => navigator.geolocation.getCurrentPosition(() => ok(""), e => localMotivo(e.code).then(ok), { enableHighAccuracy: true, maximumAge: 60000, timeout: 15000 }));

const LOCAL_TEXTO = {
  pedir: ["Permita a localização", "O ponto só é registrado com a localização. Toque no botão abaixo e escolha “Permitir” quando o celular perguntar.", "Permitir localização"],
  desligada: ["A localização do celular parece desligada", "O ponto só é registrado com ela ligada. Toque no botão abaixo. Se o celular não abrir o pedido, siga este caminho:", "Ligar localização"],
  bloqueada: ["A localização está bloqueada para o ponto", "O celular não deixa o app pedir de novo. Libere por este caminho:", "Já liberei, conferir"],
};
function localPassos(motivo){
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), instalado = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const p = motivo === "pedir" ? [] : ios
    ? ["Abra <b>Ajustes</b> do iPhone e toque em <b>Privacidade e Segurança</b>.", "Toque em <b>Serviços de Localização</b> e deixe ligado.", "Na lista, toque no navegador que você usa (no Safari, <b>Sites do Safari</b>) e escolha <b>Durante o Uso</b>.", "Volte para o ponto."]
    : motivo === "desligada" ? ["Deslize o dedo do alto da tela para baixo.", "Toque em <b>Localização</b> ou <b>Local</b> para ligar. Se não aparecer, abra <b>Configurações</b> e procure por <b>Localização</b>.", "Volte para o ponto."]
    : instalado ? ["Abra <b>Configurações</b> do celular e toque em <b>Apps</b>.", "Toque em <b>ARATAN</b>, depois em <b>Permissões</b> e <b>Localização</b>, e escolha <b>Permitir durante o uso</b>. Se não houver essa opção, faça o mesmo no <b>Chrome</b>.", "Volte para o ponto."]
    : ["Toque no ícone à esquerda do endereço do site, no alto da tela.", "Toque em <b>Permissões</b> e ligue a <b>Localização</b>.", "Volte para o ponto."];
  return p.length ? `<ol class="passos">${p.map(x => `<li>${x}</li>`).join("")}</ol>` : "";
}

// Cartão no alto do ponto. "pedir" abre a janela do celular na hora; ao voltar das configurações, só confere.
async function localConferir(pedir){
  const el = document.getElementById("pLocal"); if (!el || !navigator.geolocation) return;
  const vez = el.dataset.vez = String(Number(el.dataset.vez || 0) + 1), vale = () => el.isConnected && el.dataset.vez === vez;
  const estado = await localEstado(); if (!vale()) return;
  if (estado === "denied") return localMostrar(el, "bloqueada");
  if (estado === "prompt") { localMostrar(el, "pedir"); if (!pedir) return; }
  const motivo = await localTestar(); if (vale()) localMostrar(el, motivo);
}
function localMostrar(el, motivo){
  if ((el.dataset.motivo || "") === motivo) return;
  el.dataset.motivo = motivo; if (!motivo) { el.innerHTML = ""; return; }
  const [titulo, texto, botao] = LOCAL_TEXTO[motivo];
  el.innerHTML = `<div class="alert amber" role="alert" style="margin:0 0 12px"><b>${titulo}</b>${texto}${localPassos(motivo)}<div class="row"><button class="primary" type="button">${ic("local")}${botao}</button></div></div>`;
  const b = el.querySelector("button"); b.onclick = async () => { b.disabled = true; await localConferir(true); b.disabled = false; };
}
document.addEventListener("visibilitychange", () => { const el = document.getElementById("pLocal"); if (!document.hidden && el && el.dataset.motivo) localConferir(false); });
if (navigator.permissions) navigator.permissions.query({ name: "geolocation" }).then(p => p.addEventListener("change", () => localConferir(false))).catch(() => {});
