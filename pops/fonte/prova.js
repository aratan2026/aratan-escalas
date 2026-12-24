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

// Frase conforme os acertos: sempre motiva, nunca diminui. Três por faixa, para não repetir todo dia.
const PROVA_FRASES = {
  tudo: [["Parabéns, você acertou tudo!", "Continue assim: seu estudo faz diferença no posto."], ["Nota máxima, parabéns!", "Quem conhece o procedimento trabalha com segurança. Continue."], ["Excelente, 100% de acerto!", "Seu empenho é exemplo para a equipe."]],
  quase: [["Muito bem, faltou só uma!", "Veja abaixo a que escapou. A nota máxima está perto."], ["Ótimo resultado!", "Você domina quase todo este POP. Amanhã tem outra chance."], ["Mandou bem!", "Só um detalhe ficou para trás. Confira e siga firme."]],
  bom: [["Bom trabalho, você acertou a maioria!", "Leia as explicações abaixo e avance mais um pouco amanhã."], ["Você está no caminho certo!", "Mais uma leitura com calma e a nota sobe."], ["Boa! Mais da metade certa.", "Cada provinha deixa você mais preparado para o dia a dia."]],
  meio: [["Você já começou, continue!", "Veja as respostas certas abaixo. Elas vão ajudar você no posto."], ["Cada acerto conta!", "Releia o POP com calma. Amanhã você pode ir mais longe."], ["Siga em frente!", "Aprender é um passo por dia, e o de hoje você já deu."]],
  zero: [["Não desanime, amanhã tem outra!", "O importante é aprender. Confira abaixo as respostas certas."], ["Hoje foi dia de aprender!", "Releia o POP e tire suas dúvidas com a Gerência e Supervisão."], ["Você fez a sua parte ao tentar!", "Veja as explicações abaixo e volte amanhã com tudo."]],
};
function provaFrase(r){
  const n = r.acertos, t = r.total, f = PROVA_FRASES[n === t ? "tudo" : n === t - 1 ? "quase" : n / t > .5 ? "bom" : n ? "meio" : "zero"];
  return f[r.prova % f.length];
}

function provaResultado(c){
  const r = c.resultado, [tit, txt] = provaFrase(r);
  pontoEl().innerHTML = `<section class="hero"><div role="status"><div class="pv-nota">${r.acertos === r.total ? `<span class="pv-taca">${ic("trofeu")}</span>` : ""}<div class="kicker">Provinha corrigida · ${esc(r.code)}</div><b>${r.pontos}</b>pontos</div>
      <p class="lead" style="text-align:center;margin-top:10px">Você acertou <b>${r.acertos} de ${r.total}</b>.<br>Seu total agora: <b>${c.pontos} pontos</b>.</p><div class="pv-frase"><b>${tit}</b>${txt}</div></div>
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
    rankingTela(r);
  } catch (e) { if (vez === PONTO.vez) leituraErro(e.message, rankingAbrir); }
}
const RK_ABAS = { hoje: "Hoje", semana: "Semana", mes: "Mês", geral: "Geral" };
const RK_TITULO = { hoje: "Ranking de hoje", semana: "Ranking da semana", mes: "Ranking do mês", geral: "Ranking geral da Aratan" };
const RK_QUANDO = { hoje: "Recomeça todo dia", semana: "Recomeça toda segunda-feira", mes: "Recomeça todo dia 1º", geral: "Soma tudo, sem zerar" };
// Abre em "Hoje" se alguém já fez a provinha do dia; senão, no geral.
function rankingTela(r, modo){
  const todos = r.rankings || { geral: r.lista }; modo = modo || (todos.hoje && todos.hoje.length ? "hoje" : "geral");
  const l = todos[modo], eu = l.find(x => x.eu), fez = eu && eu.provas > 0, nome = todos.geral.find(x => x.eu).nome.split(" ")[0];
  pontoEl().innerHTML = `<section class="topo" style="margin-bottom:16px"><div class="kicker" style="color:rgba(255,255,255,.8);font-weight:400;padding-top:8px">${RK_TITULO[modo]}</div><h1>${fez ? `${esc(nome)}, você está em ${eu.geral}º` : modo === "hoje" ? "Faça a provinha de hoje para entrar" : "Faça uma provinha para entrar"}</h1>
      <dl class="pv-meus"><div><dt>Seus pontos</dt><dd>${fez ? eu.pontos : 0}</dd></div><div><dt>Seu lugar</dt><dd>${fez ? eu.geral + "º" : "–"}</dd></div><div><dt>Provinhas</dt><dd>${fez ? eu.provas : 0}</dd></div></dl></section>
    <section class="card">${r.rankings ? `<div class="rk-abas">${Object.keys(RK_ABAS).map(k => `<button type="button" data-rk="${k}" aria-pressed="${k === modo}">${RK_ABAS[k]}</button>`).join("")}</div>` : ""}<p class="muted">Todos os condomínios. ${RK_QUANDO[modo]}.</p>
      ${l.length ? `<ol class="rk">${l.map(x => `<li class="${x.eu ? "eu" : ""}${x.provas && x.geral <= 3 ? ` p${x.geral}` : ""}"><i>${x.geral}</i><span><b>${esc(x.nome)}${x.eu ? " (você)" : ""}</b><small>${esc(x.condominio)} · ${x.provas ? `${x.provas} ${x.provas === 1 ? "provinha" : "provinhas"}, ${x.aproveitamento}% de acerto` : "ainda sem provinha"}</small></span><strong>${x.pontos}<small>pontos</small></strong></li>`).join("")}</ol>` : `<p class="lead">Ninguém fez provinha neste período ainda. Que tal começar?</p>`}
      ${fez ? "" : `<div class="row"><a class="primary btnlink" href="#leitura">${ic("livro")}Ir para o POP do dia</a></div>`}</section>
    <section class="card"><details><summary>Como funciona a pontuação</summary><p class="muted">Depois de ler o POP do dia e dar o ciente, você responde 5 perguntas. Cada acerto vale 10 pontos, até 50 por dia. Os mesmos pontos contam nos quatro rankings: hoje, semana, mês e geral. O geral soma tudo, sem zerar. Se houver empate, fica na frente quem tem a maior porcentagem de acerto.</p></details></section>`;
  pontoEl().querySelectorAll("[data-rk]").forEach(b => { b.onclick = () => { rankingTela(r, b.dataset.rk); pontoEl().querySelector(`[data-rk=${b.dataset.rk}]`).focus(); }; });
}
