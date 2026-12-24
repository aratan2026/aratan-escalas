// Aba Provinhas e ranking no acesso da diretoria: placar, notas do período e banco de perguntas.
const TZ = 'America/Sao_Paulo';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const diaISO = (d) => d.toLocaleDateString('en-CA', { timeZone: TZ });
const diaBR = (d) => d.split('-').reverse().join('/');

const ABAS_RK = { hoje: ['Hoje', 'Ranking de hoje'], semana: ['Semana', 'Ranking da semana'], mes: ['Mês', 'Ranking do mês'], geral: ['Geral', 'Ranking geral da Aratan'] };

export async function abaProvas(el, sb) {
  const hoje = new Date(), ini = diaISO(new Date(hoje - 6 * 864e5)), fim = diaISO(hoje);
  const { data: d, error } = await sb.rpc('prova_painel', { p_de: ini, p_ate: fim });
  if (error) { el.innerHTML = `<div class="alert red"><b>${error.code === 'PGRST202' ? 'Falta ativar a provinha no banco' : 'Erro ao carregar'}</b>${error.code === 'PGRST202' ? 'Rode o arquivo supabase-provinha.sql no Supabase (SQL Editor) uma vez e recarregue esta página.' : esc(error.message)}</div>`; return; }
  el.innerHTML = `<section class="card"><div class="kicker vTit"></div><div class="rk-abas">${Object.entries(ABAS_RK).map(([k, [t]]) => `<button type="button" data-rk="${k}">${t}</button>`).join('')}</div><ol class="rk"></ol></section>
    <section class="card"><div class="kicker">Notas no período</div><form class="conv-f rF vF"><label class="muted">De<input type="date" name="de" value="${ini}" required></label><label class="muted">Até<input type="date" name="ate" value="${fim}" required></label><button class="primary" type="submit">Consultar</button></form><div class="vNotas"></div></section>
    <section class="card"><div class="kicker">Perguntas (${d.perguntas.filter((q) => q.ativa).length} em uso)</div><p class="muted">Cada provinha sorteia 5 perguntas do POP lido. Ao editar, as provinhas já corrigidas não mudam. Todo POP precisa de pelo menos 5 perguntas em uso.</p><div class="vPerg"></div></section>`;
  const rks = d.rankings || { geral: d.ranking };
  const pintaRk = (k) => {
    el.querySelector('.vTit').textContent = ABAS_RK[k][1]; el.querySelectorAll('[data-rk]').forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.rk === k)); b.hidden = !rks[b.dataset.rk]; });
    el.querySelector('.rk').innerHTML = rks[k].map((x) => `<li class="${x.provas && x.geral <= 3 ? `p${x.geral}` : ''}"><i>${x.geral}</i><span><b>${esc(x.nome)}</b><small>${esc(x.condominio)} · ${x.provas ? `${x.provas} ${x.provas === 1 ? 'provinha' : 'provinhas'}, ${x.aproveitamento}% de acerto` : 'ainda sem provinha'}</small></span><strong>${x.pontos}<small>pontos</small></strong></li>`).join('') || '<li>Ninguém fez provinha neste período ainda.</li>';
  };
  el.querySelectorAll('[data-rk]').forEach((b) => { b.onclick = () => pintaRk(b.dataset.rk); }); pintaRk('geral');
  const hora = (t) => new Date(t).toLocaleString('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const vezes = (n) => `Saiu ${n} ${n === 1 ? 'vez' : 'vezes'}`;
  const saidas = (l) => {
    const por = new Map(); l.forEach((x) => { if (x.saidas) { const k = `${x.nome}|${x.condominio}`; por.set(k, { nome: x.nome, condominio: x.condominio, n: (por.get(k)?.n || 0) + x.saidas.length }); } });
    return por.size ? `<div class="alert amber" style="margin-bottom:14px"><b>Quem saiu durante a provinha</b>${[...por.values()].sort((a, b) => b.n - a.n).map((p) => `<div>${esc(p.nome)} (${esc(p.condominio)}): ${p.n} ${p.n === 1 ? 'vez' : 'vezes'}</div>`).join('')}<div class="muted" style="margin-top:8px">Ligação recebida ou tela bloqueada também contam como saída. Converse antes de concluir que houve cola.</div></div>` : '';
  };
  const notas = (l) => { el.querySelector('.vNotas').innerHTML = l.length ? saidas(l) + l.map((x) => `<div class="aL"><b>${esc(x.nome)}</b> <span class="tag ${x.corrigida_em ? '' : 'gold'}">${x.corrigida_em ? `${x.acertos} de ${x.total}` : 'Não fez'}</span>${x.saidas ? ` <span class="tag tRuim">${vezes(x.saidas.length)}</span>` : ''}<div class="muted">${diaBR(x.dia)} · ${esc(x.code)} · ${esc(x.condominio)}${x.corrigida_em ? ` · ${x.pontos} pontos` : ''}</div>${(x.saidas || []).map((s) => `<div class="muted">${hora(s.em)}: saiu na pergunta ${s.pergunta} do ${esc(s.code)}. ${s.novo_code ? `POP trocado para ${esc(s.novo_code)}.` : 'Perguntas trocadas.'}</div>`).join('')}</div>`).join('') : '<p class="muted">Nenhuma leitura nesse período. A provinha abre depois do ciente.</p>'; };
  notas(d.provas);
  const f = el.querySelector('.vF');
  f.onsubmit = async (ev) => { ev.preventDefault(); const r = await sb.rpc('prova_painel', { p_de: f.elements.de.value, p_ate: f.elements.ate.value }); if (r.error) el.querySelector('.vNotas').innerHTML = `<div class="conv-erro">${esc(r.error.message)}</div>`; else notas(r.data.provas); };
  perguntas(el.querySelector('.vPerg'), sb, d.perguntas);
}

