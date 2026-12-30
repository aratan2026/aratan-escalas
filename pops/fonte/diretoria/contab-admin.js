// Acesso Sócio Investidor: área própria, com o seu menu. A diretoria lança e altera; o sócio com acesso próprio só vê e envia o comprovante da parte dele.
// As contas ficam em contab-lib.js; os dados, só no banco (supabase-contabilidade.sql).
// Cada tela tem endereço (#diretoria-contabilidade/lancamentos), para o botão de voltar do celular funcionar.
import { NAT, reais, cent, lerValor, noCaixa, marcarReservas, resumo, porMes, porCategoria, COM_CATEGORIA, planoDeContas, daCategoria, porCondominio, porSocio, porDia, porOrigem, porProjeto, lucroDoMes, dividirLucro, ehFolha, escala } from './contab-lib.js';
import { TIPOS, limparPix, mostrarPix } from './pix.js';
import { cel } from './ponto-admin.js';
import { avisoRede } from './alteracoes.js';
import { semInternet } from './rede.js';
import { conferir } from './comprovante-lib.js';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dataBR = (d) => d.split('-').reverse().join('/');
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const mesTxt = (m) => `${MESES[Number(m.slice(5, 7)) - 1]} de ${m.slice(0, 4)}`;
const mesCurto = (m) => `${MESES[Number(m.slice(5, 7)) - 1].slice(0, 3)}/${m.slice(2, 4)}`;
const perTxt = (p) => (!p ? 'Desde o começo' : p.length === 4 ? `Ano de ${p}` : mesTxt(p)[0].toUpperCase() + mesTxt(p).slice(1));
const hojeISO = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const cor = (n) => `<i class="ctCor" style="background:${NAT[n].cor}"></i>`;
const CATS_RETIRADA = ['Distribuição de lucros', 'Devolução de aporte'];   // as outras ficam no plano de contas, no banco
const ICO = { receita: 'desce', aporte: 'moedas', investimento: 'tendencia', despesa: 'recibo', retirada: 'sobe' };
const FATO = { receita: ['A empresa recebeu', 'Mensalidade, serviço ou curso'], despesa: ['A empresa pagou uma conta', 'Salário, imposto, combustível, sistema'], investimento: ['A empresa investiu', 'Implantação, uniforme, equipamento'], aporte: ['Um sócio colocou dinheiro', 'Aporte em dinheiro ou em bens'], retirada: ['A empresa pagou um sócio', 'Lucro dividido ou aporte devolvido'] };
const MENU = [['', 'grafico', 'Painel'], ['lancamentos', 'lista', 'Lançamentos'], ['novo', 'mais', 'Lançar'], ['socios', 'equipe', 'Sócios'], ['entenda', 'livro', 'Entenda']];
const BASE = '#diretoria-contabilidade', url = (...x) => [BASE, ...x].filter(Boolean).join('/');
const urlCat = (x) => url('plano', encodeURIComponent(x.chave));
const VERDE = 'var(--verde)';   // barras de dinheiro: degradê verde, em template.html
const pastilha = (n) => `<span class="ctPas" style="--c:${NAT[n].cor}">${ic(ICO[n])}</span>`;
const iniciais = (n) => n.split(/\s+/).filter((x) => /^\p{Lu}/u.test(x)).map((x) => x[0]).filter((_, i, a) => !i || i === a.length - 1).join('') || n[0].toUpperCase();
const E = { periodo: '', busca: '', nat: '', mes: '', cat: '', y: 0, sub: '' };   // guarda onde a pessoa estava
let D = null, X = null;   // dados e contexto da tela aberta

