/* ARATAN — comportamento da página */

// Número de WhatsApp da ARATAN para receber as solicitações, só dígitos com DDI e DDD.
// Exemplo: "5521999999999".
const WHATSAPPS = [
  { numero: "558399483994", rotulo: "WhatsApp (83) 9948-3994" },
];

// E-mail que recebe as solicitações (via FormSubmit; o primeiro envio pede ativação por e-mail).
const EMAIL = "diretoria.aratan@gmail.com";

(function () {
  const modal = document.querySelector("#modal");
  const content = document.querySelector("#modal-content");

  const SERVICOS = [
    "Gerente ou supervisor residente",
    "Gerente ou supervisor compartilhado",
    "Auditoria e implantação",
    "Consultoria continuada",
    "Síndico profissional (Partner ou Embedded)",
    "Gestão multicondomínios (Enterprise)",
    "ARATAN Academy",
  ];

  function show(html) {
    content.innerHTML = html;
    if (!modal.open) {
      if (typeof modal.showModal === "function") modal.showModal();
      else modal.setAttribute("open", "");
    }
    document.body.classList.add("lock");
  }
  function close() {
    if (typeof modal.close === "function") modal.close();
    else { modal.removeAttribute("open"); document.body.classList.remove("lock"); }
  }

  // formulário "Solicitar uma apresentação": e-mail para a diretoria e WhatsApp com a mensagem pronta
  function contact(servico, mensagem) {
    show(
      '<h2 id="modal-title">Seu condomínio,<br>nosso próximo assunto.</h2>' +
      '<p class="form-lead">Conte um pouco sobre o seu condomínio e a nossa equipe fala com você.</p>' +
      '<form id="leadForm" novalidate>' +
      '<label>Seu nome<input name="nome" type="text" autocomplete="name" required></label>' +
      '<label>Nome do condomínio<input name="condominio" type="text" required></label>' +
      '<label>Telefone / WhatsApp<input name="telefone" type="tel" autocomplete="tel" required></label>' +
      '<label>Serviço de interesse<select name="servico"><option value="">Ainda não sei, quero orientação</option>' +
      SERVICOS.map((s) => "<option>" + s + "</option>").join("") + "</select></label>" +
      '<label>O que seu condomínio precisa<textarea name="mensagem" rows="3"></textarea></label>' +
      '<button class="gold" type="submit">Enviar solicitação</button>' +
      '<p id="result" role="status" hidden></p>' +
      "</form>"
    );
    const form = content.querySelector("#leadForm");
    if (SERVICOS.includes(servico)) form.elements.servico.value = servico;
    if (mensagem) form.elements.mensagem.value = mensagem;
    const status = content.querySelector("#result");
    function showStatus(text) { status.textContent = text; status.hidden = false; }

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const data = new FormData(form);
      const nome = (data.get("nome") || "").toString().trim();
      const cond = (data.get("condominio") || "").toString().trim();
      const tel = (data.get("telefone") || "").toString().trim();
      const serv = (data.get("servico") || "").toString();
      const msg = (data.get("mensagem") || "").toString().trim();

      if (!nome || !cond || !tel) {
        showStatus("Preencha seu nome, o nome do condomínio e o telefone.");
        return;
      }
      const texto =
        "Olá! Quero solicitar uma apresentação da ARATAN.\n" +
        "Nome: " + nome + "\n" +
        "Condomínio: " + cond + "\n" +
        "Telefone: " + tel +
        (serv ? "\nServiço de interesse: " + serv : "") +
        (msg ? "\nMensagem: " + msg : "");

      const wa = "https://wa.me/" + WHATSAPPS[0].numero + "?text=" + encodeURIComponent(texto);
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      showStatus("Enviando sua solicitação…");

      // e-mail para a diretoria
      const envio = fetch("https://formsubmit.co/ajax/" + EMAIL, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          _subject: "Nova solicitação de apresentação — site ARATAN",
          _template: "table",
          _captcha: "false",
          Nome: nome, Condomínio: cond, Telefone: tel, "Serviço de interesse": serv || "A definir", Mensagem: msg || "—",
        }),
      }).catch(() => {});

      // depois do e-mail (no máximo 2,5 s), leva o cliente ao WhatsApp com a mensagem pronta
      Promise.race([envio, new Promise((r) => setTimeout(r, 2500))]).then(() => {
        form.reset();
        btn.disabled = false;
        status.textContent = "Recebemos sua solicitação. Abrindo o WhatsApp… se não abrir, toque abaixo:";
        const a = document.createElement("a");
        a.href = wa;
        a.className = "wa-link";
        a.textContent = "Continuar no WhatsApp";
        status.appendChild(a);
        status.hidden = false;
        window.location.href = wa;
      });
    });
  }

  document.addEventListener("click", (e) => {
    const c = e.target.closest("[data-contact]");
    if (c) { contact(c.dataset.contact); return; }
    if (e.target.closest("[data-list]")) {
      const itens = marcadas();
      contact("", itens.length ? "No meu condomínio acontece:\n- " + itens.join("\n- ") : "");
    }
  });

  // lista de situações: conta as marcadas e leva para a mensagem do formulário
  const caixas = document.querySelectorAll(".checks input");
  const tally = document.querySelector("#tally");
  function marcadas() { return [...caixas].filter((x) => x.checked).map((x) => x.value); }
  function contar() {
    const n = marcadas().length;
    tally.textContent = n === 0 ? "Marcou alguma? Leve a sua lista para a nossa conversa."
      : n === 1 ? "1 situação marcada. É esse tipo de problema que a ARATAN acompanha."
      : n + " situações marcadas. São problemas como esses que a ARATAN acompanha.";
  }
  caixas.forEach((x) => x.addEventListener("change", contar));
  contar();

  document.querySelector(".close").addEventListener("click", close);
  modal.addEventListener("close", () => document.body.classList.remove("lock"));

  // menu no celular
  document.querySelector("[data-menu]").addEventListener("click", () => {
    show(
      '<h2 id="modal-title">Explore a ARATAN</h2>' +
      '<nav class="mobile-nav"><a href="#situacoes">O que muda</a><a href="#servicos">Serviços</a><a href="#solucoes">Soluções específicas</a><a href="#plataforma">Plataforma</a><a href="#comecar">Como começar</a><a href="#essencia">A ARATAN</a><a href="https://aratan2026.github.io/aratan-escalas/pops/" target="_blank" rel="noopener">Acesso do colaborador</a>' +
      '<button class="gold" data-contact="">Vamos conversar</button></nav>'
    );
    content.querySelectorAll("a").forEach((a) => a.addEventListener("click", close));
  });

  // vídeo do topo: começa sozinho sem som (os navegadores bloqueiam o som automático)
  const topo = document.querySelector("#video-topo");
  const som = document.querySelector("[data-sound]");
  if (topo && som) {
    topo.muted = true;
    som.hidden = false;
    const p = topo.play();
    if (p) p.catch(() => {}); // se o aparelho não deixar, os controles continuam disponíveis
    som.addEventListener("click", () => {
      topo.currentTime = 0;
      topo.muted = false;
      topo.volume = 1;
      topo.play();
      topo.focus();
    });
    topo.addEventListener("volumechange", () => { som.hidden = !topo.muted; });
  }
  // um vídeo de cada vez
  const videos = document.querySelectorAll("video");
  videos.forEach((v) => v.addEventListener("play", () => {
    videos.forEach((o) => { if (o !== v) o.pause(); });
  }));
})();
