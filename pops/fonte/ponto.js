// Ponto do colaborador: login próprio, confere a localização no posto e registra.
// Quem decide é o servidor (supabase-ponto.sql): área do condomínio, hora e vínculo com o posto.
const PONTO_TIPOS = { entrada: "Entrada", almoco_saida: "Saída para o almoço", almoco_volta: "Volta do almoço", saida: "Saída" };
const PONTO_CURTO = { entrada: "Entrada", almoco_saida: "Almoço", almoco_volta: "Volta", saida: "Saída" };
const pontoFeito = `<svg class="p-ok" viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="36"/><path d="M25 41.5 36 52l20-23"/></svg>`;
const pontoRadar = `<div class="radar" aria-hidden="true"><i></i><i></i><i></i>${ic("local")}</div>`;
// Situação guardada no aparelho: é com ela que o ponto abre e confere o posto sem internet. Só vale para o acesso atual.
const PONTO_CACHE = "ara_ponto_sit";
function pontoCache(){ try { const c = JSON.parse(localStorage.getItem(PONTO_CACHE)); return c && c.token === PONTO.token && c.sit.posto ? c : null; } catch (e) { return null; } }
const PONTO = { token: localStorage.getItem("ara_ponto") || "", sit: null, vez: 0, destino: "ponto" };
const pontoEl = () => document.getElementById("ponto");
const pontoHora = iso => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const pontoDia = iso => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short", day: "2-digit", month: "2-digit" });
function pontoAparelho(){ let a = localStorage.getItem("ara_aparelho"); if (!a) { a = [...crypto.getRandomValues(new Uint8Array(8))].map(x => x.toString(16).padStart(2, "0")).join(""); localStorage.setItem("ara_aparelho", a); } return a; }

async function pontoRpc(fn, args){
  let t;
  try {
    if (navigator.onLine === false) throw new TypeError("sem rede");
    return await Promise.race([convRpc(fn, args), new Promise((_, falha) => { t = setTimeout(() => falha(new TypeError("demorou")), 10000); })]);
  }
  catch (e) {
    if (e.codigo === "PGRST202") throw new Error("O ponto ainda está sendo ativado pela diretoria. Tente mais tarde.");
    if (e instanceof TypeError || e.status >= 500) throw Object.assign(new Error("Não consegui conectar. Para entrar, o celular precisa de internet. Depois de entrar, o ponto funciona normalmente."), { semRede: true });
    throw e;
  } finally { clearTimeout(t); }
}
function pontoParar(){ PONTO.vez++; }
function pontoSessaoCaiu(){ PONTO.token = ""; localStorage.removeItem("ara_ponto"); acessoMudou(); pontoLogin("Seu acesso expirou. Entre de novo."); }

// Vigia da hora com o app aberto: compara o relógio do celular com o cronômetro interno (ver relogioVer, em fila.js).
// Com a tela apagada o cronômetro pode parar. Por isso, relógio à frente só conta como mudança se o app não saiu da tela; relógio para trás conta sempre.
const RELOGIO = { pagina: Math.random().toString(36).slice(2), hora: Date.now(), cron: performance.now(), saiu: true, ancora: null };
async function relogioVigiar(){
  const agora = Date.now(), cron = performance.now(), esperado = RELOGIO.hora + cron - RELOGIO.cron, dif = agora - esperado;
  const adiantou = !RELOGIO.saiu && dif > RELOGIO_FOLGA; RELOGIO.saiu = document.hidden;
  if (dif > 0 || dif < -RELOGIO_FOLGA) { RELOGIO.hora = agora; RELOGIO.cron = cron; }
  if (PONTO.token) try { await relogioVer(esperado, adiantou); } catch (e) {}
}
relogioVigiar(); setInterval(relogioVigiar, 10000);
document.addEventListener("visibilitychange", () => { RELOGIO.saiu = true; relogioVigiar(); });

async function pontoAbrir(){
  if (PONTO.token && PONTO.destino === "entrar") { location.hash = ""; return; }
  if (PONTO.token && telaTravada(PONTO.destino)) { if (!PONTO.saindo) location.hash = ""; return; }
  if (PONTO.token && PONTO.destino === "pops") { if (location.hash === "#pops") aratanRota(); else location.hash = "pops"; return; }
  if (PONTO.destino === "leitura") return leituraAbrir();
  if (PONTO.destino === "ranking") return rankingAbrir();
  if (PONTO.destino === "profissionais") return profAbrir();
  pontoParar();
  if (!PONTO.token) return pontoLogin();
  pontoEl().innerHTML = `<section class="hero">Carregando seu ponto…</section>`;
  const vez = PONTO.vez;
  try {
    const s = await pontoAtualizar(); if (vez !== PONTO.vez) return;
    if (!s) return pontoSessaoCaiu();
    PONTO.sit = s; pontoTela();
  } catch (e) { if (vez === PONTO.vez) pontoErro(e.message, pontoAbrir); }
}

