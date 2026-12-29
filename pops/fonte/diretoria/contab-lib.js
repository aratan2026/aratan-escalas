// Contas da aba Contabilidade, sem tela: dá para testar com "node teste-contabilidade-contas.mjs".
// Tudo é somado em centavos, para não sobrar diferença de arredondamento.
export const NAT = {
  receita: { nome: 'Receita', curto: 'Receitas', cor: '#2E9B57', sinal: 1, dica: 'Dinheiro que a empresa ganhou trabalhando: mensalidade de condomínio, serviço, curso. É a única entrada que gera lucro.' },
  aporte: { nome: 'Aporte de sócio', curto: 'Aportes de sócios', cor: '#35609C', sinal: 1, dica: 'Dinheiro que um sócio colocou na empresa. Aumenta o caixa, mas não é lucro.' },
  investimento: { nome: 'Investimento', curto: 'Investimentos', cor: '#C2963F', sinal: -1, dica: 'Gasto para montar ou fazer a empresa crescer: implantação, uniformes, equipamentos, sistema. Sai do caixa, mas não conta como prejuízo da operação.' },
  despesa: { nome: 'Despesa', curto: 'Despesas', cor: '#C2372E', sinal: -1, dica: 'Custo para a empresa funcionar no dia a dia: salários, impostos, combustível da rotina, contador. Diminui o lucro.' },
  retirada: { nome: 'Pagamento a sócio', curto: 'Pagamentos a sócios', cor: '#6F7B88', sinal: -1, dica: 'Lucro distribuído ou aporte devolvido ao sócio. Sai do caixa, mas não é prejuízo. Pró-labore é despesa, não entra aqui.' },
};
export const cent = (v) => Math.round(Number(v) * 100);
export const reais = (c) => (c < 0 ? '−' : '') + 'R$\u00a0' + (Math.abs(c) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function lerValor(t) {
  let s = String(t).replace(/R\$|\s/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  return /^\d+(\.\d{1,2})?$/.test(s) && Number(s) > 0 && Number(s) < 1e10 ? Number(s) : null;
}
const colocado = (l) => l.pago && !l.em_bens;
// Aporte reservado: o sócio já pagou, mas o dinheiro espera uma conta em aberto marcada com "reserva" no mesmo projeto.
// O sócio fica em dia, e o valor só entra no saldo quando a conta é paga.
export function marcarReservas(todos) {
  const ps = new Set(todos.filter((l) => l.reserva && !l.pago && l.projeto).map((l) => l.projeto));
  return todos.map((l) => ({ ...l, reservado: l.natureza === 'aporte' && colocado(l) && ps.has(l.projeto) }));
}
export const noCaixa = (l) => colocado(l) && !l.reservado;
const somar = (ls) => ls.reduce((s, l) => s + cent(l.valor), 0);

// periodo: '' (tudo), '2026' ou '2026-12'
export function resumo(todos, periodo = '') {
  const caixa = todos.filter(noCaixa), noP = caixa.filter((l) => l.data.startsWith(periodo));
  const t = Object.fromEntries(Object.keys(NAT).map((n) => [n, somar(noP.filter((l) => l.natureza === n))]));
  const ate = periodo ? caixa.filter((l) => l.data.slice(0, periodo.length) <= periodo) : caixa;
  const vida = (n) => somar(caixa.filter((l) => l.natureza === n));
  const resultado = t.receita - t.despesa, lucroVida = vida('receita') - vida('despesa');
  const saldo = ate.reduce((s, l) => s + NAT[l.natureza].sinal * cent(l.valor), 0), entrou = t.receita + t.aporte, saiu = t.despesa + t.investimento + t.retirada;
  const reservado = somar(todos.filter((l) => l.reservado && (!periodo || l.data.slice(0, periodo.length) <= periodo)));
  return { ...t, reservado, anterior: saldo - entrou + saiu, entrou, saiu, resultado, saldo,
    aRecuperar: Math.max(0, vida('investimento') - lucroVida), investidoVida: vida('investimento'), lucroVida,
    bens: somar(todos.filter((l) => l.pago && l.em_bens && l.data.startsWith(periodo))) };
}

const mesSeguinte = (m) => { const [a, b] = m.split('-').map(Number); return b === 12 ? `${a + 1}-01` : `${a}-${String(b + 1).padStart(2, '0')}`; };
export function porMes(todos, periodo = '') {
  const caixa = todos.filter(noCaixa); if (!caixa.length) return [];
  const ms = caixa.map((l) => l.data.slice(0, 7)).sort(), r = []; let saldo = 0;
  for (let m = ms[0]; m <= ms[ms.length - 1]; m = mesSeguinte(m)) {
    const x = { mes: m }; Object.keys(NAT).forEach((n) => { x[n] = somar(caixa.filter((l) => l.natureza === n && l.data.startsWith(m))); });
    x.entrou = x.receita + x.aporte; x.saiu = x.despesa + x.investimento + x.retirada; saldo += x.entrou - x.saiu; x.saldo = saldo; x.resultado = x.receita - x.despesa; r.push(x);
  }
  return r.filter((x) => x.mes.startsWith(periodo));
}

// Saldo no fim de cada dia com movimento, do começo ao fim do período. O primeiro ponto traz o saldo que já existia.
export function porDia(todos, periodo, hoje) {
  const caixa = todos.filter(noCaixa).sort((a, b) => a.data.localeCompare(b.data)); if (!caixa.length) return [];
  const ini = periodo ? `${periodo}${periodo.length === 4 ? '-01' : ''}-01` : caixa[0].data, ult = caixa[caixa.length - 1].data;
  const fimP = periodo ? new Date(Date.UTC(Number(periodo.slice(0, 4)), periodo.length === 4 ? 12 : Number(periodo.slice(5, 7)), 0)).toISOString().slice(0, 10) : '9999', fim = [fimP, ult > hoje ? ult : hoje].sort()[0];
  const r = []; let saldo = caixa.filter((l) => l.data < ini).reduce((s, l) => s + NAT[l.natureza].sinal * cent(l.valor), 0);
  if (periodo) r.push({ data: ini, saldo });
  caixa.filter((l) => l.data >= ini && l.data <= fim).forEach((l) => { saldo += NAT[l.natureza].sinal * cent(l.valor); const u = r[r.length - 1]; if (u && u.data === l.data) u.saldo = saldo; else r.push({ data: l.data, saldo }); });
  if (fim > (r[r.length - 1]?.data || '')) r.push({ data: fim, saldo });
  return r;
}

// De onde veio o dinheiro do período: cada investidor, a diretoria (quem não é investidor) e o que a empresa recebeu.
export function porOrigem(todos, periodo, socios) {
  const ls = todos.filter((l) => colocado(l) && l.data.startsWith(periodo)), ap = ls.filter((l) => l.natureza === 'aporte'), dos = new Set(socios.map((s) => s.id));
  return [...socios.map((s, i) => ({ tipo: 'socio', i, nome: s.nome, total: somar(ap.filter((l) => l.socio_id === s.id)) })),
    { tipo: 'diretoria', nome: 'Diretoria', total: somar(ap.filter((l) => !dos.has(l.socio_id))) }, { tipo: 'receita', nome: 'Receita da empresa', total: somar(ls.filter((l) => l.natureza === 'receita')) }].filter((x) => x.total);
}

// Cada projeto, desde o começo: quanto os sócios pagaram, quanto falta e quanto já foi gasto.
export function porProjeto(todos) {
  const n = (p, f) => somar(todos.filter((l) => l.projeto === p && !l.em_bens && f(l)));
  return [...new Set(todos.map((l) => l.projeto).filter(Boolean))].map((p) => ({ projeto: p, pago: n(p, (l) => l.natureza === 'aporte' && l.pago), falta: n(p, (l) => l.natureza === 'aporte' && !l.pago),
    gasto: n(p, (l) => l.pago && ['despesa', 'investimento'].includes(l.natureza)) })).filter((x) => x.pago || x.falta || x.gasto).sort((a, b) => (b.falta > 0) - (a.falta > 0) || b.pago + b.gasto - a.pago - a.gasto);
}

export function porCategoria(todos, periodo = '') {
  const g = new Map();
  todos.filter((l) => noCaixa(l) && l.data.startsWith(periodo) && ['despesa', 'investimento'].includes(l.natureza)).forEach((l) => {
    const c = l.categoria || 'Sem categoria', k = `${l.natureza}|${c}`, x = g.get(k) || { natureza: l.natureza, categoria: c, total: 0 }; x.total += cent(l.valor); g.set(k, x); });
  return [...g.values()].sort((a, b) => b.total - a.total);
}

// Plano de contas: total, número de lançamentos e previsto de cada categoria. As que não tiveram movimento aparecem com zero.
export const COM_CATEGORIA = ['receita', 'despesa', 'investimento'];
export function planoDeContas(todos, periodo = '', cats = []) {
  const g = new Map(), pega = (n, c) => { const k = `${n}~${c}`; if (!g.has(k)) g.set(k, { chave: k, natureza: n, categoria: c, id: null, ativa: true, total: 0, qtd: 0, previsto: 0 }); return g.get(k); };
  cats.forEach((c) => Object.assign(pega(c.natureza, c.nome), { id: c.id, ativa: c.ativa }));
  todos.filter((l) => COM_CATEGORIA.includes(l.natureza)).forEach((l) => { const x = pega(l.natureza, l.categoria || 'Sem categoria'); if (!l.data.startsWith(periodo)) return; if (noCaixa(l)) { x.total += cent(l.valor); x.qtd++; } else if (!l.pago) x.previsto += cent(l.valor); });
  return [...g.values()].sort((a, b) => b.total - a.total || a.categoria.localeCompare(b.categoria, 'pt-BR'));
}
export const daCategoria = (todos, chave) => todos.filter((l) => `${l.natureza}~${l.categoria || 'Sem categoria'}` === chave);

export function porCondominio(todos, periodo, condos) {
  return condos.map((c) => { const ls = todos.filter((l) => noCaixa(l) && l.condominio_id === c.id && l.data.startsWith(periodo)), n = (k) => somar(ls.filter((l) => l.natureza === k));
    return { nome: c.nome, qtd: ls.length, receita: n('receita'), despesa: n('despesa'), investimento: n('investimento'), resultado: n('receita') - n('despesa') }; }).filter((x) => x.qtd);
}

// Lucro de um mês: o que entrou de receita, menos os funcionários de cada condomínio e as demais despesas do mês, inclusive as que ainda faltam pagar.
export const ehFolha = (l) => /sal[aá]rio|folha/i.test(l.categoria);
export function lucroDoMes(todos, mes, condos = []) {
  const doMes = todos.filter((l) => l.data.startsWith(mes)), rec = doMes.filter((l) => l.natureza === 'receita'), desp = doMes.filter((l) => l.natureza === 'despesa'), folha = desp.filter(ehFolha);
  const funcionarios = [...condos.map((c) => ({ nome: c.nome, total: somar(folha.filter((l) => l.condominio_id === c.id)), receita: somar(rec.filter((l) => l.pago && l.condominio_id === c.id)) })), { nome: 'Sem condomínio informado', total: somar(folha.filter((l) => !condos.some((c) => c.id === l.condominio_id))), receita: 0 }];
  const receita = somar(rec.filter((l) => l.pago)), pessoal = somar(folha), outras = somar(desp) - pessoal, antes = todos.filter((l) => l.pago && l.data < `${mes}-01`);
  return { receita, pessoal, outras, lucro: receita - pessoal - outras, funcionarios: funcionarios.filter((x) => x.total), semFolha: funcionarios.filter((x) => x.receita && !x.total).map((x) => x.nome),
    aPagar: somar(desp.filter((l) => !l.pago)), aReceber: somar(rec.filter((l) => !l.pago)), acumulado: somar(antes.filter((l) => l.natureza === 'receita')) - somar(antes.filter((l) => l.natureza === 'despesa')) };
}
// Parte de cada um, em centavos. Quando a soma fecha em 100%, os centavos que sobram do arredondamento vão para as maiores frações, e nada fica de fora.
export function dividirLucro(lucro, pessoas, todos, mes) {
  const mil = (p) => Math.round(Number(p.percentual || 0) * 1000), soma = pessoas.reduce((t, p) => t + mil(p), 0), base = Math.max(0, lucro);
  const xs = pessoas.map((p) => { const v = base * mil(p) / 1e5; return { ...p, valor: Math.floor(v), resto: v % 1 }; });
  if (soma === 1e5) { let falta = base - xs.reduce((t, x) => t + x.valor, 0); [...xs].sort((a, b) => b.resto - a.resto).forEach((x) => { if (falta > 0) { x.valor++; falta--; } }); }
  return { soma: soma / 1000, pessoas: xs.map(({ resto, ...x }) => { const pagos = todos.filter((l) => l.natureza === 'retirada' && l.pago && l.recebedor_id === x.id && l.lucro_mes?.startsWith(mes)), pago = somar(pagos); return { ...x, pagos, pago, falta: x.valor - pago }; }) };
}

// Quanto cada sócio colocou e em que foi usado. Num projeto com vários sócios, o gasto é dividido na proporção do que cada um colocou.
export function porSocio(todos, socios) {
  const pagos = todos.filter((l) => l.pago), dinheiro = pagos.filter((l) => l.natureza === 'aporte' && !l.em_bens), total = somar(dinheiro.filter((l) => socios.some((s) => s.id === l.socio_id)));
  return socios.map((s) => {
    const meus = dinheiro.filter((l) => l.socio_id === s.id), soma = somar(meus);
    const destinos = [...new Set(meus.map((l) => l.projeto))].map((p) => {
      const colocou = somar(meus.filter((l) => l.projeto === p)); if (!p) return { projeto: '', colocou, usado: null };
      const tudo = somar(dinheiro.filter((l) => l.projeto === p)), gasto = somar(pagos.filter((l) => l.projeto === p && ['despesa', 'investimento'].includes(l.natureza)));
      return { projeto: p, colocou, usado: Math.round(Math.min(gasto, tudo) * colocou / tudo) };
    }).sort((a, b) => b.colocou - a.colocou);
    const falta = todos.filter((l) => !l.pago && l.natureza === 'aporte' && l.socio_id === s.id);
    const pendentes = [...new Set(falta.map((l) => l.projeto))].map((p) => ({ projeto: p, valor: somar(falta.filter((l) => l.projeto === p)) }));
    return { ...s, pendentes, total: soma, parte: total ? soma / total : 0, destinos, bens: somar(pagos.filter((l) => l.em_bens && l.socio_id === s.id)),
      recebeu: somar(pagos.filter((l) => l.natureza === 'retirada' && l.socio_id === s.id)), previsto: somar(falta),
      aportes: todos.filter((l) => l.socio_id === s.id).sort((a, b) => b.data.localeCompare(a.data)) };
  }).sort((a, b) => b.total - a.total || b.bens - a.bens);
}

// Escala do gráfico: de 3 a 6 linhas, em números redondos.
export function escala(min, max) {
  const bruto = Math.max(1, (max - min) / 4), p = 10 ** Math.floor(Math.log10(bruto)), passo = [1, 2, 5, 10].map((x) => x * p).find((x) => x >= bruto), r = [];
  for (let v = Math.floor(min / passo) * passo; v <= Math.ceil(max / passo) * passo; v += passo) r.push(v);
  return r;
}
