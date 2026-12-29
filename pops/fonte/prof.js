// Profissionais validados: pesquisa (#profissionais) e indicação a partir do relato do Assistente de POPs.
// A lista fica no banco e só sai para supervisor e gerente (diretoria/supabase-profissionais.sql). Aqui não entra nome nem telefone.
// Cada área: [nome, termos no serviço cadastrado, termos no relato, expressões que não contam]. Os termos valem como em regras.js:
// começo de palavra, sem acento; com espaço no fim, a palavra inteira.
const PROF_AREAS = [
  ["Encanador e hidráulica", ["encana", "hidraul", "vazament", "torneira", "valvula redutora"], ["encana", "hidraul", "vazament", "vazando", "goteira", "torneira", "descarga", "vaso sanitario", "pia ", "sifao", "cano ", "canos ", "tubulac", "falta de agua", "sem agua"], ["vazamento de gas", "vazamento de dados", "vazando gas", "tubulacao de gas", "gas encanado"]],
  ["Desentupimento e esgoto", ["desentup", "esgoto", "fossa", "caixa de gordura"], ["entupi", "desentup", "esgoto", "fossa", "caixa de gordura", "ralo "]],
  ["Infiltração e impermeabilização", ["impermeab", "manta", "infiltra"], ["infiltra", "impermeab", "manta asfaltica", "umidade", "mofo", "bolor", "goteira"]],
  ["Vidraceiro e blindex", ["vidr", "blindex", "box ", "espelho", "esquadria", "pelicula"], ["blindex", "blindez", "vidro", "vidrac", "box ", "espelho", "esquadria", "pelicula"], ["box da garagem", "box de garagem"]],
  ["Gesso, forro e rebaixamento", ["gess", "drywall", "forro", "rebaix"], ["gesso", "gesseiro", "drywall", "forro", "rebaixa", "sanca"]],
  ["Eletricista", ["eletricis", "eletric", "iluminac", "instalacao de poste"], ["eletricis", "eletrica", "eletrico", "disjuntor", "tomada ", "tomadas ", "fiacao", "fio exposto", "fios expostos", "lampada", "luminaria", "iluminac", "poste ", "curto circuito", "faisca", "sem energia"], ["cerca eletrica", "portao eletrico", "carro eletrico"]],
  ["Pedreiro e reforma", ["pedreir", "alvenar", "reforma", "construc", "ceramic", "azulej", "piso", "obra", "manutencao predial", "bancada"], ["pedreir", "alvenar", "reforma", "reboco", "ceramica", "azulejo", "piso solto", "piso quebrado", "trocar o piso", "contrapiso", "buraco", "desplaca"], ["reforma de moveis", "piso de quadra", "equipamentos para construcao"]],
  ["Pintura", ["pint", "textura", "papel de parede"], ["pintor", "pintura", "pintar", "descascad", "textura", "papel de parede"]],
  ["Fachada", ["fachada", "junta de dilatacao"], ["fachada", "junta de dilatacao"], ["fachadas em acm"]],
  ["Engenharia e laudos", ["engenheir", "engenharia", "laudo", "pericia", "inspecao predial"], ["engenheir", "laudo", "rachad", "trinca", "fissura", "estrutural", "ferragem exposta", "armadura exposta", "recalque", "inspecao predial"], ["engenheiro eletrico"]],
  ["Arquitetura", ["arquitet"], ["arquitet"]],
  ["Elevadores", ["elevador"], ["preso no elevador", "presa no elevador", "elevador parado", "elevador parou", "elevador quebr", "elevador com", "elevador nao", "elevador trav", "manutencao do elevador", "conserto do elevador"], ["pintura de elevador", "porta de elevador", "tv em elevador"]],
  ["Portões e portas automáticas", ["portao", "portoes", "portas automatic"], ["portao", "portoes", "porta automatica"]],
  ["Serralheiro", ["serralh", "solda", "corrimao", "portao de aluminio"], ["serralh", "soldar", "solda ", "corrimao", "guarda corpo", "ferrugem", "grade ", "grades "]],
  ["Interfone, câmeras e segurança eletrônica", ["interfon", "camera", "cftv", "seguranca eletr", "alarme", "cerca eletr", "controle de acesso", "portaria virtual"], ["interfone", "cerca eletrica", "controle de acesso", "portaria virtual", "camera quebr", "camera com defeito", "camera parou", "camera parada", "camera nao", "camera desligad", "instalar camera", "cameras nao", "instalar cameras", "alarme"], ["alarme de incendio"]],
  ["Chaveiro", ["chaveir", "fechadura"], ["chaveir", "fechadura", "cadeado", "perdi a chave", "perdeu a chave", "chave quebr"]],
  ["Marcenaria, móveis e decks", ["marcen", "carpint", "moveis", "deck"], ["marcen", "carpint", "moveis", "armario", "deck", "porta de madeira", "porta empenada"]],
  ["Estofados", ["estofad"], ["estofad", "sofa "]],
  ["Mármore e granito", ["marmor", "granito", "bancada"], ["marmor", "granito", "bancada"]],
  ["Ar-condicionado", ["ar condicionado", "climatiz", "split"], ["ar condicionado", "split", "climatiz"]],
  ["Geladeira, freezer e lavadora", ["geladeira", "freezer", "maquina de lavar"], ["geladeira", "freezer", "maquina de lavar"]],
  ["Bombas, poços e cisternas", ["bomba", "poco", "cisterna", "boia"], ["bomba", "poco artesiano", "cisterna", "boia "]],
  ["Água e caixa d'água", ["carro pipa", "caixa d agua", "cisterna", "analise de agua", "tratamento de agua"], ["carro pipa", "falta de agua", "sem agua", "caixa d agua", "caixa dagua", "caixa de agua", "reservatorio", "qualidade da agua"]],
  ["Gás", ["estanqueidade gas"], ["cheiro de gas", "cheiro forte de gas", "vazamento de gas", "vazando gas", "tubulacao de gas", "gas encanado", "instalacao de gas"]],
  ["Incêndio e extintores", ["extintor", "incendio", "mangueira", "detector de fumaca", "corta fogo", "teste de estanqueidade"], ["extintor", "hidrante", "mangueira de incendio", "alarme de incendio", "detector de fumaca", "avcb", "corta fogo"]],
  ["Para-raios (SPDA)", ["spda", "para raio"], ["spda", "para raio"]],
  ["Toldos e ombrelones", ["toldo", "ombrelone"], ["toldo", "ombrelone"]],
  ["Telhado e calhas", ["telhad", "calha", "telha "], ["telhado", "telha", "calha"]],
  ["Energia solar", ["solar"], ["placa solar", "placas solares", "energia solar"]],
  ["Carregador de carro elétrico", ["carregador veicular"], ["carregador veicular", "carregador de carro", "carregador do carro", "carregador para carro", "carro eletrico"]],
  ["Dedetização e pragas", ["dedetiz", "praga", "cupim"], ["dedetiz", "praga", "barata", "rato ", "ratos ", "cupim", "cupins", "formiga", "escorpi", "pombo"]],
  ["Jardim, plantas e poda", ["jardi", "poda", "planta", "grama"], ["jardineir", "jardinagem", "jardim", "poda ", "podar", "grama ", "arvore"]],
  ["Limpeza de condomínio", ["limpeza de condominio", "faxin"], ["faxina", "empresa de limpeza", "limpeza pos obra"]],
  ["Academia", ["academia"], ["esteira", "aparelho da academia", "aparelhos da academia", "equipamento da academia", "equipamentos da academia"]],
  ["Parquinho e quadra", ["parquinho", "balanco", "quadra"], ["parquinho", "playground", "balanco ", "alambrado", "quadra"]],
  ["Antena coletiva", ["antena"], ["antena"]],
  ["Entulho, caçamba e andaimes", ["entulho", "cacamba", "andaime", "equipamentos para construcao"], ["entulho", "metralha", "cacamba", "andaime"]],
  ["Placas e comunicação visual", ["comunicacao visual", "letreiro", "adesivo", "acm "], ["letreiro", "comunicacao visual", "placa de sinaliz", "placas de sinaliz", "adesivo"]],
  ["Materiais e cursos", ["material de limpeza", "papelaria", "tapete", "tinta", "carrinho", "tambor", "curso", "smart"], ["material de limpeza", "tapete", "capacho", "tambor de lixo", "carrinho de compra", "carrinho de feira", "papelaria"]],
];
const PROF = { lista: null, token: "", relato: "", area: "", vez: 0, auto: false };
const profTem = (n, termos) => termos.some(t => has(n, t));
const profNorm = t => norm(String(t || "")).replace(/\s+/g, " ").trim();
const profSem = (texto, nao) => (nao || []).reduce((t, x) => t.split(" " + x).join(" #"), " " + profNorm(texto) + " ");
// Áreas que o relato pede.
function profAreasDoRelato(orig){
  return PROF_AREAS.filter(([, , rel, nao]) => profTem(profSem(orig, nao), rel)).map(a => a[0]);
}
// Áreas do profissional, pelos serviços cadastrados. Serviço que não cabe em nenhuma continua achável pela pesquisa.
function profAreas(p){ return p._a || (p._a = PROF_AREAS.filter(([, srv, , nao]) => p.servicos.some(s => profTem(profSem(s, nao), srv))).map(a => a[0])); }
// Serviço fora das áreas (cadastrado pela diretoria com outro nome): vale se todas as palavras importantes dele estão no relato.
function profPorNome(p, orig){
  const n = profNorm(orig);
  return p.servicos.some(s => { const w = profNorm(s).split(" ").filter(x => x.length > 3 && !["instalacao", "conserto", "manutencao", "servico", "servicos", "para"].includes(x)); return w.length > 0 && w.every(x => has(n, profRaiz(x))); });
}
const profRaiz = w => w.length > 7 ? w.slice(0, -2) : w.length > 4 ? w.replace(/s$/, "") : w;
// Pesquisa: todas as palavras digitadas precisam aparecer no nome, nos serviços ou nos termos das áreas ("vazamento" acha encanador).
function profBuscar(lista, texto, area){
  const q = profNorm(texto).split(" ").filter(w => w && !["de", "da", "do", "e", "para", "com", "o", "a", "no", "na"].includes(w)).map(profRaiz), num = String(texto || "").replace(/\D/g, "");
  return lista.filter(p => {
    if (area && !profAreas(p).includes(area)) return false;
    if (num.length > 3) return [p.telefone, p.telefone2 || ""].some(t => t.includes(num));
    p._t = p._t || profNorm([p.nome, ...p.servicos, p.observacao, ...profAreas(p).flatMap(a => { const x = PROF_AREAS.find(y => y[0] === a); return [a, ...x[1], ...x[2].filter(t => !(x[3] || []).includes(t))]; })].join(" "));
    return q.every(w => has(p._t, w));
  });
}
// Telefone digitado de qualquer jeito -> só números com DDD. Celular antigo, de 8 dígitos, ganha o 9. Nulo = incompleto.
function profFone(t){
  let d = String(t || "").replace(/\D/g, "");
  if (d.length > 11 && d.startsWith("55")) d = d.slice(2);
  if (/^0[38]00\d{6,7}$/.test(d)) return d;
  d = d.replace(/^0+/, "");
  if (d.length === 10 && /[6-9]/.test(d[2])) d = d.slice(0, 2) + "9" + d.slice(2);
  return d.length === 10 || (d.length === 11 && d[2] === "9") ? d : null;
}
const profFoneTxt = d => d[0] === "0" ? d.replace(/^(\d{4})(\d{3})(\d+)$/, "$1 $2 $3") : `(${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}`;
const profZap = (p, texto) => `https://wa.me/55${p.telefone}?text=${encodeURIComponent(texto)}`;

