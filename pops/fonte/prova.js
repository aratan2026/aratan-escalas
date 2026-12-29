// Provinha do POP do dia e ranking. Quem sorteia, guarda o gabarito, corrige e soma é o servidor (diretoria/supabase-provinha.sql).
// O app só recebe as respostas certas depois da correção.

// Situação da provinha, ou null se não der para saber (sem internet ou banco ainda sem a provinha): a leitura segue normal.
async function provaSituacao(){ if (!PONTO.token) return null; try { const s = await convRpc("prova_situacao", { p_token: PONTO.token }); return s.ok ? s : null; } catch (e) { return null; } }
async function provaRpc(fn, args){
  try { return await convRpc(fn, Object.assign({ p_token: PONTO.token }, args)); }
  catch (e) {
    if (e.codigo === "PGRST202") throw new Error("Esta parte ainda está sendo ativada pela diretoria. Tente mais tarde.");
    if (e instanceof TypeError) throw new Error(/^prova_(ranking|situacao)|^prof_/.test(fn) ? "Sem internet, e esta tela ainda não ficou guardada neste celular. Abra uma vez com internet." : "Sem internet. A provinha precisa de conexão, porque as perguntas e a correção vêm do servidor. Tente de novo quando a internet voltar.");
    throw e;
  }
}
const provaAte = iso => `${leituraData(iso) === leituraData(Date.now()) ? "hoje" : "amanhã"}, às ${pontoHora(iso)}`;

// Trecho da tela "Leitura de hoje concluída" (leituraFeita liga o botão).
function provaCartao(pv){
  if (!pv) return "";
  if (pv.pendente && pv.pendente.ler) return `<div class="pv-cta"><b>O POP da provinha foi trocado</b>Você saiu duas vezes no meio. Leia o ${esc(pv.pendente.code)} e faça a provinha dele até ${provaAte(pv.pendente.ate)}.<button class="primary" id="pvIr" type="button">Ler o POP novo</button></div>`;
  if (pv.pendente) return `<div class="pv-cta"><b>Agora, a provinha</b>5 perguntas sobre ${pv.pendente.trocado ? `o ${esc(pv.pendente.code)}` : "o que você acabou de ler"}. Cada acerto vale 10 pontos no ranking. Disponível até ${provaAte(pv.pendente.ate)}.<button class="primary" id="pvIr" type="button">Fazer a provinha</button></div>`;
  if (pv.hoje) return `<p class="lead" style="text-align:center">Provinha feita: <b>${pv.hoje.acertos} de ${pv.hoje.total}</b> certas, <b>${pv.hoje.pontos} pontos</b>.<br>Seu total: <b>${pv.pontos} pontos</b>, ${pv.geral}º no geral.</p>`;
  return "";
}

// Virou o dia (turno da noite) com a provinha em aberto: oferece antes da leitura nova.
function provaConvite(p){
  pontoEl().innerHTML = `<section class="hero"><div class="kicker">${esc(p.code)}</div><h1>Falta a provinha do último POP</h1><p class="lead">${esc(p.titulo)}. Você pode responder até ${provaAte(p.ate)}. Se der o ciente em outro POP antes, esta provinha fecha.</p>
    <div class="row"><button class="primary" id="pvIr" type="button">${p.ler ? "Ler e fazer a provinha" : "Fazer a provinha"}</button><button class="ghost" id="pvPula" type="button">Ler o POP de hoje</button></div></section>`;
  document.getElementById("pvIr").onclick = provaAbrir;
  document.getElementById("pvPula").onclick = () => { PONTO.pulou = true; leituraAbrir(); };
}

async function provaAbrir(){
  leituraParar(); pontoParar(); const vez = PONTO.vez;
  pontoEl().innerHTML = `<section class="hero">Preparando a provinha…</section>`;
  try { const r = await provaRpc("prova_abrir"); if (vez === PONTO.vez) provaMostrar(r); }
  catch (e) { if (vez === PONTO.vez) leituraErro(e.message, provaAbrir); }
}

