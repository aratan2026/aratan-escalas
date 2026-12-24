// Ponto do colaborador: login próprio, confere a localização no posto e registra.
// Quem decide é o servidor (supabase-ponto.sql): área do condomínio, hora e vínculo com o posto.
const PONTO_TIPOS = { entrada: "Entrada", almoco_saida: "Saída para o almoço", almoco_volta: "Volta do almoço", saida: "Saída" };
const PONTO_CURTO = { entrada: "Entrada", almoco_saida: "Almoço", almoco_volta: "Volta", saida: "Saída" };
const pontoFeito = `<svg class="p-ok" viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="36"/><path d="M25 41.5 36 52l20-23"/></svg>`;
const pontoRadar = `<div class="radar" aria-hidden="true"><i></i><i></i><i></i>${ic("local")}</div>`;
const PONTO = { token: localStorage.getItem("ara_ponto") || "", sit: null, vez: 0, destino: "ponto" };
const pontoEl = () => document.getElementById("ponto");
const pontoHora = iso => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const pontoDia = iso => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short", day: "2-digit", month: "2-digit" });
function pontoAparelho(){ let a = localStorage.getItem("ara_aparelho"); if (!a) { a = [...crypto.getRandomValues(new Uint8Array(8))].map(x => x.toString(16).padStart(2, "0")).join(""); localStorage.setItem("ara_aparelho", a); } return a; }

async function pontoRpc(fn, args){
  try { return await convRpc(fn, args); }
  catch (e) {
    if (e.codigo === "PGRST202") throw new Error("O ponto ainda está sendo ativado pela diretoria. Tente mais tarde.");
    if (e instanceof TypeError) throw new Error("Sem internet. O ponto só é registrado com internet: verifique a conexão e tente de novo.");
    throw e;
  }
}
function pontoParar(){ PONTO.vez++; }
function pontoSessaoCaiu(){ PONTO.token = ""; localStorage.removeItem("ara_ponto"); pontoLogin("Seu acesso expirou. Entre de novo."); }

async function pontoAbrir(){
  if (PONTO.destino === "leitura") return leituraAbrir();
  pontoParar();
  if (!PONTO.token) return pontoLogin();
  pontoEl().innerHTML = `<section class="hero">Carregando seu ponto…</section>`;
  const vez = PONTO.vez;
  try {
    const s = await pontoRpc("ponto_situacao", { p_token: PONTO.token });
    if (vez !== PONTO.vez) return;
    if (!s.ok) return pontoSessaoCaiu();
    PONTO.sit = s; PONTO.relogio = s.agora ? new Date(s.agora) - Date.now() : 0; pontoTela();
  } catch (e) { if (vez === PONTO.vez) pontoErro(e.message, pontoAbrir); }
}

