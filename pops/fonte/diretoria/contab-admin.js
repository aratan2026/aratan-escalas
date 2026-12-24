// Aba Contabilidade no acesso da diretoria: visão geral, lançamentos, sócios e explicação dos números.
// As contas ficam em contab-lib.js; os dados, só no banco (supabase-contabilidade.sql).
import { NAT, reais, cent, lerValor, noCaixa, resumo, porMes, porCategoria, porCondominio, porSocio, escala } from './contab-lib.js';
import { cel } from './ponto-admin.js';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dataBR = (d) => d.split('-').reverse().join('/');
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const mesTxt = (m) => `${MESES[Number(m.slice(5, 7)) - 1]} de ${m.slice(0, 4)}`;
const mesCurto = (m) => `${MESES[Number(m.slice(5, 7)) - 1].slice(0, 3)}/${m.slice(2, 4)}`;
const perTxt = (p) => (!p ? 'Desde o começo' : p.length === 4 ? `Ano de ${p}` : mesTxt(p)[0].toUpperCase() + mesTxt(p).slice(1));
const hojeISO = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const cor = (n) => `<i class="ctCor" style="background:${NAT[n].cor}"></i>`;
const CATS = {
  receita: ['Mensalidade de condomínio', 'Implantação de condomínio', 'Serviço avulso', 'Curso ou treinamento', 'Comissão de parceiro', 'Outras receitas'],
  despesa: ['Salários e encargos', 'Pró-labore', 'Impostos e taxas', 'Contador e jurídico', 'Aluguel e contas', 'Sistemas e internet', 'Combustível', 'Alimentação', 'Material de consumo', 'Marketing', 'Juros e tarifas do banco', 'Outras despesas'],
  investimento: ['Uniformes', 'Equipamentos e móveis', 'Sistemas e aplicativos', 'Marca e marketing', 'Abertura da empresa', 'Documentação do veículo', 'Combustível', 'Pedágio', 'Alimentação', 'Treinamento da equipe', 'Outros investimentos'],
  aporte: [], retirada: ['Distribuição de lucro', 'Devolução de aporte'],
};
const SUBS = { geral: 'Resumo', lanc: 'Lançamentos', socios: 'Sócios', entenda: 'Entenda' };
const E = { sub: 'geral', periodo: '', busca: '', nat: '', mes: '' };   // guarda onde a pessoa estava ao salvar
let D = null;