// Manda o que estiver guardado e busca a situação. Sem conexão, monta a situação com o que está no aparelho. Nulo = acesso expirado.
async function pontoAtualizar(){
  const c = pontoCache(); let itens = await pontoGuardados(), rede = true;
  if (itens.some(filaFalta)) rede = navigator.onLine !== false && !(await filaEnviar()).falhou;
  try {
    if (!rede && c) throw Object.assign(new Error(), { semRede: true });
    const token = PONTO.token, s = await pontoRpc("ponto_situacao", { p_token: token });
    if (!s.ok) return null;
    PONTO.relogio = s.agora ? new Date(s.agora) - Date.now() : 0; RELOGIO.ancora = { hora: Date.now(), cron: performance.now() };
    if (token === PONTO.token) {
      localStorage.setItem(PONTO_CACHE, JSON.stringify({ token, relogio: PONTO.relogio, sit: s }));
      try {
        await filaMetaGuardar("servidor", { url: SB_URL, chave: SB_KEY }); await filaMetaGuardar("acesso", { numero: s.numero, token });
        for (const i of itens) if (i.enviado) await filaApagar(i.n);
        if (!(await filaLer()).some(filaFalta)) await filaMetaGuardar("vigia", { visto: Date.now(), saltos: [] });   // hora conferida com o servidor e nada esperando: começa de novo
      } catch (e) {}
    }
    itens = (await pontoGuardados(s.numero)).filter(i => !i.invalido); if (itens.some(filaFalta)) pontoSincronizar();
    return pontoJuntar(s, itens);
  } catch (e) {
    if (!e.semRede || !c) throw e;
    PONTO.relogio = c.relogio;
    return pontoJuntar({ ...c.sit, agora: new Date(Date.now() + c.relogio).toISOString() }, (await pontoGuardados()).filter(i => !i.invalido), true);
  }
}
async function pontoGuardados(numero){
  const c = pontoCache(), n = numero || (c && c.sit.numero);
  try { return (await filaLer()).filter(i => i.numero === n); } catch (e) { return []; }
}
// Soma os pontos guardados aos que o servidor conhece e refaz a próxima marcação (mesma regra de ponto_jornada_aberta).
function pontoJuntar(s, itens, local){
  if (!itens.length && !local) return s;
  const regs = [...s.registros], ini = j => new Date(regs.find(r => r.jornada === j).momento).getTime();
  const aberta = quando => { const u = regs[regs.length - 1]; return u && !regs.some(r => r.jornada === u.jornada && r.tipo === "saida") && ini(u.jornada) > quando - 20 * 3600e3 ? u.jornada : null; };
  itens.forEach(i => {
    const q = new Date(i.dados.em).getTime() + i.dados.relogio_ms;
    if (regs.some(r => r.tipo === i.dados.tipo && Math.abs(new Date(r.momento) - q) < 5 * 6e4)) return;
    regs.push({ id: "c" + i.n, tipo: i.dados.tipo, momento: new Date(q).toISOString(), jornada: (i.dados.tipo !== "entrada" && aberta(q)) || "c" + i.n });
  });
  const u = aberta(Date.now() + PONTO.relogio) != null ? regs[regs.length - 1].tipo : "";
  return { ...s, registros: regs, proximo: { entrada: "almoco_saida", almoco_saida: "almoco_volta", almoco_volta: "saida" }[u] || "entrada" };
}
// Encerra o acesso. Com ponto guardado, ou sem conexão, o acesso no servidor só é encerrado depois do envio.
async function pontoEncerrar(token){
  localStorage.removeItem(PONTO_CACHE);
  try {
    await filaMetaGuardar("acesso", null); await filaMetaGuardar("servidor", { url: SB_URL, chave: SB_KEY });
    await filaMetaGuardar("sair", [...((await filaMeta("sair")) || []), token]); pontoSincronizar();
  } catch (e) { convRpc("ponto_sair", { p_token: token }).catch(() => {}); }
}
// Tenta mandar agora e pede ao navegador para mandar quando a conexão voltar, mesmo com o app fechado (onde houver suporte).
async function pontoSincronizar(){
  try {
    if ("serviceWorker" in navigator) navigator.serviceWorker.getRegistration().then(r => r && r.sync && r.sync.register(FILA_TAG)).catch(() => {});
    if (navigator.onLine !== false) await filaEnviar();
  } catch (e) {}
}
async function pontoVerFila(){ try { if ((await filaLer()).some(filaFalta) || ((await filaMeta("sair")) || []).length || (await cientesLer()).length || (await lidosLer()).length) pontoSincronizar(); } catch (e) {} }
window.addEventListener("online", pontoVerFila);
document.addEventListener("visibilitychange", () => { if (!document.hidden) pontoVerFila(); });
setInterval(pontoVerFila, 60000);
// Ao abrir o app conectado, deixa a situação guardada para o caso de faltar internet na hora do ponto.
if (PONTO.token && location.hash !== "#ponto") pontoAtualizar().catch(() => {}); else pontoVerFila();

