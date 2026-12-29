// Convenções por condomínio no link do GitHub (sem servidor e sem IA):
// o colaborador entra com o MESMO login do ponto; o servidor sabe o condomínio do cadastro dele
// (função pops_minhas_regras) e o app mostra, junto do POP, os artigos da convenção, do regimento
// e do Regulamento ARATAN. Enquanto o banco não tiver essa função, vale o antigo código da equipe.
// A chave abaixo é a chave PUBLICÁVEL do Supabase (feita para ficar no navegador).
// Os dados só saem pelas funções pops_condominios / pops_trechos, que conferem o código.
const SB_URL = "__SB_URL__";
const SB_KEY = "__SB_KEY__";
const TIPOS_DOC = { convencao: "Convenção do condomínio", regimento: "Regimento interno do condomínio", regulamento: "Regulamento Interno da ARATAN" };
const CONV = { modo: "", login: null, codigo: localStorage.getItem("ara_codigo") || "", condos: null, condo: null, dist: null, trechos: null, gps: "", erro: "", carregando: false };

// O que a pessoa consulta fica guardado no aparelho e reaparece sem internet, com a hora da cópia em "copia". Só vale para o mesmo acesso e some ao sair.
const CONV_COPIA = ["pops_minhas_regras", "leitura_situacao", "leitura_guardar", "prova_ranking", "prof_listar", "pops_leituras_minhas"];
async function convRpc(fn, args, sair, chave){
  if (!CONV_COPIA.includes(fn) || !args.p_token) return convPedir(fn, args, sair, chave);
  let t;
  try {
    if (navigator.onLine === false) throw new TypeError("sem rede");
    const r = await Promise.race([convPedir(fn, args), new Promise((_, falha) => { t = setTimeout(() => falha(new TypeError("demorou")), 10000); })]);
    if (r && r.ok && args.p_token === convToken()) filaMetaGuardar("copia:" + fn, { token: args.p_token, em: Date.now(), r }).catch(() => {});
    return r;
  } catch (e) {
    if (!(e instanceof TypeError) && !(e.status >= 500)) throw e;
    const c = await filaMeta("copia:" + fn).catch(() => null);
    if (c && c.token === args.p_token) return { ...c.r, copia: c.em };
    throw e;
  } finally { clearTimeout(t); }
}
const convCopiaTxt = r => r && r.copia ? `<div class="alert amber" style="margin:0 0 12px"><b>Sem internet</b>Esta é a cópia de ${pontoDia(r.copia)}, às ${pontoHora(r.copia)}.</div>` : "";
const convApagarCopias = () => filaOp("meta", "readwrite", l => l.delete(COPIAS())).catch(() => {});
// Com internet, busca por trás o que falta ou está velho, para as telas abrirem sem conexão.
async function convPreparar(){
  const token = convToken(); if (!token || navigator.onLine === false) return;
  for (const fn of soPops() ? ["pops_leituras_minhas"] : CONV_COPIA) {
    const c = await filaMeta("copia:" + fn).catch(() => null), h = { pops_minhas_regras: 12, prof_listar: 12, prova_ranking: 3 }[fn] || 0;
    if (!c || c.token !== token || Date.now() - c.em > h * 36e5) try { await convRpc(fn, { p_token: token }); } catch (e) {}
  }
}

// "sair": o pedido termina mesmo se a tela fechar no meio. "chave": acesso da diretoria.
async function convPedir(fn, args, sair, chave){
  if (!chave && TRAVA_FNS.test(fn) && acessoDiretoria() && (travaLigada() || !args.p_token)) chave = await acessoChaveDir();
  const r = await fetch(SB_URL + "/rest/v1/rpc/" + fn, { method: "POST", headers: { apikey: SB_KEY, "Content-Type": "application/json", ...(chave ? { Authorization: "Bearer " + chave } : {}) }, body: JSON.stringify(args), keepalive: !!sair });
  const j = await r.json().catch(() => null);
  if (!r.ok) { const e = new Error((j && j.message) || ("Erro " + r.status)); e.codigo = j && j.code; e.status = r.status; throw e; }
  return j;
}
function distM(a, b, c, d){ const R = 6371000, t = x => x * Math.PI / 180; const h = Math.sin(t(c - a) / 2) ** 2 + Math.cos(t(a)) * Math.cos(t(c)) * Math.sin(t(d - b) / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); }