// leitor = sócio com acesso próprio: vê tudo daqui e não altera nada. O banco também recusa a escrita dele.
export async function abaContabilidade(el, sb, aviso = '', leitor = false) {
  const ler = async () => { const r = []; for (;;) { const { data, error } = await sb.from('fin_lancamentos').select('*').order('data', { ascending: false }).order('criado_em', { ascending: false }).order('id').range(r.length, r.length + 999); if (error) return { error }; r.push(...data); if (data.length < 1000) return { data: r }; } };
  const [l, s, c, a] = await Promise.all([ler(), sb.from('fin_socios').select('*').order('nome'), leitor ? sb.rpc('fin_condominios') : sb.from('condominios').select('id, nome, ativo').order('nome'), leitor ? { data: [] } : sb.from('fin_acessos').select('socio_id, email')]);
  const erro = l.error || s.error || c.error || a.error;
  if (erro) { const falta = /PGRST205|42P01/.test(erro.code); el.innerHTML = `<div class="alert red"><b>${falta ? 'Falta ativar a contabilidade no banco' : 'Erro ao carregar'}</b>${falta ? 'Rode o arquivo supabase-contabilidade.sql no Supabase (SQL Editor) uma vez e recarregue esta página.' : esc(erro.message)}</div>`; return; }
  D = { lanc: l.data, socios: s.data, condos: c.data || [], leitor, acessos: new Map(a.data.map((x) => [x.socio_id, x.email])) };
  const ctx = { el, sb, recarregar: (a) => abaContabilidade(el, sb, a, leitor) };
  el.innerHTML = `<div class="rk-abas ctAbas">${Object.entries(SUBS).map(([k, t]) => `<button type="button" data-sub="${k}">${t}</button>`).join('')}</div><div class="ctAviso" role="status">${aviso}</div><div class="ctC"></div>`;
  const abrir = () => { el.querySelectorAll('[data-sub]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sub === E.sub))); ({ geral: telaGeral, lanc: telaLanc, socios: telaSocios, entenda: telaEntenda })[E.sub](el.querySelector('.ctC'), ctx); };
  ctx.ir = (sub) => { E.sub = sub; el.querySelector('.ctAviso').innerHTML = ''; abrir(); };
  el.querySelectorAll('[data-sub]').forEach((b) => { b.onclick = () => ctx.ir(b.dataset.sub); });
  abrir();
}

// ---------- Resumo ----------
function seletorPeriodo() {
  const ms = [...new Set([hojeISO().slice(0, 7), ...D.lanc.filter((l) => l.pago).map((l) => l.data.slice(0, 7))])].sort().reverse(), anos = [...new Set(ms.map((m) => m.slice(0, 4)))];
  const op = (v, t) => `<option value="${v}"${E.periodo === v ? ' selected' : ''}>${t}</option>`;
  return `<select class="ctPer" aria-label="Período">${op('', 'Desde o começo')}${anos.map((a) => op(a, `Ano de ${a}`)).join('')}${ms.map((m) => op(m, perTxt(m))).join('')}</select>`;
}
const situacao = (v) => (v > 0 ? ['Positivo', 'tBom'] : v < 0 ? ['Negativo', 'tRuim'] : ['Zerado', '']);

// A explicação em palavras, com os números do período.
function leitura(r) {
  const p = [];
  const ent = [r.aporte && `<b>${reais(r.aporte)}</b> vieram dos sócios (não é lucro)`, r.receita && `<b>${reais(r.receita)}</b> vieram do trabalho da empresa`].filter(Boolean);
  p.push(ent.length ? `Entraram <b>${reais(r.entrou)}</b>: ${ent.join(' e ')}.` : 'Não entrou dinheiro neste período.');
  const sai = [r.investimento && `<b>${reais(r.investimento)}</b> foram investimento`, r.despesa && `<b>${reais(r.despesa)}</b> foram despesa do dia a dia`, r.retirada && `<b>${reais(r.retirada)}</b> foram pagos a sócios`].filter(Boolean);
  if (sai.length) p.push(`Saíram <b>${reais(r.saiu)}</b>: ${sai.length > 1 ? sai.slice(0, -1).join(', ') + ' e ' + sai[sai.length - 1] : sai[0]}.`);
  p.push(!r.receita && !r.despesa ? 'A operação ainda não teve receita nem despesa do dia a dia, então <b>não há lucro nem prejuízo</b>.'
    : r.resultado > 0 ? `As receitas passaram das despesas: <b>lucro de ${reais(r.resultado)}</b>.` : r.resultado < 0 ? `As despesas passaram das receitas: <b>prejuízo de ${reais(-r.resultado)}</b>.` : 'Receitas e despesas empataram: <b>nem lucro nem prejuízo</b>.');
  return p;
}
function recuperar(r) {
  if (!r.investidoVida) return '';
  return r.aRecuperar ? `Desde o começo foram investidos <b>${reais(r.investidoVida)}</b>. ${r.lucroVida > 0 ? `O lucro já cobriu ${reais(r.lucroVida)}; faltam` : 'Faltam'} <b>${reais(r.aRecuperar)}</b> de lucro para esse dinheiro voltar.` : `O lucro acumulado já cobriu todo o investimento de <b>${reais(r.investidoVida)}</b>.`;
}

function telaGeral(c, ctx) {
  if (!D.lanc.length && D.leitor) { c.innerHTML = '<section class="card"><h3>Nenhum lançamento ainda</h3><p class="muted">Quando a diretoria lançar, o saldo e os gráficos aparecem aqui.</p></section>'; return; }
  if (!D.lanc.length) { c.innerHTML = `<section class="card"><h3>Nenhum lançamento ainda</h3><p class="muted">Lance o primeiro aporte, gasto ou recebimento. Os gráficos e o saldo aparecem aqui na hora.</p><button class="primary ctIr" type="button">Fazer o primeiro lançamento</button></section>`; c.querySelector('.ctIr').onclick = () => ctx.ir('lanc'); return; }
  const r = resumo(D.lanc, E.periodo), [sit, cls] = situacao(r.saldo), prev = D.lanc.filter((l) => !l.pago).sort((a, b) => a.data.localeCompare(b.data));
  const pagar = prev.filter((l) => NAT[l.natureza].sinal < 0).reduce((s, l) => s + cent(l.valor), 0), receber = prev.filter((l) => NAT[l.natureza].sinal > 0 && !l.em_bens).reduce((s, l) => s + cent(l.valor), 0);
  const cats = porCategoria(D.lanc, E.periodo), maior = Math.max(1, ...cats.map((x) => x.total)), cds = porCondominio(D.lanc, E.periodo, D.condos), hoje = hojeISO();
  const lucro = r.resultado > 0 ? 'Lucro' : r.resultado < 0 ? 'Prejuízo' : 'Lucro ou prejuízo';
  c.innerHTML = `<section class="card ctSaldo"><div class="ctTopo"><span>${E.periodo ? `Saldo no fim de ${E.periodo.length === 4 ? E.periodo : mesTxt(E.periodo)}` : 'Saldo em caixa hoje'}</span>${seletorPeriodo()}</div>
      <strong>${reais(r.saldo)}</strong><span class="tag ${cls}">${sit}</span>
      ${r.saldo < 0 ? '<p>Saldo negativo: foi gasto mais do que entrou até aqui. Alguém pagou do próprio bolso, ou falta lançar uma entrada.</p>' : ''}</section>
    <div class="ctNum">${[['Entrou', r.entrou, 'receitas e aportes'], ['Saiu', r.saiu, 'tudo o que foi pago'], ['Investido', r.investimento, 'não é prejuízo'], [lucro, r.resultado, 'receitas menos despesas']].map(([t, v, d]) => `<div class="card"><span>${t}</span><b>${reais(v)}</b><small>${d}</small></div>`).join('')}</div>
    <section class="card"><h3>O que esses números dizem</h3>${leitura(r).map((p) => `<p>${p}</p>`).join('')}${recuperar(r) ? `<p>${recuperar(r)}</p>` : ''}<button class="ghost p-peq ctEnt" type="button">Entenda cada termo</button></section>
    <section class="card"><h3>Entradas e saídas por mês</h3><div class="ctGraf"></div></section>
    <section class="card"><h3>Para onde foi o dinheiro</h3>${cats.length ? `<div class="ctLeg">${cor('investimento')}Investimento ${cor('despesa')}Despesa</div><ul class="ctBar">${cats.map((x) => `<li><span>${esc(x.categoria)}</span><b>${reais(x.total)}</b><i style="width:${Math.max(1, x.total / maior * 100)}%;background:${NAT[x.natureza].cor}" title="${NAT[x.natureza].nome}"></i></li>`).join('')}</ul>` : '<p class="muted">Nenhum gasto neste período.</p>'}</section>
    ${cds.length ? `<section class="card"><h3>Resultado por condomínio</h3>${cds.map((x) => `<div class="aL"><div class="ctLin"><b>${esc(x.nome)}</b><b>${x.resultado > 0 ? 'Lucro' : x.resultado < 0 ? 'Prejuízo' : 'Zerado'} ${reais(Math.abs(x.resultado))}</b></div><div class="muted">Receita ${reais(x.receita)} · Despesa ${reais(x.despesa)}${x.investimento ? ` · Investimento ${reais(x.investimento)}` : ''}</div></div>`).join('')}</section>` : ''}
    <section class="card"><h3>A pagar e a receber</h3>${prev.length ? `<p class="muted">A pagar ${reais(pagar)} · A receber ${reais(receber)}. Ainda não contam no saldo.</p>${prev.map((l) => `<div class="aL"><div class="ctLin"><span><b>${esc(l.descricao)}</b><br><span class="muted">${cor(l.natureza)}${nomeNat(l)} · ${l.data < hoje ? '<b class="tVerm">venceu em' : '<b>para'} ${dataBR(l.data)}</b></span></span><b>${sinal(l)}</b></div>${D.leitor ? '' : `<button class="ghost p-peq" type="button" data-pagar="${l.id}">${NAT[l.natureza].sinal > 0 ? 'Marcar como recebido' : 'Marcar como pago'}</button>`}</div>`).join('')}` : `<p class="muted">Nada previsto.${D.leitor ? '' : ' Ao lançar, escolha "Previsto" para contas futuras.'}</p>`}<div class="ctMsg"></div></section>
    <section class="card"><h3>${D.leitor ? 'Baixar o relatório' : 'Mostrar aos sócios'}</h3><p class="muted">O relatório tem o resumo, o gráfico, o que cada sócio colocou e todos os lançamentos do período.</p><div class="row"><button class="primary ctPdf" type="button">Abrir para PDF</button><button class="ghost ctEnv" type="button">Enviar resumo</button><button class="ghost ctCsv" type="button">Baixar planilha</button></div></section>`;
  c.querySelector('.ctPer').onchange = (e) => { E.periodo = e.target.value; E.mes = ''; telaGeral(c, ctx); };
  c.querySelector('.ctEnt').onclick = () => { ctx.ir('entenda'); ctx.el.scrollIntoView(); };
  grafico(c.querySelector('.ctGraf'), porMes(D.lanc, E.periodo));
  c.querySelectorAll('[data-pagar]').forEach((b) => { b.onclick = async () => {
    b.disabled = true; const { error } = await ctx.sb.from('fin_lancamentos').update({ pago: true, data: hojeISO() }).eq('id', b.dataset.pagar);
    if (error) { b.disabled = false; c.querySelector('.ctMsg').innerHTML = `<div class="conv-erro">${esc(error.message)}</div>`; return; }
    ctx.recarregar('<div class="alert green"><b>Baixado com a data de hoje</b>Se foi em outro dia, corrija em Lançamentos.</div>'); }; });
  c.querySelector('.ctPdf').onclick = () => relatorio(E.periodo); c.querySelector('.ctCsv').onclick = () => baixarCsv(E.periodo);
  c.querySelector('.ctEnv').onclick = () => enviar(textoResumo(E.periodo));
}
async function enviar(text) { try { if (navigator.share) return await navigator.share({ text }); } catch (e) { if (e.name === 'AbortError') return; } window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener'); }
const nomeNat = (l) => NAT[l.natureza].nome + (l.em_bens ? ' em bens' : '');
const sinal = (l) => (l.em_bens ? '' : NAT[l.natureza].sinal > 0 ? '+ ' : '− ') + reais(cent(l.valor));

// Colunas: entradas para cima, saídas para baixo, na mesma escala. Linha: saldo acumulado.
function svgMeses(ms, W, sel) {
  const H = 270, T = 14, B = 26, max = Math.max(0, ...ms.flatMap((m) => [m.entrou, m.saldo])), min = Math.min(0, ...ms.flatMap((m) => [-m.saiu, m.saldo]));
  const g = escala(min / 100, max / 100), lo = g[0] * 100, hi = g[g.length - 1] * 100, rot = (v) => (Math.abs(v) >= 1e4 ? `${(v / 1e3).toLocaleString('pt-BR')} mil` : v.toLocaleString('pt-BR')).replace('-', '−');
  const L = Math.max(...g.map((v) => rot(v).length)) * 7 + 10, y = (v) => T + (hi - v) / (hi - lo) * (H - T - B), faixa = (W - L - 6) / ms.length, x = (i) => L + faixa * (i + .5), larg = Math.min(24, faixa * .6);
  const ret = (i, a, b, cor, ponta) => { const t = y(Math.max(a, b)), h = Math.max(1, Math.abs(y(a) - y(b)) - (ponta ? 0 : 2)), q = Math.min(4, h), e = x(i) - larg / 2, w = larg, cima = b > a;
    if (!ponta) return `<rect x="${e}" y="${cima ? t + 2 : t}" width="${w}" height="${h}" fill="${cor}"/>`;
    return cima ? `<path d="M${e} ${t + h}V${t + q}q0 ${-q} ${q} ${-q}h${w - 2 * q}q${q} 0 ${q} ${q}V${t + h}z" fill="${cor}"/>` : `<path d="M${e} ${t}v${h - q}q0 ${q} ${q} ${q}h${w - 2 * q}q${q} 0 ${q} ${-q}V${t}z" fill="${cor}"/>`; };
  const col = (m, i) => ['receita|aporte', 'despesa|investimento|retirada'].map((k) => { const ns = k.split('|').filter((n) => m[n]); let a = 0; return ns.map((n, j) => { const b = a + NAT[n].sinal * m[n], s = ret(i, a, b, NAT[n].cor, j === ns.length - 1); a = b; return s; }).join(''); }).join('');
  const passo = Math.ceil(46 / faixa), u = ms.length - 1;
  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Entradas, saídas e saldo por mês. Os valores estão na tabela abaixo.">
    ${g.map((v) => `<line x1="${L}" x2="${W}" y1="${y(v * 100)}" y2="${y(v * 100)}" stroke="${v ? '#E3E7EB' : '#6F7B88'}"/><text x="${L - 6}" y="${y(v * 100) + 4}" text-anchor="end">${rot(v)}</text>`).join('')}
    ${sel == null ? '' : `<rect x="${x(sel) - faixa / 2}" y="${T}" width="${faixa}" height="${H - T - B}" fill="#0E2545" opacity=".06"/>`}
    ${ms.map(col).join('')}
    <polyline points="${ms.map((m, i) => `${x(i)},${y(m.saldo)}`).join(' ')}" fill="none" stroke="#0E2545" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    ${ms.map((m, i) => `<circle cx="${x(i)}" cy="${y(m.saldo)}" r="5" fill="#0E2545" stroke="#fff" stroke-width="2"/>${(u - i) % passo ? '' : `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${mesCurto(m.mes)}</text>`}`).join('')}
    ${sel == null ? '' : ms.map((m, i) => `<rect class="ctAlvo" data-i="${i}" x="${x(i) - faixa / 2}" y="0" width="${faixa}" height="${H}" fill="transparent" tabindex="0" role="button" aria-label="${mesTxt(m.mes)}: entrou ${reais(m.entrou)}, saiu ${reais(m.saiu)}, saldo ${reais(m.saldo)}"/>`).join('')}</svg>`;
}
const legenda = (ms) => `<div class="ctLeg">${Object.keys(NAT).filter((n) => ms.some((m) => m[n])).map((n) => `<span>${cor(n)}${NAT[n].curto}</span>`).join('')}<span><i class="ctCor ctTraco"></i>Saldo acumulado</span></div>`;
function grafico(g, todos) {
  if (!todos.length) { g.innerHTML = '<p class="muted">Nenhum pagamento ou recebimento neste período.</p>'; return; }
  const ms = todos.slice(-12); let sel = Math.max(0, ms.findIndex((m) => m.mes === E.mes)); if (!E.mes) sel = ms.length - 1;
  g.innerHTML = `${legenda(ms)}${todos.length > 12 ? '<p class="muted">Últimos 12 meses do período.</p>' : ''}<div class="ctSvg"></div><div class="ctDet" role="status"></div>
    <details><summary>Ver em tabela</summary><div class="ctRola"><table class="ctTab"><tr><th>Mês</th><th>Entrou</th><th>Saiu</th><th>Investido</th><th>Lucro ou prejuízo</th><th>Saldo</th></tr>${todos.map((m) => `<tr><th>${mesCurto(m.mes)}</th>${[m.entrou, m.saiu, m.investimento, m.resultado, m.saldo].map((v) => `<td>${reais(v)}</td>`).join('')}</tr>`).join('')}</table></div></details>`;
  const caixa = g.querySelector('.ctSvg');
  const pintar = () => {
    const foco = caixa.contains(document.activeElement);
    caixa.innerHTML = svgMeses(ms, Math.max(260, caixa.clientWidth), sel);
    const m = ms[sel]; E.mes = m.mes;
    g.querySelector('.ctDet').innerHTML = `<b>${perTxt(m.mes)}</b><dl>${Object.keys(NAT).filter((n) => m[n]).map((n) => `<dt>${cor(n)}${NAT[n].curto}</dt><dd>${NAT[n].sinal > 0 ? '+' : '−'} ${reais(m[n])}</dd>`).join('')}<dt><i class="ctCor ctTraco"></i>Saldo no fim do mês</dt><dd>${reais(m.saldo)}</dd></dl>${ms.length > 1 ? '<span class="muted">Toque em outro mês do gráfico para ver os valores.</span>' : ''}`;
    caixa.querySelectorAll('.ctAlvo').forEach((a) => { const i = Number(a.dataset.i), ir = () => { if (i !== sel) { sel = i; pintar(); } }; a.onclick = ir; a.onpointerenter = (e) => { if (e.pointerType === 'mouse') ir(); }; a.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ir(); } }; });
    if (foco) caixa.querySelector(`[data-i="${sel}"]`).focus();
  };
  pintar();
  let larg = caixa.clientWidth; const ro = new ResizeObserver(() => { if (!caixa.isConnected) return ro.disconnect(); if (caixa.clientWidth !== larg) { larg = caixa.clientWidth; pintar(); } }); ro.observe(caixa);
}

// ---------- Lançamentos ----------
function formLanc(l) {
  const n = l?.natureza || 'despesa', id = l?.id || 'novo', op = (v, t, s) => `<option value="${v}"${s ? ' selected' : ''}>${esc(t)}</option>`, drive = l?.comprovante.startsWith('https') ? l.comprovante : '';
  return `<form class="dir-form ctForm" data-id="${l ? l.id : ''}">
    <fieldset class="ctNat"><legend>O que é?</legend>${Object.entries(NAT).map(([k, v]) => `<label><input type="radio" name="nat" value="${k}"${k === n ? ' checked' : ''}>${cor(k)}${v.nome}</label>`).join('')}</fieldset><p class="muted ctDica"></p>
    <label>Valor<input name="valor" inputmode="decimal" required placeholder="Ex.: 1.500,00" value="${l ? Number(l.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : ''}"></label>
    <label>Data<input name="data" type="date" required value="${l?.data || hojeISO()}"></label>
    <label>Descrição<input name="desc" required maxlength="200" placeholder="Ex.: Bordado das camisas" value="${esc(l?.descricao)}"></label>
    <label class="ctSoc">Sócio<select name="socio"><option value="">Escolha</option>${D.socios.map((s) => op(s.id, s.nome, l?.socio_id === s.id)).join('')}</select></label>
    ${l ? '' : `<label class="ctQuem">Quem pagou?<select name="quem"><option value="">O caixa da empresa</option>${D.socios.map((s) => op(s.id, `${s.nome}, do próprio bolso`)).join('')}</select></label>`}
    <label class="ctCat">Categoria<input name="cat" maxlength="60" list="ctCats-${id}" value="${esc(l?.categoria)}"></label><datalist id="ctCats-${id}"></datalist>
    <label class="ctPrj">Projeto (opcional: liga o dinheiro do sócio ao que foi pago com ele)<input name="proj" maxlength="80" list="ctProjs" placeholder="Ex.: Uniformes" value="${esc(l?.projeto)}"></label>
    <label class="ctCond">Condomínio (opcional)<select name="condo"><option value="">Nenhum, é da empresa</option>${D.condos.filter((c) => c.ativo || c.id === l?.condominio_id).map((c) => op(c.id, c.nome, l?.condominio_id === c.id)).join('')}</select></label>
    <label class="cAtivo ctBens"><input type="checkbox" name="bens"${l?.em_bens ? ' checked' : ''}> Foi em bens (móveis, equipamentos), sem passar dinheiro pelo caixa</label>
    <label>Situação<select name="pago"><option value="1">Já foi pago ou recebido</option><option value="0"${l && !l.pago ? ' selected' : ''}>Previsto para a data acima</option></select></label>
    ${l ? '' : '<label>Repetir nos próximos meses<input name="rep" type="number" min="0" max="36" value="0"><span class="muted">Ex.: 11 lança também os 11 meses seguintes, como previstos.</span></label>'}
    <label>Comprovante (foto ou PDF, até 10 MB)<input name="arq" type="file" accept="image/*,application/pdf"></label>
    <label>Ou o link do comprovante no Drive<input name="link" type="url" placeholder="https://drive.google.com/..." value="${esc(drive)}"></label>
    ${l?.comprovante ? `<button class="ghost" type="button" data-comp="${l.id}">${ic('doc')}Ver o comprovante atual</button>` : ''}
    <label>Observação (opcional)<input name="obs" maxlength="300" value="${esc(l?.observacao)}"></label>
    <button class="primary" type="submit">${l ? 'Salvar alterações' : 'Lançar'}</button>${l ? `<button class="ghost ctExc" type="button">${ic('lixo')}Excluir lançamento</button>` : ''}<div class="ctMsg" role="status"></div></form>`;
}
const somaMeses = (d, n) => { const [a, m, dia] = d.split('-').map(Number), alvo = new Date(Date.UTC(a, m - 1 + n, 1)), fim = new Date(Date.UTC(a, m + n, 0)).getUTCDate(); alvo.setUTCDate(Math.min(dia, fim)); return alvo.toISOString().slice(0, 10); };

function ligarForm(f, ctx) {
  const l = D.lanc.find((x) => x.id === f.dataset.id), c = f.elements, msg = f.querySelector('.ctMsg'), erro = (t) => { msg.innerHTML = `<div class="conv-erro">${esc(t)}</div>`; };
  const mudar = () => {
    const n = c.nat.value, doSocio = ['aporte', 'retirada'].includes(n), ver = (s, v) => { const x = f.querySelector(s); if (x) x.hidden = !v; };
    f.querySelector('.ctDica').textContent = NAT[n].dica; ver('.ctSoc', doSocio); c.socio.required = doSocio; ver('.ctBens', n === 'aporte'); ver('.ctQuem', NAT[n].sinal < 0 && !doSocio && D.socios.length); ver('.ctCond', !doSocio); ver('.ctCat', n !== 'aporte'); ver('.ctPrj', n !== 'retirada');
    const usadas = D.lanc.filter((x) => x.natureza === n).map((x) => x.categoria).filter(Boolean);
    f.querySelector('datalist').innerHTML = [...new Set([...usadas, ...CATS[n]])].map((x) => `<option value="${esc(x)}">`).join('');
  };
  c.nat.forEach((r) => { r.onchange = mudar; }); mudar(); ligarComprovantes(f, ctx.sb, erro);
  f.onsubmit = async (e) => {
    e.preventDefault(); msg.innerHTML = '';
    const n = c.nat.value, doSocio = ['aporte', 'retirada'].includes(n), valor = lerValor(c.valor.value), arq = c.arq.files[0], link = c.link.value.trim();
    if (!valor) return erro('Confira o valor. Escreva como 1.500,00.');
    if (!c.desc.value.trim()) return erro('Escreva a descrição.');
    if (doSocio && !c.socio.value) return erro(D.socios.length ? 'Escolha o sócio.' : 'Cadastre o sócio primeiro, na aba Sócios.');
    if (link && !/^https:\/\//.test(link)) return erro('O link do comprovante precisa começar com https://');
    if (arq && (arq.size > 10485760 || !/^(image\/|application\/pdf)/.test(arq.type))) return erro('O comprovante precisa ser foto ou PDF, com até 10 MB.');
    const v = { data: c.data.value, natureza: n, descricao: c.desc.value.trim(), categoria: n === 'aporte' ? '' : c.cat.value.trim(), projeto: n === 'retirada' ? '' : c.proj.value.trim(), valor, socio_id: doSocio ? c.socio.value : null,
      condominio_id: doSocio ? null : c.condo.value || null, em_bens: n === 'aporte' && c.bens.checked, pago: c.pago.value === '1', observacao: c.obs.value.trim(), comprovante: link || (l?.comprovante.startsWith('financeiro/') ? l.comprovante : '') };
    if (v.pago && v.data > hojeISO()) return erro('A data está no futuro. Escolha "Previsto" ou corrija a data.');
    const b = f.querySelector('.primary'), rep = l ? 0 : Math.max(0, Math.min(36, Math.floor(Number(c.rep.value)) || 0)), quem = !l && NAT[n].sinal < 0 && !doSocio ? c.quem.value : '';
    b.disabled = true;
    if (arq) {
      msg.innerHTML = '<div class="muted">Enviando o comprovante…</div>';
      const caminho = `financeiro/${crypto.randomUUID()}.${arq.type === 'application/pdf' ? 'pdf' : (arq.type.split('/')[1] || 'jpg').replace(/[^a-z0-9]/g, '')}`, up = await ctx.sb.storage.from('documentos').upload(caminho, arq, { contentType: arq.type });
      if (up.error) { b.disabled = false; return erro(`Não consegui enviar o comprovante: ${up.error.message}`); } v.comprovante = caminho;
    }
    // Sócio pagou do próprio bolso: vira um aporte dele mais o gasto, e o caixa não muda.
    const lista = []; for (let i = 0; i <= rep; i++) { const x = i ? { ...v, data: somaMeses(v.data, i), pago: false, comprovante: '' } : v; if (quem) lista.push({ ...x, natureza: 'aporte', socio_id: quem, categoria: '', condominio_id: null }); lista.push(x); }
    const { error } = l ? await ctx.sb.from('fin_lancamentos').update(v).eq('id', l.id) : await ctx.sb.from('fin_lancamentos').insert(lista);
    if (error) { b.disabled = false; return erro(`Não consegui salvar: ${error.message}`); }
    ctx.recarregar(`<div class="alert green"><b>${l ? 'Alterado' : 'Lançado'}</b>${NAT[n].nome}: ${esc(v.descricao)}, ${reais(cent(valor))}.${quem ? ' O mesmo valor entrou como aporte do sócio que pagou.' : ''}${rep ? ` Mais ${plural(rep, 'mês previsto', 'meses previstos')}.` : ''}</div>`);
    ctx.el.scrollIntoView({ block: 'start' });
  };
  if (l) f.querySelector('.ctExc').onclick = () => {
    msg.innerHTML = `<div class="alert red" role="alert" style="margin-top:0"><b>Excluir "${esc(l.descricao)}"?</b>O valor sai do saldo e dos gráficos. O histórico guarda quem excluiu e quando.<div class="row"><button class="primary ctSim" type="button">Sim, excluir</button><button class="ghost ctNao" type="button">Cancelar</button></div></div>`;
    msg.querySelector('.ctNao').onclick = () => { msg.innerHTML = ''; };
    msg.querySelector('.ctSim').onclick = async (ev) => { ev.target.disabled = true; const { error } = await ctx.sb.from('fin_lancamentos').delete().eq('id', l.id); if (error) return erro(error.message); ctx.recarregar(`<div class="alert green"><b>Excluído</b>${esc(l.descricao)}, ${reais(cent(l.valor))}.</div>`); };
  };
}
function ligarComprovantes(raiz, sb, erro) {
  raiz.querySelectorAll('[data-comp]').forEach((b) => { b.onclick = async () => {
    const l = D.lanc.find((x) => x.id === b.dataset.comp); if (l.comprovante.startsWith('https')) { window.open(l.comprovante, '_blank', 'noopener'); return; }
    const w = window.open('', '_blank');   // aberta no toque: depois da espera o celular bloquearia
    const { data, error } = await sb.storage.from('documentos').createSignedUrl(l.comprovante, 300);
    if (error) { w?.close(); return erro(`Não consegui abrir o comprovante: ${error.message}`); }
    if (w) { w.opener = null; w.location = data.signedUrl; } else location.href = data.signedUrl; }; });
}

const verLanc = (l) => `<div class="ctVer"><p>${l.pago ? 'Já foi pago ou recebido.' : 'Previsto: ainda não conta no saldo.'}${l.observacao ? `<br>${esc(l.observacao)}` : ''}</p>${l.comprovante ? `<button class="ghost p-peq" type="button" data-comp="${l.id}">${ic('doc')}Ver comprovante</button>` : ''}<div class="ctMsg" role="status"></div></div>`;
function telaLanc(c, ctx) {
  c.innerHTML = `${D.leitor ? '' : `<section class="card"><details${D.lanc.length ? '' : ' open'}><summary>${ic('mais')}Novo lançamento</summary><div style="margin-top:12px">${formLanc(null)}</div></details></section>`}
    <section class="card"><h3>Lançamentos</h3><div class="conv-f"><input class="ctQ" type="search" placeholder="Pesquisar" aria-label="Pesquisar" value="${esc(E.busca)}"><select class="ctN" aria-label="Tipo"><option value="">Todos os tipos</option>${Object.entries(NAT).map(([k, v]) => `<option value="${k}"${E.nat === k ? ' selected' : ''}>${v.nome}</option>`).join('')}</select></div><p class="muted ctQtd" role="status"></p><div class="ctL"></div></section>
    ${D.leitor ? '' : '<section class="card"><details class="ctHist"><summary>Histórico de alterações e exclusões</summary><div class="muted" style="margin-top:8px">Carregando…</div></details></section>'}
    <datalist id="ctProjs">${[...new Set(D.lanc.map((l) => l.projeto).filter(Boolean))].map((p) => `<option value="${esc(p)}">`).join('')}</datalist>`;
  const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), socio = new Map(D.socios.map((s) => [s.id, s.nome])), condo = new Map(D.condos.map((x) => [x.id, x.nome]));
  const q = c.querySelector('.ctQ'), n = c.querySelector('.ctN'), ul = c.querySelector('.ctL');
  const pintar = () => {
    E.busca = q.value; E.nat = n.value; const t = semAcento(q.value).split(/\s+/).filter(Boolean);
    const ls = D.lanc.filter((l) => { if (n.value && l.natureza !== n.value) return false; const s = semAcento([l.descricao, l.categoria, l.projeto, l.observacao, socio.get(l.socio_id), condo.get(l.condominio_id), dataBR(l.data), Number(l.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 })].join(' ')); return t.every((x) => s.includes(x)); });
    c.querySelector('.ctQtd').textContent = ls.length ? `${plural(ls.length, 'lançamento', 'lançamentos')}. ${D.leitor ? 'Toque para ver os detalhes.' : 'Toque para ver, corrigir ou excluir.'}` : 'Nada encontrado.';
    let mes = '';
    ul.innerHTML = ls.map((l) => { const m = l.data.slice(0, 7), cab = m === mes ? '' : `<h4 class="ctMes">${perTxt(m)}</h4>`; mes = m;
      return `${cab}<details class="cItem ctItem" data-l="${l.id}"><summary><span class="ctLin"><b>${esc(l.descricao)}</b><b>${sinal(l)}</b></span><span class="muted">${cor(l.natureza)}${dataBR(l.data)} · ${nomeNat(l)}${[l.categoria, socio.get(l.socio_id), condo.get(l.condominio_id), l.projeto].filter(Boolean).map((x) => ` · ${esc(x)}`).join('')}</span>${l.pago ? '' : ' <span class="tag gold">Previsto</span>'}${l.comprovante ? '' : l.pago ? ' <span class="muted"><b>Sem comprovante</b></span>' : ''}</summary></details>`; }).join('');
    // O formulário só é montado ao abrir: a lista pode ter centenas de linhas.
    if (D.leitor) return ul.querySelectorAll('details').forEach((d) => { d.ontoggle = () => { if (d.open && !d.querySelector('.ctVer')) { d.insertAdjacentHTML('beforeend', verLanc(D.lanc.find((l) => l.id === d.dataset.l))); ligarComprovantes(d, ctx.sb, (t) => { d.querySelector('.ctMsg').innerHTML = `<div class="conv-erro">${esc(t)}</div>`; }); } }; });
    ul.querySelectorAll('details').forEach((d) => { d.ontoggle = () => { if (d.open && !d.querySelector('form')) { d.insertAdjacentHTML('beforeend', formLanc(D.lanc.find((l) => l.id === d.dataset.l))); ligarForm(d.querySelector('form'), ctx); } }; });
  };
  q.oninput = pintar; n.onchange = pintar; pintar(); if (D.leitor) return;
  ligarForm(c.querySelector('.ctForm'), ctx);
  const h = c.querySelector('.ctHist');
  h.ontoggle = async () => {
    if (!h.open) return; const { data, error } = await ctx.sb.from('fin_historico').select('*').order('id', { ascending: false }).limit(100), alvo = h.querySelector('div');
    if (error) { alvo.textContent = error.message; return; }
    const de = (x) => (x ? x.descricao ? `${x.descricao}, ${dataBR(x.data)}, ${reais(cent(x.valor))}${x.pago ? '' : ' (previsto)'}` : x.nome : '');
    alvo.innerHTML = data.length ? data.map((x) => `<div class="aL">${new Date(x.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} · <b>${x.acao === 'excluiu' ? 'Excluído' : 'Alterado'}</b><br>${esc(de(x.antes))}${x.depois ? `<br>Ficou: ${esc(de(x.depois))}` : ''}</div>`).join('') : 'Nenhuma alteração até agora.';
  };
}

// ---------- Sócios ----------
function telaSocios(c, ctx) {
  const ss = porSocio(D.lanc, D.socios), total = ss.reduce((s, x) => s + x.total, 0), bens = ss.reduce((s, x) => s + x.bens, 0);
  const form = (s) => `<form class="dir-form ctSForm" data-id="${s ? s.id : ''}"><label>Nome do sócio<input name="nome" required maxlength="120" value="${esc(s?.nome)}"></label><label>Observação (opcional)<input name="obs" maxlength="300" placeholder="Ex.: sócio investidor" value="${esc(s?.observacao)}"></label><button class="primary" type="submit">${s ? 'Salvar' : 'Cadastrar sócio'}</button>${s ? `<button class="ghost ctSExc" type="button">${ic('lixo')}Excluir sócio</button>` : ''}<div class="ctMsg" role="status"></div></form>`;
  const destino = (d) => `<div class="ctDes"><div class="ctLin"><span>${d.projeto ? esc(d.projeto) : 'Caixa geral da empresa'}</span><b>${reais(d.colocou)}</b></div>${d.usado == null ? '' : `<div class="l-barra"><i style="width:${Math.min(100, d.usado / d.colocou * 100)}%"></i></div><div class="muted">${reais(d.usado)} já usados · ${d.usado >= d.colocou ? 'nada sobrando' : `sobram ${reais(d.colocou - d.usado)}`}</div>`}</div>`;
  c.innerHTML = `<section class="card ctSaldo"><div class="ctTopo"><span>Total colocado pelos sócios, em dinheiro</span></div><strong>${reais(total)}</strong>${bens ? `<p>Mais ${reais(bens)} em bens.</p>` : ''}</section>
    ${ss.map((s) => `<section class="card" data-s="${s.id}"><div class="ctLin"><h3>${esc(s.nome)}</h3><b class="ctTot">${reais(s.total)}</b></div>${s.observacao ? `<p class="muted">${esc(s.observacao)}</p>` : ''}
      <p>${s.total ? `${(s.parte * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% do dinheiro colocado pelos sócios.` : 'Nenhum aporte em dinheiro.'}${s.bens ? ` Colocou ${reais(s.bens)} em bens.` : ''}${s.recebeu ? ` Já recebeu de volta ${reais(s.recebeu)}.` : ''}${s.previsto ? ` Combinado e ainda não pago: ${reais(s.previsto)}.` : ''}</p>
      ${s.destinos.length ? `<h4 class="ctMes">Onde investiu</h4>${s.destinos.map(destino).join('')}` : ''}
      ${s.aportes.length ? `<details><summary>Ver ${plural(s.aportes.length, 'movimento', 'movimentos')}</summary>${s.aportes.map((l) => `<div class="aL"><div class="ctLin"><span>${esc(l.descricao)}<br><span class="muted">${dataBR(l.data)} · ${nomeNat(l)}${l.pago ? '' : ' · previsto'}</span></span><b>${reais(cent(l.valor))}</b></div>${l.comprovante ? `<button class="ghost p-peq" type="button" data-comp="${l.id}">Ver comprovante</button>` : ''}</div>`).join('')}</details>` : ''}
      ${D.leitor ? '<div class="ctMsg" role="status"></div>' : `<details class="ctAc"><summary>${D.acessos.has(s.id) ? 'Acesso à plataforma: ligado' : 'Dar acesso à plataforma'}</summary><div style="margin-top:12px">${formAcesso(s)}</div></details>
      <details><summary>Editar sócio</summary><div style="margin-top:12px">${form(s)}</div></details>`}</section>`).join('')}
    ${D.leitor ? '' : `<section class="card"><details${ss.length ? '' : ' open'}><summary>${ic('mais')}Cadastrar sócio</summary><div style="margin-top:12px">${form(null)}</div></details></section>`}
    <p class="muted">A porcentagem mostra quanto cada um colocou em dinheiro. Ela não define a parte de cada sócio na empresa: isso é o contrato social que diz.</p>`;
  c.querySelectorAll('section').forEach((x) => ligarComprovantes(x, ctx.sb, (t) => { x.querySelector('.ctMsg').innerHTML = `<div class="conv-erro">${esc(t)}</div>`; const d = x.querySelector('.ctMsg').closest('details'); if (d) d.open = true; }));
  c.querySelectorAll('.ctAForm').forEach((f) => ligarAcesso(f, ctx));
  c.querySelectorAll('.ctSForm').forEach((f) => {
    const id = f.dataset.id, msg = f.querySelector('.ctMsg'), erro = (e) => { msg.innerHTML = `<div class="conv-erro">${esc(e.code === '23505' ? 'Já existe um sócio com este nome.' : e.code === '23503' ? D.acessos.has(id) ? 'Este sócio tem acesso à plataforma. Desligue o acesso antes de excluir.' : 'Este sócio tem lançamentos. Exclua ou corrija os lançamentos dele antes.' : e.message)}</div>`; };
    f.onsubmit = async (e) => { e.preventDefault(); const v = { nome: f.elements.nome.value.trim(), observacao: f.elements.obs.value.trim() }; if (!v.nome) return erro({ message: 'Escreva o nome.' });
      const { error } = id ? await ctx.sb.from('fin_socios').update(v).eq('id', id) : await ctx.sb.from('fin_socios').insert(v); if (error) return erro(error); ctx.recarregar(`<div class="alert green"><b>${id ? 'Alterado' : 'Cadastrado'}</b>${esc(v.nome)}</div>`); };
    if (id) f.querySelector('.ctSExc').onclick = async (e) => { if (!e.target.dataset.sim) { e.target.dataset.sim = 1; e.target.textContent = 'Toque de novo para excluir'; return; } const { error } = await ctx.sb.from('fin_socios').delete().eq('id', id); if (error) return erro(error); ctx.recarregar('<div class="alert green"><b>Sócio excluído</b></div>'); };
  });
}

// ---------- Acesso do sócio ----------
const LINK = 'https://aratan2026.github.io/aratan-escalas/pops/#diretoria';
const senhaNova = () => { const a = 'abcdefghjkmnpqrstuvwxyz23456789', r = crypto.getRandomValues(new Uint32Array(10)); return [...r].map((n) => a[n % a.length]).join(''); };
function formAcesso(s) {
  const email = D.acessos.get(s.id);
  return `<form class="dir-form ctAForm" data-id="${s.id}"><p class="muted">${email ? `Entra com <b>${esc(email)}</b> e só vê a Contabilidade. Para dar uma senha nova, preencha de novo: a antiga para de funcionar.` : 'O sócio entra com o próprio e-mail e vê toda a Contabilidade, com os comprovantes. Não lança, não altera e não vê o restante do painel.'}</p>
    <label>E-mail do sócio<input name="email" type="email" required maxlength="200" autocomplete="off" value="${esc(email)}"></label><label>Senha<input name="senha" required minlength="8" maxlength="72" autocomplete="off" value="${senhaNova()}"><span class="muted">Sugestão pronta. Pode trocar.</span></label>
    <button class="primary" type="submit">${email ? 'Salvar senha nova' : 'Criar acesso'}</button>${email ? '<button class="ghost ctADes" type="button">Desligar acesso</button>' : ''}<div class="ctAMsg" role="status"></div></form>`;
}
function ligarAcesso(f, ctx) {
  const s = D.socios.find((x) => x.id === f.dataset.id), msg = f.querySelector('.ctAMsg'), des = f.querySelector('.ctADes');
  const pedir = async (dados) => {
    f.querySelectorAll('button').forEach((b) => { b.disabled = true; }); msg.innerHTML = '<div class="muted">Salvando…</div>';
    const { data, error } = await ctx.sb.functions.invoke('socio-acesso', { body: { ...dados, socio: s.id } });
    if (!error && data?.ok) return true;
    f.querySelectorAll('button').forEach((b) => { b.disabled = false; }); msg.innerHTML = `<div class="conv-erro">${esc(data?.erro || 'Não consegui concluir. Verifique a internet e tente de novo.')}</div>`; return false;
  };
  f.onsubmit = async (e) => {
    e.preventDefault(); const email = f.elements.email.value.trim().toLowerCase(), senha = f.elements.senha.value;
    if (!await pedir({ acao: 'criar', email, senha })) return;
    await ctx.recarregar(`<div class="alert green"><b>Acesso de ${esc(s.nome)} pronto</b>E-mail: ${esc(email)}<br>Senha: <strong>${esc(senha)}</strong><br>Anote ou envie agora: a senha não aparece de novo.<div class="row"><button class="primary p-peq ctAEnv" type="button">Enviar ao sócio</button></div></div>`);
    ctx.el.scrollIntoView({ block: 'start' });
    ctx.el.querySelector('.ctAEnv').onclick = () => enviar(`*ARATAN · Contabilidade*\nSeu acesso de sócio está pronto.\n\nLink: ${LINK}\nE-mail: ${email}\nSenha: ${senha}\n\nDepois de entrar, você pode trocar a senha no fim da página.`);
  };
  if (des) des.onclick = async () => { if (!des.dataset.sim) { des.dataset.sim = 1; des.textContent = 'Toque de novo para desligar'; return; } if (await pedir({ acao: 'desligar' })) ctx.recarregar(`<div class="alert green"><b>Acesso desligado</b>${esc(s.nome)} não entra mais na plataforma.</div>`); };
}

// ---------- Entenda ----------
const TERMOS = [
  ['receita', 'Receita', 'O que a empresa ganha com o trabalho dela. É o que pode virar lucro.', 'Um condomínio paga a mensalidade.'],
  ['aporte', 'Aporte de sócio', 'Dinheiro que o sócio coloca na empresa. O caixa sobe, mas a empresa não ganhou nada: ela passou a ter um compromisso com quem colocou.', 'Um sócio faz um Pix para pagar os uniformes.'],
  ['investimento', 'Investimento', 'Gasto para montar a empresa ou fazer ela crescer. O dinheiro sai agora para render depois. Não é prejuízo da operação, mas só volta com lucro.', 'Implantação, uniformes, equipamentos, sistema.'],
  ['despesa', 'Despesa', 'O custo de funcionar todo mês. Reduz o lucro.', 'Salários, impostos, contador, combustível da rotina.'],
  ['retirada', 'Pagamento a sócio', 'Lucro distribuído ou aporte devolvido. Sai do caixa e não é prejuízo.', 'No fim do ano, a empresa divide parte do lucro.'],
];
function telaEntenda(c) {
  c.innerHTML = `<section class="card"><h3>Os cinco tipos de lançamento</h3>${TERMOS.map(([n, t, d, x]) => `<div class="aL"><b>${cor(n)}${t}</b><div>${d}</div><div class="muted">Exemplo: ${x}</div></div>`).join('')}</section>
    <section class="card"><h3>Lucro, prejuízo e saldo</h3>
      <div class="aL"><b>Lucro</b><div>Receitas maiores que despesas. Conta: receitas menos despesas.</div></div>
      <div class="aL"><b>Prejuízo</b><div>Despesas maiores que receitas. A empresa gastou para funcionar mais do que ganhou.</div></div>
      <div class="aL"><b>Saldo em caixa</b><div>Tudo o que entrou menos tudo o que saiu. Pode estar positivo com prejuízo, quando os sócios colocam dinheiro. E pode estar negativo com lucro, quando a empresa investe.</div></div>
      <div class="aL"><b>Quando o investimento vira perda</b><div>Se a empresa não gerar lucro suficiente para cobrir o que foi investido. Por isso o Resumo mostra quanto ainda falta recuperar.</div></div></section>
    <div class="alert info"><b>Controle dos sócios, não substitui o contador</b>Na contabilidade oficial, parte da implantação (como viagem, combustível e alimentação) costuma entrar como despesa e pode aparecer como prejuízo. Quem define é o contador da empresa.</div>`;
}

// ---------- Relatório, planilha e resumo em texto ----------
function textoResumo(p) {
  const r = resumo(D.lanc, p), puro = (s) => s.replace(/<\/?b>/g, '*');
  return `*ARATAN · Contabilidade*\n${perTxt(p)}\n\n*Saldo em caixa: ${reais(r.saldo)}*\n\n${leitura(r).map(puro).join('\n')}${recuperar(r) ? `\n${puro(recuperar(r))}` : ''}\n\n*Colocado por sócio, desde o começo*\n${porSocio(D.lanc, D.socios).filter((s) => s.total || s.bens).map((s) => `${s.nome}: ${[s.total && reais(s.total), s.bens && `${reais(s.bens)} em bens`].filter(Boolean).join(' e ')}`).join('\n')}`;
}
function csv(p) {
  const socio = new Map(D.socios.map((s) => [s.id, s.nome])), condo = new Map(D.condos.map((x) => [x.id, x.nome])), v = (l) => Number(l.valor).toFixed(2).replace('.', ',');
  const t = [['Data', 'Tipo', 'Descrição', 'Categoria', 'Projeto', 'Entrada', 'Saída', 'Aporte em bens', 'Sócio', 'Condomínio', 'Situação', 'Comprovante', 'Observação']];
  D.lanc.filter((l) => l.data.startsWith(p)).reverse().forEach((l) => t.push([dataBR(l.data), NAT[l.natureza].nome, l.descricao, l.categoria, l.projeto, !l.em_bens && NAT[l.natureza].sinal > 0 ? v(l) : '', NAT[l.natureza].sinal < 0 ? v(l) : '', l.em_bens ? v(l) : '', socio.get(l.socio_id) || '', condo.get(l.condominio_id) || '', l.pago ? 'Pago' : 'Previsto', l.comprovante.startsWith('https') ? l.comprovante : l.comprovante ? 'Guardado na plataforma' : '', l.observacao]));
  return '\ufeff' + t.map((x) => x.map(cel).join(';')).join('\r\n');
}
function baixarCsv(p) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv(p)], { type: 'text/csv;charset=utf-8' })); a.download = `contabilidade-aratan_${p || 'completa'}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }

function relatorio(p) {   // mesmo papel timbrado dos outros relatórios
  document.getElementById('compr')?.remove();
  const el = document.createElement('div'), tit = document.title, r = resumo(D.lanc, p), ms = porMes(D.lanc, p), socio = new Map(D.socios.map((s) => [s.id, s.nome])), ls = D.lanc.filter((l) => l.pago && l.data.startsWith(p)).reverse(); el.id = 'compr';
  const lin = (a, b) => `<tr><th>${a}</th><td>${b}</td></tr>`;
  el.innerHTML = `<div class="cp-acoes"><button class="primary" type="button" data-imp>Imprimir ou salvar em PDF</button><button class="ghost" type="button" data-fecha>Fechar</button></div>
    <article class="cp"><div class="cp-faixa"><b>ARATAN</b><span>GERENCIAMENTO E SUPERVISÃO • CONTABILIDADE</span></div><div class="cp-corpo"><img class="ctLogo" src="../assets/logo-horizontal.png" alt="ARATAN Gerenciamento e Supervisão">
      <div class="kicker">${perTxt(p)} · emitido em ${dataBR(hojeISO())}</div><h1>Relatório financeiro</h1><div class="rule"></div>
      <h3>Resumo</h3><table>${lin('Saldo em caixa', `<b>${reais(r.saldo)}</b> (${situacao(r.saldo)[0].toLowerCase()})`)}${lin('Entrou', reais(r.entrou))}${lin('Saiu', reais(r.saiu))}${lin('Investimento', reais(r.investimento))}${lin('Receitas', reais(r.receita))}${lin('Despesas', reais(r.despesa))}${lin(r.resultado > 0 ? 'Lucro' : r.resultado < 0 ? 'Prejuízo' : 'Lucro ou prejuízo', reais(r.resultado))}</table>
      ${leitura(r).map((x) => `<p>${x}</p>`).join('')}${recuperar(r) ? `<p>${recuperar(r)}</p>` : ''}
      ${ms.length ? `<div class="cp-reg"><h3>Entradas e saídas por mês</h3>${legenda(ms.slice(-12))}<div class="ctSvg">${svgMeses(ms.slice(-12), 640)}</div></div>` : ''}
      <h3>O que cada sócio colocou, desde o começo</h3><table>${porSocio(D.lanc, D.socios).map((s) => lin(esc(s.nome), `<b>${reais(s.total)}</b> em dinheiro${s.bens ? `, ${reais(s.bens)} em bens` : ''}${s.recebeu ? `, recebeu de volta ${reais(s.recebeu)}` : ''}${s.destinos.map((d) => `<br>${esc(d.projeto || 'Caixa geral da empresa')}: ${reais(d.colocou)}${d.usado == null ? '' : ` (${reais(d.usado)} já usados)`}`).join('')}`)).join('')}</table>
      <h3>Lançamentos (${ls.length})</h3><table class="ctTab ctRel"><tr><th>Data</th><th>Descrição</th><th>Tipo</th><th>Valor</th></tr>${ls.map((l) => `<tr><td>${dataBR(l.data)}</td><td>${esc(l.descricao)}${l.socio_id ? ` (${esc(socio.get(l.socio_id))})` : ''}${l.projeto ? `<br><small>${esc(l.projeto)}</small>` : ''}</td><td>${nomeNat(l)}</td><td>${sinal(l)}</td></tr>`).join('')}</table>
      <p class="muted">Controle gerencial dos sócios. Não substitui a contabilidade oficial da empresa.</p><p class="cp-slogan">A excelência de ser bem cuidado, todos os dias.</p></div></article>`;
  document.body.append(el); document.body.classList.add('com-compr'); el.scrollTop = 0;
  const fechar = () => { el.remove(); document.body.classList.remove('com-compr'); window.removeEventListener('hashchange', fechar); };
  window.addEventListener('hashchange', fechar); el.querySelector('[data-fecha]').onclick = fechar;
  el.querySelector('[data-imp]').onclick = () => { document.title = `ARATAN Relatorio financeiro ${p || hojeISO()}`; window.print(); setTimeout(() => { document.title = tit; }, 1000); };
}