function pontoLogin(msg){
  msg = msg || PONTO.aviso; PONTO.aviso = "";
  const geral = PONTO.destino === "entrar" || telaTravada(PONTO.destino), pop = PONTO.destino === "pops";
  const ler = PONTO.destino !== "ponto", rk = PONTO.destino === "ranking", pf = PONTO.destino === "profissionais"; leituraParar();
  pontoEl().innerHTML = `<section class="hero"><div class="kicker">${geral ? "Acesso da equipe" : pop ? "Assistente de POPs" : pf ? "Profissionais validados" : rk ? "Ranking" : ler ? "POP do dia" : "Ponto do colaborador"}</div><h1>${geral ? "Entre com o seu usuário" : pop ? "Entre para ver os POPs" : pf ? "Entre para ver os contatos" : rk ? "Entre para ver o ranking" : ler ? "Entre para ler o POP de hoje" : "Entre para registrar seu ponto"}</h1><div class="rule"></div>
    ${msg ? `<div class="alert amber" style="margin:0 0 12px">${esc(msg)}</div>` : ""}
    ${acessoDiretoria() && !geral && !pop ? `<div class="alert info" style="margin:0 0 12px"><b>Diretoria: esta área está liberada para você</b>${ler ? "A leitura e a provinha" : "O ponto"} ${ler ? "ficam" : "fica"} no nome de uma pessoa, por isso o aplicativo pede o usuário e a senha de um cadastro da aba Colaboradores. Para acompanhar a equipe, use o painel.<div class="row"><a class="ghost btnlink" href="#diretoria-operacional">${ic("equipe")}Abrir o painel</a></div></div>` : ""}
    ${bioBotao("ponto")}<form id="pLogin" class="dir-form"><label>Usuário<input id="pUsu" autocomplete="username" autocapitalize="none" required value="${esc(localStorage.getItem("ara_ponto_usu") || "")}"></label>
      <label>Senha<input id="pSen" type="password" autocomplete="current-password" required></label>
      <button class="${bioLocal("ponto") ? "ghost" : "primary"}" id="pEntrar" type="submit">Entrar</button></form>
    <p class="muted">${ler && !soPops() ? "É o mesmo usuário e senha do ponto. " : ""}O usuário e a senha são criados pela diretoria.${soPops() ? "" : " Depois de entrar no ponto, você pode trocar a senha."} Esqueceu? Peça uma nova à Gerência.</p>${geral || pop ? `<div class="row"><a class="ghost btnlink" href="#diretoria">${ic("cadeado")}Sou da diretoria</a></div>` : ""}</section>`;
  const entrou = token => { PONTO.token = token; localStorage.setItem("ara_ponto", token); acessoMudou(); setTimeout(() => convPreparar().catch(() => {}), 4000); };
  bioLigarBotao(pontoEl(), "ponto", r => { localStorage.setItem("ara_ponto_usu", bioLocal("ponto").usuario); entrou(r.token); pontoAbrir(); });
  document.getElementById("pLogin").onsubmit = async ev => {
    ev.preventDefault();
    const b = document.getElementById("pEntrar"), u = document.getElementById("pUsu").value.trim(); b.disabled = true; b.textContent = "Entrando…";
    localStorage.setItem("ara_ponto_usu", u);
    try {
      const r = await pontoRpc("ponto_entrar", { p_usuario: u, p_senha: document.getElementById("pSen").value });
      if (!r.ok) return pontoLogin(r.mensagem);
      entrou(r.token);
      if (!bioTem("ponto", u)) pontoAtualizar().catch(() => {});   // o convite pode ficar aberto: o ponto já fica pronto para funcionar sem internet
      pontoBio(u);
    } catch (e) { pontoLogin(e.message); }
  };
}