async function convEscolher(condo, dist){
  CONV.condo = condo; CONV.dist = dist == null ? null : dist; CONV.trechos = null;
  if (condo) { localStorage.setItem("ara_condo", condo.id); if (!localStorage.getItem("ara_emp") || localStorage.getItem("ara_emp_auto") === "1") { localStorage.setItem("ara_emp", condo.nome); localStorage.setItem("ara_emp_auto", "1"); } }
  convPintar();
  try { CONV.trechos = await convRpc("pops_trechos", { p_codigo: CONV.codigo, p_condominio: condo ? condo.id : null }); }
  catch (e) { CONV.erro = "Não consegui carregar os documentos: " + e.message; }
  convPintar();
  if (window.__ultimoResultado && $("#out").innerHTML) render();
}

function convGps(){
  if (!navigator.geolocation) { CONV.gps = "Este aparelho não informa a localização. Escolha o condomínio na lista."; return convPintar(); }
  CONV.gps = "Procurando sua localização…"; convPintar();
  navigator.geolocation.getCurrentPosition(p => {
    const { latitude: la, longitude: lo, accuracy } = p.coords;
    const cands = (CONV.condos || []).filter(c => c.latitude != null).map(c => ({ c, d: distM(la, lo, c.latitude, c.longitude) })).sort((a, b) => a.d - b.d);
    const perto = cands.find(x => x.d <= (x.c.raio_m || 300) + Math.min(accuracy || 0, 200));
    if (perto) { CONV.gps = ""; convEscolher(perto.c, perto.d); }
    else { CONV.gps = cands.length ? "Você não está dentro de nenhum condomínio cadastrado (o mais perto é " + cands[0].c.nome + ", a " + (cands[0].d >= 1000 ? (cands[0].d / 1000).toFixed(1) + " km" : Math.round(cands[0].d) + " m") + "). Escolha na lista." : "Nenhum condomínio tem localização cadastrada ainda. Escolha na lista."; convPintar(); if (!CONV.trechos) convEscolher(null); }
  }, () => { CONV.gps = "Localização não permitida. Escolha o condomínio na lista (ou permita a localização no navegador)."; convPintar(); if (!CONV.trechos) convEscolher(null); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
}

function convToken(){ return (typeof PONTO !== "undefined" && PONTO.token) || localStorage.getItem("ara_ponto") || ""; }
function convLimparLogin(){ PONTO.token = ""; localStorage.removeItem("ara_ponto"); convApagarCopias(); }

async function convIniciar(){
  if (acessoDiretoria() && !convToken()) return convDiretoria();
  if (soPops()) { Object.assign(CONV, { modo: "", login: null, condo: null, trechos: null, erro: "" }); $("#conv").innerHTML = ""; return; }   // travado: sem as regras do condomínio
  CONV.erro = ""; CONV.carregando = true; convPintar();
  let r;
  try { r = await convRpc("pops_minhas_regras", { p_token: convToken() }); }
  catch (e) {
    CONV.carregando = false;
    if (e.codigo === "PGRST202") { CONV.modo = "codigo"; return convIniciarCodigo(); }   // banco ainda sem o login: código antigo
    CONV.modo = "login"; CONV.erro = "Sem conexão com a base de convenções agora. Os POPs continuam funcionando."; return convPintar();
  }
  CONV.carregando = false;
  if (r.ok) {
    CONV.modo = "login"; CONV.login = r; CONV.condo = r.condominio; CONV.dist = null; CONV.trechos = r.trechos || [];
    if (r.condominio && r.condominio.nome && (!localStorage.getItem("ara_emp") || localStorage.getItem("ara_emp_auto") === "1")) { localStorage.setItem("ara_emp", r.condominio.nome); localStorage.setItem("ara_emp_auto", "1"); }
    convPintar();
    if (window.__ultimoResultado && $("#out").innerHTML) render();
    return;
  }
  if (r.erro === "sem_ponto") { CONV.modo = "codigo"; return convIniciarCodigo(); }
  CONV.modo = "login"; CONV.login = null; CONV.trechos = null; CONV.condo = null;
  if (convToken()) { convLimparLogin(); CONV.erro = PONTO.aviso = r.mensagem || "Seu acesso expirou. Entre de novo."; acessoMudou(); }
  convPintar();
}

// Diretoria: escolhe qualquer condomínio e vê, junto do POP, a convenção e o regimento dele, mais o Regulamento.
async function convDiretoria(id){
  Object.assign(CONV, { modo: "dir", erro: "", carregando: true, login: null }); convPintar();
  let r = null;
  try { r = await convRpc("pops_regras_diretoria", { p_condominio: id === undefined ? localStorage.getItem("ara_condo_dir") || null : id || null }); }
  catch (e) { CONV.erro = e instanceof TypeError ? "Sem conexão com a base de convenções agora. Os POPs continuam funcionando." : e.message; }
  if (CONV.modo !== "dir" || !acessoDiretoria() || convToken()) return;
  CONV.carregando = false;
  if (r) { Object.assign(CONV, { condos: r.condominios, condo: r.condominio, dist: null, trechos: r.trechos }); try { localStorage.setItem("ara_condo_dir", r.condominio ? r.condominio.id : ""); } catch (e) {} }
  convPintar(); if (window.__ultimoResultado && $("#out").innerHTML) render();
}
function convPintarDir(el){
  if (CONV.carregando) { el.innerHTML = `<div class="conv"><div class="conv-t">${ic("local")}Regras do condomínio</div><div class="conv-s">Carregando…</div></div>`; return; }
  const docs = (CONV.condo && CONV.condo.docs || []).map(t => TIPOS_DOC[t]).join(" e ");
  el.innerHTML = `<div class="conv ok"><div class="conv-t">${ic("local")}Regras do condomínio</div><div class="conv-s">${!CONV.condo ? "Escolha um condomínio para ver as regras dele junto do POP. Sem escolher, uso o Regulamento ARATAN." : docs ? "Uso: " + esc(docs) + " + Regulamento ARATAN." : "Este condomínio ainda não tem convenção enviada; uso o Regulamento ARATAN."}</div>
    ${CONV.erro ? `<div class="conv-erro">${esc(CONV.erro)}</div>` : ""}<div class="conv-f"><select id="convDir" aria-label="Condomínio"><option value="">Só o Regulamento ARATAN</option>${(CONV.condos || []).map(c => `<option value="${c.id}" ${CONV.condo && CONV.condo.id === c.id ? "selected" : ""}>${esc(c.nome)}</option>`).join("")}</select></div></div>`;
  $("#convDir").onchange = ev => convDiretoria(ev.target.value);
}

async function convIniciarCodigo(){
  if (!CONV.codigo) return convPintar();
  CONV.carregando = true; CONV.erro = ""; convPintar();
  try { CONV.condos = await convRpc("pops_condominios", { p_codigo: CONV.codigo }); }
  catch (e) {
    CONV.carregando = false;
    if (/inválido/i.test(e.message) || e.codigo === "28000") { CONV.erro = "Código da equipe inválido. Confira com a Gerência."; localStorage.removeItem("ara_codigo"); CONV.codigo = ""; }
    else CONV.erro = "Sem conexão com a base de convenções agora. Os POPs continuam funcionando.";
    return convPintar();
  }
  CONV.carregando = false; convPintar(); convGps();
}

function convPintarLogin(el){
  if (CONV.carregando) { el.innerHTML = `<div class="conv"><div class="conv-t">${ic("local")}Regras do condomínio</div><div class="conv-s">Carregando…</div></div>`; return; }
  if (CONV.login) {
    const docs = (CONV.condo && CONV.condo.docs || []).map(t => TIPOS_DOC[t]).join(" e ");
    el.innerHTML = `<div class="conv ok"><div class="conv-t">${ic("local")}${esc(CONV.condo && CONV.condo.nome || "Condomínio")}</div>
      <div class="conv-s">Olá, ${esc(CONV.login.colaborador || "")}. ${docs ? "Uso: " + esc(docs) + " + Regulamento ARATAN." : "Este condomínio ainda não tem convenção enviada; uso o Regulamento ARATAN."}</div>
      ${CONV.erro ? `<div class="conv-erro">${esc(CONV.erro)}</div>` : ""}
      <button class="conv-sair" type="button" id="convSair">Sair</button></div>`;
    document.getElementById("convSair").onclick = () => { const t = convToken(); if (t) pontoEncerrar(t); convLimparLogin(); Object.assign(CONV, { login: null, condo: null, trechos: null, erro: "" }); convPintar(); acessoMudou(); if (window.__ultimoResultado && $("#out").innerHTML) render(); };
    return;
  }
  el.innerHTML = `<div class="conv"><div class="conv-t">${ic("local")}Regras do seu condomínio</div><div class="conv-s">Você está com o acesso da diretoria. Para ver também, junto do POP, os artigos da convenção e do regimento de um condomínio, entre com um usuário e senha de colaborador (os mesmos do ponto).</div>
    ${CONV.erro ? `<div class="conv-erro">${esc(CONV.erro)}</div>` : ""}
    ${bioBotao("ponto")}<form class="conv-f" id="convLogin"><input id="convUsu" placeholder="Usuário" autocomplete="username" autocapitalize="none" value="${esc(localStorage.getItem("ara_ponto_usu") || "")}"><input id="convSen" type="password" placeholder="Senha" autocomplete="current-password"><button class="ghost" type="submit" id="convEntrar">Entrar</button></form></div>`;
  bioLigarBotao(el, "ponto", r => {
    localStorage.setItem("ara_ponto_usu", bioLocal("ponto").usuario); PONTO.token = r.token; localStorage.setItem("ara_ponto", r.token);
    pontoAtualizar().catch(() => {}); return convIniciar();
  });
  document.getElementById("convLogin").onsubmit = async ev => {
    ev.preventDefault();
    const u = document.getElementById("convUsu").value.trim(), s = document.getElementById("convSen").value;
    if (!u || !s) return;
    const b = document.getElementById("convEntrar"); b.disabled = true; b.textContent = "Entrando…";
    localStorage.setItem("ara_ponto_usu", u);
    try {
      const r = await convRpc("ponto_entrar", { p_usuario: u, p_senha: s });
      if (!r.ok) { CONV.erro = r.mensagem || "Usuário ou senha incorretos."; return convPintar(); }
      if (typeof PONTO !== "undefined") PONTO.token = r.token;
      localStorage.setItem("ara_ponto", r.token);
      if (typeof pontoAtualizar !== "undefined") pontoAtualizar().catch(() => {}); // deixa o ponto pronto para funcionar sem internet
      convIniciar();
    } catch (e) { CONV.erro = e instanceof TypeError ? "Sem internet. Tente de novo." : e.message; convPintar(); }
  };
}

function convPintar(){
  const el = document.getElementById("conv"); if (!el) return;
  if (CONV.modo === "dir") return convPintarDir(el);
  if (CONV.modo !== "codigo") return convPintarLogin(el);
  if (!CONV.codigo) {
    el.innerHTML = `<div class="conv"><div class="conv-t">${ic("local")}Regras do condomínio</div><div class="conv-s">Com o código da equipe, o app reconhece o condomínio pela sua localização e mostra os artigos da convenção, do regimento e do Regulamento ARATAN junto do POP.</div>
      ${CONV.erro ? `<div class="conv-erro">${esc(CONV.erro)}</div>` : ""}
      <form class="conv-f" id="convForm"><input id="convCod" placeholder="Código da equipe" autocomplete="off" autocapitalize="characters"><button class="ghost" type="submit">Entrar</button></form></div>`;
    document.getElementById("convForm").onsubmit = ev => { ev.preventDefault(); const v = document.getElementById("convCod").value.trim(); if (!v) return; CONV.codigo = v; localStorage.setItem("ara_codigo", v); convIniciarCodigo(); };
    return;
  }
  const opts = (CONV.condos || []).map(c => `<option value="${c.id}" ${CONV.condo && CONV.condo.id === c.id ? "selected" : ""}>${esc(c.nome)}</option>`).join("");
  const docs = CONV.condo ? (CONV.condo.docs || []).map(t => TIPOS_DOC[t]).join(" e ") : "";
  const status = CONV.carregando ? "Carregando condomínios…" : CONV.condo
    ? `Você está no <b>${esc(CONV.condo.nome)}</b>${CONV.dist != null ? " (pelo GPS)" : ""}. ${docs ? "Uso: " + esc(docs) + " + Regulamento ARATAN." : "Este condomínio ainda não tem convenção enviada; uso o Regulamento ARATAN."}`
    : "Escolha o condomínio onde você está.";
  el.innerHTML = `<div class="conv ok"><div class="conv-t">${ic("local")}Condomínio</div><div class="conv-s">${status}</div>
    ${CONV.gps ? `<div class="conv-s">${esc(CONV.gps)}</div>` : ""}${CONV.erro ? `<div class="conv-erro">${esc(CONV.erro)}</div>` : ""}
    <div class="conv-f"><select id="convSel"><option value="">Escolher condomínio…</option>${opts}</select><button class="ghost" type="button" id="convGps">${ic("local")}Usar minha localização</button></div>
    <button class="conv-sair" type="button" id="convSair">Trocar código da equipe</button></div>`;
  document.getElementById("convSel").onchange = ev => { const c = (CONV.condos || []).find(x => x.id === ev.target.value); CONV.gps = ""; convEscolher(c || null); };
  document.getElementById("convGps").onclick = convGps;
  document.getElementById("convSair").onclick = () => { localStorage.removeItem("ara_codigo"); Object.assign(CONV, { codigo: "", condos: null, condo: null, trechos: null, gps: "", erro: "" }); convPintar(); };
}

// ---------- Busca dos artigos (mesma lógica do Registro) ----------
const PARADAS = new Set("para pela pelo pelos pelas como mais muito muita esta este isso essa esse aqui onde quando porque entao tambem sobre entre depois antes ainda apenas cada outro outra outros outras qual quais seja sendo foram fazer feito feita tinha temos estao estava encontrei encontramos constatei verifiquei notei observei identifiquei preciso precisa perto proximo lado frente junto atras andar bloco torre hoje ontem agora favor pessoa pessoas alguem algum alguma nosso nossa dele dela deles delas isto aquilo tudo nada mesmo mesma sempre nunca grande pequeno pequena coisa".split(" "));
const TEMAS = {
  "POP-ARA-002": ["vistoria","inspec","fiscaliz","conservac","manutenc"],
  "POP-ARA-003": ["conservac","manutenc","reparo","obras","partes comuns","areas comuns","danos","sindico","infiltra","estrutur"],
  "POP-ARA-004": ["funcionari","empregad","prestador","empresa contratada","terceiriz","portaria","porteiro","zelador","limpeza"],
  "POP-ARA-005": ["reclamac","sugest","livro de ocorrencia","condomin","morador","sindico","barulho","ruido","silencio","animais"],
  "POP-ARA-006": ["emergenc","seguranc","incendio","sinistro","risco","evacua","gas","brigada"],
  "POP-ARA-007": ["unidade autonoma","ingresso","acesso","entrada","chave","area tecnica","casa de maquinas","telhado","cobertura"],
  "POP-ARA-008": ["camera","imagens","monitoramento","cftv","gravac","circuito"],
  "POP-ARA-009": ["dados pessoais","sigilo","confidencial","informac","lgpd","privacidade"],
  "POP-ARA-010": ["acidente","sinistro","seguro","danos","responsabilidade"],
  "POP-ARA-011": ["equipamento","bens","patrimonio","uniforme","epi"],
  "POP-ARA-012": ["substitu","ferias","ausencia","afastamento","continuidade"],
  "POP-ARA-013": ["relatorio","prestacao de contas","informac","sindico"],
  "POP-ARA-014": ["integrac","treinamento","capacitac","admissao"],
  "POP-ARA-015": ["conduta","disciplin","penalidade","advertencia","multa","infrac","denuncia","assedio"],
};
function termosDoRelato(relato){
  const v = new Set();
  for (const w of norm(relato).split(/\s+/)) { if (w.length < 4 || /^\d+$/.test(w) || PARADAS.has(w)) continue; v.add(w.length > 7 ? w.slice(0, w.length - 2) : w); }
  return [...v];
}
function buscarTrechos(trechos, relato, codigos, limite, fortes){
  const doRelato = termosDoRelato(relato);
  const temas = [...new Set(codigos.flatMap(c => TEMAS[c] || []))].filter(t => !doRelato.includes(t));
  const res = [];
  for (const t of trechos) {
    const n = t._n || (t._n = norm(t.secao + " " + t.texto));
    let score = 0; const termos = [];
    for (const w of doRelato) if (has(n, w)) { score += fortes.some(f => w.startsWith(f) || f.startsWith(w)) ? 4 : 2; termos.push(w); }
    for (const f of fortes) if (!doRelato.some(w => w.startsWith(f) || f.startsWith(w)) && has(n, f)) { score += 3; termos.push(f); }
    let tm = 0; for (const w of temas) if (has(n, w)) { tm++; termos.push(w); }
    score += Math.min(tm, 3);
    if ((score >= 2 && termos.some(w => doRelato.includes(w) || fortes.includes(w))) || score >= 3) res.push({ trecho: t, score, termos });
  }
  res.sort((a, b) => b.score - a.score || a.trecho.texto.length - b.trecho.texto.length);
  return res.slice(0, limite);
}

/** Cartão "O que dizem os documentos" para o resultado do POP. */
function convHtml(r, orig){
  if (!CONV.trechos || !CONV.trechos.length || (CONV.modo === "codigo" && !CONV.codigo)) return "";
  const codigos = [r.principal, ...(r.compl || [])].filter(Boolean);
  const fortes = [...new Set(codigos.flatMap(c => (r.sc[c] && r.sc[c].fortes) || []))];
  const blocos = ["convencao", "regimento", "regulamento"].map(tipo => {
    const achados = buscarTrechos(CONV.trechos.filter(t => t.tipo === tipo), orig, codigos, 3, fortes);
    if (!achados.length) return "";
    return `<div class="doc-b"><div class="doc-t">${TIPOS_DOC[tipo]}</div>${achados.map(a => `<details class="art"><summary><b>${esc(a.trecho.referencia)}</b>${a.trecho.secao ? ` · <span>${esc(a.trecho.secao)}</span>` : ""}<div class="art-p">${esc(a.trecho.texto.slice(0, 220))}${a.trecho.texto.length > 220 ? "…" : ""}</div></summary><div class="art-t">${esc(a.trecho.texto)}</div></details>`).join("")}</div>`;
  }).join("");
  const onde = CONV.condo ? esc(CONV.condo.nome) : "Regulamento ARATAN";
  return `<section class="card"><div class="kicker">O que dizem os documentos · ${onde}</div>${blocos || `<p class="muted">Não achei artigo que trate desse assunto nos documentos enviados. Siga o POP e, na dúvida, consulte a Gerência.</p>`}<p class="muted" style="margin-bottom:0">Artigos encontrados por palavras do relato. Toque para ler o texto completo.</p></section>`;
}
