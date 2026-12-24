// Mostrador: a hora no centro e 60 raios, como o sol do logotipo, que acendem a cada segundo.
// data-relogio="servidor" usa a hora do servidor (a mesma que vale para o ponto); sem valor, a do aparelho.
const RELOGIO_FMT = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
const RELOGIO_DIA = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "numeric", month: "long" });
function relogioTique(){
  if (document.hidden) return;
  document.querySelectorAll("[data-relogio]").forEach(el => {
    if (!el.offsetParent) return; // tela fechada
    if (!el.firstChild) {
      const raios = Array.from({ length: 60 }, (_, i) => `<line x1="150" y1="${i % 5 ? 16 : 8}" x2="150" y2="28" transform="rotate(${-88.5 + i * 3} 150 150)"/>`).join("");
      el.innerHTML = `<svg viewBox="0 0 300 152" aria-hidden="true">${raios}</svg><time></time><span></span>`;
    }
    const agora = new Date(Date.now() + (el.dataset.relogio === "servidor" ? PONTO.relogio || 0 : 0)), [h, m, s] = RELOGIO_FMT.format(agora).split(":");
    el.querySelectorAll("line").forEach((l, i) => l.classList.toggle("on", i <= +s));
    const t = el.querySelector("time"), hm = h + ":" + m; if (t.textContent !== hm) t.textContent = hm;
    const d = RELOGIO_DIA.format(agora), dia = el.querySelector("span"); if (dia.textContent !== d) dia.textContent = d;
    const sd = document.getElementById("saudacao"), oi = h < 5 || h >= 18 ? "Boa noite" : h < 12 ? "Bom dia" : "Boa tarde"; if (sd && sd.textContent !== oi) sd.textContent = oi;
  });
}
setInterval(relogioTique, 1000);
document.addEventListener("visibilitychange", relogioTique);