// Desvio em minutos para a jornada prevista, pelo relógio do servidor. Só para o lembrete na tela: quem decide é o servidor.
function pontoDesvio(tipo){
  const s = PONTO.sit, prev = s.jornada && s.jornada[tipo]; if (!prev) return null;
  const agora = pontoHora(Date.now() + PONTO.relogio), m = h => { const [a, b] = h.split(":").map(Number); return a * 60 + b; };
  const d = (m(agora) - m(prev) + 2160) % 1440 - 720;
  return { agora, prev, min: Math.abs(d), sit: Math.abs(d) <= s.tolerancia ? null : d < 0 ? "antecipado" : "atrasado" };
}
const pontoTempo = m => m >= 60 ? Math.floor(m / 60) + "h" + String(m % 60).padStart(2, "0") : m + (m === 1 ? " minuto" : " minutos");
function pontoLembrete(){
  const el = document.getElementById("pLembrete"); if (!el) return;
  const t = PONTO.sit.proximo, d = pontoDesvio(t);
  const h = !d || !d.sit || d.min > 240 ? "" : `<div class="alert amber" role="status" style="margin:0 0 12px"><b>${d.sit === "antecipado" ? "Ainda não está na hora" : "Você está fora do horário"}</b>Agora são ${d.agora}. ${PONTO_TIPOS[t]}: previsto para ${d.prev}, ${d.sit === "antecipado" ? "faltam" : "já passaram"} ${pontoTempo(d.min)}. Se registrar agora, você vai precisar dar ciente de um aviso.</div>`;
  if (el.innerHTML !== h && el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h; }
}

// As quatro marcações da jornada atual: o que já foi feito, o que vem agora e a hora prevista.
function pontoMarcos(s, grupos){
  const g = grupos[grupos.length - 1], hoje = pontoDia(Date.now() + PONTO.relogio);
  const atual = g && (s.proximo !== "entrada" || pontoDia(g.r[0].momento) === hoje) ? g.r : [];
  return `<ol class="marcos" aria-label="Marcações da jornada">${Object.keys(PONTO_TIPOS).map(t => { const r = atual.filter(x => x.tipo === t).pop(), prev = s.jornada && s.jornada[t];
    return `<li class="${r ? "feito" : t === s.proximo ? "agora" : ""}"><i>${ic(r ? "ok" : t)}</i><span>${PONTO_CURTO[t]}</span><b>${r ? pontoHora(r.momento) : "--:--"}</b>${!r && prev ? `<small>prev. ${prev}</small>` : ""}</li>`; }).join("")}</ol>`;
}

function pontoTela(){
  const s = PONTO.sit, frase = fraseDoDia(s.agora, fraseNumero(s)), regs = s.registros, ult = regs[regs.length - 1];
  const botao = t => `<button type="button" class="${t === s.proximo ? "primary p-grande" : "ghost p-peq"}" data-ponto="${t}">${ic(t)}${t === s.proximo ? "Registrar: " : ""}${PONTO_TIPOS[t]}</button>`;
  const grupos = []; regs.forEach(r => { let g = grupos.find(x => x.j === r.jornada); if (!g) grupos.push(g = { j: r.jornada, r: [] }); g.r.push(r); });
  pontoEl().innerHTML = `<section class="topo p-topo"><div class="dir-top"><div><div class="kicker">${ic("predio")}${esc(s.condominio)}</div><h1>Olá, ${esc(s.nome.split(" ")[0])}</h1></div><button class="ghost p-peq" id="pSair" type="button">Sair</button></div><figure class="p-frase"><blockquote>${esc(frase.texto)}</blockquote>${frase.autor ? `<figcaption>${esc(frase.autor)}</figcaption>` : ""}</figure><div class="mostrador" data-relogio="servidor"></div>
      <div id="pLocal"></div><div id="pLembrete"></div>${botao(s.proximo)}</section>
    <section class="card"><div id="pLeitura"></div>${pontoMarcos(s, grupos)}
      ${ult ? `<p class="lead">Último registro: <b>${PONTO_TIPOS[ult.tipo]}</b>, ${pontoDia(ult.momento)} às ${pontoHora(ult.momento)}.</p>` : `<p class="lead">Você ainda não tem registros.</p>`}
      ${s.jornada ? `<p class="muted">Sua jornada: ${["entrada", "almoco_saida", "almoco_volta", "saida"].filter(t => s.jornada[t]).map(t => `${PONTO_TIPOS[t].toLowerCase()} <b>${s.jornada[t]}</b>`).join(" · ")}</p>` : ""}
      <div class="p-outros"><span class="muted">Precisa registrar outra coisa?</span>${Object.keys(PONTO_TIPOS).filter(t => t !== s.proximo).map(botao).join("")}</div>
      <p class="muted">Esteja no posto e uniformizado. O app confere sua localização e registra a hora. Ligue a localização do celular e permita quando ele pedir.</p></section>
    <section class="card"><div class="kicker">Meus últimos 15 dias</div>${grupos.length ? grupos.reverse().map(g => `<div class="p-dia"><b>${pontoDia(g.r[0].momento)}</b><div>${g.r.map(r => `<span>${PONTO_TIPOS[r.tipo]} <b>${pontoHora(r.momento)}</b></span>`).join("")}</div></div>`).join("") : `<p class="muted">Seus registros vão aparecer aqui.</p>`}</section>
    <section class="card"><button class="ghost" id="pSenha" type="button" style="width:100%">${ic("chave")}Trocar minha senha</button><button class="ghost" id="pBio" type="button" style="width:100%;margin-top:10px" hidden></button></section>
    <section class="card"><details><summary>Como seus dados são usados</summary><p class="muted">A cada registro, a ARATAN guarda sua localização naquele momento, o horário e, se for o caso, o aviso de horário com o seu ciente, só para controlar a jornada e a presença no posto. A localização não é acompanhada fora do registro. Se você tentar registrar fora do posto, fica anotada a distância, sem o lugar. Só a diretoria acessa. Dúvidas ou correções: fale com a Gerência. Se o celular estiver sem internet, o registro fica guardado nele e é enviado depois, com essa informação. Se a hora do celular for mudada, isso também fica anotado.</p></details></section>`;
  const vez = PONTO.vez, rel = setInterval(() => vez === PONTO.vez && document.getElementById("pLembrete") ? pontoLembrete() : clearInterval(rel), 15000); pontoLembrete(); relogioTique(); localConferir(true);
  leituraAviso(document.getElementById("pLeitura"));
  pontoEl().querySelectorAll("[data-ponto]").forEach(b => b.onclick = () => pontoComecar(b.dataset.ponto));
  document.getElementById("pSenha").onclick = pontoSenha;
  bioAjuste(document.getElementById("pBio"), "ponto", () => PONTO.token, localStorage.getItem("ara_ponto_usu"), () => pontoBio("", true));
  document.getElementById("pSair").onclick = () => { pontoSair(); };
}
// Convite da biometria. Se a pessoa mudar de tela no meio, ele não atrapalha a tela nova.
function pontoBio(usuario, forcar){
  pontoParar(); const vez = PONTO.vez;
  bioConvidar(pontoEl(), "ponto", PONTO.token, usuario, () => { if (vez === PONTO.vez) pontoAbrir(); }, forcar);
}
function pontoSair(certeza){
  if (navigator.onLine === false && !certeza) {
    pontoParar();
    pontoEl().innerHTML = `<section class="hero"><h1>Quer mesmo sair?</h1><p class="lead">Você pode não conseguir entrar de novo agora. ${soPops() ? "Para continuar estudando os POPs" : "Para continuar registrando o ponto"}, fique conectado.</p><div class="row"><button class="primary" id="pFicar" type="button">Continuar conectado</button><button class="ghost" id="pSairJa" type="button">Sair mesmo assim</button></div></section>`;
    document.getElementById("pFicar").onclick = () => { PONTO.saindo = false; pontoAbrir(); }; document.getElementById("pSairJa").onclick = () => pontoSair(true); return;
  }
  PONTO.saindo = false; pontoEncerrar(PONTO.token); PONTO.token = ""; localStorage.removeItem("ara_ponto"); acessoMudou(); pontoLogin();
}

