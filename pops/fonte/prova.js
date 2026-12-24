// Provinha do POP do dia e ranking. Quem sorteia, guarda o gabarito, corrige e soma é o servidor (diretoria/supabase-provinha.sql).
// O app só recebe as respostas certas depois da correção.

// Situação da provinha, ou null se não der para saber (sem internet ou banco ainda sem a provinha): a leitura segue normal.
async function provaSituacao(){ if (!PONTO.token) return null; try { const s = await convRpc("prova_situacao", { p_token: PONTO.token }); return s.ok ? s : null; } catch (e) { return null; } }
async function provaRpc(fn, args){
  try { return await convRpc(fn, Object.assign({ p_token: PONTO.token }, args)); }
  catch (e) {
    if (e.codigo === "PGRST202") throw new Error("Esta parte ainda está sendo ativada pela diretoria. Tente mais tarde.");
    if (e instanceof TypeError) throw new Error("Sem internet. Verifique a conexão e tente de novo.");
    throw e;
  }
}
const provaAte = iso => `${leituraData(iso) === leituraData(Date.now()) ? "hoje" : "amanhã"}, às ${pontoHora(iso)}`;

// Trecho da tela "Leitura de hoje concluída" (leituraFeita liga o botão).
function provaCartao(pv){
  if (!pv) return "";
  if (pv.pendente) return `<div class="pv-cta"><b>Agora, a provinha</b>5 perguntas sobre o que você acabou de ler. Cada acerto vale 10 pontos no ranking. Disponível até ${provaAte(pv.pendente.ate)}.<button class="primary" id="pvIr" type="button">Fazer a provinha</button></div>`;
  if (pv.hoje) return `<p class="lead" style="text-align:center">Provinha feita: <b>${pv.hoje.acertos} de ${pv.hoje.total}</b> certas, <b>${pv.hoje.pontos} pontos</b>.<br>Seu total: <b>${pv.pontos} pontos</b>, ${pv.geral}º no geral.</p>`;
  return "";
}

// Virou o dia (turno da noite) com a provinha em aberto: oferece antes da leitura nova.
function provaConvite(p){
  pontoEl().innerHTML = `<section class="hero"><div class="kicker">${esc(p.code)}</div><h1>Falta a provinha do último POP</h1><p class="lead">${esc(p.titulo)}. Você pode responder até ${provaAte(p.ate)}. Se der o ciente em outro POP antes, esta provinha fecha.</p>
    <div class="row"><button class="primary" id="pvIr" type="button">Fazer a provinha</button><button class="ghost" id="pvPula" type="button">Ler o POP de hoje</button></div></section>`;
  document.getElementById("pvIr").onclick = provaAbrir;
  document.getElementById("pvPula").onclick = () => { PONTO.pulou = true; leituraAbrir(); };
}

async function provaAbrir(){
  leituraParar(); pontoParar(); const vez = PONTO.vez;
  pontoEl().innerHTML = `<section class="hero">Preparando a provinha…</section>`;
  try {
    const r = await provaRpc("prova_abrir"); if (vez !== PONTO.vez) return;
    if (r.erro === "sessao") return pontoSessaoCaiu();
    if (!r.ok) return leituraErro(r.mensagem, leituraAbrir);
    provaTela(r);
  } catch (e) { if (vez === PONTO.vez) leituraErro(e.message, provaAbrir); }
}

function provaTela(r){
  const n = r.questoes.length, chave = "ara_prova_" + r.prova; let marc = [];
  try { marc = JSON.parse(sessionStorage.getItem(chave)) || []; } catch (e) {}
  pontoEl().innerHTML = `<section class="hero"><div class="kicker">Provinha · ${esc(r.code)}</div><h1>${esc(r.titulo)}</h1>
      <p class="lead">Marque uma resposta em cada pergunta. No fim, toque em corrigir. Você só pode corrigir uma vez.</p>
      <form id="pvForm">${r.questoes.map((q, i) => `<fieldset class="pv-q"><legend><small>Pergunta ${i + 1} de ${n}</small>${esc(q.pergunta)}</legend>${q.opcoes.map((o, j) => `<label class="pv-o"><input type="radio" name="q${i}" value="${j}"${marc[i] === j ? " checked" : ""}><span>${esc(o)}</span></label>`).join("")}</fieldset>`).join("")}
      <p class="muted" id="pvFalta" role="status"></p><button class="primary p-grande" id="pvOk" type="submit">Corrigir minha provinha</button><div id="pvErro" role="alert"></div></form></section>`;
  window.scrollTo(0, 0);
  const f = document.getElementById("pvForm"), ok = document.getElementById("pvOk");
  const ler = () => r.questoes.map((_, i) => { const m = f.querySelector(`[name=q${i}]:checked`); return m ? +m.value : null; });
  const pinta = () => { const falta = ler().filter(x => x === null).length; ok.disabled = falta > 0; document.getElementById("pvFalta").textContent = falta ? `Falta${falta > 1 ? "m" : ""} ${falta} pergunta${falta > 1 ? "s" : ""}.` : "Tudo respondido. Confira antes de corrigir."; };
  f.onchange = () => { sessionStorage.setItem(chave, JSON.stringify(ler())); pinta(); }; pinta();
  f.onsubmit = async ev => {
    ev.preventDefault(); const vez = PONTO.vez, resp = ler(); if (resp.includes(null)) return;
    ok.disabled = true; ok.textContent = "Corrigindo…"; document.getElementById("pvErro").innerHTML = "";
    f.querySelectorAll("input").forEach(x => { x.disabled = true; });
    const volta = t => { f.querySelectorAll("input").forEach(x => { x.disabled = false; }); ok.disabled = false; ok.textContent = "Corrigir minha provinha"; document.getElementById("pvErro").innerHTML = `<div class="conv-erro">${esc(t)}</div>`; };
    try {
      const c = await provaRpc("prova_corrigir", { p_prova: r.prova, p_respostas: resp }); if (vez !== PONTO.vez) return;
      if (c.erro === "sessao") return pontoSessaoCaiu();
      if (c.erro === "falta") return volta(c.mensagem);
      if (!c.ok) return leituraErro(c.mensagem, leituraAbrir);
      sessionStorage.removeItem(chave); provaResultado(c);
    } catch (e) { if (vez === PONTO.vez) volta(e.message + " Suas respostas continuam marcadas."); }
  };
}