// O servidor diz em que fase a pessoa está: ler o POP novo, aviso antes de começar, uma pergunta ou o resultado.
function provaMostrar(r){
  if (r.fase !== "pergunta") provaSoltar();
  if (r.erro === "sessao") return pontoSessaoCaiu();
  if (!r.ok) return leituraErro(r.mensagem, leituraAbrir);
  ({ ler: provaLer, aviso: provaAviso, pergunta: provaPergunta, fim: provaResultado })[r.fase](r);
}

// Segunda saída: o POP foi trocado. Usa a mesma tela da leitura do dia.
function provaLer(r){
  leituraTela(r, null, () => provaRpc("prova_leu", { p_prova: r.prova, p_rodada: r.rodada }));
}

function provaAviso(r){
  pontoEl().innerHTML = `<section class="hero"><div class="kicker">Provinha · ${esc(r.code)}</div><h1>${esc(r.titulo)}</h1>
      ${r.saidas ? `<div class="alert amber" role="alert"><b>Você saiu da provinha</b>As perguntas foram trocadas por outras do mesmo POP. Se você sair de novo, o POP será trocado e será preciso ler o novo antes de responder.</div>` : ""}
      <h3>Antes de começar</h3><ul class="plain"><li>São ${r.total} perguntas, uma por vez.</li><li>Não há limite de tempo. Você pode voltar e mudar a resposta antes de corrigir.</li><li>Cada acerto vale 10 pontos. A correção é uma só, no final.</li></ul>
      <div class="alert red" style="margin:14px 0"><b>Depois de começar, não saia da provinha</b>Trocar de aplicativo, minimizar, fechar, atender ligação ou bloquear a tela conta como saída. Na primeira, as perguntas são trocadas. Na segunda, o POP é trocado. A diretoria vê quem saiu e quantas vezes.</div>
      <button class="primary p-grande" id="pvOk" type="button">Entendi, começar</button><div id="pvErro" role="alert"></div><p class="muted">Não pode agora? Faça depois, até ${provaAte(r.ate)}.</p></section>`;
  window.scrollTo(0, 0);
  const ok = document.getElementById("pvOk");
  ok.onclick = async () => {
    const vez = PONTO.vez; ok.disabled = true; ok.textContent = "Começando…"; document.getElementById("pvErro").innerHTML = "";
    // Vigia desde o toque: se a pessoa sair enquanto a primeira pergunta carrega, também conta.
    provaVigiar(r);
    try { const c = await provaRpc("prova_comecar", { p_prova: r.prova, p_rodada: r.rodada }); if (vez === PONTO.vez) provaMostrar(c); }
    catch (e) { if (vez === PONTO.vez) { provaSoltar(); ok.disabled = false; ok.textContent = "Entendi, começar"; document.getElementById("pvErro").innerHTML = `<div class="conv-erro">${esc(e.message)}</div>`; } }
  };
}