// Troca da própria senha. Vale também para a leitura de POPs e as regras do condomínio, que usam o mesmo login.
function pontoSenha(){
  pontoParar(); const vez = PONTO.vez;
  pontoEl().innerHTML = `<section class="hero"><div class="kicker">Meu acesso</div><h1>Trocar minha senha</h1><div class="rule"></div>
    <form id="pTroca" class="dir-form"><input type="text" autocomplete="username" value="${esc(localStorage.getItem("ara_ponto_usu") || "")}" hidden>
      <label>Senha atual<input id="pAtual" type="password" autocomplete="current-password" required></label>
      <label>Senha nova (mínimo de 6 caracteres)<input id="pNova" type="password" autocomplete="new-password" minlength="6" maxlength="60" required></label>
      <label>Repita a senha nova<input id="pNova2" type="password" autocomplete="new-password" required></label>
      <label class="l-check" style="display:flex;align-items:center;gap:8px"><input id="pVer" type="checkbox"> <span>Mostrar as senhas</span></label>
      <div id="pSenMsg" role="alert"></div>
      <button class="primary" id="pSalvar" type="submit">Salvar senha nova</button><button class="ghost" id="pVoltar" type="button">Voltar</button></form>
    <p class="muted">A senha é só sua: não passe para ninguém. Ela vale para o ponto, a leitura de POPs e as regras do condomínio.</p></section>`;
  const el = i => document.getElementById(i), msg = t => { el("pSenMsg").innerHTML = t ? `<div class="alert red" style="margin:0">${esc(t)}</div>` : ""; };
  el("pVoltar").onclick = pontoAbrir;
  el("pVer").onchange = () => ["pAtual", "pNova", "pNova2"].forEach(i => { el(i).type = el("pVer").checked ? "text" : "password"; });
  el("pTroca").onsubmit = async ev => {
    ev.preventDefault(); msg("");
    if (el("pNova").value !== el("pNova2").value) return msg("As duas senhas novas estão diferentes. Digite de novo.");
    const b = el("pSalvar"); b.disabled = true; b.textContent = "Salvando…";
    try {
      const r = await convRpc("ponto_trocar_senha", { p_token: PONTO.token, p_atual: el("pAtual").value, p_nova: el("pNova").value });
      if (vez !== PONTO.vez) return;
      if (r.erro === "sessao") return pontoSessaoCaiu();
      if (r.ok) {
        const bio = bioTem("ponto", localStorage.getItem("ara_ponto_usu")); if (bio) bioEsquecer("ponto");   // senha nova desliga a biometria no servidor
        pontoEl().innerHTML = `<section class="hero"><div class="alert green" role="status" style="margin:0"><b>Senha trocada</b>Use a senha nova a partir de agora. Se você estava com o app aberto em outro celular, ele vai pedir a senha nova.${bio ? " Por segurança, ative a biometria de novo no próximo passo." : ""}</div><div class="row"><button class="primary" id="pFim" type="button">${bio ? "Continuar" : "Voltar ao ponto"}</button></div></section>`;
        el("pFim").onclick = bio ? () => pontoBio("", true) : pontoAbrir; return;
      }
      msg(r.mensagem);
    } catch (e) { if (vez !== PONTO.vez) return; msg(e.codigo === "PGRST202" ? "A troca de senha ainda está sendo ativada. Sua senha continua a mesma. Tente mais tarde." : e instanceof TypeError ? "Sem internet. Verifique a conexão e tente de novo." : e.message); }
    b.disabled = false; b.textContent = "Salvar senha nova";
  };
}