function profMensagem(p, relato){
  let nome = "", emp = ""; try { nome = localStorage.getItem("ara_nome") || ""; emp = localStorage.getItem("ara_emp") || ""; } catch (e) {}
  const L = relato ? Object.entries(local(relato)).filter(([k]) => k !== "Referência").map(([k, v]) => `${k} ${v}`).join(", ") : "";
  return [`Olá, ${p.nome}! ${nome ? `Aqui é ${nome}, da` : "Falo da"} ARATAN Gerenciamento e Supervisão${emp ? `, pelo condomínio ${emp}` : ""}.`,
    relato ? `Precisamos de um profissional para esta demanda: ${relato.trim()}` : `Precisamos de um profissional para: ${p.servicos.join(", ")}.`,
    L && `Local: ${L}`, "Você pode nos atender? Aguardo o seu retorno com a disponibilidade e o orçamento."].filter(Boolean).join("\n\n");
}
const profContato = p => [`*${p.nome}*`, `Serviços: ${p.servicos.join(", ")}`, `Telefone: ${[p.telefone, p.telefone2].filter(Boolean).map(profFoneTxt).join(" ou ")}`, p.whatsapp ? `WhatsApp: https://wa.me/55${p.telefone}` : "", "Enviado pela ARATAN Gerenciamento e Supervisão"].filter(Boolean).join("\n");
function profCartao(p, relato){
  const ini = p.nome.replace(/[^\p{L}\p{N} ]/gu, "").trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase();
  return `<li class="pf"><div class="pf-t"><i aria-hidden="true">${esc(ini)}</i><div><b>${esc(p.nome)}</b><small>${ic("ok")}Validado</small></div></div>
    <div class="pf-s">${p.servicos.map(s => `<span>${esc(s)}</span>`).join("")}</div>${p.observacao ? `<p class="muted">${esc(p.observacao)}</p>` : ""}
    <div class="pf-b">${p.whatsapp ? `<a class="pf-zap" href="${esc(profZap(p, profMensagem(p, relato)))}" target="_blank" rel="noopener">${ic("whats")}Chamar no WhatsApp</a>` : ""}${[p.telefone, p.telefone2].filter(Boolean).map((t, i) => `<a class="${p.whatsapp || i ? "" : "pf-zap"}" href="tel:${t[0] === "0" ? t : "+55" + t}">${ic("fone")}${profFoneTxt(t)}</a>`).join("")}<button type="button" data-prof="${esc(p.id)}">${ic("partilhar")}Enviar contato</button></div></li>`;
}
// "Enviar contato": folha de compartilhar do celular; sem ela, WhatsApp para escolher a conversa.
function profLigar(el, lista){
  el.querySelectorAll("[data-prof]").forEach(b => { b.onclick = async () => {
    const t = profContato(lista.find(p => p.id === b.dataset.prof));
    if (navigator.share) { try { return await navigator.share({ text: t }); } catch (e) { if (e.name === "AbortError") return; } }
    window.open("https://wa.me/?text=" + encodeURIComponent(t), "_blank", "noopener");
  }; });
}

