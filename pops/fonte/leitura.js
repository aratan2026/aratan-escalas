// POP do dia: leitura obrigatória diária, com o mesmo login do ponto. Depois do ciente vem a provinha (prova.js).
// Quem escolhe o POP, conta o ciclo e grava o ciente é o servidor (diretoria/supabase-leitura.sql).
let leituraTimer = 0;
const leituraData = iso => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

// Texto integral do POP. O mesmo desenho serve para a leitura e para o comprovante da diretoria.
function popCompleto(p){
  const lista = a => `<ul class="plain">${(a || []).map(x => `<li>${esc(x)}</li>`).join("")}</ul>`;
  const pares = a => `<ul class="plain">${(a || []).map(x => `<li><b>${esc(x[0])}:</b> ${esc(x.slice(1).join("; "))}</li>`).join("")}</ul>`;
  const bloco = (t, h, tem) => tem && tem.length ? `<h3>${t}</h3>${h}` : "";
  const txt = (t, v) => bloco(t, `<p style="margin:0">${esc(v)}</p>`, v);
  return txt("Objetivo", p.objetivo) + txt("Quando aplicar", p.frequencia) + txt("A quem se aplica", p.aplicacao) + bloco("Definições", pares(p.definicoes), p.definicoes)
    + bloco("Responsáveis", pares(p.responsaveis), p.responsaveis) + bloco("Antes de começar", lista(p.requisitos), p.requisitos) + bloco("Materiais", lista(p.materiais), p.materiais)
    + bloco("Segurança", lista(p.seguranca), p.seguranca)
    + bloco("O que fazer, passo a passo", `<ol class="steps">${(p.etapas || []).map(([q, a]) => `<li><span class="who">${esc(q)}</span>${esc(a)}</li>`).join("")}</ol>`, p.etapas)
    + bloco("Situações especiais", pares(p.excecoes), p.excecoes) + bloco("Critérios de qualidade", lista(p.criterios), p.criterios) + bloco("Registros", pares(p.registros), p.registros)
    + bloco("Documentos relacionados", lista(p.documentos), p.documentos) + txt("Base no Regulamento", p.base);
}

async function leituraRpc(fn, args){
  let t;
  try {
    if (navigator.onLine === false && !CONV_COPIA.includes(fn)) throw new TypeError("sem rede");
    return await Promise.race([convRpc(fn, Object.assign({ p_token: PONTO.token }, args)), new Promise((_, falha) => { t = setTimeout(() => falha(new TypeError("demorou")), 12000); })]);
  }
  catch (e) {
    if (e.codigo === "PGRST202") throw Object.assign(new Error("A leitura diária ainda está sendo ativada pela diretoria. Tente mais tarde."), { inativo: true });
    if (e instanceof TypeError) throw Object.assign(new Error("Sem internet, e os POPs ainda não ficaram guardados neste celular. Abra esta tela uma vez com internet."), { semRede: true });
    throw e;
  } finally { clearTimeout(t); }
}
// ---------- Sem internet ----------
// Os próximos POPs ficam guardados no celular (leitura_guardar). O ciente dado sem conexão espera na fila do ponto e sobe sozinho.
const leituraDia = iso => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
async function leituraCientes(){
  const c = pontoCache(), n = c && c.sit.numero;
  try { return (await cientesLer()).filter(x => x.token === PONTO.token || (n && x.numero === n)); } catch (e) { return []; }
}
// Situação do servidor, ou a última cópia acertada para hoje, somada aos cientes que ainda não subiram.
async function leituraSituacao(){
  if (navigator.onLine !== false && (await leituraCientes()).length) await filaEnviar().catch(() => {});
  let s = await leituraRpc("leitura_situacao"); if (!s.ok) return s;
  const hoje = leituraDia(Date.now());
  if (s.copia && s.hoje && leituraDia(s.hoje.ciente_em) !== hoje) s = { ...s, hoje: null, pendente: s.total > 0 };
  for (const c of await leituraCientes()) {
    if (s.historico.some(h => h.code === c.code && h.ciclo === c.ciclo)) continue;
    const h = { code: c.code, titulo: c.titulo, ciente_em: c.dados.ciente, ciclo: c.ciclo, local: true };
    s = { ...s, lidos: Math.min(s.total, s.lidos + 1), historico: [h, ...s.historico] };
    if (leituraDia(h.ciente_em) === hoje) s = { ...s, hoje: h, pendente: false };
  }
  return s;
}
async function leituraLocal(){
  const g = await leituraRpc("leitura_guardar"), feitos = (await leituraCientes()).map(c => c.dados.versao);
  const r = g.ok && g.itens.find(i => !feitos.includes(i.versao_id));
  return r ? { ...r, local: true } : null;
}
// Só se guarda o ciente quando o banco já sabe recebê-lo depois (a cópia de leitura_guardar é a prova disso).
async function leituraGuardarCiente(r, aberto){
  const c = pontoCache();
  await cienteGuardar({ chave: crypto.randomUUID(), token: PONTO.token, numero: c && c.sit.numero, code: r.conteudo.code, titulo: r.conteudo.title, ciclo: r.ciclo,
    dados: { versao: r.versao_id, aberto: new Date(Math.min(aberto, Date.now())).toISOString(), ciente: new Date().toISOString(), aparelho: pontoAparelho() } });
  try { await filaMetaGuardar("servidor", { url: SB_URL, chave: SB_KEY }); } catch (e) {}
  await pontoSincronizar();
}
function leituraParar(){ clearInterval(leituraTimer); }
function leituraErro(msg, denovo){
  leituraParar();
  pontoEl().innerHTML = `<section class="hero"><div class="alert amber" role="alert" style="margin:0">${esc(msg)}</div><div class="row"><button class="primary" id="lDeNovo" type="button">Tentar de novo</button></div></section>`;
  document.getElementById("lDeNovo").onclick = denovo;
}