function pontoLogin(msg){
  const ler = PONTO.destino === "leitura"; leituraParar();
  pontoEl().innerHTML = `<section class="hero"><div class="kicker">${ler ? "POP do dia" : "Ponto do colaborador"}</div><h1>${ler ? "Entre para ler o POP de hoje" : "Entre para registrar seu ponto"}</h1><div class="rule"></div>
    ${msg ? `<div class="alert amber" style="margin:0 0 12px">${esc(msg)}</div>` : ""}
    <form id="pLogin" class="dir-form"><label>Usuário<input id="pUsu" autocomplete="username" autocapitalize="none" required value="${esc(localStorage.getItem("ara_ponto_usu") || "")}"></label>
      <label>Senha<input id="pSen" type="password" autocomplete="current-password" required></label>
      <button class="primary" id="pEntrar" type="submit">Entrar</button></form>
    <p class="muted">${ler ? "É o mesmo usuário e senha do ponto. " : ""}O usuário e a senha são criados pela diretoria. Depois de entrar no ponto, você pode trocar a senha. Esqueceu? Peça uma nova à Gerência.</p></section>`;
  document.getElementById("pLogin").onsubmit = async ev => {
    ev.preventDefault();
    const b = document.getElementById("pEntrar"), u = document.getElementById("pUsu").value.trim(); b.disabled = true; b.textContent = "Entrando…";
    localStorage.setItem("ara_ponto_usu", u);
    try {
      const r = await pontoRpc("ponto_entrar", { p_usuario: u, p_senha: document.getElementById("pSen").value });
      if (!r.ok) return pontoLogin(r.mensagem);
      PONTO.token = r.token; localStorage.setItem("ara_ponto", r.token); pontoAbrir();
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
      <div id="pLembrete"></div>${botao(s.proximo)}</section>
    <section class="card"><div id="pLeitura"></div>${pontoMarcos(s, grupos)}
      ${ult ? `<p class="lead">Último registro: <b>${PONTO_TIPOS[ult.tipo]}</b>, ${pontoDia(ult.momento)} às ${pontoHora(ult.momento)}.</p>` : `<p class="lead">Você ainda não tem registros.</p>`}
      ${s.jornada ? `<p class="muted">Sua jornada: ${["entrada", "almoco_saida", "almoco_volta", "saida"].filter(t => s.jornada[t]).map(t => `${PONTO_TIPOS[t].toLowerCase()} <b>${s.jornada[t]}</b>`).join(" · ")}</p>` : ""}
      <div class="p-outros"><span class="muted">Precisa registrar outra coisa?</span>${Object.keys(PONTO_TIPOS).filter(t => t !== s.proximo).map(botao).join("")}</div>
      <p class="muted">Esteja no posto e uniformizado. O app confere sua localização e registra a hora. Ligue a localização do celular e permita quando ele pedir.</p></section>
    <section class="card"><div class="kicker">Meus últimos 15 dias</div>${grupos.length ? grupos.reverse().map(g => `<div class="p-dia"><b>${pontoDia(g.r[0].momento)}</b><div>${g.r.map(r => `<span>${PONTO_TIPOS[r.tipo]} <b>${pontoHora(r.momento)}</b></span>`).join("")}</div></div>`).join("") : `<p class="muted">Seus registros vão aparecer aqui.</p>`}</section>
    <section class="card"><button class="ghost" id="pSenha" type="button" style="width:100%">${ic("chave")}Trocar minha senha</button></section>
    <section class="card"><details><summary>Como seus dados são usados</summary><p class="muted">A cada registro, a ARATAN guarda sua localização naquele momento, o horário e, se for o caso, o aviso de horário com o seu ciente, só para controlar a jornada e a presença no posto. A localização não é acompanhada fora do registro. Se você tentar registrar fora do posto, fica anotada a distância, sem o lugar. Só a diretoria acessa. Dúvidas ou correções: fale com a Gerência.</p></details></section>`;
  const vez = PONTO.vez, rel = setInterval(() => vez === PONTO.vez && document.getElementById("pLembrete") ? pontoLembrete() : clearInterval(rel), 15000); pontoLembrete(); relogioTique();
  leituraAviso(document.getElementById("pLeitura"));
  pontoEl().querySelectorAll("[data-ponto]").forEach(b => b.onclick = () => pontoComecar(b.dataset.ponto));
  document.getElementById("pSenha").onclick = pontoSenha;
  document.getElementById("pSair").onclick = () => { pontoRpc("ponto_sair", { p_token: PONTO.token }).catch(() => {}); PONTO.token = ""; localStorage.removeItem("ara_ponto"); pontoLogin(); };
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
        pontoEl().innerHTML = `<section class="hero"><div class="alert green" role="status" style="margin:0"><b>Senha trocada</b>Use a senha nova a partir de agora. Se você estava com o app aberto em outro celular, ele vai pedir a senha nova.</div><div class="row"><button class="primary" id="pFim" type="button">Voltar ao ponto</button></div></section>`;
        el("pFim").onclick = pontoAbrir; return;
      }
      msg(r.mensagem);
    } catch (e) { if (vez !== PONTO.vez) return; msg(e.codigo === "PGRST202" ? "A troca de senha ainda está sendo ativada. Sua senha continua a mesma. Tente mais tarde." : e instanceof TypeError ? "Sem internet. Verifique a conexão e tente de novo." : e.message); }
    b.disabled = false; b.textContent = "Salvar senha nova";
  };
}

function pontoErro(msg, denovo){
  pontoParar();
  pontoEl().innerHTML = `<section class="hero"><div class="alert red" role="alert" style="margin:0"><b>Ponto não registrado</b>${esc(msg)}</div><div class="row"><button class="primary" id="pDeNovo" type="button">Tentar de novo</button><button class="ghost" id="pVoltar" type="button">Voltar</button></div><p class="muted">Se você está no posto e não consegue registrar, avise a Gerência agora para ela anotar seu horário.</p></section>`;
  document.getElementById("pDeNovo").onclick = denovo; document.getElementById("pVoltar").onclick = pontoAbrir;
}

// Lê o GPS por alguns segundos e fica com a leitura mais precisa. As leituras ajudam a notar GPS falso.
function pontoGps(ms){
  return new Promise((ok, falha) => {
    if (!navigator.geolocation) return falha(new Error("Este aparelho não informa a localização."));
    const l = []; let id, fim = false;
    const parar = () => { if (fim) return; fim = true; navigator.geolocation.clearWatch(id); clearTimeout(t1); clearTimeout(t2);
      if (!l.length) return falha(new Error("Não consegui a localização. Ligue a localização do celular, vá para um lugar aberto e tente de novo."));
      const m = l.reduce((a, b) => b[2] < a[2] ? b : a); ok({ lat: m[0], lng: m[1], prec: m[2], leituras: l.slice(-60) }); };
    const t1 = setTimeout(() => { if (l.length) parar(); }, ms), t2 = setTimeout(parar, 25000);
    id = navigator.geolocation.watchPosition(p => { const c = p.coords; l.push([c.latitude, c.longitude, c.accuracy, c.altitude]); if (performance.now() - t0 > ms) parar(); },
      e => { if (e.code === 1) { fim = true; navigator.geolocation.clearWatch(id); clearTimeout(t1); clearTimeout(t2); falha(new Error("A localização está bloqueada. Toque no cadeado ao lado do endereço do site, em Permissões, e permita a Localização.")); } },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
    const t0 = performance.now();
  });
}

async function pontoComecar(tipo){
  pontoParar(); const vez = PONTO.vez;
  pontoEl().innerHTML = `<section class="hero p-espera">${pontoRadar}<div class="kicker">${PONTO_TIPOS[tipo]}</div><h1>Conferindo sua localização…</h1><p class="lead">Aguarde alguns segundos. Se o celular perguntar, permita a localização.</p></section>`;
  try {
    const g = await pontoGps(3000); if (vez !== PONTO.vez) return;
    const r = await pontoRpc("ponto_checar", { p_token: PONTO.token, p_tipo: tipo, p_lat: g.lat, p_lng: g.lng, p_precisao: g.prec });
    if (vez !== PONTO.vez) return;
    if (r.erro === "sessao") return pontoSessaoCaiu();
    if (!r.ok) return pontoErro(r.mensagem, () => pontoComecar(tipo));
    pontoConfirmar(tipo, r, g.leituras);
  } catch (e) { if (vez === PONTO.vez) pontoErro(e.message, () => pontoComecar(tipo)); }
}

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
    ok.onclick = () => pontoEnviar(tipo, leituras, { aviso: a.id, motivo: document.getElementById("pMotivo").value });
    document.getElementById("pCancel").onclick = pontoAbrir; window.scrollTo(0, 0); return;
  }
  pontoEl().innerHTML = `<section class="hero"><div class="kicker">${ic(tipo)}${PONTO_TIPOS[tipo]}</div><h1>Confirma o registro?</h1><p class="lead">${ic("local")}Você está no ${esc(local.condominio)}. Sua localização e a hora vão ser registradas agora.</p>
    <div class="row"><button class="primary p-grande" id="pOk" type="button">Registrar ${PONTO_TIPOS[tipo].toLowerCase()}</button><button class="ghost" id="pCancel" type="button">Cancelar</button></div></section>`;
  document.getElementById("pOk").onclick = () => pontoEnviar(tipo, leituras);
  document.getElementById("pCancel").onclick = pontoAbrir;
}

async function pontoEnviar(tipo, leituras, ciente){
  pontoParar(); const vez = PONTO.vez;
  pontoEl().innerHTML = `<section class="hero p-espera">${pontoRadar}<div class="kicker">${PONTO_TIPOS[tipo]}</div><h1>Registrando…</h1><p class="lead">Não feche esta tela.</p></section>`;
  const enviar = async () => {
    const g = await pontoGps(2500);
    return pontoRpc("ponto_registrar", { ...(ciente ? { p_ciente: ciente } : {}), p_token: PONTO.token, p_tipo: tipo, p_lat: g.lat, p_lng: g.lng, p_precisao: g.prec, p_aparelho: pontoAparelho(), p_leituras: leituras.concat(g.leituras).slice(-60) });
  };
  try {
    const r = await enviar(); if (vez !== PONTO.vez) return;
    if (r.erro === "sessao") return pontoSessaoCaiu();
    if (r.erro === "ciente") return pontoConfirmar(tipo, r, leituras);   // passou da tolerância enquanto confirmava
    if (!r.ok) return pontoErro(r.mensagem, () => pontoComecar(tipo));
    pontoEl().innerHTML = `<section class="hero" role="status">${pontoFeito}<h1 style="text-align:center">${r.repetido ? "Já estava registrado" : "Ponto registrado"}</h1><p class="lead" style="text-align:center"><b>${PONTO_TIPOS[r.tipo]}</b> · ${pontoDia(r.momento)} às <b>${pontoHora(r.momento)}</b><br>Registro nº ${r.id}</p><div id="pLeitura"></div><button class="primary p-grande" id="pFim" type="button">Concluir</button></section>`;
    document.getElementById("pFim").onclick = pontoAbrir; leituraAviso(document.getElementById("pLeitura"));
  } catch (e) { if (vez === PONTO.vez) pontoErro(e.message, () => pontoEnviar(tipo, leituras, ciente)); }
}