// Devolve {ok, lista} ou {ok:false, erro: "login" | "sessao" | "cargo"}. A lista fica guardada no aparelho para consulta sem internet e some ao sair.
async function profCarregar(){
  const token = convToken() || (acessoDiretoria() ? "dir" : ""); if (!token) return { ok: false, erro: "login" };
  if (PROF.lista && PROF.token === token && Date.now() - PROF.em < 6e5) return { ok: true, lista: PROF.lista, copia: PROF.copia };
  const r = await provaRpc("prof_listar", { p_token: token === "dir" ? null : token });
  if (r.ok) Object.assign(PROF, { lista: r.lista, token, copia: r.copia, em: r.copia ? 0 : Date.now() });
  return r;
}

// ---------- No resultado do relato ----------
async function profRelato(orig){
  const el = document.getElementById("profRelato"); if (!el || soPops()) return;
  const areas = profAreasDoRelato(orig), nomes = areas.join(", ");
  const caixa = h => { el.innerHTML = `<section class="card"><div class="kicker">Profissionais validados</div>${h}</section>`; };
  let r;
  try { r = await profCarregar(); } catch (e) { if (el.isConnected && areas.length) caixa(`<p class="muted" style="margin:0">Não consegui carregar a lista agora. ${esc(e.message)}</p>`); return; }
  if (!el.isConnected || r.erro === "cargo") return;
  if (!r.ok) { if (areas.length) caixa(`<h3>${esc(nomes)}</h3><p class="muted" style="margin:0">Supervisor ou gerente: entre com o seu usuário e senha, no alto desta tela, para ver quem chamar.</p>`); return; }
  const grupos = areas.map(a => [a, r.lista.filter(p => profAreas(p).includes(a))]);
  const outros = r.lista.filter(p => !profAreas(p).length && profPorNome(p, orig)); if (outros.length) grupos.push(["Também atendem", outros]);
  if (!grupos.length) return;
  caixa(`<h3>Quem chamar para este serviço</h3>${grupos.some(g => g[1].length) ? '<p class="muted" style="margin:0">A mensagem do WhatsApp já vai com o seu relato. Confira antes de enviar.</p>' : ""}${grupos.map(([a, l]) => `<h4 class="pf-a">${esc(a)}</h4>${l.length ? `<ul class="pfs">${l.slice(0, 3).map(p => profCartao(p, orig)).join("")}</ul>${l.length > 3 ? `<button class="ghost pf-mais" type="button" data-area="${esc(a)}">Ver todos os ${l.length}</button>` : ""}` : '<p class="muted" style="margin:0">Ainda não há profissional validado para este serviço. Fale com a diretoria.</p>'}`).join("")}`);
  profLigar(el, r.lista);
  el.querySelectorAll("[data-area]").forEach(b => { b.onclick = () => {
    if (b.dataset.area === "Também atendem") { b.previousElementSibling.innerHTML = outros.map(p => profCartao(p, orig)).join(""); b.remove(); return profLigar(el, r.lista); }
    Object.assign(PROF, { relato: orig, area: b.dataset.area, auto: true }); location.hash = "profissionais";
  }; });
}