async function leituraAbrir(){
  leituraParar(); pontoParar(); const vez = PONTO.vez;
  if (!PONTO.token) return pontoLogin();
  pontoEl().innerHTML = `<section class="hero">Carregando o POP do dia…</section>`;
  try {
    const s = await leituraSituacao(); if (vez !== PONTO.vez) return;
    if (!s.ok) return pontoSessaoCaiu();
    if (!s.ativo) return leituraErro("A diretoria ainda não liberou os POPs para leitura.", leituraAbrir);
    const pv = await provaSituacao(); if (vez !== PONTO.vez) return;
    if (!s.pendente) return leituraFeita(s, pv);
    if (pv && pv.pendente && !PONTO.pulou) return provaConvite(pv.pendente);
    const r = await leituraRpc("leitura_abrir").catch(async e => { const l = e.semRede && await leituraLocal().catch(() => null); if (l) return l; throw e; }); if (vez !== PONTO.vez) return;
    if (r.erro === "sessao") return pontoSessaoCaiu();
    if (!r.ok) return leituraErro(r.mensagem, leituraAbrir);
    if (r.feito) return leituraAbrir();
    leituraTela(r, s); if (!r.local) leituraRpc("leitura_guardar").catch(() => {});
  } catch (e) { if (vez === PONTO.vez) leituraErro(e.message, leituraAbrir); }
}

const leituraHist = s => `<section class="card"><details><summary>POPs que já li (${s.historico.length})</summary>${s.historico.length ? s.historico.map(h => `<div class="p-dia"><b>${esc(h.code)}</b> · ${esc(h.titulo)}<div class="muted">Ciente em ${leituraData(h.ciente_em)} às ${pontoHora(h.ciente_em)} · ciclo ${h.ciclo}</div></div>`).join("") : `<p class="muted">Seus cientes vão aparecer aqui.</p>`}</details></section>`;
const leituraBarra = (n, t) => `<div class="l-barra" role="img" aria-label="${n} de ${t} POPs lidos"><i style="width:${Math.min(100, Math.round(n / t * 100))}%"></i></div>`;

