// Trava "só POPs" e estudo dos POPs. Com a trava ligada, o colaborador só estuda os POPs: ponto, POP do dia, provinha, ranking, profissionais e regras do condomínio não abrem.
// Quem manda é o banco (diretoria/supabase-so-pops.sql), que também recusa os pedidos. Aqui fica a última resposta dele; sem resposta nenhuma, vale travado.
const TRAVADAS = ["ponto", "leitura", "ranking", "profissionais"];
const travaLigada = () => localStorage.getItem("ara_so_pops") !== "0";
const soPops = () => travaLigada() && !acessoDiretoria();   // a diretoria usa o aplicativo inteiro, mesmo com a trava ligada para a equipe
// Funções que o banco recusa ao colaborador com a trava ligada: quem está com o login da diretoria manda junto o acesso dela.
const TRAVA_FNS = /^(ponto_checar|ponto_registrar|leitura_(situacao|abrir|ciente|guardar)|prova_\w+|prof_listar|pops_minhas_regras|pops_regras_diretoria)$/;
const telaTravada = t => soPops() && TRAVADAS.includes(t);
async function travaConferir(){
  let r; try { r = await convPedir("app_funcoes", {}); } catch (e) { return; }   // sem conexão: vale a última resposta
  if (!r || typeof r.so_pops !== "boolean" || r.so_pops === travaLigada()) return;
  localStorage.setItem("ara_so_pops", r.so_pops ? "1" : "0");
  aratanRota(true);
}
window.addEventListener("online", travaConferir);
document.addEventListener("visibilitychange", () => { if (!document.hidden) travaConferir(); });
setTimeout(travaConferir, 0);

function travaPintar(){
  const t = soPops(); document.body.classList.toggle("so-pops", t);
  const dir = travaLigada() && !!acessoDiretoria(); document.body.classList.toggle("trava-dir", dir);
  document.querySelector(".so-trava").textContent = dir ? "Você está com o acesso total da diretoria. A equipe continua usando só o estudo dos POPs." : "Por enquanto, a equipe usa o aplicativo só para estudar os POPs. As outras funções estão travadas pela diretoria.";
  const s = document.querySelector('#inicio [data-para="#pops"] small'); if (!s) return;
  s.dataset.txt = s.dataset.txt || s.textContent;
  s.textContent = t ? "Estude os procedimentos, um a um, ou descreva uma ocorrência e veja o que fazer." : s.dataset.txt;
}

// ---------- Estudo ----------
const ESTUDO = { lidos: {}, token: "", timer: 0 };
const estudoMinimo = p => Math.max(45, Math.min(150, Math.floor(JSON.stringify(p).length / 40)));   // mesmo cálculo da leitura do POP do dia
async function estudoPintar(){
  const el = $("#estudo"), token = PONTO.token; $("#todosCx").hidden = !!token;
  if (!token || !POPS.length) { el.innerHTML = ""; return; }
  if (ESTUDO.token !== token) Object.assign(ESTUDO, { token, lidos: {} });
  const pinta = () => {
    const n = POPS.filter(p => ESTUDO.lidos[p.code]).length;
    el.innerHTML = `<section class="card"><div class="kicker">Estudo dos POPs</div><h3>${n} de ${POPS.length} lidos</h3>${leituraBarra(n, POPS.length)}<p class="muted">Toque em um POP para ler. Quando você chega ao fim, a leitura fica registrada para a diretoria.</p>
      <ul class="est">${POPS.map(p => { const l = ESTUDO.lidos[p.code]; return `<li><a href="#" data-pop="${p.code}"><b>${p.code.slice(-3)}</b><span>${esc(p.title)}<small>${l ? `Lido em ${leituraData(l)}` : "Ainda não lido"}</small></span>${ic(l ? "ok" : "seta")}</a></li>`; }).join("")}</ul></section>`;
  };
  pinta();
  const meus = async () => { try { return (await lidosLer()).filter(x => x.token === token); } catch (e) { return []; } };
  let r = null; try { r = await convRpc("pops_leituras_minhas", { p_token: token }); } catch (e) {}
  const fila = await meus(); if (token !== PONTO.token) return;
  if (r && r.ok) ESTUDO.lidos = { ...ESTUDO.lidos, ...r.lidos };
  fila.forEach(x => { ESTUDO.lidos[x.dados.code] = x.dados.lido; }); pinta();
}

// Texto integral do POP. Conta só o tempo com a tela aberta; no fim do texto e com o tempo mínimo, registra a leitura uma vez.
function estudoAbrir(p){
  clearInterval(ESTUDO.timer); const token = PONTO.token, min = estudoMinimo(p); let seg = 0, fim = false;
  $("#out").innerHTML = `<section class="card pop-main"><span class="tag">Estudo</span><div class="code">${esc(p.code)}</div><h2>${esc(p.title)}</h2>${popCompleto(p)}<div class="est-fim" id="estFim" role="status"></div><div class="row"><button class="ghost" id="estVoltar" type="button">Voltar à lista de POPs</button></div></section>`;
  const cx = $("#out").firstElementChild, est = $("#estFim"); cx.scrollIntoView({ behavior: "smooth", block: "start" });
  $("#estVoltar").onclick = () => { clearInterval(ESTUDO.timer); $("#out").innerHTML = ""; $("#estudo").scrollIntoView({ behavior: "smooth", block: "start" }); };
  const dizer = (k, h) => { if (est.dataset.h !== h) { est.dataset.h = h; est.innerHTML = `<div class="alert ${k}" style="margin:16px 0 0">${h}</div>`; } };
  const tique = async () => {
    if (!cx.isConnected || PONTO.token !== token) return clearInterval(ESTUDO.timer);
    if (document.hidden || !document.body.classList.contains("modo-pops")) return;
    seg++; if (est.getBoundingClientRect().top < innerHeight) fim = true;
    if (seg < min || !fim) return dizer("info", fim ? `<b>Leia com calma</b>A leitura é registrada em ${Math.floor((min - seg) / 60)}:${String((min - seg) % 60).padStart(2, "0")}.` : "<b>Leia até o fim</b>A leitura é registrada quando você chegar aqui.");
    clearInterval(ESTUDO.timer);
    const x = { chave: crypto.randomUUID(), code: p.code, segundos: seg, lido: new Date().toISOString() }, c = pontoCache();
    try {
      await filaMetaGuardar("servidor", { url: SB_URL, chave: SB_KEY });
      await filaMetaGuardar("lido:" + x.chave, { token, numero: c && c.sit.numero, dados: x });
      if (navigator.onLine !== false) await filaEnviar();
      const espera = (await lidosLer()).some(y => y.dados.chave === x.chave);
      if (ESTUDO.token === token) ESTUDO.lidos[p.code] = x.lido;
      dizer(espera ? "amber" : "green", espera ? "<b>Leitura guardada neste celular</b>Ela vai para a diretoria sozinha quando a internet voltar." : `<b>Leitura registrada</b>A diretoria já vê que você leu o ${esc(p.code)}.`);
      estudoPintar();
    } catch (e) { dizer("red", "<b>Não consegui registrar a leitura</b>Feche e abra este POP para tentar de novo."); }
  };
  ESTUDO.timer = setInterval(tique, 1000); dizer("info", "<b>Leia até o fim</b>A leitura é registrada quando você chegar aqui.");
}