// ---------- Tela de pesquisa ----------
async function profAbrir(){
  leituraParar(); pontoParar(); const vez = PONTO.vez;
  if (!PROF.auto) Object.assign(PROF, { relato: "", area: "" }); PROF.auto = false;
  if (!acessoLogado()) return pontoLogin();
  pontoEl().innerHTML = `<section class="hero">Carregando os profissionais…</section>`;
  try {
    const r = await profCarregar(); if (vez !== PONTO.vez) return;
    if (r.erro === "cargo") { pontoEl().innerHTML = `<section class="hero"><h1>Lista da Gerência e Supervisão</h1><p class="lead">Os contatos dos profissionais ficam com o supervisor e o gerente do condomínio. Se precisar de um serviço, fale com eles.</p><div class="row"><a class="primary btnlink" href="#">Voltar ao início</a></div></section>`; return; }
    if (!r.ok) return PONTO.token ? pontoSessaoCaiu() : leituraErro(DIR_CAIU, profAbrir);
    profTela(pontoEl(), r.lista); if (r.copia) pontoEl().querySelector(".topo").insertAdjacentHTML("afterend", convCopiaTxt(r));
  } catch (e) { if (vez === PONTO.vez) leituraErro(e.message, profAbrir); }
}
function profTela(el, lista){
  const areas = PROF_AREAS.map(a => [a[0], lista.filter(p => profAreas(p).includes(a[0])).length]).filter(a => a[1]).sort((a, b) => b[1] - a[1]);
  el.innerHTML = `<section class="topo pf-topo"><div class="kicker">Profissionais validados</div><h1>Quem você precisa chamar?</h1>
      <label class="pf-q">${ic("busca")}<input id="pfQ" type="search" enterkeyhint="search" autocomplete="off" aria-label="Pesquisar por serviço, problema ou nome" placeholder="Encanador, blindex, vazamento…"></label></section>
    <div class="pf-areas" role="group" aria-label="Áreas"><button type="button" data-a="">Todos <b>${lista.length}</b></button>${areas.map(([a, n]) => `<button type="button" data-a="${esc(a)}">${esc(a)} <b>${n}</b></button>`).join("")}</div>
    ${PROF.relato ? `<div class="alert info pf-rel"><b>A mensagem vai com o seu relato</b>${esc(PROF.relato)}<button class="conv-sair" type="button" id="pfLimpa">Usar mensagem sem o relato</button></div>` : ""}
    <p class="muted pf-n" id="pfN" role="status"></p><ul class="pfs" id="pfL"></ul>`;
  const q = el.querySelector("#pfQ"), ul = el.querySelector("#pfL");
  const pintar = () => {
    const l = profBuscar(lista, q.value, PROF.area);
    el.querySelectorAll("[data-a]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.a === PROF.area)));
    el.querySelector("#pfN").textContent = !lista.length ? "A diretoria ainda não cadastrou profissionais." : l.length ? `${l.length} ${l.length === 1 ? "profissional" : "profissionais"}${PROF.area ? ` em ${PROF.area}` : ""}` : `Ninguém encontrado${PROF.area ? ` em ${PROF.area}. Toque em Todos para pesquisar na lista inteira` : ". Tente outra palavra ou fale com a diretoria"}.`;
    ul.innerHTML = l.map(p => profCartao(p, PROF.relato)).join(""); profLigar(ul, lista);
  };
  q.oninput = pintar; q.onkeydown = e => { if (e.key === "Enter") q.blur(); };
  el.querySelectorAll("[data-a]").forEach(b => { b.onclick = () => { PROF.area = b.dataset.a; pintar(); }; });
  if (PROF.relato) el.querySelector("#pfLimpa").onclick = () => { PROF.relato = ""; el.querySelector(".pf-rel").remove(); pintar(); };
  pintar(); const at = el.querySelector("[aria-pressed=true]"); if (at && PROF.area) at.parentNode.scrollLeft = at.offsetLeft - 20;
}