// "troca" vem da provinha: envia o ciente do POP novo de quem saiu dela duas vezes, e devolve a próxima fase.
function leituraTela(r, s, troca){
  const p = r.conteudo, rotulo = troca ? "Dar ciente e ir para a provinha" : "Dar ciente";
  pontoEl().innerHTML = `<section class="hero">${troca ? `<div class="kicker">POP novo para a provinha</div><div class="alert amber" role="alert"><b>Você saiu da provinha de novo</b>Por isso o POP foi trocado. Leia este até o fim, dê o ciente e faça a provinha nova.</div>` : `<div class="kicker">POP do dia · ${r.posicao} de ${r.total}${r.ciclo > 1 ? ` · ciclo ${r.ciclo}` : ""}</div>${leituraBarra(r.posicao - 1, r.total)}
      ${r.local ? `<div class="alert info" style="margin:0 0 12px"><b>Sem internet</b>Pode ler e dar o ciente normalmente. Ele fica guardado neste celular e é enviado sozinho quando a internet voltar.</div>` : ""}<p class="lead">${esc(s.nome.split(" ")[0])}, leia até o fim e dê o ciente. A leitura é obrigatória, um POP por dia.</p>`}
      <div class="code">${esc(p.code)}</div><h1>${esc(p.title)}</h1><div class="rule"></div><p class="muted">Versão ${r.versao}, liberada pela diretoria em ${leituraData(r.liberado_em)}.</p>
      ${popCompleto(p)}<div id="lFim"></div></section>
    <section class="card l-ciente"><label class="l-check"><input type="checkbox" id="lLi" disabled> <span>Li o ${esc(p.code)} até o fim, fui orientado sobre este procedimento e sei que devo segui-lo.</span></label>
      <button class="primary p-grande" id="lOk" type="button" disabled>${rotulo}</button><p class="muted" id="lMsg" role="status"></p>
      <p class="muted">Ficam registrados seu nome, o texto lido, a data, a hora e o celular usado, para a ARATAN comprovar a orientação. Não entendeu alguma parte? Fale com a Gerência e Supervisão antes de dar o ciente.</p></section>${troca ? "" : leituraHist(s)}`;
  window.scrollTo(0, 0);
  const li = document.getElementById("lLi"), ok = document.getElementById("lOk"), msg = document.getElementById("lMsg"), fimEl = document.getElementById("lFim");
  const aberto = Date.now(), cron = performance.now(); let ate = aberto + r.minimo * 1000, chegou = false;
  const pinta = () => {
    const falta = Math.ceil((ate - Date.now()) / 1000);
    if (!chegou && fimEl.getBoundingClientRect().top < innerHeight) chegou = true;
    const pode = chegou && falta <= 0;
    li.disabled = !pode; ok.disabled = !pode || !li.checked;
    msg.textContent = !pode ? (falta > 0 ? `Leia com calma. O ciente libera em ${Math.floor(falta / 60)}:${String(falta % 60).padStart(2, "0")}.` : "Role até o fim do texto para liberar o ciente.") : li.checked ? "" : "Marque a caixa acima para dar o ciente.";
  };
  li.onchange = pinta; leituraParar(); leituraTimer = setInterval(pinta, 500); pinta();
  ok.onclick = async () => {
    leituraParar(); const vez = PONTO.vez; ok.disabled = li.disabled = true; ok.textContent = "Registrando…";
    const volta = t => { ok.textContent = rotulo; leituraTimer = setInterval(pinta, 500); pinta(); msg.textContent = ""; let e = document.getElementById("lErro"); if (!e) { e = document.createElement("div"); e.id = "lErro"; e.className = "conv-erro"; e.setAttribute("role", "alert"); msg.after(e); } e.textContent = t; };
    try {
      // Sem o servidor para conferir, o tempo de leitura vale pelo cronômetro, que não muda com o relógio do celular.
      const local = async () => {
        const lido = performance.now() - cron, faltam = Math.ceil(r.minimo - lido / 1000); if (faltam > 0) return { erro: "cedo", faltam, mensagem: "Leia o POP com calma até o fim antes de dar o ciente." };
        await leituraGuardarCiente(r, Math.min(aberto, new Date().getTime() - r.minimo * 1000)); return { ok: true };
      };
      const c = await (troca ? troca() : r.local ? local() : leituraRpc("leitura_ciente", { p_versao: r.versao_id, p_aparelho: pontoAparelho() }).catch(async e => { if (e.semRede && await filaMeta("copia:leitura_guardar").catch(() => null)) return local(); throw e.semRede ? new Error("Sem internet. O texto continua aqui: verifique a conexão e tente de novo.") : e; })); if (vez !== PONTO.vez) return;
      if (c.erro === "sessao") return pontoSessaoCaiu();
      if (c.erro === "cedo") { ate = Date.now() + c.faltam * 1000; return volta(c.mensagem); }
      if (!c.ok) return leituraErro(c.mensagem, leituraAbrir);
      if (troca) provaMostrar(c); else leituraAbrir();
    } catch (e) { if (vez === PONTO.vez) volta(e.message); }
  };
}