function pontoErro(msg, denovo, local){
  pontoParar();
  pontoEl().innerHTML = `<section class="hero"><div class="alert red" role="alert" style="margin:0"><b>Ponto não registrado</b>${esc(msg)}${local ? localPassos(local) : ""}</div><div class="row"><button class="primary" id="pDeNovo" type="button">Tentar de novo</button><button class="ghost" id="pVoltar" type="button">Voltar</button></div><p class="muted">Se você está no posto e não consegue registrar, avise a Gerência agora para ela anotar seu horário.</p></section>`;
  document.getElementById("pDeNovo").onclick = denovo; document.getElementById("pVoltar").onclick = pontoAbrir;
}

// Lê o GPS por alguns segundos e fica com a leitura mais precisa. As leituras ajudam a notar GPS falso.
function pontoGps(ms){
  return new Promise((ok, falha) => {
    if (!navigator.geolocation) return falha(new Error("Este aparelho não informa a localização."));
    const l = []; let id, fim = false, dif = null, sinal = -Infinity, t3;
    const parar = () => { if (fim) return; fim = true; navigator.geolocation.clearWatch(id); clearTimeout(t1); clearTimeout(t2); clearTimeout(t3);
      if (!l.length) return falha(t3 ? Object.assign(new Error("A localização do celular parece desligada. Toque em Tentar de novo e ligue quando o celular pedir, ou siga este caminho:"), { local: "desligada" }) : new Error("Não consegui a localização. Ligue a localização do celular, vá para um lugar aberto e tente de novo."));
      const m = l.reduce((a, b) => b[2] < a[2] ? b : a); ok({ lat: m[0], lng: m[1], prec: m[2], leituras: l.slice(-60), dif, firme: pontoGpsFirme() }); };
    const t1 = setTimeout(() => { if (l.length) parar(); }, ms), t2 = setTimeout(parar, navigator.onLine === false ? 60000 : 25000);   // sem internet, o GPS demora mais para achar os satélites
    id = navigator.geolocation.watchPosition(p => { const c = p.coords; PONTO.sinais = [...(PONTO.sinais || []), [p.timestamp, performance.now()]].slice(-60); if (p.timestamp >= sinal) { sinal = p.timestamp; dif = Math.round(p.timestamp - Date.now()); } l.push([c.latitude, c.longitude, c.accuracy, c.altitude]); if (performance.now() - t0 > ms) parar(); },
      async e => {
        if (e.code === 2 && !t3 && !l.length) t3 = setTimeout(() => { if (!l.length) parar(); }, navigator.onLine === false ? 60000 : 8000);   // pode ser só demora: dá um tempo antes de desistir
        if (e.code !== 1 || fim) return;
        fim = true; navigator.geolocation.clearWatch(id); clearTimeout(t1); clearTimeout(t2); clearTimeout(t3);
        const local = await localMotivo(1);
        falha(Object.assign(new Error(local === "pedir" ? "O celular pediu a localização e ela não foi permitida. Toque em Tentar de novo e escolha Permitir." : local === "desligada" ? "A localização do celular parece desligada. Toque em Tentar de novo e ligue quando o celular pedir, ou siga este caminho:" : "A localização está bloqueada para o ponto. Libere por este caminho:"), { local }));
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
    const t0 = performance.now();
  });
}

// A hora do GPS só corrige o ponto se ela anda junto com o cronômetro. Uma leitura antiga, guardada pelo celular, fica parada e não serve.
function pontoGpsFirme(){
  const s = PONTO.sinais || [], b = s[s.length - 1]; if (!b) return false;
  return s.some(a => b[1] - a[1] >= 800 && b[1] - a[1] < 120000 && Math.abs((b[0] - a[0]) - (b[1] - a[1])) < 1500 && b[0] - a[0] >= 500);
}

async function pontoComecar(tipo){
  pontoParar(); PONTO.sinais = []; const vez = PONTO.vez;
  pontoEl().innerHTML = `<section class="hero p-espera">${pontoRadar}<div class="kicker">${PONTO_TIPOS[tipo]}</div><h1>Conferindo sua localização…</h1><p class="lead">Aguarde alguns segundos. Se o celular perguntar, permita a localização.</p></section>`;
  try {
    const g = await pontoGps(3000); if (vez !== PONTO.vez) return;
    let r;
    try { r = await pontoRpc("ponto_checar", { p_token: PONTO.token, p_tipo: tipo, p_lat: g.lat, p_lng: g.lng, p_precisao: g.prec }); }
    catch (e) { if (!e.semRede || !pontoCache()) throw e; r = pontoChecarLocal(tipo, g); }
    if (vez !== PONTO.vez) return;
    if (r.erro === "sessao") return pontoSessaoCaiu();
    if (!r.ok) return pontoErro(r.mensagem, () => pontoComecar(tipo));
    pontoConfirmar(tipo, r, g.leituras);
  } catch (e) { if (vez === PONTO.vez) pontoErro(e.message, () => pontoComecar(tipo), e.local); }
}

// Mesma conferência do servidor (ponto_conferir_local e ponto_avisar), com o posto, a jornada e os textos guardados no aparelho.
function pontoChecarLocal(tipo, g){
  const s = PONTO.sit, p = s.posto, d = distM(g.lat, g.lng, p.lat, p.lng), n = x => String(x).replace(".", ",");
  if (d > p.raio + g.prec || (g.prec <= 150 && d > p.raio)) return { ok: false, erro: "fora", mensagem: `Você está fora da área do ${s.condominio} (a cerca de ${d >= 1000 ? n((d / 1000).toFixed(1)) + " km" : Math.round(d) + " m"}). O ponto só pode ser registrado no posto.` };
  if (g.prec > 150) return { ok: false, erro: "impreciso", mensagem: `A localização do celular está imprecisa (margem de ${Math.round(g.prec)} m). Ligue a "localização precisa", vá para um lugar aberto do condomínio e tente de novo.` };
  const v = pontoDesvio(tipo), r = { ok: true, local: true, condominio: s.condominio };
  if (v && v.sit) {
    const de = { marcacao: { entrada: "a entrada", almoco_saida: "a saída para o almoço", almoco_volta: "a volta do almoço", saida: "a saída" }[tipo], hora: v.agora, previsto: v.prev, diferenca: pontoTempo(v.min) };
    r.aviso = { situacao: v.sit, texto: s.textos[(tipo === "entrada" || tipo === "almoco_volta" ? "inicio_" : "fim_") + v.sit].replace(/\{(marcacao|hora|previsto|diferenca)\}/g, (_, k) => de[k]) };
  }
  return r;
}
async function pontoGuardar(tipo, g, leituras, ciente){
  const c = pontoCache(); await relogioVigiar();
  await filaMetaGuardar("servidor", { url: SB_URL, chave: SB_KEY });
  // "prova": desde a última conversa com o servidor, nesta mesma página, relógio e cronômetro andaram juntos.
  const cron = performance.now(), a = RELOGIO.ancora, prova = !!a && Math.abs(Date.now() - a.hora - (cron - a.cron)) < RELOGIO_FOLGA;
  await filaGuardar({ numero: c.sit.numero, token: PONTO.token, pagina: RELOGIO.pagina, cron, dados: { prova, gps_firme: g.firme, chave: pontoChave(), tipo, em: new Date().toISOString(), relogio_ms: PONTO.relogio, visto: c.sit.agora, gps_dif_ms: g.dif,
    lat: g.lat, lng: g.lng, prec: g.prec, aparelho: pontoAparelho(), leituras: leituras.concat(g.leituras).slice(-60), ciente: ciente ? { texto: ciente.texto, motivo: ciente.motivo } : null } });
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  pontoSincronizar();
  return { ok: true, tipo, momento: new Date(Date.now() + PONTO.relogio).toISOString() };
}
const pontoChave = () => { const h = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, "0")).join(""); return h.replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-"); };

// Um toque de confirmação evita marcação errada, que não pode ser apagada.
// Fora do horário, o aviso aparece aqui e o registro só segue com o ciente. A hora gravada é sempre a real.
function pontoConfirmar(tipo, local, leituras){
  const a = local.aviso;
  if (a) {
    pontoEl().innerHTML = `<section class="hero"><div class="kicker">${ic(tipo)}${PONTO_TIPOS[tipo]}</div><h1>${a.situacao === "antecipado" ? "Ponto antecipado" : "Ponto atrasado"}</h1>
      <div class="alert red" role="alert" style="margin:12px 0"><b>Leia antes de registrar</b>${esc(a.texto)}</div>
      <label class="p-motivo">Quer explicar o motivo? (opcional)<textarea id="pMotivo" maxlength="300" rows="2" placeholder="Ex.: o ônibus atrasou"></textarea></label>
      <label class="l-check"><input type="checkbox" id="pCiente"> <span>Estou ciente de que estou registrando o ponto ${a.situacao === "antecipado" ? "antes" : "depois"} do horário e li o aviso acima.</span></label>
      <div class="row"><button class="primary p-grande" id="pOk" type="button" disabled>Dar ciente e registrar ${PONTO_TIPOS[tipo].toLowerCase()}</button><button class="ghost" id="pCancel" type="button">Voltar sem registrar</button></div>
      <p class="muted">Este aviso, o seu ciente e o motivo ficam gravados. O horário registrado é sempre o real.</p></section>`;
    const c = document.getElementById("pCiente"), ok = document.getElementById("pOk"); c.onchange = () => { ok.disabled = !c.checked; };
    ok.onclick = () => pontoEnviar(tipo, leituras, { aviso: a.id, texto: a.texto, motivo: document.getElementById("pMotivo").value }, local.local);
    document.getElementById("pCancel").onclick = pontoAbrir; window.scrollTo(0, 0); return;
  }
  pontoEl().innerHTML = `<section class="hero"><div class="kicker">${ic(tipo)}${PONTO_TIPOS[tipo]}</div><h1>Confirma o registro?</h1><p class="lead">${ic("local")}Você está no ${esc(local.condominio)}. Sua localização e a hora vão ser registradas agora.</p>
    <div class="row"><button class="primary p-grande" id="pOk" type="button">Registrar ${PONTO_TIPOS[tipo].toLowerCase()}</button><button class="ghost" id="pCancel" type="button">Cancelar</button></div></section>`;
  document.getElementById("pOk").onclick = () => pontoEnviar(tipo, leituras, null, local.local);
  document.getElementById("pCancel").onclick = pontoAbrir;
}

async function pontoEnviar(tipo, leituras, ciente, local){
  pontoParar(); const vez = PONTO.vez;
  pontoEl().innerHTML = `<section class="hero p-espera">${pontoRadar}<div class="kicker">${PONTO_TIPOS[tipo]}</div><h1>Registrando…</h1><p class="lead">Não feche esta tela.</p></section>`;
  const enviar = async () => {
    const g = await pontoGps(2500);
    // Ponto guardado vai antes, para a ordem das marcações ficar certa.
    if (!local && (await pontoGuardados()).some(filaFalta)) local = (await filaEnviar()).faltam > 0;
    if (!local) try { return await pontoRpc("ponto_registrar", { ...(ciente ? { p_ciente: ciente } : {}), p_token: PONTO.token, p_tipo: tipo, p_lat: g.lat, p_lng: g.lng, p_precisao: g.prec, p_aparelho: pontoAparelho(), p_leituras: leituras.concat(g.leituras).slice(-60) }); }
    catch (e) { if (!e.semRede || !pontoCache()) throw e; }
    const r = pontoChecarLocal(tipo, g);
    return !r.ok ? r : r.aviso && !ciente ? { ...r, ok: false, erro: "ciente" } : pontoGuardar(tipo, g, leituras, ciente);
  };
  try {
    const r = await enviar(); if (vez !== PONTO.vez) return;
    if (r.erro === "sessao") return pontoSessaoCaiu();
    if (r.erro === "ciente") return pontoConfirmar(tipo, r, leituras);   // passou da tolerância enquanto confirmava
    if (!r.ok) return pontoErro(r.mensagem, () => pontoComecar(tipo));
    pontoEl().innerHTML = `<section class="hero" role="status">${pontoFeito}<h1 style="text-align:center">${r.repetido ? "Já estava registrado" : "Ponto registrado"}</h1><p class="lead" style="text-align:center"><b>${PONTO_TIPOS[r.tipo]}</b> · ${pontoDia(r.momento)} às <b>${pontoHora(r.momento)}</b>${r.id ? `<br>Registro nº ${r.id}` : ""}</p><div id="pLeitura"></div><button class="primary p-grande" id="pFim" type="button">Concluir</button></section>`;
    document.getElementById("pFim").onclick = pontoAbrir; leituraAviso(document.getElementById("pLeitura"));
  } catch (e) { if (vez === PONTO.vez) pontoErro(e.message, () => pontoEnviar(tipo, leituras, ciente, local), e.local); }
}
