// Ponto do colaborador: login próprio, confere a localização, tira a selfie na hora e registra.
// Quem decide é o servidor (supabase-ponto.sql): área do condomínio, hora e vínculo com o posto.
const PONTO_TIPOS = { entrada: "Entrada", almoco_saida: "Saída para o almoço", almoco_volta: "Volta do almoço", saida: "Saída" };
const PONTO_ICONES = { entrada: "🟢", almoco_saida: "🍽️", almoco_volta: "↩️", saida: "🔴" };
const PONTO = { token: localStorage.getItem("ara_ponto") || "", sit: null, stream: null, vez: 0 };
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
function pontoParar(){ PONTO.vez++; if (PONTO.stream) { PONTO.stream.getTracks().forEach(t => t.stop()); PONTO.stream = null; } }
function pontoSessaoCaiu(){ PONTO.token = ""; localStorage.removeItem("ara_ponto"); pontoLogin("Seu acesso expirou. Entre de novo."); }

async function pontoAbrir(){
  pontoParar();
  if (!PONTO.token) return pontoLogin();
  pontoEl().innerHTML = `<section class="hero">Carregando seu ponto…</section>`;
  const vez = PONTO.vez;
  try {
    const s = await pontoRpc("ponto_situacao", { p_token: PONTO.token });
    if (vez !== PONTO.vez) return;
    if (!s.ok) return pontoSessaoCaiu();
    PONTO.sit = s; pontoTela();
  } catch (e) { if (vez === PONTO.vez) pontoErro(e.message, pontoAbrir); }
}

function pontoLogin(msg){
  pontoEl().innerHTML = `<section class="hero"><div class="kicker">Ponto do colaborador</div><h1>Entre para registrar seu ponto</h1><div class="rule"></div>
    ${msg ? `<div class="alert amber" style="margin:0 0 12px">${esc(msg)}</div>` : ""}
    <form id="pLogin" class="dir-form"><label>Usuário<input id="pUsu" autocomplete="username" autocapitalize="none" required value="${esc(localStorage.getItem("ara_ponto_usu") || "")}"></label>
      <label>Senha<input id="pSen" type="password" autocomplete="current-password" required></label>
      <button class="primary" id="pEntrar" type="submit">Entrar</button></form>
    <p class="muted">O usuário e a senha são criados pela diretoria. Esqueceu? Peça uma senha nova à Gerência.</p></section>`;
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

function pontoTela(){
  const s = PONTO.sit, regs = s.registros, ult = regs[regs.length - 1];
  const botao = t => `<button type="button" class="${t === s.proximo ? "primary p-grande" : "ghost p-peq"}" data-ponto="${t}">${PONTO_ICONES[t]} ${t === s.proximo ? "Registrar: " : ""}${PONTO_TIPOS[t]}</button>`;
  const grupos = []; regs.forEach(r => { let g = grupos.find(x => x.j === r.jornada); if (!g) grupos.push(g = { j: r.jornada, r: [] }); g.r.push(r); });
  pontoEl().innerHTML = `<section class="hero"><div class="dir-top"><div><div class="kicker">Ponto · ${esc(s.condominio)}</div><h1>Olá, ${esc(s.nome.split(" ")[0])}</h1></div><button class="ghost p-peq" id="pSair" type="button">Sair</button></div><div class="rule"></div>
      ${ult ? `<p class="lead">Último registro: <b>${PONTO_TIPOS[ult.tipo]}</b>, ${pontoDia(ult.momento)} às ${pontoHora(ult.momento)}.</p>` : `<p class="lead">Você ainda não tem registros.</p>`}
      ${botao(s.proximo)}
      <div class="p-outros"><span class="muted">Precisa registrar outra coisa?</span>${Object.keys(PONTO_TIPOS).filter(t => t !== s.proximo).map(botao).join("")}</div>
      <p class="muted">Esteja no posto e uniformizado. O app confere sua localização, tira a selfie e registra a hora. Ligue a localização do celular e permita a câmera quando ele pedir.</p></section>
    <section class="card"><div class="kicker">Meus últimos 15 dias</div>${grupos.length ? grupos.reverse().map(g => `<div class="p-dia"><b>${pontoDia(g.r[0].momento)}</b><div>${g.r.map(r => `<span>${PONTO_TIPOS[r.tipo]} <b>${pontoHora(r.momento)}</b></span>`).join("")}</div></div>`).join("") : `<p class="muted">Seus registros vão aparecer aqui.</p>`}</section>
    <section class="card"><details><summary>Como seus dados são usados</summary><p class="muted">A cada registro, a ARATAN guarda sua selfie, sua localização naquele momento e o horário, só para controlar a jornada e a presença no posto. A localização não é acompanhada fora do registro. Se você tentar registrar fora do posto, fica anotada a distância, sem o lugar. Só a diretoria acessa. Dúvidas ou correções: fale com a Gerência.</p></details></section>`;
  pontoEl().querySelectorAll("[data-ponto]").forEach(b => b.onclick = () => pontoComecar(b.dataset.ponto));
  document.getElementById("pSair").onclick = () => { pontoRpc("ponto_sair", { p_token: PONTO.token }).catch(() => {}); PONTO.token = ""; localStorage.removeItem("ara_ponto"); pontoLogin(); };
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
  pontoEl().innerHTML = `<section class="hero"><div class="kicker">${PONTO_TIPOS[tipo]}</div><h1>Conferindo sua localização…</h1><p class="lead">Aguarde alguns segundos. Se o celular perguntar, permita a localização.</p></section>`;
  try {
    const g = await pontoGps(3000); if (vez !== PONTO.vez) return;
    const r = await pontoRpc("ponto_checar", { p_token: PONTO.token, p_tipo: tipo, p_lat: g.lat, p_lng: g.lng, p_precisao: g.prec });
    if (vez !== PONTO.vez) return;
    if (r.erro === "sessao") return pontoSessaoCaiu();
    if (!r.ok) return pontoErro(r.mensagem, () => pontoComecar(tipo));
    await pontoCamera(tipo, r, g.leituras);
  } catch (e) { if (vez === PONTO.vez) pontoErro(e.message, () => pontoComecar(tipo)); }
}

async function pontoCamera(tipo, local, leituras){
  const vez = PONTO.vez;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error("Este navegador não abre a câmera. Abra o link no Chrome.");
  let st;
  try { st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false }); }
  catch (e) { throw new Error(e.name === "NotAllowedError" ? "A câmera está bloqueada. Toque no cadeado ao lado do endereço do site, em Permissões, e permita a Câmera." : "Não consegui abrir a câmera. Feche outros aplicativos que usam a câmera e tente de novo."); }
  if (vez !== PONTO.vez) return st.getTracks().forEach(t => t.stop());
  PONTO.stream = st;
  pontoEl().innerHTML = `<section class="hero"><div class="kicker">${PONTO_TIPOS[tipo]}</div><h1>Agora, a selfie</h1><p class="lead">✅ Você está no ${esc(local.condominio)}. Mostre o rosto e o uniforme, com o posto ao fundo.</p>
    <div class="p-cam"><video id="pVid" autoplay playsinline muted></video><img id="pImg" class="hidden" alt="Sua selfie"></div>
    <div class="row" id="pAcoes"><button class="primary p-grande" id="pFoto" type="button">📸 Tirar selfie</button><button class="ghost" id="pCancel" type="button">Cancelar</button></div></section>`;
  const v = document.getElementById("pVid"), img = document.getElementById("pImg"), ac = document.getElementById("pAcoes"); v.srcObject = st;
  const tirar = ac.innerHTML;
  const ligar = () => {
    document.getElementById("pCancel").onclick = pontoAbrir;
    document.getElementById("pFoto").onclick = () => {
      if (!v.videoWidth) return;
      const k = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight)), cv = document.createElement("canvas");
      cv.width = Math.round(v.videoWidth * k); cv.height = Math.round(v.videoHeight * k); cv.getContext("2d").drawImage(v, 0, 0, cv.width, cv.height);
      let q = .65, url = cv.toDataURL("image/jpeg", q); while (url.length > 130000 && q > .25) { q -= .1; url = cv.toDataURL("image/jpeg", q); }
      img.src = url; img.classList.remove("hidden"); v.classList.add("hidden");
      ac.innerHTML = `<button class="primary p-grande" id="pOk" type="button">✅ Registrar ${PONTO_TIPOS[tipo].toLowerCase()}</button><button class="ghost" id="pOutra" type="button">Tirar outra</button>`;
      document.getElementById("pOutra").onclick = () => { img.classList.add("hidden"); v.classList.remove("hidden"); ac.innerHTML = tirar; ligar(); };
      document.getElementById("pOk").onclick = () => pontoEnviar(tipo, url.split(",")[1], leituras);
    };
  };
  ligar();
}