function leituraFeita(s, pv){
  const h = s.hoje, fim = s.lidos >= s.total;
  pontoEl().innerHTML = `<section class="hero" role="status">${pontoFeito}<h1 style="text-align:center">Leitura de hoje concluída</h1>
      <p class="lead" style="text-align:center"><b>${esc(h.code)}</b> · ${esc(h.titulo)}<br>Ciente em ${leituraData(h.ciente_em)} às <b>${pontoHora(h.ciente_em)}</b><br><span class="muted">${h.local ? "Guardado neste celular. Ele é enviado sozinho quando a internet voltar, e aí a provinha é liberada." : `Comprovante nº ${h.id} · ${esc(h.codigo.slice(0, 12))}`}</span></p>
      ${provaCartao(pv)}${leituraBarra(s.lidos, s.total)}<p class="muted" style="text-align:center">${fim ? `Você leu todos os ${s.total} POPs. O próximo dia começa um novo ciclo.` : `${s.lidos} de ${s.total} POPs lidos neste ciclo. Amanhã tem outro.`}</p>
      <div class="row"><a class="ghost btnlink" href="#ponto">${ic("relogio")}Ir para o ponto</a><a class="ghost btnlink" href="#pops">${ic("pops")}Consultar os POPs</a><a class="ghost btnlink" href="#ranking">${ic("trofeu")}Ver o ranking</a></div></section>${leituraHist(s)}`;
  const ir = document.getElementById("pvIr"); if (ir) ir.onclick = provaAbrir;
  window.scrollTo(0, 0);
}

// Lembrete na tela inicial e no ponto. Nunca impede de bater o ponto nem de consultar um POP numa ocorrência.
async function leituraPendente(){ if (!PONTO.token) return false; try { const s = await leituraSituacao(); return s.ok && s.pendente; } catch (e) { return false; } }
async function leituraInicio(){
  const el = document.getElementById("opLeitura"); el.classList.remove("l-pend");
  const t = el.querySelector("small"); t.textContent = "Leitura obrigatória: um procedimento por dia, com o seu ciente.";
  if (soPops()) return;
  if (await leituraPendente()) { el.classList.add("l-pend"); t.textContent = "Você ainda não leu o POP de hoje. Toque para ler e dar o ciente."; return; }
  const pv = await provaSituacao();
  if (pv && pv.pendente) { el.classList.add("l-pend"); t.textContent = `Falta a provinha do ${pv.pendente.code}. Toque para responder e somar pontos.`; }
}
async function leituraAviso(el){
  if (el && await leituraPendente()) el.innerHTML = `<div class="alert amber" style="margin:0 0 14px"><b>Falta ler o POP de hoje</b>A leitura é obrigatória e leva poucos minutos.<div class="row"><a class="primary btnlink" href="#leitura">${ic("livro")}Ler agora</a></div></div>`;
  else if (el) { const pv = await provaSituacao(); if (pv && pv.pendente) el.innerHTML = `<div class="alert info" style="margin:0 0 14px"><b>Falta a provinha do ${esc(pv.pendente.code)}</b>São 5 perguntas e valem até 50 pontos no ranking.<div class="row"><a class="primary btnlink" href="#leitura">${ic("lapis")}Fazer a provinha</a></div></div>`; }
}