function provaPergunta(r){
  const ultima = r.n + 1 === r.total, rotulo = ultima ? "Corrigir minha provinha" : "Próxima pergunta";
  pontoEl().innerHTML = `<section class="hero"><div class="kicker">Provinha · ${esc(r.code)}</div><div class="l-barra" role="img" aria-label="Pergunta ${r.n + 1} de ${r.total}"><i style="width:${(r.n + 1) / r.total * 100}%"></i></div>
      <form id="pvForm"><fieldset class="pv-q" style="border-top:0"><legend tabindex="-1"><small>Pergunta ${r.n + 1} de ${r.total}</small>${esc(r.pergunta)}</legend>${r.opcoes.map((o, j) => `<label class="pv-o"><input type="radio" name="q" value="${j}"${r.marcada === j ? " checked" : ""}><span>${esc(o)}</span></label>`).join("")}</fieldset>
      <button class="primary p-grande" id="pvOk" type="submit">${rotulo}</button>${r.n ? `<button class="ghost p-grande" id="pvAnt" type="button">Voltar para a anterior</button>` : ""}<div id="pvErro" role="alert"></div>
      <p class="muted">${ultima ? "Quer conferir alguma? Volte antes de corrigir: a correção é uma só." : "Não saia desta tela até terminar."}</p></form></section>`;
  window.scrollTo(0, 0);
  const f = document.getElementById("pvForm"), ok = document.getElementById("pvOk"), ant = document.getElementById("pvAnt");
  const marcada = () => { const m = f.querySelector(":checked"); return m ? +m.value : null; };
  const trava = sim => { f.querySelectorAll("input").forEach(x => { x.disabled = sim; }); if (ant) ant.disabled = sim; ok.disabled = sim || marcada() === null; };
  f.querySelector("legend").focus({ preventScroll: true }); f.onchange = () => trava(false); trava(false);
  const ir = async n => {
    const vez = PONTO.vez, resp = marcada(); trava(true); ok.textContent = n === r.total ? "Corrigindo…" : "Carregando…"; document.getElementById("pvErro").innerHTML = "";
    try { const c = await provaRpc("prova_responder", { p_prova: r.prova, p_rodada: r.rodada, p_n: r.n, p_resposta: resp, p_ir: n }); if (vez === PONTO.vez) provaMostrar(c); }
    catch (e) { if (vez === PONTO.vez) { trava(false); ok.textContent = rotulo; document.getElementById("pvErro").innerHTML = `<div class="conv-erro">${esc(e.message)} Sua resposta continua marcada.</div>`; } }
  };
  f.onsubmit = ev => { ev.preventDefault(); if (marcada() !== null) ir(r.n + 1); };
  if (ant) ant.onclick = () => ir(r.n - 1);
}