export async function abrirContabilidade(el, sb, { leitor = false, email = '', sair, comSenha = false }) {
  X = { el, sb, leitor, email, sair, aviso: '' }; D = null; Object.assign(E, { periodo: '', busca: '', nat: '', mes: '', cat: '', y: 0, sub: '' });
  el.innerHTML = '<div class="card">Carregando…</div>';
  if (leitor) await registrar();
  await sb.rpc('fin_gerar_recorrentes');   // lança as contas de todo mês que faltam; sem rede, o painel abre do mesmo jeito
  if (!await ler()) return;
  if (X.padrao && comSenha) return telaSenhaPadrao();
  moldura();
}
// Conta à diretoria que o sócio abriu o painel (o banco junta aberturas em menos de 30 minutos) e diz se ele ainda usa a senha padrão.
async function registrar() {
  const x = X, ap = /iPhone|iPad/.test(navigator.userAgent) ? 'iPhone ou iPad' : /Android/.test(navigator.userAgent) ? 'Android' : 'Computador';
  const { data } = await x.sb.rpc('fin_entrar', { p_aparelho: ap }); if (data) x.padrao = data.senha_padrao;
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && X?.leitor && X.el.isConnected && X.el.querySelector('.ct') && location.hash.startsWith(BASE)) registrar(); });
// Tudo o que a contabilidade mostra. O painel também chama isto por trás, para deixar uma cópia no aparelho.
export function pedirContas(sb, leitor) {
  const todos = async () => { const r = []; for (;;) { const { data, error } = await sb.from('fin_lancamentos').select('*').order('data', { ascending: false }).order('criado_em', { ascending: false }).order('id').range(r.length, r.length + 999); if (error) return { error }; r.push(...data); if (data.length < 1000) return { data: r }; } };
  return Promise.all([todos(), sb.from('fin_socios').select('*').order('nome'), leitor ? sb.rpc('fin_condominios') : sb.from('condominios').select('id, nome, ativo').order('nome'), sb.from('fin_acessos').select('socio_id'), sb.from('fin_recorrentes').select('*').order('criado_em'), sb.from('fin_comprovantes').select('*').order('enviado_em', { ascending: false }).limit(500), leitor ? {} : sb.rpc('fin_drive_estado'), leitor ? {} : sb.from('fin_recebedores').select('*').order('ordem').order('nome'), sb.from('fin_categorias').select('*').order('nome')]);
}
async function ler() {
  const { el, sb, leitor } = X, x = X;
  const [l, s, c, a, rec, comp, drive, receb, cats] = await pedirContas(sb, leitor);
  if (x !== X || !el.isConnected) return false;
  const erro = l.error || s.error || c.error || a.error;
  if (erro) {
    if (D) return true;   // já tinha dados na tela: segue com eles
    const falta = /PGRST205|42P01/.test(erro.code); el.innerHTML = `<div class="alert red"><b>${falta ? 'Falta ativar a contabilidade no banco' : 'Não consegui carregar'}</b>${falta ? 'Rode o arquivo supabase-contabilidade.sql no Supabase (SQL Editor) uma vez e recarregue esta página.' : 'Verifique a internet e tente de novo.'}</div><button class="ghost ctDeNovo" type="button">Tentar de novo</button>`;
    el.querySelector('.ctDeNovo').onclick = async () => { if (await ler()) moldura(); }; return false;
  }
  // O banco entrega ao sócio só o próprio acesso: é assim que a tela sabe quem entrou.
  // Quem não é investidor (diretores) fica fora das telas e do relatório: some o aporte em bens, que não passa pelo caixa.
  // Dinheiro deles que entrou ou saiu do caixa continua na lista, para o saldo fechar, com o nome "Diretoria".
  const fora = new Set(s.data.filter((y) => y.investidor === false).map((y) => y.id));
  D = { lanc: marcarReservas(l.data.filter((y) => !(y.em_bens && fora.has(y.socio_id)))), socios: s.data.filter((y) => !fora.has(y.id)), todos: s.data, rec: rec.data || [], comp: comp.data || [], drive: drive.data || null, receb: receb.data || [], cats: cats.data || [], recebErro: !!receb.error, condos: c.data || [], leitor, eu: leitor ? s.data.find((y) => y.id === a.data[0]?.socio_id) : null, em: Date.now() };
  return true;
}
function moldura() {
  const nome = D.eu ? `Olá, ${esc(D.eu.nome.split(' ')[0])}` : 'Acesso Sócio Investidor';
  X.el.innerHTML = `<div class="ct"><nav class="ctNav" aria-label="Contabilidade">${MENU.filter(([k]) => k !== 'novo' || !X.leitor).map(([k, i, t]) => `<a href="${url(k)}" data-sub="${k || 'resumo'}">${ic(i)}<span>${t}</span></a>`).join('')}</nav>
    <div class="ctMain"><div class="ctCab"><div><small>${X.leitor ? 'Acesso Sócio Investidor' : 'Gerência e Supervisão'}</small><h1>${nome}</h1></div><a class="ctAv" href="${url('conta')}" aria-label="Minha conta">${esc(iniciais(D.eu?.nome || X.email))}</a></div>
    <div class="ctRede" role="status"></div><div class="ctAviso" role="status"></div><div class="ctC"></div></div></div>`;
  avisoRede(X.el.querySelector('.ctRede'), X.leitor ? 'Você pode consultar e mandar comprovante normalmente.' : 'Você pode consultar e lançar normalmente.', async () => { await ler(); contabRota(); });
  contabRota();
}
const TELAS = { resumo: telaGeral, lancamentos: telaLista, item: telaItem, novo: telaNovo, corrigir: telaCorrigir, socios: telaSocios, entenda: telaEntenda, conta: telaConta, mensais: telaMensais, lucros: telaLucros, plano: telaPlano };
export async function contabRota() {
  const alvo = X?.el.querySelector('.ctC'); if (!alvo || !D) return;
  let [sub, arg] = location.hash.slice(BASE.length + 1).split('/'); if (!TELAS[sub] || (X.leitor && ['novo', 'corrigir', 'mensais', 'lucros'].includes(sub))) sub = 'resumo';
  if (E.sub === 'lancamentos') E.y = E.yv || 0;
  E.sub = sub;
  X.el.querySelectorAll('[data-sub]').forEach((a) => { const on = a.dataset.sub === ({ item: 'lancamentos', corrigir: 'lancamentos', mensais: 'novo', lucros: 'socios', plano: 'resumo' }[sub] || sub); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  X.el.querySelector('.ctAviso').innerHTML = X.aviso; const depois = X.depois; X.aviso = ''; X.depois = null;
  const c = document.createElement('div'); c.className = `ctC ctT-${sub}`; alvo.replaceWith(c); TELAS[sub](c, arg); if (depois) depois(X.el.querySelector('.ctAviso'));
  window.scrollTo(0, sub === 'lancamentos' && !X.el.querySelector('.ctAviso').innerHTML ? E.y : 0);
  // Ficou aberta um tempo: busca de novo o que mudou, sem mexer em formulário.
  if (Date.now() - D.em > 12e4 && !['novo', 'corrigir', 'conta', 'socios', 'mensais', 'lucros', 'plano'].includes(sub)) { D.em = Date.now(); if (await ler() && c.isConnected) { c.replaceChildren(); TELAS[sub](c, arg); } }
}
window.addEventListener('scroll', () => { if (E.sub === 'lancamentos') E.yv = window.scrollY; }, { passive: true });
// Depois de salvar: lê de novo e mostra o aviso na tela pedida.
async function pronto(aviso, sub, depois) {
  await ler(); X.aviso = aviso; X.depois = depois; const h = url(sub === 'resumo' ? '' : sub);
  if (location.hash === h) contabRota(); else location.hash = h;
}
const aviso = (t, d) => `<div class="alert green"><b>${t}</b>${d}</div>`;

// ---------- Painel (dashboard) ----------
// Um botão por mês, do mais novo ao primeiro lançamento, sem pular mês parado. Com mais de um ano, há também o botão do ano.
function botoesMes() {
  const pagos = D.lanc.filter((l) => l.pago).map((l) => l.data.slice(0, 7)).sort(), hoje = hojeISO().slice(0, 7), ms = [];
  for (let m = [hoje, pagos[pagos.length - 1] || hoje].sort()[1], ini = pagos[0] || hoje; m >= ini;) { ms.push(m); const [a, b] = m.split('-').map(Number); m = b === 1 ? `${a - 1}-12` : `${a}-${String(b - 1).padStart(2, '0')}`; }
  const anos = [...new Set(ms.map((m) => m.slice(0, 4)))], bt = (v, t) => `<button type="button" data-per="${v}" aria-pressed="${E.periodo === v}">${t}</button>`;
  return `<div class="ctFil ctMeses" role="group" aria-label="Escolha o mês">${bt('', 'Total')}${ms.map((m, i) => (anos.length > 1 && (!i || ms[i - 1].slice(0, 4) !== m.slice(0, 4)) ? bt(m.slice(0, 4), `Ano ${m.slice(0, 4)}`) : '') + bt(m, mesCurto(m))).join('')}</div>`;
}
// Balancete: de quanto partiu, o que entrou, o que saiu e com quanto terminou.
const NOME_BAL = (p) => (!p ? 'desde o começo' : p.length === 4 ? `de ${p}` : `de ${mesTxt(p)}`);
const linhasBal = (r) => [['Saldo anterior', r.anterior, 'tot'], ...['aporte', 'receita', 'investimento', 'despesa', 'retirada'].filter((n) => r[n] || n === 'aporte' || n === 'receita' || n === 'investimento' || n === 'despesa').map((n) => [NAT[n].curto, NAT[n].sinal * r[n], n]), ['Saldo final', r.saldo, 'tot']];
const balancete = (r) => `<dl class="ctBal">${linhasBal(r).map(([t, v, k]) => `<div${k === 'tot' ? ' class="ctBalT"' : ''}><dt>${k === 'tot' ? '' : cor(k)}${t}</dt><dd${v < 0 && k === 'tot' ? ' class="tVerm"' : ''}>${k === 'tot' || !v ? reais(v) : `${v > 0 ? '+' : '−'} ${reais(Math.abs(v))}`}</dd></div>`).join('')}</dl>`;
const situacao = (v) => (v > 0 ? ['Positivo', 'tBom'] : v < 0 ? ['Negativo', 'tRuim'] : ['Zerado', '']);

// Filtro do balancete: uma categoria, no período escolhido no alto do Painel.
function filtroCategoria(el) {
  const xs = planoDeContas(D.lanc, E.periodo, D.cats), x = xs.find((y) => y.chave === E.cat), usadas = xs.filter((y) => y.ativa || y.qtd || y.previsto).sort((a, b) => a.categoria.localeCompare(b.categoria, 'pt-BR'));
  el.innerHTML = `<label>Ver só uma categoria<select><option value="">Escolha</option>${COM_CATEGORIA.map((n) => `<optgroup label="${NAT[n].curto}">${usadas.filter((y) => y.natureza === n).map((y) => `<option value="${esc(y.chave)}"${y === x ? ' selected' : ''}>${esc(y.categoria)}</option>`).join('')}</optgroup>`).join('')}</select></label>
    <div role="status">${x ? `<div class="ctLin"><span>${cor(x.natureza)}${esc(x.categoria)}, ${E.periodo ? NOME_BAL(E.periodo).replace(/^de /, 'em ') : 'desde o começo'}</span><b class="ctGrande">${reais(x.total)}</b></div><p class="muted">${x.qtd ? plural(x.qtd, 'lançamento', 'lançamentos') : 'Nenhum lançamento neste período'}.${x.previsto ? ` Mais ${reais(x.previsto)} previstos, ainda fora do balancete.` : ''}</p><a class="ctMais" href="${urlCat(x)}">Ver mês a mês e os lançamentos${ic('seta')}</a>` : ''}</div><a class="ctMais" href="${url('plano')}">Plano de contas: todas as categorias${ic('seta')}</a>`;
  el.querySelector('select').onchange = (e) => { E.cat = e.target.value; filtroCategoria(el); el.querySelector('select').focus({ preventScroll: true }); };
}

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


// Parte de um investidor: verde quando o pagamento foi confirmado, vermelho enquanto falta. Outros lançamentos só dizem quando são previstos.
const PAGO = `<span class="tag tPago">${ic('ok')}Pago</span>`, PEND = `<span class="tag tPend">${ic('alerta')}Pendente</span>`;
const selo = (l) => (l.natureza === 'aporte' ? (l.pago ? PAGO : PEND) : l.pago ? '' : '<span class="tag gold">Previsto</span>');
const linha = (l, socio, condo) => `<a class="ctIt" href="${url('item', l.id)}">${pastilha(l.natureza)}<span class="ctItT"><b>${esc(l.descricao)}</b><small>${dataBR(l.data)} · ${esc(socio.get(l.socio_id) || l.categoria || nomeNat(l))}${condo.get(l.condominio_id) ? ` · ${esc(condo.get(l.condominio_id))}` : ''}</small></span><span class="ctItV"><b>${sinal(l)}</b>${l.em_bens ? '<small>em bens</small>' : ''}${selo(l)}</span></a>`;
const nomeSocio = () => new Map(D.todos.map((s) => [s.id, s.investidor === false ? 'Diretoria' : s.nome]));
const nomes = () => [nomeSocio(), new Map(D.condos.map((x) => [x.id, x.nome]))];

const kpi = (i, c, t, v, d, k = '') => `<section class="card${k}"><span class="ctPas" style="--c:${c}">${ic(i)}</span><span>${t}</span><b>${reais(v)}</b><small>${d}</small></section>`;
const barras = (xs, maior) => `<ul class="ctBar">${xs.map((x) => `<li><span>${esc(x.categoria)}</span><b>${reais(x.total)}</b><i style="width:${Math.max(1, x.total / maior * 100)}%;background:${x.natureza === 'investimento' ? VERDE : NAT[x.natureza].cor}" title="${NAT[x.natureza].nome}"></i></li>`).join('')}</ul>`;
// A cor é da pessoa: não muda com o período nem com o valor. Do sexto sócio em diante, entram juntos em "Outros sócios".
const CORES = ['#35609C', '#C2963F', '#7A5BB5', '#D0673A', '#1F8FA8'];
const pct = (v) => `${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
function rosca(xs) {
  const outros = xs.filter((x) => x.i >= CORES.length), ps = [...xs.filter((x) => !(x.i >= CORES.length)), ...(outros.length ? [{ nome: 'Outros sócios', total: outros.reduce((s, x) => s + x.total, 0), tipo: 'outros' }] : [])].sort((a, b) => b.total - a.total), total = ps.reduce((s, x) => s + x.total, 0);
  if (!total) return '<p class="muted">Não entrou dinheiro neste período.</p>';
  const corDe = (x) => (x.tipo === 'socio' ? CORES[x.i] : x.tipo === 'receita' ? NAT.receita.cor : x.tipo === 'outros' ? '#A3ACB6' : '#6F7B88'), R = 69, C = 2 * Math.PI * R, vao = ps.length > 1 ? 3 : 0; let a = 0;
  const arcos = ps.map((x) => { const t = x.total / total * C, s = `<circle cx="80" cy="80" r="${R}" fill="none" stroke="${corDe(x)}" stroke-width="17" stroke-dasharray="${Math.max(1, t - vao)} ${C}" stroke-dashoffset="${-a}"><title>${esc(x.nome)}: ${reais(x.total)}</title></circle>`; a += t; return s; }).join('');
  return `<div class="ctRosca"><div><svg viewBox="0 0 160 160" aria-hidden="true"><g transform="rotate(-90 80 80)">${arcos}</g></svg><span><small>Entrou</small><b>${reais(total)}</b></span></div><ul>${ps.map((x) => `<li><i class="ctCor" style="background:${corDe(x)}"></i><span>${esc(x.nome)}</span><b>${reais(x.total)}</b><small>${pct(x.total / total)}</small></li>`).join('')}</ul></div>`;
}
// Verde é o que os sócios já pagaram; vermelho, o que ainda falta.
function projetos() {
  const ps = porProjeto(D.lanc); if (!ps.length) return '<p class="muted">Nenhum projeto ainda.</p>';
  const um = (x) => { const t = x.pago + x.falta; return `<div class="ctProj"><div class="ctLin"><span>${esc(x.projeto)}</span><b>${reais(t || x.gasto)}</b></div>${t ? `<div class="ctDuas">${x.pago ? `<i style="flex:${x.pago}"></i>` : ''}${x.falta ? `<i class="ctF" style="flex:${x.falta}"></i>` : ''}</div>` : ''}<div class="ctLin"><small>${x.gasto ? `Gasto: ${reais(x.gasto)}` : 'Gasto ainda não feito'}</small>${x.falta ? `<small class="tVerm"><b>Falta ${reais(x.falta)}</b></small>` : t ? '<small class="ctOk"><b>Pago</b></small>' : ''}</div></div>`; };
  return `<p class="muted">Desde o começo. Verde: pago pelos sócios. Vermelho: pendente.</p>${ps.slice(0, 5).map(um).join('')}${ps.length > 5 ? `<details><summary>Ver mais ${ps.length - 5}</summary>${ps.slice(5).map(um).join('')}</details>` : ''}`;
}
// Linha do saldo dia a dia, em degraus: o saldo só muda no dia do lançamento. Verde acima de zero, vermelho abaixo.
function evolucao(el, ds) {
  if (ds.length < 2) return; let sel = ds.length - 1;
  const dia = (d) => Date.parse(d) / 864e5, H = 132, T = 10, B = 24, max = Math.max(0, ...ds.map((d) => d.saldo)), min = Math.min(0, ...ds.map((d) => d.saldo)), y = (v) => T + (max - v) / (max - min || 1) * (H - T - B), z = y(0), d0 = dia(ds[0].data), dn = dia(ds[ds.length - 1].data);
  el.innerHTML = '<div class="ctEvoT" role="status"></div><div class="ctEvoS" tabindex="0" role="slider" aria-label="Saldo dia a dia"></div>'; const cx = el.querySelector('.ctEvoS'), tx = el.querySelector('.ctEvoT'); let x;
  const pintar = () => {
    const W = Math.max(240, cx.clientWidth), p = ds[sel]; x = (d) => 6 + (dia(d) - d0) / (dn - d0) * (W - 12);
    const li = ds.map((d, i) => (i ? `H${x(d.data)}V${y(d.saldo)}` : `M${x(d.data)} ${y(d.saldo)}`)).join(''), ar = `${li}V${z}H${x(ds[0].data)}Z`, lado = (id, a, h, c) => `<clipPath id="${id}"><rect x="0" y="${a}" width="${W}" height="${Math.max(0, h)}"/></clipPath><g clip-path="url(#${id})"><path d="${ar}" fill="${c}" opacity=".2"/><path d="${li}" fill="none" stroke="${c}" stroke-width="2.5" stroke-linejoin="round"/></g>`;
    cx.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">${lado('ctPos', 0, z + 1.3, '#3DDC97')}${lado('ctNeg', z + 1.3, H - z, '#FF8A80')}<line x1="0" x2="${W}" y1="${z}" y2="${z}" stroke="#fff" opacity=".35"/><line x1="${x(p.data)}" x2="${x(p.data)}" y1="${T}" y2="${H - B}" stroke="#fff" opacity=".45"/><circle cx="${x(p.data)}" cy="${y(p.saldo)}" r="5" fill="${p.saldo < 0 ? '#FF8A80' : '#3DDC97'}" stroke="#0E2545" stroke-width="2"/><text x="2" y="${H - 6}">${dataBR(ds[0].data)}</text><text x="${W - 2}" y="${H - 6}" text-anchor="end">${dataBR(ds[ds.length - 1].data)}</text></svg>`;
    tx.innerHTML = `Saldo em ${dataBR(p.data)}: <b>${reais(p.saldo)}</b>`; for (const [k, v] of [['valuemin', 0], ['valuemax', ds.length - 1], ['valuenow', sel], ['valuetext', `${dataBR(p.data)}: ${reais(p.saldo)}`]]) cx.setAttribute(`aria-${k}`, v);
  };
  const perto = (e) => { const X0 = e.clientX - cx.getBoundingClientRect().left; let k = 0; ds.forEach((d, i) => { if (Math.abs(x(d.data) - X0) <= Math.abs(x(ds[k].data) - X0)) k = i; }); if (k !== sel) { sel = k; pintar(); } };
  cx.onpointermove = cx.onpointerdown = perto; cx.onkeydown = (e) => { const n = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key]; if (n) { e.preventDefault(); sel = Math.min(ds.length - 1, Math.max(0, sel + n)); pintar(); } };
  pintar(); let larg = cx.clientWidth; const ro = new ResizeObserver(() => { if (!cx.isConnected) return ro.disconnect(); if (cx.clientWidth !== larg) { larg = cx.clientWidth; pintar(); } }); ro.observe(cx);
}