function provaResultado(c){
  const r = c.resultado, p = r.acertos / r.total;
  pontoEl().innerHTML = `<section class="hero"><div role="status"><div class="pv-nota"><div class="kicker">Provinha corrigida · ${esc(r.code)}</div><b>${r.pontos}</b>pontos</div>
      <p class="lead" style="text-align:center;margin-top:10px">Você acertou <b>${r.acertos} de ${r.total}</b>. ${p === 1 ? "Gabaritou!" : p >= .6 ? "Bom trabalho." : "Releia o POP para fixar os pontos que faltaram."}<br>Seu total agora: <b>${c.pontos} pontos</b>.</p></div>
      <div class="row"><a class="primary btnlink" href="#ranking">${ic("trofeu")}Ver o ranking</a><a class="ghost btnlink" href="#ponto">${ic("relogio")}Ir para o ponto</a></div></section>
    <section class="card pv-r"><div class="kicker">Confira as respostas</div>${r.questoes.map((q, i) => `<div class="pv-q"${i ? "" : ' style="border-top:0"'}><h3 style="margin-top:0">${i + 1}. ${esc(q.pergunta)}</h3>${q.opcoes.map((o, j) => j === q.certa ? `<div class="pv-o certa">${ic("ok")}<span>${esc(o)}<small>${q.marcada === j ? "Você acertou" : "Resposta certa"}</small></span></div>` : j === q.marcada ? `<div class="pv-o errada">${ic("errado")}<span>${esc(o)}<small>Sua resposta</small></span></div>` : "").join("")}${q.explicacao ? `<p class="muted">${esc(q.explicacao)}</p>` : ""}</div>`).join("")}</section>`;
  window.scrollTo(0, 0);
}

// ---------- Ranking ----------
async function rankingAbrir(){
  leituraParar(); pontoParar(); const vez = PONTO.vez;
  if (!PONTO.token) return pontoLogin();
  pontoEl().innerHTML = `<section class="hero">Carregando o ranking…</section>`;
  try {
    const r = await provaRpc("prova_ranking"); if (vez !== PONTO.vez) return;
    if (!r.ok) return pontoSessaoCaiu();
    rankingTela(r, localStorage.getItem("ara_rk") === "local" ? "local" : "geral");
  } catch (e) { if (vez === PONTO.vez) leituraErro(e.message, rankingAbrir); }
}
function rankingTela(r, modo){
  const eu = r.lista.find(x => x.eu), l = r.lista.filter(x => modo === "geral" || x.local != null).sort((a, b) => a[modo] - b[modo] || a.nome.localeCompare(b.nome));
  pontoEl().innerHTML = `<section class="topo" style="margin-bottom:16px"><div class="kicker" style="color:rgba(255,255,255,.8);font-weight:400;padding-top:8px">Ranking dos POPs</div><h1>${eu.provas ? `${esc(eu.nome.split(" ")[0])}, você está em ${eu.geral}º` : "Faça sua primeira provinha"}</h1>
      <dl class="pv-meus"><div><dt>Seus pontos</dt><dd>${eu.pontos}</dd></div><div><dt>No geral</dt><dd>${eu.geral}º</dd></div><div><dt>No condomínio</dt><dd>${eu.local}º</dd></div></dl></section>
    <section class="card"><div class="rk-abas"><button type="button" data-rk="geral" aria-pressed="${modo === "geral"}">Geral</button><button type="button" data-rk="local" aria-pressed="${modo === "local"}">Meu condomínio</button></div>
      <p class="muted">${modo === "geral" ? "Todos os condomínios" : esc(r.condominio)} · ${l.length} ${l.length === 1 ? "pessoa" : "pessoas"}</p>
      <ol class="rk">${l.map(x => `<li class="${x.eu ? "eu" : ""}${x.provas && x[modo] <= 3 ? ` p${x[modo]}` : ""}"><i>${x[modo]}</i><span><b>${esc(x.nome)}${x.eu ? " (você)" : ""}</b><small>${modo === "geral" ? esc(x.condominio) + " · " : ""}${x.provas ? `${x.provas} ${x.provas === 1 ? "provinha" : "provinhas"}, ${x.aproveitamento}% de acerto` : "ainda sem provinha"}</small></span><strong>${x.pontos}<small>pontos</small></strong></li>`).join("")}</ol></section>
    <section class="card"><details><summary>Como funciona a pontuação</summary><p class="muted">Depois de ler o POP do dia e dar o ciente, você responde 5 perguntas. Cada acerto vale 10 pontos, até 50 por dia. Os pontos se somam todos os dias, sem zerar. Se houver empate, fica na frente quem tem a maior porcentagem de acerto.</p></details></section>`;
  pontoEl().querySelectorAll("[data-rk]").forEach(b => { b.onclick = () => { localStorage.setItem("ara_rk", b.dataset.rk); rankingTela(r, b.dataset.rk); pontoEl().querySelector(`[data-rk=${b.dataset.rk}]`).focus(); }; });
}