// ---------- Saída da provinha ----------
// Avisa o servidor quando a tela some (outro aplicativo, minimizar, bloquear, fechar) ou quando a pessoa vai para outra parte do app.
// Se o aviso não chegar, prova_abrir percebe a provinha em andamento e conta do mesmo jeito. Outro celular ao lado não dá para perceber.
let provaVigia = null;
function provaSoltar(){ if (provaVigia) provaVigia(); provaVigia = null; }
function provaVigiar(r){
  provaSoltar(); let saiu = false, tela = null, solto = false;
  const dados = { p_token: PONTO.token, p_prova: r.prova, p_rodada: r.rodada };
  const saida = () => {
    if (saiu) return; saiu = true; pontoParar();
    pontoEl().innerHTML = `<section class="hero">Conferindo a provinha…</section>`; // a pergunta não fica na miniatura do aplicativo
    convRpc("prova_saiu", dados, true).catch(() => {});
  };
  const volta = async () => {
    provaSoltar(); const vez = PONTO.vez;
    try { const c = await provaRpc("prova_saiu", { p_prova: r.prova, p_rodada: r.rodada }); if (vez === PONTO.vez) provaMostrar(c); }
    catch (e) { if (vez === PONTO.vez) leituraErro(e.message, volta); }
  };
  const visivel = () => { if (document.hidden) saida(); else if (saiu) volta(); };
  const outraTela = () => { if (!saiu) convRpc("prova_saiu", dados, true).catch(() => {}); provaSoltar(); };
  document.addEventListener("visibilitychange", visivel); window.addEventListener("pagehide", saida); window.addEventListener("hashchange", outraTela);
  // Sem limite de tempo, a tela não pode apagar sozinha enquanto a pessoa pensa.
  if (navigator.wakeLock) navigator.wakeLock.request("screen").then(t => { if (solto) t.release(); else tela = t; }).catch(() => {});
  provaVigia = () => { solto = true; document.removeEventListener("visibilitychange", visivel); window.removeEventListener("pagehide", saida); window.removeEventListener("hashchange", outraTela); if (tela) tela.release().catch(() => {}); };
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
const DIR_CAIU = "Seu acesso da diretoria expirou. Toque em Início, abra o Painel da Diretoria e entre de novo.";
async function rankingAbrir(){
  leituraParar(); pontoParar(); const vez = PONTO.vez;
  if (!acessoLogado()) return pontoLogin();
  pontoEl().innerHTML = `<section class="hero">Carregando o ranking…</section>`;
  try {
    const r = await provaRpc("prova_ranking", { p_token: PONTO.token || null }); if (vez !== PONTO.vez) return;
    if (!r.ok) return PONTO.token ? pontoSessaoCaiu() : leituraErro(DIR_CAIU, rankingAbrir);
    rankingTela(r);
  } catch (e) { if (vez === PONTO.vez) leituraErro(e.message, rankingAbrir); }
}
const RK_ABAS = { hoje: "Hoje", semana: "Semana", mes: "Mês", geral: "Geral" };
const RK_TITULO = { hoje: "Ranking de hoje", semana: "Ranking da semana", mes: "Ranking do mês", geral: "Ranking geral da Aratan" };
const RK_QUANDO = { hoje: "Recomeça todo dia", semana: "Recomeça toda segunda-feira", mes: "Recomeça todo dia 1º", geral: "Soma tudo, sem zerar" };
// Abre em "Hoje" se alguém já fez a provinha do dia; senão, no geral.
function rankingTela(r, modo){
  const todos = r.rankings || { geral: r.lista }; modo = modo || (todos.hoje && todos.hoje.length ? "hoje" : "geral");
  const l = todos[modo], eu = l.find(x => x.eu), fez = eu && eu.provas > 0, minha = todos.geral.find(x => x.eu), nome = minha ? minha.nome.split(" ")[0] : "";   // a diretoria vê a lista sem ter lugar nela
  pontoEl().innerHTML = `<section class="topo" style="margin-bottom:16px"><div class="kicker" style="color:rgba(255,255,255,.8);font-weight:400;padding-top:8px">${RK_TITULO[modo]}</div><h1>${!minha ? "Como está a equipe" : fez ? `${esc(nome)}, você está em ${eu.geral}º` : modo === "hoje" ? "Faça a provinha de hoje para entrar" : "Faça uma provinha para entrar"}</h1>
      ${!minha ? "" : `<dl class="pv-meus"><div><dt>Seus pontos</dt><dd>${fez ? eu.pontos : 0}</dd></div><div><dt>Seu lugar</dt><dd>${fez ? eu.geral + "º" : "–"}</dd></div><div><dt>Provinhas</dt><dd>${fez ? eu.provas : 0}</dd></div></dl>`}</section>
    ${convCopiaTxt(r)}<section class="card">${r.rankings ? `<div class="rk-abas">${Object.keys(RK_ABAS).map(k => `<button type="button" data-rk="${k}" aria-pressed="${k === modo}">${RK_ABAS[k]}</button>`).join("")}</div>` : ""}<p class="muted">Todos os condomínios. ${RK_QUANDO[modo]}.</p>
      ${l.length ? `<ol class="rk">${l.map(x => `<li class="${x.eu ? "eu" : ""}${x.provas && x.geral <= 3 ? ` p${x.geral}` : ""}"><i>${x.geral}</i><span><b>${esc(x.nome)}${x.eu ? " (você)" : ""}</b><small>${esc(x.condominio)} · ${x.provas ? `${x.provas} ${x.provas === 1 ? "provinha" : "provinhas"}, ${x.aproveitamento}% de acerto` : "ainda sem provinha"}</small></span><strong>${x.pontos}<small>pontos</small></strong></li>`).join("")}</ol>` : `<p class="lead">Ninguém fez provinha neste período ainda.${minha ? " Que tal começar?" : ""}</p>`}
      ${fez || !minha ? "" : `<div class="row"><a class="primary btnlink" href="#leitura">${ic("livro")}Ir para o POP do dia</a></div>`}</section>
    <section class="card"><details><summary>Como funciona a pontuação</summary><p class="muted">Depois de ler o POP do dia e dar o ciente, você responde 5 perguntas, uma por vez, sem limite de tempo. Quem sai no meio recebe outras perguntas e, na segunda vez, outro POP para ler. Cada acerto vale 10 pontos, até 50 por dia. Os mesmos pontos contam nos quatro rankings: hoje, semana, mês e geral. O geral soma tudo, sem zerar. Se houver empate, fica na frente quem tem a maior porcentagem de acerto.</p></details></section>`;
  pontoEl().querySelectorAll("[data-rk]").forEach(b => { b.onclick = () => { rankingTela(r, b.dataset.rk); pontoEl().querySelector(`[data-rk=${b.dataset.rk}]`).focus(); }; });
}