function telaGeral(c) {
  if (!D.lanc.length) { c.innerHTML = `<section class="card ctVazio">${ic('carteira')}<h2>Nenhum lançamento ainda</h2><p class="muted">${D.leitor ? 'Quando a diretoria lançar, o saldo e os gráficos aparecem aqui.' : 'Faça o primeiro lançamento. O saldo e os gráficos aparecem aqui na hora.'}</p>${D.leitor ? '' : `<a class="primary btnlink" href="${url('novo')}">Fazer o primeiro lançamento</a>`}</section>`; return; }
  const r = resumo(D.lanc, E.periodo), [sit, cls] = situacao(r.saldo), prev = D.lanc.filter((l) => !l.pago).sort((a, b) => a.data.localeCompare(b.data));
  const pagar = prev.filter((l) => NAT[l.natureza].sinal < 0).reduce((s, l) => s + cent(l.valor), 0), receber = prev.filter((l) => NAT[l.natureza].sinal > 0 && !l.em_bens).reduce((s, l) => s + cent(l.valor), 0);
  const cats = porCategoria(D.lanc, E.periodo), maior = Math.max(1, ...cats.map((x) => x.total)), cds = porCondominio(D.lanc, E.periodo, D.condos), hoje = hojeISO(), [socio, condo] = nomes();
  const umPrev = (l) => `<div class="ctPrev"><a href="${url('item', l.id)}"><span class="ctLin"><b>${esc(l.descricao)}</b><b>${sinal(l)}</b></span>${l.natureza === 'aporte' ? `<span class="ctLin"><small>${esc(socio.get(l.socio_id) || '')}</small>${PEND}</span>` : ''}<small>${cor(l.natureza)}${nomeNat(l)} · ${l.data < hoje ? '<b class="tVerm">venceu em' : '<b>para'} ${dataBR(l.data)}</b></small></a>${D.leitor ? '' : `<button class="ghost p-peq" type="button" data-pagar="${l.id}">${NAT[l.natureza].sinal > 0 ? 'Marcar como recebido' : 'Marcar como pago'}</button>`}</div>`;
  const falta = prev.filter((l) => l.natureza === 'aporte' && !l.em_bens).reduce((t, l) => t + cent(l.valor), 0);
  const lucro = r.resultado > 0 ? 'Lucro' : r.resultado < 0 ? 'Prejuízo' : 'Lucro ou prejuízo', eu = D.eu && porSocio(D.lanc, D.socios).find((s) => s.id === D.eu.id), ult = D.lanc.filter((l) => l.pago && l.data.startsWith(E.periodo)).slice(0, 5);
  c.innerHTML = `${X.padrao ? `<a class="instalar ctPadrao" href="${url('conta')}">${ic('chave')}<span><b>Troque a sua senha</b><small>Você ainda usa a senha padrão. Crie uma só sua.</small></span></a>` : ''}${D.leitor ? cartaoPagar() : cartaoRecebidos()}${botoesMes()}<section class="ctSaldo"><div class="ctTopo"><span>${E.periodo ? `Saldo no fim de ${E.periodo.length === 4 ? E.periodo : mesTxt(E.periodo)}` : 'Saldo em caixa hoje'}</span></div>
      <strong>${reais(r.saldo)}</strong><span class="tag ${cls}">${sit}</span>
      ${r.reservado ? `<p>Reservado para conta a pagar: ${reais(r.reservado)}. Os sócios já pagaram, mas só entra no saldo quando a conta for paga.</p>` : ''}${r.saldo < 0 ? '<p>Foi gasto mais do que entrou até aqui. Alguém pagou do próprio bolso, ou falta lançar uma entrada.</p>' : ''}<div class="ctEvo"></div></section>
    <div class="ctNum">${kpi('desce', 'var(--ok)', 'Entrou', r.entrou, r.receita ? 'Sócios e receitas' : 'Dinheiro dos sócios')}${kpi('sobe', NAT.aporte.cor, 'Saiu', r.saiu, r.saiu && r.saiu === r.investimento ? 'Tudo em investimento' : r.investimento ? `${reais(r.investimento)} em investimento` : 'Despesas e pagamentos')}${kpi('grafico', r.resultado < 0 ? NAT.despesa.cor : 'var(--ok)', lucro, r.resultado, r.receita || r.despesa ? 'Receitas menos despesas' : 'Ainda sem receita e despesa')}${falta ? kpi('alerta', NAT.despesa.cor, 'Pendente', falta, 'Falta algum sócio pagar', ' ctRuim') : kpi('ok', 'var(--ok)', 'Pendente', 0, 'Sócios em dia')}</div>
    ${D.leitor ? '' : `<div class="ctAcoes">${[['receita', 'Recebi'], ['despesa', 'Paguei'], ['investimento', 'Investi'], ['aporte', 'Aporte']].map(([n, t]) => `<a href="${url('novo', n)}">${pastilha(n)}${t}</a>`).join('')}</div>${botaoFechar(E.periodo.length === 7 ? E.periodo : mesLucro())}`}
    ${eu ? `<section class="card ctEu"><h2>Seu investimento</h2><div class="ctLin"><b class="ctGrande">${reais(eu.total)}</b><span class="muted">${(eu.parte * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% do dinheiro dos investidores</span></div>${eu.bens ? `<p>Mais ${reais(eu.bens)} em bens.</p>` : ''}${eu.recebeu ? `<p>Você já recebeu da empresa ${reais(eu.recebeu)}.</p>` : ''}${eu.destinos.map(destino).join('')}</section>` : ''}
    <div class="ctGrade ctDash">
    <section class="card ctBalC"><h2>Balancete ${NOME_BAL(E.periodo)}</h2>${balancete(r)}<div class="ctFiltroC dir-form"></div><button class="ghost ctPdfB" type="button">${ic('doc')}Abrir o balancete em PDF</button></section>
    <section class="card"><h2>Quem colocou o dinheiro</h2>${rosca(porOrigem(D.lanc, E.periodo, D.socios))}</section>
    <section class="card"><h2>Projetos</h2>${projetos()}</section>
    <section class="card"><h2>Entradas e saídas por mês</h2><div class="ctGraf"></div></section>
    <section class="card"><h2>Para onde foi o dinheiro</h2>${cats.length ? `${cats.some((x) => x.natureza === 'despesa') ? `<div class="ctLeg"><span><i class="ctCor" style="background:${VERDE}"></i>Investimento</span><span>${cor('despesa')}Despesa</span></div>` : ''}${barras(cats.slice(0, 6), maior)}${cats.length > 6 ? `<details><summary>Ver mais ${cats.length - 6}</summary>${barras(cats.slice(6), maior)}</details>` : ''}` : '<p class="muted">Nenhum gasto neste período.</p>'}</section>
    <section class="card"><h2>A pagar e a receber</h2>${prev.length ? `<p class="muted">A pagar ${reais(pagar)} · A receber ${reais(receber)}. Ainda não contam no saldo.</p>${prev.slice(0, 4).map(umPrev).join('')}${prev.length > 4 ? `<details><summary>Ver mais ${prev.length - 4}</summary>${prev.slice(4).map(umPrev).join('')}</details>` : ''}` : '<p class="muted">Nada previsto.</p>'}<div class="ctMsg"></div></section>
    <section class="card"><h2>Últimos lançamentos</h2>${ult.length ? ult.map((l) => linha(l, socio, condo)).join('') : '<p class="muted">Nenhum lançamento neste período.</p>'}<a class="ctMais" href="${url('lancamentos')}">Ver todos${ic('seta')}</a></section>
    <section class="card"><h2>Em poucas palavras</h2>${leitura(r).map((p) => `<p>${p}</p>`).join('')}${recuperar(r) ? `<p>${recuperar(r)}</p>` : ''}<a class="ctMais" href="${url('entenda')}">Entenda cada termo${ic('seta')}</a></section>
    ${cartaoLucro()}
    ${cartaoMensais()}
    ${cds.length ? `<section class="card"><h2>Resultado por condomínio</h2>${cds.map((x) => `<div class="aL"><div class="ctLin"><b>${esc(x.nome)}</b><b>${x.resultado > 0 ? 'Lucro' : x.resultado < 0 ? 'Prejuízo' : 'Zerado'} ${reais(Math.abs(x.resultado))}</b></div><div class="muted">Receita ${reais(x.receita)} · Despesa ${reais(x.despesa)}${x.investimento ? ` · Investimento ${reais(x.investimento)}` : ''}</div></div>`).join('')}</section>` : ''}
    <section class="card"><h2>Relatório do período</h2><p class="muted">Resumo, gráfico, o que cada investidor colocou e todos os lançamentos.</p><div class="ctRelB"><button class="primary ctPdf" type="button">${ic('doc')}Abrir em PDF</button><button class="ghost ctEnv" type="button">${ic('partilhar')}Enviar</button><button class="ghost ctCsv" type="button">${ic('baixar')}Planilha</button></div></section></div>`;
  const fila = c.querySelector('.ctMeses'), on = fila.querySelector('[aria-pressed=true]'); if (on) fila.scrollLeft = Math.max(0, on.offsetLeft - fila.offsetLeft - 90);
  fila.querySelectorAll('[data-per]').forEach((b) => { b.onclick = () => { E.periodo = b.dataset.per; E.mes = ''; telaGeral(c); c.querySelector('.ctMeses [aria-pressed=true]').focus({ preventScroll: true }); }; }); c.querySelector('.ctPdfB').onclick = () => relatorio(E.periodo);
  grafico(c.querySelector('.ctGraf'), porMes(D.lanc, E.periodo)); evolucao(c.querySelector('.ctEvo'), porDia(D.lanc, E.periodo, hoje));
  ligarEnvio(c); ligarRecebidos(c); ligarFechar(c); filtroCategoria(c.querySelector('.ctFiltroC'));
  c.querySelectorAll('[data-pagar]').forEach((b) => { b.onclick = async () => {
    b.disabled = true; const { error } = await X.sb.from('fin_lancamentos').update({ pago: true, data: hojeISO() }).eq('id', b.dataset.pagar);
    if (error) { b.disabled = false; c.querySelector('.ctMsg').innerHTML = `<div class="conv-erro">${esc(error.message)}</div>`; return; }
    pronto(aviso('Baixado com a data de hoje', 'Se foi em outro dia, corrija no lançamento.'), 'resumo'); }; });
  c.querySelector('.ctPdf').onclick = () => relatorio(E.periodo); c.querySelector('.ctCsv').onclick = () => baixarCsv(E.periodo); c.querySelector('.ctEnv').onclick = () => enviar(textoResumo(E.periodo));
}
export async function enviar(text) { try { if (navigator.share) return await navigator.share({ text }); } catch (e) { if (e.name === 'AbortError') return; } window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener'); }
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
function telaLista(c) {
  const [socio, condo] = nomes();
  c.innerHTML = `<h2 class="ctTit">Lançamentos</h2><label class="ctBusca">${ic('busca')}<input class="ctQ" type="search" placeholder="Pesquisar nome, valor ou data" aria-label="Pesquisar" value="${esc(E.busca)}"></label>
    <div class="ctFil" role="group" aria-label="Tipo">${[['', 'Todos'], ...Object.entries(NAT).map(([k, v]) => [k, v.curto])].map(([k, t]) => `<button type="button" data-n="${k}" aria-pressed="${E.nat === k}">${k ? cor(k) : ''}${t}</button>`).join('')}</div>
    <p class="muted ctQtd" role="status"></p><div class="ctL"></div>
    ${D.leitor ? '' : '<section class="card"><details class="ctHist"><summary>Histórico de alterações e exclusões</summary><div class="muted" style="margin-top:8px">Carregando…</div></details></section>'}`;
  const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), q = c.querySelector('.ctQ');
  const pintar = () => {
    E.busca = q.value; const t = semAcento(q.value).split(/\s+/).filter(Boolean);
    const ls = D.lanc.filter((l) => { if (E.nat && l.natureza !== E.nat) return false; const s = semAcento([l.descricao, l.categoria, l.projeto, l.observacao, socio.get(l.socio_id), condo.get(l.condominio_id), dataBR(l.data), Number(l.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 })].join(' ')); return t.every((x) => s.includes(x)); });
    c.querySelector('.ctQtd').textContent = ls.length ? plural(ls.length, 'lançamento', 'lançamentos') : 'Nada encontrado.';
    const meses = new Map(), prev = ls.filter((l) => !l.pago).reverse(); ls.filter((l) => l.pago).forEach((l) => { const m = l.data.slice(0, 7); meses.set(m, [...(meses.get(m) || []), l]); });
    c.querySelector('.ctL').innerHTML = [...[...meses].map(([m, x]) => [perTxt(m), x]), ...(prev.length ? [['Previstos', prev]] : [])].map(([t, x]) => `<section class="card"><h3>${t}</h3>${x.map((l) => linha(l, socio, condo)).join('')}</section>`).join('');
  };
  q.oninput = pintar; c.querySelectorAll('[data-n]').forEach((b) => { b.onclick = () => { E.nat = b.dataset.n; c.querySelectorAll('[data-n]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); pintar(); }; }); pintar();
  const h = c.querySelector('.ctHist'); if (!h) return;
  h.ontoggle = async () => {
    if (!h.open) return; const { data, error } = await X.sb.from('fin_historico').select('*').order('id', { ascending: false }).limit(100), alvo = h.querySelector('div');
    if (error) { alvo.textContent = error.message; return; }
    const de = (x) => (x ? 'pix_chave' in x ? `${x.nome}, distribuição de ${pctL(x.percentual)}, Pix ${x.pix_chave ? mostrarPix(x.pix_tipo, x.pix_chave) : 'sem chave'}` : x.natureza && 'ativa' in x && !x.descricao ? `Categoria ${x.nome}${x.ativa ? '' : ' (fora de uso)'}` : x.descricao ? `${x.descricao}${x.categoria ? `, ${x.categoria}` : ''}, ${dataBR(x.data)}, ${reais(cent(x.valor))}${x.pago ? '' : ' (previsto)'}` : x.nome : '');
    alvo.innerHTML = data.length ? data.map((x) => `<div class="aL">${new Date(x.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} · <b>${x.acao === 'excluiu' ? 'Excluído' : 'Alterado'}</b><br>${esc(de(x.antes))}${x.depois ? `<br>Ficou: ${esc(de(x.depois))}` : ''}</div>`).join('') : 'Nenhuma alteração até agora.';
  };
}
const voltar = (h, t) => `<a class="ctVoltar" href="${h}">${ic('voltar')}${t}</a>`;
const sumiu = (c) => { c.innerHTML = `${voltar(url('lancamentos'), 'Lançamentos')}<section class="card"><h2>Lançamento não encontrado</h2><p class="muted">Ele pode ter sido excluído.</p></section>`; };

function telaItem(c, id) {
  const l = D.lanc.find((x) => x.id === id); if (!l) return sumiu(c);
  const [socio, condo] = nomes(), d = (t, v) => (v ? `<div><dt>${t}</dt><dd>${esc(v)}</dd></div>` : '');
  c.innerHTML = `${voltar(url('lancamentos'), 'Lançamentos')}<section class="card ctFicha"><div class="ctFTopo">${pastilha(l.natureza)}<span>${nomeNat(l)}</span>${selo(l)}</div><h2>${esc(l.descricao)}</h2><b class="ctGrande">${sinal(l)}</b>
      <dl class="ctDados">${d('Data', dataBR(l.data))}${d('Sócio', socio.get(l.socio_id))}${d('Categoria', l.categoria)}${d('Projeto', l.projeto)}${d('Condomínio', condo.get(l.condominio_id))}${d('Situação', l.reservado ? 'Pago. Reservado para conta a pagar, ainda não conta no saldo' : l.pago ? 'Pago' : l.natureza === 'aporte' ? 'Pendente de pagamento. Ainda não conta no saldo' : 'Ainda não conta no saldo')}${d('Observação', l.observacao)}</dl>
      <p class="muted">${NAT[l.natureza].dica}</p>
      ${l.comprovante ? `<button class="ghost" type="button" data-comp="${l.id}">${ic('doc')}Ver comprovante</button>` : l.pago ? '<p class="muted"><b>Sem comprovante.</b></p>' : ''}
      ${minhaPendente(l) ? envio(l) : ''}${doItem(l)}
      ${D.leitor ? '' : `<div class="ctRelB"><a class="primary btnlink" href="${url('corrigir', l.id)}">${ic('lapis')}Corrigir</a><button class="ghost ctExc" type="button">${ic('lixo')}Excluir</button></div>`}<div class="ctMsg" role="status"></div></section>`;
  const msg = c.querySelector('.ctMsg'), erro = (t) => { msg.innerHTML = `<div class="conv-erro">${esc(t)}</div>`; }; ligarComprovantes(c, X.sb, erro); ligarEnvio(c); ligarRecebidos(c);
  if (!D.leitor) c.querySelector('.ctExc').onclick = () => {
    msg.innerHTML = `<div class="alert red" role="alert"><b>Excluir este lançamento?</b>O valor sai do saldo e dos gráficos. O histórico guarda quem excluiu e quando.<div class="row"><button class="primary ctSim" type="button">Sim, excluir</button><button class="ghost ctNao" type="button">Cancelar</button></div></div>`;
    msg.querySelector('.ctNao').onclick = () => { msg.innerHTML = ''; };
    msg.querySelector('.ctSim').onclick = async (ev) => { ev.target.disabled = true; const { error } = await X.sb.from('fin_lancamentos').delete().eq('id', l.id); if (error) return erro(error.message); pronto(aviso('Excluído', `${esc(l.descricao)}, ${reais(cent(l.valor))}.`), 'lancamentos'); };
  };
}

// Primeiro a pergunta "o que aconteceu?"; depois, só os campos daquele tipo.
function telaNovo(c, n) {
  if (!NAT[n]) { c.innerHTML = `<h2 class="ctTit">O que aconteceu?</h2><div class="ctFatos">${Object.entries(FATO).map(([k, [t, d]]) => `<a class="card" href="${url('novo', k)}">${pastilha(k)}<span><b>${t}</b><small>${d}</small></span>${ic('seta')}</a>`).join('')}<a class="card" href="${url('mensais')}"><span class="ctPas" style="--c:${NAT.despesa.cor}">${ic('relogio')}</span><span><b>Conta de todo mês</b><small>Lança sozinha e divide entre os sócios</small></span>${ic('seta')}</a><a class="card" href="${url('plano')}"><span class="ctPas" style="--c:${NAT.aporte.cor}">${ic('lista')}</span><span><b>Plano de contas</b><small>Criar, renomear ou parar de usar categorias</small></span>${ic('seta')}</a></div>`; return; }
  c.innerHTML = `${voltar(url('novo'), 'Trocar o tipo')}<section class="card"><div class="ctFTopo">${pastilha(n)}<span>${NAT[n].nome}</span></div><h2>${FATO[n][0]}</h2><p class="muted ctDica"></p>${formLanc(null, n)}</section>`; ligarForm(c);
}
function telaCorrigir(c, id) {
  const l = D.lanc.find((x) => x.id === id); if (!l) return sumiu(c);
  c.innerHTML = `${voltar(url('item', id), 'Voltar sem salvar')}<section class="card"><h2>Corrigir lançamento</h2><p class="muted ctDica"></p>${formLanc(l, l.natureza)}</section>`; ligarForm(c);
}
function formLanc(l, n) {
  const op = (v, t, s) => `<option value="${v}"${s ? ' selected' : ''}>${esc(t)}</option>`, drive = l?.comprovante.startsWith('https') ? l.comprovante : '', extra = l && (l.projeto || l.condominio_id || l.em_bens || l.observacao || drive), pago = !l || l.pago;
  return `<form class="dir-form ctForm" data-id="${l ? l.id : ''}">
    ${l ? `<label>Tipo<select name="nat">${Object.entries(NAT).map(([k, v]) => op(k, v.nome, k === n)).join('')}</select></label>` : `<input type="hidden" name="nat" value="${n}">`}
    <label class="ctValor">Valor<span><i>R$</i><input name="valor" inputmode="decimal" autocomplete="off" required placeholder="0,00" value="${l ? Number(l.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : ''}"></span></label>
    <label>Descrição<input name="desc" required maxlength="200" placeholder="Ex.: Bordado das camisas" value="${esc(l?.descricao)}"></label>
    <label class="ctSoc">Qual sócio?<select name="socio"><option value="">Escolha</option>${D.todos.map((s) => op(s.id, s.nome, l?.socio_id === s.id)).join('')}</select></label>
    <div class="ctCat"><label>Categoria<input name="cat" maxlength="60" autocomplete="off" placeholder="Toque em uma sugestão ou escreva" value="${esc(l?.categoria)}"></label><div class="ctSug"></div></div>
    <fieldset class="ctSeg"><legend>Já aconteceu?</legend><div><label><input type="radio" name="pago" value="1"${pago ? ' checked' : ''}>Já foi pago</label><label><input type="radio" name="pago" value="0"${pago ? '' : ' checked'}>Está previsto</label></div></fieldset>
    <label>Data<input name="data" type="date" required value="${l?.data || hojeISO()}"></label>
    ${l ? '' : `<label class="ctQuem">Quem pagou?<select name="quem"><option value="">O caixa da empresa</option>${D.todos.map((s) => op(s.id, `${s.nome}, do próprio bolso`)).join('')}</select></label>`}
    <label>Comprovante (foto ou PDF)<input name="arq" type="file" accept="image/*,application/pdf"></label>
    ${l?.comprovante ? `<button class="ghost" type="button" data-comp="${l.id}">${ic('doc')}Ver o comprovante atual</button>` : ''}
    <details class="ctExtra"${extra ? ' open' : ''}><summary>Mais opções</summary><div class="dir-form">
      <label class="cAtivo ctBens"><input type="checkbox" name="bens"${l?.em_bens ? ' checked' : ''}> Foi em bens (móveis, equipamentos), sem passar dinheiro pelo caixa</label>
      <label class="ctPrj">Projeto: liga o dinheiro do sócio ao que foi pago com ele<input name="proj" maxlength="80" list="ctProjs" placeholder="Ex.: Uniformes" value="${esc(l?.projeto)}"></label><datalist id="ctProjs">${[...new Set(D.lanc.map((x) => x.projeto).filter(Boolean))].map((p) => `<option value="${esc(p)}">`).join('')}</datalist>
      <label class="ctCond">Condomínio<select name="condo"><option value="">Nenhum, é da empresa</option>${D.condos.filter((c) => c.ativo || c.id === l?.condominio_id).map((c) => op(c.id, c.nome, l?.condominio_id === c.id)).join('')}</select></label>
      ${l ? '' : '<label>Repetir nos próximos meses<input name="rep" type="number" min="0" max="36" value="0"><span class="muted">Ex.: 11 lança também os 11 meses seguintes, como previstos.</span></label>'}
      <label>Link do comprovante no Drive<input name="link" type="url" placeholder="https://drive.google.com/..." value="${esc(drive)}"></label>
      <label>Observação<input name="obs" maxlength="300" value="${esc(l?.observacao)}"></label></div></details>
    <div class="ctMsg" role="status"></div><button class="primary" type="submit">${l ? 'Salvar alterações' : 'Lançar'}</button></form>`;
}
const somaMeses = (d, n) => { const [a, m, dia] = d.split('-').map(Number), alvo = new Date(Date.UTC(a, m - 1 + n, 1)), fim = new Date(Date.UTC(a, m + n, 0)).getUTCDate(); alvo.setUTCDate(Math.min(dia, fim)); return alvo.toISOString().slice(0, 10); };


function ligarForm(tela) {
  const f = tela.querySelector('.ctForm'), l = D.lanc.find((x) => x.id === f.dataset.id), c = f.elements, msg = f.querySelector('.ctMsg'), erro = (t) => { msg.innerHTML = `<div class="conv-erro">${esc(t)}</div>`; };
  const mudar = () => {
    const n = c.nat.value, doSocio = ['aporte', 'retirada'].includes(n), ver = (s, v) => { const x = f.querySelector(s); if (x) x.hidden = !v; };
    tela.querySelector('.ctDica').textContent = NAT[n].dica; ver('.ctSoc', doSocio); c.socio.required = doSocio; ver('.ctBens', n === 'aporte'); ver('.ctQuem', NAT[n].sinal < 0 && !doSocio && D.todos.length); ver('.ctCond', !doSocio); ver('.ctCat', n !== 'aporte'); ver('.ctPrj', n !== 'retirada');
    f.querySelector('.ctSeg label').lastChild.textContent = NAT[n].sinal > 0 ? 'Já foi recebido' : 'Já foi pago';
    const conta = new Map(); D.lanc.filter((x) => x.natureza === n && x.categoria).forEach((x) => conta.set(x.categoria, (conta.get(x.categoria) || 0) + 1));
    const sug = n === 'retirada' ? CATS_RETIRADA : D.cats.filter((x) => x.natureza === n && x.ativa).map((x) => x.nome).sort((a, b) => (conta.get(b) || 0) - (conta.get(a) || 0) || a.localeCompare(b, 'pt-BR')), box = f.querySelector('.ctSug');
    box.innerHTML = sug.map((x) => `<button type="button" aria-pressed="${x === c.cat.value}">${esc(x)}</button>`).join('');
    box.querySelectorAll('button').forEach((b) => { b.onclick = () => { c.cat.value = b.textContent; marcar(); }; });
  };
  const marcar = () => f.querySelectorAll('.ctSug button').forEach((b) => b.setAttribute('aria-pressed', String(b.textContent === c.cat.value.trim())));
  if (l) c.nat.onchange = mudar; c.cat.oninput = marcar; mudar(); ligarComprovantes(f, X.sb, erro);
  f.onsubmit = async (e) => {
    e.preventDefault(); msg.innerHTML = '';
    const n = c.nat.value, doSocio = ['aporte', 'retirada'].includes(n), valor = lerValor(c.valor.value), arq = c.arq.files[0], link = c.link.value.trim();
    if (!valor) return erro('Confira o valor. Escreva como 1.500,00.');
    if (!c.desc.value.trim()) return erro('Escreva a descrição.');
    if (doSocio && !c.socio.value) return erro(D.todos.length ? 'Escolha o sócio.' : 'Cadastre o sócio primeiro, na Diretoria Operacional.');
    if (link && !/^https:\/\//.test(link)) return erro('O link do comprovante precisa começar com https://');
    if (arq && (arq.size > 10485760 || !/^(image\/|application\/pdf)/.test(arq.type))) return erro('O comprovante precisa ser foto ou PDF, com até 10 MB.');
    const v = { data: c.data.value, natureza: n, descricao: c.desc.value.trim(), categoria: n === 'aporte' ? '' : c.cat.value.trim(), projeto: n === 'retirada' ? '' : c.proj.value.trim(), valor, socio_id: doSocio ? c.socio.value : null,
      condominio_id: doSocio ? null : c.condo.value || null, em_bens: n === 'aporte' && c.bens.checked, pago: c.pago.value === '1', observacao: c.obs.value.trim(), comprovante: link || (l?.comprovante.startsWith('financeiro/') ? l.comprovante : '') };
    if (v.pago && v.data > hojeISO()) return erro('A data está no futuro. Escolha "Está previsto" ou corrija a data.');
    const b = f.querySelector('.primary'), rep = l ? 0 : Math.max(0, Math.min(36, Math.floor(Number(c.rep.value)) || 0)), quem = !l && NAT[n].sinal < 0 && !doSocio ? c.quem.value : '';
    b.disabled = true;
    if (arq) {
      msg.innerHTML = '<div class="muted">Enviando o comprovante…</div>';
      const caminho = `financeiro/${crypto.randomUUID()}.${arq.type === 'application/pdf' ? 'pdf' : (arq.type.split('/')[1] || 'jpg').replace(/[^a-z0-9]/g, '')}`, up = await X.sb.storage.from('documentos').upload(caminho, arq, { contentType: arq.type });
      if (up.error) { b.disabled = false; return erro(`Não consegui enviar o comprovante: ${up.error.message}`); } v.comprovante = caminho;
    }
    // Sócio pagou do próprio bolso: vira um aporte dele mais o gasto, e o caixa não muda.
    const lista = []; for (let i = 0; i <= rep; i++) { const x = i ? { ...v, data: somaMeses(v.data, i), pago: false, comprovante: '' } : v; if (quem) lista.push({ ...x, natureza: 'aporte', socio_id: quem, categoria: '', condominio_id: null }); lista.push(x); }
    const { error } = l ? await X.sb.from('fin_lancamentos').update(v).eq('id', l.id) : await X.sb.from('fin_lancamentos').insert(lista);
    if (error) { b.disabled = false; return erro(`Não consegui salvar: ${error.message}`); }
    E.busca = ''; E.nat = '';
    pronto(aviso(l ? 'Alterado' : 'Lançado', `${NAT[n].nome}: ${esc(v.descricao)}, ${reais(cent(valor))}.${quem ? ' O mesmo valor entrou como aporte do sócio que pagou.' : ''}${rep ? ` Mais ${plural(rep, 'mês previsto', 'meses previstos')}.` : ''}`), 'lancamentos');
  };
}
// ---------- Comprovante enviado pelo sócio ----------
const quandoFoi = (iso) => { const d = new Date(iso); return `${d.toLocaleDateString('pt-BR')} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`; };
const minhaPendente = (l) => D.leitor && D.eu && !l.pago && l.natureza === 'aporte' && !l.em_bens && l.socio_id === D.eu.id;
const devolvido = (l) => D.comp.find((x) => x.lancamento_id === l.id)?.desfeito_em;
const envio = (l) => `<div class="ctEnvio" data-env="${l.id}">${devolvido(l) ? '<p class="ctDevol"><b>A diretoria devolveu o comprovante anterior.</b> Confira e envie o certo.</p>' : ''}<button class="primary" type="button">${ic('recibo')}Enviar comprovante</button><input type="file" accept="image/*,application/pdf" hidden><div class="ctEnvM" role="status"></div></div>`;
function cartaoPagar() {
  const xs = D.lanc.filter(minhaPendente).sort((a, b) => a.data.localeCompare(b.data)); if (!xs.length) return '';
  return `<section class="card ctPagar"><h2>Falta você pagar</h2><p class="muted">Pagou? Envie a foto, o print ou o PDF do comprovante. A sua parte vira "Pago" na hora.</p>${xs.map((l) => `<div class="ctPrev"><a href="${url('item', l.id)}"><span class="ctLin"><b>${esc(l.descricao)}</b><b>${reais(cent(l.valor))}</b></span><span class="ctLin"><small>${l.data < hojeISO() ? '<b class="tVerm">Venceu em' : '<b>Vence em'} ${dataBR(l.data)}</b></small>${PEND}</span></a>${envio(l)}</div>`).join('')}</section>`;
}
function ligarEnvio(c) {
  c.querySelectorAll('[data-env]').forEach((q) => {
    const l = D.lanc.find((x) => x.id === q.dataset.env), b = q.querySelector('.primary'), inp = q.querySelector('input'), m = q.querySelector('.ctEnvM'), dizer = (t) => { m.innerHTML = `<p class="muted">${t}</p>`; };
    const erro = (t) => { b.hidden = false; b.disabled = false; m.innerHTML = `<div class="conv-erro">${esc(t)}</div>`; };
    const mandar = async (arq, lido) => {
      b.hidden = false; b.disabled = true; dizer('Enviando o comprovante…');
      const ext = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heic' }[arq.type] || 'jpg', dono = (await X.sb.auth.getSession()).data.session?.user.id;
      const caminho = `financeiro/socio/${dono}/${crypto.randomUUID()}.${ext}`, up = await X.sb.storage.from('documentos').upload(caminho, arq, { contentType: arq.type });
      if (up.error) return erro('Não consegui enviar. Verifique a internet e tente de novo.');
      const { error } = await X.sb.rpc('fin_enviar_comprovante', { p_lancamento: l.id, p_caminho: caminho, p_valor_lido: lido });
      if (error) return erro(error.code === 'P0001' ? error.message : 'Não consegui registrar. Verifique a internet e tente de novo.');
      pronto(aviso('Comprovante recebido', `${esc(l.descricao)}, ${reais(cent(l.valor))}: ${semInternet() ? 'ficou guardado neste aparelho. Quando a internet voltar, ele é enviado e a diretoria é avisada.' : 'agora está como "Pago". A diretoria foi avisada.'}`), 'resumo');
    };
    b.onclick = () => inp.click();
    inp.onchange = async () => {
      const arq = inp.files[0]; inp.value = ''; if (!arq) return;
      if (arq.size > 10485760 || !/^(image\/|application\/pdf)/.test(arq.type)) return erro('O comprovante precisa ser foto ou PDF, com até 10 MB.');
      b.disabled = true; dizer('Lendo o comprovante…'); const r = await conferir(arq, cent(l.valor)); if (!q.isConnected) return;
      if (r === 'achou') return mandar(arq, true);
      // Não trava: a foto pode estar ruim, ou um pagamento só cobrir mais de uma parte. A diretoria fica sabendo que o valor não foi encontrado.
      b.hidden = true; m.innerHTML = `<div class="alert amber" role="alert"><b>${r === 'nao' ? `Não encontrei ${reais(cent(l.valor))} neste comprovante` : 'Não consegui ler este comprovante'}</b>Confira se é o arquivo certo. Se for, pode enviar: a diretoria vai conferir o valor.<div class="row"><button class="primary ctMesmo" type="button">Enviar assim mesmo</button><button class="ghost ctOutro" type="button">Escolher outro</button></div></div>`;
      m.querySelector('.ctMesmo').onclick = () => mandar(arq, false); m.querySelector('.ctOutro').onclick = () => { m.innerHTML = ''; b.hidden = false; b.disabled = false; inp.click(); };
    };
  });
}
// Diretoria: o que chegou e ainda não foi conferido. O sócio já aparece como "Pago"; aqui se confere e, se preciso, se desfaz.
const lidoTxt = (x) => (x.valor_lido ? '<span class="tag tPago">Valor encontrado no comprovante</span>' : '<span class="tag gold">Valor não encontrado: confira</span>');
const noDrive = (x) => (x.drive_id ? ' · copiado para o Drive' : D.drive ? ' · aguardando a cópia no Drive' : ' · guardado na plataforma');
function cartaoRecebidos() {
  const xs = D.comp.filter((x) => !x.visto_em && !x.desfeito_em); if (!xs.length) return '';
  return `<section class="card ctReceb"><h2>${ic('sino')}Comprovantes recebidos</h2><p class="muted">O sócio enviou e a parte já está como "Pago". Confira se o dinheiro caiu na conta.</p>${xs.map((x) => `<div class="ctPrev" data-rec="${x.id}"><span class="ctLin"><b>${esc(x.descricao)}</b><b>${reais(cent(x.valor))}</b></span><p>${esc(x.socio_nome)}<br><small>${quandoFoi(x.enviado_em)}${noDrive(x)}</small>${lidoTxt(x)}</p><div class="row"><button class="ghost p-peq" type="button" data-ver>${ic('doc')}Ver</button><button class="primary p-peq" type="button" data-ok>Está certo</button><button class="ghost p-peq" type="button" data-desf>Desfazer</button></div><div class="ctRecM" role="status"></div></div>`).join('')}</section>`;
}
function doItem(l) {
  const x = !D.leitor && l.pago && l.comprovante && D.comp.find((y) => y.lancamento_id === l.id && y.caminho === l.comprovante && !y.desfeito_em); if (!x) return '';
  return `<div class="ctPrev" data-rec="${x.id}"><p>Comprovante enviado pelo sócio em ${quandoFoi(x.enviado_em)}${noDrive(x)}.${lidoTxt(x)}</p><button class="ghost p-peq" type="button" data-desf>Desfazer e voltar para pendente</button><div class="ctRecM" role="status"></div></div>`;
}
function ligarRecebidos(c) {
  c.querySelectorAll('[data-rec]').forEach((q) => {
    const x = D.comp.find((y) => y.id === q.dataset.rec), m = q.querySelector('.ctRecM'), erro = (t) => { m.innerHTML = `<div class="conv-erro">${esc(t)}</div>`; };
    const agir = async (b, fn, txt) => { b.disabled = true; const { error } = await X.sb.rpc(fn, { p_id: x.id }); if (error) { b.disabled = false; return erro('Não consegui salvar. Verifique a internet e tente de novo.'); } pronto(txt, 'resumo'); };
    const ver = q.querySelector('[data-ver]'), ok = q.querySelector('[data-ok]'), d = q.querySelector('[data-desf]');
    if (ver) ver.onclick = () => abrirArquivo(x.caminho, X.sb, erro);
    if (ok) ok.onclick = () => agir(ok, 'fin_comprovante_visto', aviso('Conferido', `${esc(x.descricao)}, de ${esc(x.socio_nome)}.`));
    d.onclick = () => { if (!d.dataset.sim) { d.dataset.sim = 1; d.textContent = 'Toque de novo para desfazer'; return; } agir(d, 'fin_comprovante_desfazer', aviso('Voltou para pendente', `${esc(x.descricao)}, de ${esc(x.socio_nome)}. O sócio vê que o comprovante foi devolvido e pode enviar outro.`)); };
  });
}
async function abrirArquivo(caminho, sb, erro) {
  const w = window.open('', '_blank');   // aberta no toque: depois da espera o celular bloquearia
  const { data, error } = await sb.storage.from('documentos').createSignedUrl(caminho, 300);
  if (error) { w?.close(); return erro(`Não consegui abrir o comprovante: ${error.message}`); }
  if (w) { w.opener = null; w.location = data.signedUrl; } else location.href = data.signedUrl;
}
function ligarComprovantes(raiz, sb, erro) {
  raiz.querySelectorAll('[data-comp]').forEach((b) => { b.onclick = async () => {
    const l = D.lanc.find((x) => x.id === b.dataset.comp); if (l.comprovante.startsWith('https')) { window.open(l.comprovante, '_blank', 'noopener'); return; }
    abrirArquivo(l.comprovante, sb, erro); }; });
}


// ---------- Contas de todo mês ----------
const divisao = (x) => { const n = D.todos.filter((s) => x.socios.includes(s.id)); if (!n.length) return 'Paga pelo caixa da empresa'; return n.length === 1 ? `Paga por ${esc(n[0].nome)}` : `${x.valor ? `${reais(Math.floor(cent(x.valor) / n.length))} para cada: ` : 'Partes iguais: '}${n.map((s) => esc(s.nome)).join(' e ')}`; };
const quandoVence = (x) => (x.comeca.slice(0, 7) > hojeISO().slice(0, 7) ? `Todo dia ${x.dia}, a partir de ${mesTxt(x.comeca.slice(0, 7))}` : `Todo dia ${x.dia}`);
const linhaMensal = (x) => `<div class="ctDes"><div class="ctLin"><span>${esc(x.descricao)}</span><b>${x.valor ? reais(cent(x.valor)) : ''}</b></div>${!x.ativa ? '<span class="tag">Parada</span>' : x.valor ? '' : '<span class="tag gold">Falta informar o valor</span>'}<div class="muted">${quandoVence(x)}<br>${divisao(x)}</div></div>`;
function cartaoMensais() {
  const xs = D.rec.filter((x) => x.ativa && (x.valor || !D.leitor)); if (!xs.length) return '';
  return `<section class="card ctMens"><h2>Contas de todo mês</h2>${xs.map(linhaMensal).join('')}${D.leitor ? '' : `<a class="ctMais" href="${url('mensais')}">Alterar ou criar outra${ic('seta')}</a>`}</section>`;
}
function telaMensais(c) {
  const mes = hojeISO().slice(0, 7), meses = (x) => [...new Set([...(x ? [x.comeca.slice(0, 7)] : []), ...Array.from({ length: 13 }, (_, i) => somaMeses(`${mes}-01`, i).slice(0, 7))])].sort();
  const form = (x) => `<form class="dir-form ctForm mForm" data-id="${x?.id || ''}">
    <label class="ctValor">Valor por mês<span><i>R$</i><input name="valor" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${x?.valor ? Number(x.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : ''}"></span></label>
    <label>Descrição<input name="desc" required maxlength="80" placeholder="Ex.: Sistema de ponto" value="${esc(x?.descricao)}"></label>
    <label>Dia do vencimento<input name="dia" type="number" min="1" max="31" required value="${x?.dia || 25}"></label>
    <label>Primeiro mês<select name="comeca">${meses(x).map((m) => `<option value="${m}"${(x ? x.comeca.slice(0, 7) : mes) === m ? ' selected' : ''}>${mesTxt(m)}</option>`).join('')}</select></label>
    <label>Tipo<select name="nat">${['despesa', 'investimento'].map((n) => `<option value="${n}"${x?.natureza === n ? ' selected' : ''}>${NAT[n].nome}</option>`).join('')}</select></label>
    <label>Categoria<input name="cat" maxlength="60" autocomplete="off" list="ctCats" value="${esc(x ? x.categoria : 'Sistemas e internet')}"></label>
    <fieldset class="mSoc"><legend>Quem divide, em partes iguais</legend>${D.todos.map((s) => `<label class="cAtivo"><input type="checkbox" name="socio" value="${s.id}"${x?.socios.includes(s.id) ? ' checked' : ''}> ${esc(s.nome)}</label>`).join('')}<span class="muted">Ninguém marcado: paga o caixa da empresa.</span></fieldset>
    ${x ? `<label class="cAtivo"><input type="checkbox" name="ativa"${x.ativa ? ' checked' : ''}> Continuar lançando todo mês</label>` : ''}
    <div class="ctMsg" role="status"></div><button class="primary" type="submit">${x ? 'Salvar' : 'Criar conta de todo mês'}</button></form>`;
  c.innerHTML = `${voltar(url(), 'Painel')}<datalist id="ctCats">${[...new Set(D.cats.filter((x) => x.ativa && x.natureza !== 'receita').map((x) => x.nome))].map((x) => `<option value="${esc(x)}">`).join('')}</datalist><h2 class="ctTit">Contas de todo mês</h2><p class="muted">No começo de cada mês, a conta entra sozinha em "A pagar e a receber", com a parte de cada sócio como pendente. Mudar aqui vale para os meses que ainda não foram lançados. O mês já lançado se corrige em Lançamentos.</p>
    ${D.rec.map((x) => `<section class="card" data-m="${x.id}">${linhaMensal(x)}<details${x.valor ? '' : ' open'}><summary>Alterar</summary>${form(x)}</details></section>`).join('')}
    <section class="card"><details${D.rec.length ? '' : ' open'}><summary>Criar outra conta de todo mês</summary>${form()}</details></section>`;
  c.querySelectorAll('.mForm').forEach((f) => { f.onsubmit = async (e) => {
    e.preventDefault(); const k = f.elements, msg = f.querySelector('.ctMsg'), b = f.querySelector('.primary'), erro = (t) => { msg.innerHTML = `<div class="conv-erro">${esc(t)}</div>`; b.disabled = false; };
    const txt = k.valor.value.trim(), valor = txt ? lerValor(txt) : null; if (txt && !valor) return erro('Confira o valor. Escreva como 1.500,00.'); if (!k.desc.value.trim()) return erro('Escreva a descrição.');
    const v = { descricao: k.desc.value.trim(), natureza: k.nat.value, categoria: k.cat.value.trim(), valor, dia: Number(k.dia.value), comeca: `${k.comeca.value}-01`, socios: [...f.querySelectorAll('[name=socio]:checked')].map((x) => x.value) }; if (f.dataset.id) v.ativa = k.ativa.checked;
    b.disabled = true; const { error } = f.dataset.id ? await X.sb.from('fin_recorrentes').update(v).eq('id', f.dataset.id) : await X.sb.from('fin_recorrentes').insert(v);
    if (error) return erro(`Não consegui salvar: ${error.message}`);
    const g = await X.sb.rpc('fin_gerar_recorrentes');
    pronto(aviso('Conta salva', g.error ? 'Ela entra na próxima vez que o painel abrir.' : g.data ? 'O que já venceu ou vence neste mês entrou em "A pagar e a receber".' : !valor ? 'Ela começa a ser lançada quando você informar o valor.' : 'Ela entra sozinha no começo de cada mês.'), 'mensais');
  }; });
}

// ---------- Plano de contas: todos consultam; a diretoria altera ----------
function telaPlano(c, arg) {
  if (arg) return telaCategoria(c, decodeURIComponent(arg));
  const xs = planoDeContas(D.lanc, E.periodo, D.cats), fora = xs.filter((x) => !x.ativa && !x.total);
  const item = (x) => `<a class="ctPlL" href="${urlCat(x)}"><span><b>${esc(x.categoria)}</b><small>${x.qtd ? plural(x.qtd, 'lançamento', 'lançamentos') : 'Sem movimento'}${x.previsto ? ` · ${reais(x.previsto)} previstos` : ''}${x.ativa ? '' : ' · fora de uso'}</small></span><b class="ctPlV${x.total ? '' : ' muted'}">${reais(x.total)}</b>${ic('seta')}</a>`;
  c.innerHTML = `${voltar(url(), 'Painel')}<h2 class="ctTit">Plano de contas</h2><p class="muted">Todas as categorias de receitas, despesas e investimentos. Escolha o período e toque em uma para ver quanto foi e cada lançamento dela.</p>${botoesMes()}
    <div class="ctGrade">${COM_CATEGORIA.map((n) => { const ys = xs.filter((x) => x.natureza === n && !fora.includes(x)); return `<section class="card" data-nat="${n}"><div class="ctLin"><h2>${cor(n)}${NAT[n].curto}</h2><b>${reais(ys.reduce((t, x) => t + x.total, 0))}</b></div>${ys.map(item).join('') || '<p class="muted">Nenhuma categoria.</p>'}
      ${D.leitor ? '' : `<details><summary>Criar categoria</summary><form class="dir-form fCat"><label>Nome da categoria<input name="nome" required maxlength="60" autocomplete="off"></label><div class="ctMsg" role="status"></div><button class="primary" type="submit">Criar</button></form></details>`}</section>`; }).join('')}
    ${fora.length ? `<section class="card"><details><summary>Fora de uso (${fora.length})</summary>${fora.map(item).join('')}</details></section>` : ''}</div>`;
  const fila = c.querySelector('.ctMeses'), on = fila.querySelector('[aria-pressed=true]'); if (on) fila.scrollLeft = Math.max(0, on.offsetLeft - fila.offsetLeft - 90);
  fila.querySelectorAll('[data-per]').forEach((b) => { b.onclick = () => { E.periodo = b.dataset.per; telaPlano(c); c.querySelector('.ctMeses [aria-pressed=true]').focus({ preventScroll: true }); }; });
  c.querySelectorAll('.fCat').forEach((f) => { f.onsubmit = async (e) => {
    e.preventDefault(); const nome = f.elements.nome.value.trim(), natureza = f.closest('[data-nat]').dataset.nat, b = f.querySelector('.primary'), erro = (t) => { f.querySelector('.ctMsg').innerHTML = `<div class="conv-erro">${esc(t)}</div>`; b.disabled = false; };
    if (!nome) return erro('Escreva o nome.'); b.disabled = true;
    const { error } = await X.sb.from('fin_categorias').insert({ natureza, nome }); if (error) return erro(error.code === '23505' ? 'Já existe uma categoria com este nome.' : `Não consegui criar: ${error.message}`);
    pronto(aviso('Categoria criada', `${esc(nome)}, em ${NAT[natureza].curto}. Ela já aparece ao lançar.`), 'plano');
  }; });
}
function telaCategoria(c, chave) {
  const x = planoDeContas(D.lanc, E.periodo, D.cats).find((y) => y.chave === chave);
  if (!x) { c.innerHTML = `${voltar(url('plano'), 'Plano de contas')}<section class="card"><h2>Categoria não encontrada</h2><p class="muted">Ela pode ter mudado de nome.</p></section>`; return; }
  const ls = daCategoria(D.lanc, chave), no = ls.filter((l) => l.data.startsWith(E.periodo)), [socio, condo] = nomes(), ms = [...new Set(ls.filter(noCaixa).map((l) => l.data.slice(0, 7)))].sort().reverse().map((m) => ({ natureza: x.natureza, categoria: perTxt(m), total: ls.filter((l) => noCaixa(l) && l.data.startsWith(m)).reduce((t, l) => t + cent(l.valor), 0) })), folha = x.natureza === 'despesa' && ehFolha(x);
  c.innerHTML = `${voltar(url('plano'), 'Plano de contas')}${botoesMes()}<section class="card ctCatT"><div class="ctFTopo">${pastilha(x.natureza)}<span>${NAT[x.natureza].nome}</span>${x.ativa ? '' : '<span class="tag gold">Fora de uso</span>'}</div><h2>${esc(x.categoria)}</h2><b class="ctGrande">${reais(x.total)}</b><p class="muted">${perTxt(E.periodo)} · ${x.qtd ? plural(x.qtd, 'lançamento', 'lançamentos') : 'sem movimento'}${x.previsto ? ` · mais ${reais(x.previsto)} previstos` : ''}</p></section>
    <div class="ctGrade">${ms.length ? `<section class="card"><h2>Mês a mês</h2>${barras(ms.slice(0, 12), Math.max(...ms.map((m) => m.total)))}</section>` : ''}
    <section class="card"><h2>Lançamentos</h2>${no.length ? no.map((l) => linha(l, socio, condo)).join('') : '<p class="muted">Nenhum lançamento desta categoria neste período.</p>'}</section>
    ${D.leitor || !x.id ? '' : `<section class="card"><details><summary>Alterar esta categoria</summary><form class="dir-form fRen"><label>Nome da categoria<input name="nome" required maxlength="60" autocomplete="off" value="${esc(x.categoria)}"></label><p class="muted">O nome novo vale também para os lançamentos já feitos.</p><button class="primary" type="submit">Salvar nome</button>${folha ? '<p class="muted">Esta categoria separa os funcionários na conta do lucro, por isso não sai de uso.</p>' : `<button class="ghost" type="button" data-uso>${x.ativa ? 'Parar de usar' : 'Voltar a usar'}</button>`}<div class="ctMsg" role="status"></div></form></details></section>`}</div>`;
  const fila = c.querySelector('.ctMeses'), on = fila.querySelector('[aria-pressed=true]'); if (on) fila.scrollLeft = Math.max(0, on.offsetLeft - fila.offsetLeft - 90);
  fila.querySelectorAll('[data-per]').forEach((b) => { b.onclick = () => { E.periodo = b.dataset.per; telaCategoria(c, chave); c.querySelector('.ctMeses [aria-pressed=true]').focus({ preventScroll: true }); }; });
  const f = c.querySelector('.fRen'); if (!f) return; const erro = (t) => { f.querySelector('.ctMsg').innerHTML = `<div class="conv-erro">${esc(t)}</div>`; f.querySelectorAll('button').forEach((b) => { b.disabled = false; }); }, trava = () => f.querySelectorAll('button').forEach((b) => { b.disabled = true; });
  f.onsubmit = async (e) => { e.preventDefault(); const nome = f.elements.nome.value.trim(); if (!nome) return erro('Escreva o nome.'); trava(); const { error } = await X.sb.rpc('fin_categoria_renomear', { p_id: x.id, p_nome: nome }); if (error) return erro(error.message); if (E.cat === chave) E.cat = `${x.natureza}~${nome}`; pronto(aviso('Nome alterado', `${esc(x.categoria)} agora é ${esc(nome)}, também nos lançamentos já feitos.`), 'plano'); };
  const u = f.querySelector('[data-uso]'); if (u) u.onclick = async () => { trava(); const { error } = await X.sb.from('fin_categorias').update({ ativa: !x.ativa }).eq('id', x.id); if (error) return erro(`Não consegui salvar: ${error.message}`); pronto(aviso(x.ativa ? 'Categoria fora de uso' : 'Categoria de volta', x.ativa ? 'Ela não aparece mais ao lançar. O que já foi lançado continua nas contas.' : 'Ela já aparece ao lançar.'), 'plano'); };
}

// ---------- Distribuição de lucros (só a diretoria) ----------
const pctL = (v) => (v == null ? 'percentual não informado' : `${Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 3 })}%`);
// Abre no último mês com receita ou despesa; sem nenhum, no mês atual.
const mesesLucro = () => { const hoje = hojeISO().slice(0, 7); return [...new Set([hoje, ...D.lanc.filter((l) => ['receita', 'despesa'].includes(l.natureza) && l.data.slice(0, 7) <= hoje).map((l) => l.data.slice(0, 7))])].sort().reverse(); };
const mesLucro = () => { const ms = mesesLucro(); return ms.includes(E.lucro) ? E.lucro : ms.find((m) => D.lanc.some((l) => l.natureza === 'receita' && l.pago && l.data.startsWith(m))) || ms[0]; };
function cartaoLucro() {
  if (D.leitor) return ''; const m = mesLucro(), x = lucroDoMes(D.lanc, m, D.condos), d = dividirLucro(x.lucro, D.receb, D.lanc, m), falta = d.pessoas.reduce((t, p) => t + Math.max(0, p.falta), 0);
  return `<section class="card ctLucroC"><h2>Distribuição de lucros</h2><div class="ctLin"><span>${mesTxt(m)[0].toUpperCase() + mesTxt(m).slice(1)}</span><b>${reais(x.lucro)}</b></div><p class="muted">${x.lucro <= 0 ? 'Ainda não há lucro para dividir neste mês.' : falta ? `Falta pagar ${reais(falta)} aos sócios.` : 'Os sócios já receberam.'}</p><a class="ctMais" href="${url('lucros')}">Dividir, pagar e cadastrar o Pix${ic('seta')}</a></section>`;
}
const avisosLucro = (m, x, falta, saldo) => [m === hojeISO().slice(0, 7) && x.lucro > 0 && 'O mês ainda não terminou. O lucro pode mudar até o último dia.', x.semFolha.length && `Nenhum salário lançado neste mês para ${x.semFolha.join(', ')}. Sem a folha, o lucro aparece maior do que é.`,
    x.aPagar && `${reais(x.aPagar)} de despesas deste mês ainda não foram pagos. Já descontei do lucro; pague essas contas antes dos sócios.`, x.lucro > 0 && x.acumulado < 0 && `Os meses anteriores somam prejuízo de ${reais(-x.acumulado)}. Veja se o lucro deste mês não precisa cobrir isso antes.`,
    falta > Math.max(0, saldo) && `O caixa tem ${reais(saldo)}, menos do que falta pagar aos sócios (${reais(falta)}).`].filter(Boolean);
const botaoFechar = (m) => `<button class="primary ctFecha" type="button" data-fechar="${m}">${ic('doc')}<span>Fechar ${mesTxt(m)}<small>Balancete e distribuição de lucros</small></span></button>`;
const ligarFechar = (c) => c.querySelectorAll('[data-fechar]').forEach((b) => { b.onclick = async () => { b.disabled = true; await ler(); b.disabled = false; if (b.isConnected) fechamento(b.dataset.fechar); }; });
const ligarCopiar = (c) => c.querySelectorAll('[data-copiar]').forEach((b) => { b.onclick = async () => { const p = D.receb.find((y) => y.id === b.closest('[data-p]').dataset.p); try { await navigator.clipboard.writeText(p.pix_chave); b.textContent = 'Copiado'; } catch { b.textContent = 'Segure a chave para copiar'; } }; });
function telaLucros(c) {
  const m = mesLucro(), x = lucroDoMes(D.lanc, m, D.condos), d = dividirLucro(x.lucro, D.receb, D.lanc, m), falta = d.pessoas.reduce((t, p) => t + Math.max(0, p.falta), 0), saldo = resumo(D.lanc).saldo;
  const li = (t, v, k = '') => `<div class="ctLin${k}"><span>${t}</span><b>${v}</b></div>`, menos = (v) => (v ? `− ${reais(v)}` : reais(0));
  const avisos = avisosLucro(m, x, falta, saldo);
  const pessoa = (p) => `<section class="card ctRecb" data-p="${p.id}"><div class="ctQuemE"><span class="ctAv">${esc(iniciais(p.nome))}</span><div><h2>${esc(p.nome)}</h2><p class="muted">${p.percentual == null ? 'Percentual não informado' : `Percentual de distribuição: ${pctL(p.percentual)}`}</p></div>${p.valor > 0 ? (p.falta > 0 ? PEND : PAGO) : ''}</div>
      <b class="ctGrande">${reais(p.valor)}</b>${p.pago ? `<p class="muted">Já pago ${reais(p.pago)}${p.falta > 0 ? ` · falta ${reais(p.falta)}` : p.falta < 0 ? ` · ${reais(-p.falta)} a mais do que a parte` : ''}</p>` : ''}
      ${p.pix_chave ? `<div class="ctPix"><span><small>Pix · ${TIPOS[p.pix_tipo]}</small><b>${esc(mostrarPix(p.pix_tipo, p.pix_chave))}</b></span><button class="ghost p-peq" type="button" data-copiar>Copiar</button></div>` : '<p class="tVerm"><b>Falta cadastrar o Pix.</b></p>'}
      ${p.pagos.map((l) => linha(l, new Map(), new Map())).join('')}
      ${p.falta > 0 && d.soma <= 100 ? `<details class="ctPagarL"><summary>Já fiz o Pix: registrar pagamento</summary><form class="dir-form fPg"><label class="ctValor">Valor pago<span><i>R$</i><input name="valor" inputmode="decimal" autocomplete="off" required value="${(p.falta / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}"></span></label><label>Data do pagamento<input name="data" type="date" required max="${hojeISO()}" value="${hojeISO()}"></label><label>Comprovante (foto ou PDF)<input name="arq" type="file" accept="image/*,application/pdf"></label><div class="ctMsg" role="status"></div><button class="primary" type="submit">Registrar pagamento</button></form></details>` : ''}
      <details><summary>${p.pix_chave ? 'Alterar Pix ou percentual' : 'Cadastrar Pix'}</summary>${formPessoa(p)}</details></section>`;
  const formPessoa = (p) => `<form class="dir-form fPs">${p ? '' : `<label>Sócio<select name="socio" required><option value="">Escolha</option>${D.todos.map((s) => `<option value="${s.id}">${esc(s.nome)}</option>`).join('')}</select></label>`}<label>Nome de quem recebe<input name="nome" required maxlength="80" value="${esc(p?.nome)}"></label>
      <label>Percentual de distribuição<input name="pct" inputmode="decimal" autocomplete="off" placeholder="Ex.: 12,5" value="${p?.percentual == null ? '' : Number(p.percentual).toLocaleString('pt-BR', { maximumFractionDigits: 3 })}"></label>
      <label>Tipo da chave Pix<select name="tipo"><option value="">Ainda não tenho</option>${Object.entries(TIPOS).map(([k, t]) => `<option value="${k}"${p?.pix_tipo === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label><label>Chave Pix<input name="chave" maxlength="80" autocomplete="off" autocapitalize="none" spellcheck="false" value="${esc(p?.pix_chave ? mostrarPix(p.pix_tipo, p.pix_chave) : '')}"></label><div class="ctMsg" role="status"></div><button class="primary" type="submit">Salvar</button></form>`;
  c.innerHTML = `${voltar(url('socios'), 'Sócios')}<h2 class="ctTit">Distribuição de lucros</h2>
    ${D.recebErro ? '<div class="alert amber"><b>Os percentuais e o Pix precisam de internet</b>Por segurança, as chaves não ficam guardadas no aparelho.</div>' : ''}
    <div class="ctFil ctMeses" role="group" aria-label="Escolha o mês">${mesesLucro().map((k) => `<button type="button" data-mes="${k}" aria-pressed="${k === m}">${mesCurto(k)}</button>`).join('')}</div>${botaoFechar(m)}
    <section class="card ctConta"><h2>Como chegamos ao lucro</h2>${li('Receitas recebidas', reais(x.receita))}<h3>Funcionários de cada condomínio</h3>${x.funcionarios.map((f) => li(esc(f.nome), menos(f.total))).join('') || '<p class="muted">Nenhum salário lançado neste mês.</p>'}${li('Demais despesas da empresa', menos(x.outras), ' ctSep')}${li(x.lucro < 0 ? 'Prejuízo do mês' : 'Lucro do mês', reais(x.lucro), ' ctTotal')}
      ${x.aReceber ? `<p class="muted">Ainda faltam receber ${reais(x.aReceber)}, que não entram nesta conta.</p>` : ''}<p class="muted">Investimentos e aportes não entram nesta conta. Para o salário cair no condomínio certo, lance como Despesa, categoria "Salários e encargos", e escolha o condomínio em Mais opções.</p></section>
    ${avisos.map((t) => `<div class="alert amber ctAvL">${esc(t)}</div>`).join('')}
    ${D.receb.length && d.soma !== 100 ? `<div class="alert ${d.soma > 100 ? 'red' : 'amber'} ctSoma"><b>Os percentuais somam ${pctL(d.soma)}</b>${d.soma > 100 ? 'Corrija antes de pagar: passou de 100%.' : `Os outros ${pctL(Math.round((100 - d.soma) * 1000) / 1000)} ficam na empresa.`}</div>` : ''}
    <div class="ctGrade">${d.pessoas.map(pessoa).join('')}</div>
    ${D.recebErro ? '' : `<section class="card"><details${D.receb.length ? '' : ' open'}><summary>Cadastrar outra pessoa</summary>${formPessoa()}</details></section>`}
    <p class="muted">A plataforma não transfere dinheiro: faça o Pix no aplicativo do banco, confira o nome que aparece lá e registre aqui. Só a diretoria vê esta tela.</p>`;
  c.querySelectorAll('[data-mes]').forEach((b) => { b.onclick = () => { E.lucro = b.dataset.mes; telaLucros(c); c.querySelector('.ctMeses [aria-pressed=true]').focus({ preventScroll: true }); }; }); ligarFechar(c);
  const falha = (f) => (t) => { f.querySelector('.ctMsg').innerHTML = `<div class="conv-erro">${esc(t)}</div>`; f.querySelector('.primary').disabled = false; };
  c.querySelectorAll('.fPs').forEach((f) => { f.onsubmit = async (e) => {
    e.preventDefault(); const k = f.elements, erro = falha(f), id = f.closest('[data-p]')?.dataset.p, txt = k.pct.value.replace(/[%\s]/g, '').replace(',', '.'), n = txt ? Number(txt) : null;
    if (!k.nome.value.trim()) return erro('Escreva o nome.'); if (txt && !(/^\d{1,3}(\.\d{1,3})?$/.test(txt) && n <= 100)) return erro('Confira o percentual. Escreva como 12,5.');
    if (!k.tipo.value && k.chave.value.trim()) return erro('Escolha o tipo da chave Pix.'); const chave = k.tipo.value ? limparPix(k.tipo.value, k.chave.value) : ''; if (k.tipo.value && !chave) return erro(`Esta chave não é válida para ${TIPOS[k.tipo.value]}. Confira o que foi digitado.`);
    const v = { nome: k.nome.value.trim(), percentual: n, pix_tipo: k.tipo.value, pix_chave: chave }; f.querySelector('.primary').disabled = true;
    const { error } = id ? await X.sb.from('fin_recebedores').update(v).eq('id', id) : await X.sb.from('fin_recebedores').insert({ ...v, socio_id: k.socio.value, ordem: D.receb.length + 1 });
    if (error) return erro(`Não consegui salvar: ${error.message}`); pronto(aviso('Cadastro salvo', `${esc(v.nome)}: ${pctL(n)}${chave ? `, Pix ${esc(mostrarPix(v.pix_tipo, chave))}` : ', ainda sem Pix'}.`), 'lucros');
  }; });
  ligarCopiar(c);
  c.querySelectorAll('.fPg').forEach((f) => { const novo = crypto.randomUUID(); let guardado = ''; f.onsubmit = async (e) => {
    e.preventDefault(); const k = f.elements, erro = falha(f), p = d.pessoas.find((y) => y.id === f.closest('[data-p]').dataset.p), valor = lerValor(k.valor.value), arq = k.arq.files[0];
    if (!valor) return erro('Confira o valor. Escreva como 1.500,00.'); if (cent(valor) > p.falta) return erro(`O valor passa do que falta para esta pessoa: ${reais(p.falta)}.`); if (k.data.value > hojeISO()) return erro('A data está no futuro.');
    if (arq && (arq.size > 10485760 || !/^(image\/|application\/pdf)/.test(arq.type))) return erro('O comprovante precisa ser foto ou PDF, com até 10 MB.');
    f.querySelector('.primary').disabled = true;
    if (arq && !guardado) { const cam = `financeiro/${crypto.randomUUID()}.${arq.type === 'application/pdf' ? 'pdf' : (arq.type.split('/')[1] || 'jpg').replace(/[^a-z0-9]/g, '')}`, up = await X.sb.storage.from('documentos').upload(cam, arq, { contentType: arq.type }); if (up.error) return erro(`Não consegui enviar o comprovante: ${up.error.message}`); guardado = cam; }
    const { error } = await X.sb.rpc('fin_pagar_lucro', { p_id: novo, p_recebedor: p.id, p_mes: `${m}-01`, p_valor: valor, p_data: k.data.value, p_comprovante: guardado }); if (error) return erro(`Não consegui registrar: ${error.message}`);
    pronto(aviso('Pagamento registrado', `${esc(p.nome)}, ${reais(cent(valor))}, do lucro de ${mesTxt(m)}.`), 'lucros');
  }; });
}

// ---------- Sócios ----------
const topoDes = (d, valor, tag) => `<div class="ctLin"><span>${d.projeto ? esc(d.projeto) : 'Caixa geral da empresa'}</span><b>${reais(valor)}</b></div>${tag}`;
const pendente = (d) => `<div class="ctDes ctFalta">${topoDes(d, d.valor, PEND)}<div class="muted">Falta pagar esta parte.</div></div>`;
// Sem gasto ainda, a barra vazia parecia falta de pagamento: no lugar dela vai a frase.
const destino = (d) => `<div class="ctDes">${topoDes(d, d.colocou, PAGO)}${d.usado == null ? '' : d.usado ? `<div class="l-barra"><i style="width:${Math.min(100, d.usado / d.colocou * 100)}%"></i></div><div class="muted">${reais(d.usado)} já usados · ${d.usado >= d.colocou ? 'nada sobrando' : `sobram ${reais(d.colocou - d.usado)}`}</div>` : '<div class="muted">Valor recebido. O gasto ainda não foi feito.</div>'}</div>`;
function telaSocios(c) {
  const ss = porSocio(D.lanc, D.socios).sort((a, b) => (b.id === D.eu?.id) - (a.id === D.eu?.id)), total = ss.reduce((s, x) => s + x.total, 0), bens = ss.reduce((s, x) => s + x.bens, 0);
  c.innerHTML = `<section class="ctSaldo"><div class="ctTopo"><span>Total colocado pelos sócios investidores, em dinheiro</span></div><strong>${reais(total)}</strong>${bens ? `<p>Mais ${reais(bens)} em bens.</p>` : ''}</section>
    <div class="ctGrade">${ss.map((s) => `<section class="card" data-s="${s.id}"><div class="ctQuemE"><span class="ctAv">${esc(iniciais(s.nome))}</span><div><h2>${esc(s.nome)}${s.id === D.eu?.id ? ' <span class="tag gold">Você</span>' : ''}</h2>${s.observacao ? `<p class="muted">${esc(s.observacao)}</p>` : ''}</div></div>
      <b class="ctGrande">${reais(s.total)}</b>${total ? `<div class="l-barra ctParte"><i style="width:${s.parte * 100}%"></i></div>` : ''}
      <p>${s.total ? `${(s.parte * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% do dinheiro colocado pelos sócios investidores.` : 'Nenhum aporte em dinheiro.'}${s.bens ? ` Colocou ${reais(s.bens)} em bens.` : ''}${s.recebeu ? ` Já recebeu da empresa ${reais(s.recebeu)}.` : ''}</p>
      ${s.destinos.length || s.pendentes.length ? `<h3>Onde investiu</h3>${s.pendentes.map(pendente).join('')}${s.destinos.map(destino).join('')}` : ''}
      ${s.aportes.length ? `<details><summary>Ver ${plural(s.aportes.length, 'movimento', 'movimentos')}</summary>${s.aportes.map((l) => linha(l, new Map([[s.id, nomeNat(l)]]), new Map())).join('')}</details>` : ''}</section>`).join('')}
    ${D.leitor ? '' : `<a class="instalar" href="${url('lucros')}">${ic('moedas')}<span><b>Distribuição de lucros</b><small>Pix, percentual e o valor de cada um.</small></span></a><a class="instalar" href="#diretoria-operacional/socios">${ic('equipe')}<span><b>Cadastrar sócio ou dar acesso</b><small>Fica na Diretoria Operacional.</small></span></a>`}</div>
    <p class="muted">A porcentagem mostra quanto cada um colocou em dinheiro. Ela não define a parte de cada sócio na empresa: isso é o contrato social que diz.</p>`;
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
  c.innerHTML = `<h2 class="ctTit">Entenda os números</h2><div class="ctGrade">${TERMOS.map(([n, t, d, x]) => `<section class="card ctTermo">${pastilha(n)}<div><h2>${t}</h2><p>${d}</p><p class="muted">Exemplo: ${x}</p></div></section>`).join('')}
    <section class="card ctLargo"><h2>Lucro, prejuízo e saldo</h2>
      <div class="aL"><b>Lucro</b><div>Receitas maiores que despesas. Conta: receitas menos despesas.</div></div>
      <div class="aL"><b>Prejuízo</b><div>Despesas maiores que receitas. A empresa gastou para funcionar mais do que ganhou.</div></div>
      <div class="aL"><b>Saldo em caixa</b><div>Tudo o que entrou menos tudo o que saiu. Pode estar positivo com prejuízo, quando os sócios colocam dinheiro. E pode estar negativo com lucro, quando a empresa investe.</div></div>
      <div class="aL"><b>Quando o investimento vira perda</b><div>Se a empresa não gerar lucro suficiente para cobrir o que foi investido. Por isso o Painel mostra quanto ainda falta recuperar.</div></div></section></div>
    <div class="alert info"><b>Controle dos sócios, não substitui o contador</b>Na contabilidade oficial, parte da implantação (como viagem, combustível e alimentação) costuma entrar como despesa e pode aparecer como prejuízo. Quem define é o contador da empresa.</div>`;
}

// ---------- Minha conta ----------
function formSenha(el, trocou) {
  el.innerHTML = `<form id="dNova" class="dir-form"><input type="text" autocomplete="username" value="${esc(X.email)}" hidden><label>Senha nova, com pelo menos 8 caracteres<input id="dNovaSenha" type="password" autocomplete="new-password" minlength="8" maxlength="72" required></label><label>Repita a senha nova<input id="dNovaSenha2" type="password" autocomplete="new-password" required></label><button class="primary" type="submit">Salvar senha nova</button><div id="dNovaMsg" role="status"></div></form>`;
  el.querySelector('form').onsubmit = async (e) => {
    e.preventDefault(); const s = el.querySelector('#dNovaSenha').value, m = el.querySelector('#dNovaMsg'), b = e.target.querySelector('button'), erro = (t) => { m.innerHTML = `<div class="conv-erro">${t}</div>`; };
    if (s !== el.querySelector('#dNovaSenha2').value) return erro('As duas senhas estão diferentes. Digite de novo.');
    b.disabled = true; const { error: er } = await X.sb.auth.updateUser({ password: s }); b.disabled = false;
    if (er) return erro(er.code === 'same_password' ? 'A senha nova precisa ser diferente da atual.' : er.code === 'weak_password' ? 'Senha fraca. Use letras e números.' : 'Não consegui trocar a senha. Saia, entre de novo e tente outra vez.');
    X.padrao = false; await X.sb.rpc('fin_trocou'); trocou();
  };
}
// Logo depois de entrar com a senha padrão. É uma recomendação: "Agora não" abre o painel, e o lembrete continua no Painel.
function telaSenhaPadrao() {
  X.el.innerHTML = `<section class="hero bio-convite ctCria"><div class="bio-icone">${ic('chave')}</div><h1>Crie a sua senha</h1><p class="lead">Você entrou com a senha padrão. Recomendamos trocar agora por uma que só você saiba.</p><div class="ctSen"></div><button class="ghost" id="ctDepois" type="button">Agora não</button></section>`;
  formSenha(X.el.querySelector('.ctSen'), () => { X.aviso = aviso('Senha trocada', 'Use a nova na próxima vez que entrar.'); moldura(); });
  X.el.querySelector('#ctDepois').onclick = moldura; window.scrollTo(0, 0);
}
function telaConta(c) {
  c.innerHTML = `<h2 class="ctTit">Minha conta</h2><section class="card"><div class="ctQuemE"><span class="ctAv">${esc(iniciais(D.eu?.nome || X.email))}</span><div><h2>${esc(D.eu?.nome || 'Diretoria')}</h2><p class="muted">${esc(X.email)}</p><p class="muted ctMail"></p></div></div>
      <p>${X.leitor ? 'Você vê toda a contabilidade da empresa. Quem lança e corrige é a diretoria.' : 'Você lança e corrige. O cadastro e o acesso dos sócios ficam na Diretoria Operacional.'}</p>
      ${X.leitor ? `<details${X.padrao ? ' open' : ''}><summary>Trocar minha senha</summary><div class="ctSen" style="margin-top:12px"></div></details>` : `<a class="ghost btnlink" href="#diretoria-operacional">Ir para a Diretoria Operacional</a>`}
      <button class="ghost" id="dSair" type="button">Sair</button></section>`;
  c.querySelector('#dSair').onclick = X.sair;
  if (X.leitor) X.sb.from('fin_contatos').select('email').then(({ data }) => { if (data?.[0] && c.isConnected) c.querySelector('.ctMail').textContent = `E-mail: ${data[0].email}`; });
  if (X.leitor) formSenha(c.querySelector('.ctSen'), () => { c.querySelector('.ctSen').innerHTML = aviso('Senha trocada', 'Use a nova na próxima vez que entrar.'); });
}

// ---------- Relatório, planilha e resumo em texto ----------
function textoResumo(p) {
  const r = resumo(D.lanc, p), puro = (s) => s.replace(/<\/?b>/g, '*');
  return `*ARATAN · Contabilidade*\n${perTxt(p)}\n\n${p ? `Saldo anterior: ${reais(r.anterior)}\n` : ''}*Saldo ${p ? 'final' : 'em caixa'}: ${reais(r.saldo)}*\n${r.reservado ? `Reservado para conta a pagar: ${reais(r.reservado)}\n` : ''}\n${leitura(r).map(puro).join('\n')}${recuperar(r) ? `\n${puro(recuperar(r))}` : ''}\n\n*Colocado por sócio investidor, desde o começo*\n${porSocio(D.lanc, D.socios).filter((s) => s.total || s.bens).map((s) => `${s.nome}: ${[s.total && reais(s.total), s.bens && `${reais(s.bens)} em bens`].filter(Boolean).join(' e ')}`).join('\n')}`;
}
function csv(p) {
  const socio = nomeSocio(), condo = new Map(D.condos.map((x) => [x.id, x.nome])), v = (l) => Number(l.valor).toFixed(2).replace('.', ',');
  const t = [['Data', 'Tipo', 'Descrição', 'Categoria', 'Projeto', 'Entrada', 'Saída', 'Aporte em bens', 'Sócio', 'Condomínio', 'Situação', 'Comprovante', 'Observação']];
  D.lanc.filter((l) => l.data.startsWith(p)).reverse().forEach((l) => t.push([dataBR(l.data), NAT[l.natureza].nome, l.descricao, l.categoria, l.projeto, !l.em_bens && NAT[l.natureza].sinal > 0 ? v(l) : '', NAT[l.natureza].sinal < 0 ? v(l) : '', l.em_bens ? v(l) : '', socio.get(l.socio_id) || '', condo.get(l.condominio_id) || '', l.pago ? 'Pago' : l.natureza === 'aporte' ? 'Pendente' : 'Previsto', l.comprovante.startsWith('https') ? l.comprovante : l.comprovante ? 'Guardado na plataforma' : '', l.observacao]));
  return '\ufeff' + t.map((x) => x.map(cel).join(';')).join('\r\n');
}
function baixarCsv(p) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv(p)], { type: 'text/csv;charset=utf-8' })); a.download = `contabilidade-aratan_${p || 'completa'}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }

// Papel timbrado, com os botões de imprimir e fechar.
function papel(p, titulo, arquivo, miolo) {
  document.getElementById('compr')?.remove(); const el = document.createElement('div'), tit = document.title; el.id = 'compr';
  el.innerHTML = `<div class="cp-acoes"><button class="primary" type="button" data-imp>Imprimir ou salvar em PDF</button><button class="ghost" type="button" data-fecha>Fechar</button></div>
    <article class="cp"><div class="cp-faixa"><b>ARATAN</b><span>GERENCIAMENTO E SUPERVISÃO • CONTABILIDADE</span></div><div class="cp-corpo"><img class="ctLogo" src="../assets/logo-horizontal.png" alt="ARATAN Gerenciamento e Supervisão">
      <div class="kicker">${perTxt(p)} · emitido em ${dataBR(hojeISO())}</div><h1>${titulo}</h1><div class="rule"></div>
      ${miolo}<p class="muted">Controle gerencial dos sócios. Não substitui a contabilidade oficial da empresa.</p><p class="cp-slogan">A excelência de ser bem cuidado, todos os dias.</p></div></article>`;
  document.body.append(el); document.body.classList.add('com-compr'); el.scrollTop = 0;
  const fechar = () => { el.remove(); document.body.classList.remove('com-compr'); window.removeEventListener('hashchange', fechar); };
  window.addEventListener('hashchange', fechar); el.querySelector('[data-fecha]').onclick = fechar;
  el.querySelector('[data-imp]').onclick = () => { document.title = arquivo; window.print(); setTimeout(() => { document.title = tit; }, 1000); };
  return { el, fechar };
}
const lin = (a, b) => `<tr><th>${a}</th><td>${b}</td></tr>`;
const linhasPapel = (r) => linhasBal(r).map(([t, v, k]) => lin(t, k === 'tot' ? `<b>${reais(v)}</b>${t === 'Saldo final' ? ` (${situacao(v)[0].toLowerCase()})` : ''}` : v ? `${v > 0 ? '+' : '−'} ${reais(Math.abs(v))}` : reais(0))).join('') + (r.reservado ? lin('Reservado para conta a pagar (fora do saldo)', reais(r.reservado)) : '');
const tabelaPlano = (p) => { const xs = planoDeContas(D.lanc, p, D.cats).filter((x) => x.total); return xs.length ? `<h3>Por categoria</h3><table>${COM_CATEGORIA.filter((n) => xs.some((x) => x.natureza === n)).map((n) => `<tr><td colspan="2"><b>${NAT[n].curto}</b></td></tr>${xs.filter((x) => x.natureza === n).map((x) => lin(esc(x.categoria), reais(x.total))).join('')}`).join('')}</table>` : ''; };
const tabelaLanc = (ls) => `<h3>Lançamentos (${ls.length})</h3><table class="ctTab ctRel"><tr><th>Data</th><th>Descrição</th><th>Tipo</th><th>Valor</th></tr>${ls.map((l) => `<tr><td>${dataBR(l.data)}</td><td>${esc(l.descricao)}${l.socio_id ? ` (${esc(nomeSocio().get(l.socio_id))})` : ''}${l.projeto ? `<br><small>${esc(l.projeto)}</small>` : ''}</td><td>${nomeNat(l)}</td><td>${sinal(l)}</td></tr>`).join('')}</table>`;
// Fechamento do mês, só para a diretoria: o balancete e a parte de cada sócio, com o Pix para copiar. O balancete dos sócios continua sem percentual e sem chave.
function fechamento(m) {
  const r = resumo(D.lanc, m), x = lucroDoMes(D.lanc, m, D.condos), d = dividirLucro(x.lucro, D.receb, D.lanc, m), falta = d.pessoas.reduce((t, p) => t + Math.max(0, p.falta), 0), menos = (v) => (v ? `− ${reais(v)}` : reais(0));
  const avisos = [...avisosLucro(m, x, falta, resumo(D.lanc).saldo), D.recebErro && 'Sem internet, não consigo mostrar os percentuais e o Pix.', !D.recebErro && !D.receb.length && 'Falta cadastrar quem recebe, em Distribuição de lucros.', D.receb.length && d.soma !== 100 && `Os percentuais somam ${pctL(d.soma)}. ${d.soma > 100 ? 'Corrija antes de pagar.' : 'O restante fica na empresa.'}`].filter(Boolean);
  const { el, fechar } = papel(m, `Fechamento de ${mesTxt(m)}`, `ARATAN Fechamento ${m}`, `<p class="muted"><b>Uso da diretoria.</b> Tem percentuais e chaves Pix. Para enviar aos sócios, use o balancete em PDF do Painel.</p>${avisos.map((t) => `<div class="alert amber">${esc(t)}</div>`).join('')}
      <h3>Balancete</h3><table>${linhasPapel(r)}</table>${tabelaPlano(m)}
      <h3>Lucro do mês</h3><table>${lin('Receitas recebidas', reais(x.receita))}${x.funcionarios.map((f) => lin(`Funcionários: ${esc(f.nome)}`, menos(f.total))).join('') || lin('Funcionários', reais(0))}${lin('Demais despesas da empresa', menos(x.outras))}${lin(x.lucro < 0 ? 'Prejuízo do mês' : 'Lucro do mês', `<b>${reais(x.lucro)}</b>`)}</table>
      ${d.pessoas.length ? `<h3>Distribuição de lucros</h3>${x.lucro > 0 ? '' : '<p>Não há lucro para dividir neste mês.</p>'}${d.pessoas.map((p) => `<div class="ctDiv" data-p="${p.id}"><div><b>${esc(p.nome)}</b><small>${pctL(p.percentual)}</small></div><b class="ctDivV">${reais(p.valor)}</b><div class="ctDivX"><span>${p.pix_chave ? `Pix (${TIPOS[p.pix_tipo]}): <b>${esc(mostrarPix(p.pix_tipo, p.pix_chave))}</b>` : '<b class="tVerm">Falta cadastrar o Pix</b>'}${p.pago ? `<br>Já pago ${reais(p.pago)}${p.falta > 0 ? `, falta ${reais(p.falta)}` : ''}` : ''}</span>${p.pix_chave ? '<button class="ghost p-peq" type="button" data-copiar>Copiar Pix</button>' : ''}</div></div>`).join('')}` : ''}<button class="primary ctFecha" type="button" data-regis>${d.pessoas.length ? 'Registrar os pagamentos' : 'Cadastrar quem recebe'}</button>
      ${tabelaLanc(D.lanc.filter((l) => l.pago && l.data.startsWith(m)).reverse())}`);
  ligarCopiar(el); el.querySelector('[data-regis]').onclick = () => { E.lucro = m; fechar(); if (location.hash === url('lucros')) contabRota(); else location.hash = url('lucros'); };
}
function relatorio(p) {   // mesmo papel timbrado dos outros relatórios
  const r = resumo(D.lanc, p), ms = porMes(D.lanc, p), ls = D.lanc.filter((l) => l.pago && l.data.startsWith(p)).reverse();
  papel(p, `Balancete ${NOME_BAL(p)}`, `ARATAN Balancete ${p || hojeISO()}`, `<h3>Resumo</h3><table>${linhasPapel(r)}${lin('Total de entradas', reais(r.entrou))}${lin('Total de saídas', reais(r.saiu))}${lin(r.resultado > 0 ? 'Lucro' : r.resultado < 0 ? 'Prejuízo' : 'Lucro ou prejuízo', reais(r.resultado))}</table>
      ${tabelaPlano(p)}${leitura(r).map((x) => `<p>${x}</p>`).join('')}${recuperar(r) ? `<p>${recuperar(r)}</p>` : ''}
      ${ms.length ? `<div class="cp-reg"><h3>Entradas e saídas por mês</h3>${legenda(ms.slice(-12))}<div class="ctSvg">${svgMeses(ms.slice(-12), 640)}</div></div>` : ''}
      <h3>O que cada sócio investidor colocou, desde o começo</h3><table>${porSocio(D.lanc, D.socios).map((s) => lin(esc(s.nome), `<b>${reais(s.total)}</b> em dinheiro${s.bens ? `, ${reais(s.bens)} em bens` : ''}${s.recebeu ? `, recebeu de volta ${reais(s.recebeu)}` : ''}${s.destinos.map((d) => `<br>${esc(d.projeto || 'Caixa geral da empresa')}: ${reais(d.colocou)}${d.usado == null ? '' : ` (${reais(d.usado)} já usados)`}, pago`).join('')}${s.pendentes.map((d) => `<br><span class="tVerm">${esc(d.projeto || 'Caixa geral da empresa')}: ${reais(d.valor)}, pendente de pagamento</span>`).join('')}`)).join('')}</table>
      ${tabelaLanc(ls)}`);
}