async function pontoEnviar(tipo, foto, leituras){
  pontoParar(); const vez = PONTO.vez;
  pontoEl().innerHTML = `<section class="hero"><div class="kicker">${PONTO_TIPOS[tipo]}</div><h1>Registrando…</h1><p class="lead">Não feche esta tela.</p></section>`;
  const enviar = async () => {
    const g = await pontoGps(2500);
    return pontoRpc("ponto_registrar", { p_token: PONTO.token, p_tipo: tipo, p_lat: g.lat, p_lng: g.lng, p_precisao: g.prec, p_foto: foto, p_aparelho: pontoAparelho(), p_leituras: leituras.concat(g.leituras).slice(-60) });
  };
  try {
    const r = await enviar(); if (vez !== PONTO.vez) return;
    if (r.erro === "sessao") return pontoSessaoCaiu();
    if (!r.ok) return pontoErro(r.mensagem, () => pontoComecar(tipo));
    pontoEl().innerHTML = `<section class="hero" role="status"><div class="p-ok">✅</div><h1 style="text-align:center">${r.repetido ? "Já estava registrado" : "Ponto registrado"}</h1><p class="lead" style="text-align:center"><b>${PONTO_TIPOS[r.tipo]}</b> · ${pontoDia(r.momento)} às <b>${pontoHora(r.momento)}</b><br>Registro nº ${r.id}</p><button class="primary p-grande" id="pFim" type="button">Concluir</button></section>`;
    document.getElementById("pFim").onclick = pontoAbrir;
  } catch (e) { if (vez === PONTO.vez) pontoErro(e.message, () => pontoEnviar(tipo, foto, leituras)); }   // sem internet: reaproveita a selfie
}