function perguntas(el, sb, lista) {
  const pops = [...new Map(lista.map((q) => [q.code, q.titulo]))];
  const form = (q) => `<form class="dir-form vEd" data-id="${q.id || ''}" data-code="${esc(q.code)}" style="max-width:none"><label>Pergunta<input name="p" value="${esc(q.pergunta)}" required></label><label>Resposta certa<input name="c" value="${esc(q.certa)}" required></label>
    ${[0, 1, 2].map((i) => `<label>Resposta errada ${i + 1}<input name="e${i}" value="${esc((q.erradas || [])[i])}" required></label>`).join('')}<label>Explicação que aparece depois da correção<input name="x" value="${esc(q.explicacao)}"></label>
    <label class="l-check" style="display:flex"><input type="checkbox" name="a"${q.ativa === false ? '' : ' checked'}> <span>Usar esta pergunta nas provinhas</span></label><div><button class="primary" type="submit">Salvar</button></div><div class="vMsg" role="status"></div></form>`;
  el.innerHTML = pops.map(([code, tit]) => {
    const qs = lista.filter((q) => q.code === code), uso = qs.filter((q) => q.ativa).length, mudou = qs.filter((q) => q.ativa && q.mudou).length;
    return `<details><summary>${esc(code)} · ${esc(tit)} <span class="muted">(${uso})</span></summary>${uso < 5 ? '<div class="alert amber"><b>Menos de 5 perguntas em uso</b>Este POP fica sem provinha até completar 5.</div>' : ''}${mudou ? `<div class="alert amber"><b>O texto deste POP mudou</b>Confira ${mudou === 1 ? '1 pergunta' : `${mudou} perguntas`}: abra e salve para confirmar que ainda valem.</div>` : ''}
      ${qs.map((q) => `<details class="cItem"><summary>${esc(q.pergunta)}${q.ativa ? '' : ' <span class="tag gold">Fora de uso</span>'}${q.ativa && q.mudou ? ' <span class="tag tRuim">Conferir</span>' : ''}<div class="muted" style="font-weight:400">Certa: ${esc(q.certa)}${q.vezes ? ` · ${Math.round(100 * q.acertos / q.vezes)}% acertaram (${q.vezes} ${q.vezes === 1 ? 'resposta' : 'respostas'})` : ''}</div></summary>${form(q)}</details>`).join('')}
      <details class="cItem"><summary>Criar pergunta nova</summary>${form({ code })}</details></details>`;
  }).join('') || '<p class="muted">Ainda não há perguntas cadastradas.</p>';
  el.querySelectorAll('.vEd').forEach((f) => {
    f.onsubmit = async (ev) => {
      ev.preventDefault(); const e = f.elements, b = f.querySelector('button'), m = f.querySelector('.vMsg'); b.disabled = true;
      const { error } = await sb.rpc('prova_salvar_pergunta', { p_id: f.dataset.id ? Number(f.dataset.id) : null, p_code: f.dataset.code, p_pergunta: e.p.value, p_certa: e.c.value, p_erradas: [e.e0.value, e.e1.value, e.e2.value], p_explicacao: e.x.value, p_ativa: e.a.checked });
      b.disabled = false;
      m.innerHTML = error ? `<div class="conv-erro">${esc(error.message)}</div>` : `<div class="alert green" style="margin:0"><b>Pergunta salva</b>${f.dataset.id ? 'Já vale para as próximas provinhas.' : 'Para ver na lista, abra a aba de novo.'}</div>`;
      if (!error && !f.dataset.id) f.reset();
    };
  });
}
