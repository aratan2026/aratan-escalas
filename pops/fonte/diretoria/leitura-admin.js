// Aba Leitura de POPs no acesso da diretoria: liberar os POPs, ver quem leu e emitir comprovantes.
import { cel, cargoTxt } from './ponto-admin.js';
const TZ = 'America/Sao_Paulo';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hora = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
const horaS = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { timeZone: TZ });
const dia = (iso) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: TZ });
const diaBR = (d) => d.split('-').reverse().join('/');
const diaISO = (d) => d.toLocaleDateString('en-CA', { timeZone: TZ });
const erroHtml = (e) => (e.code === 'PGRST202' ? '<div class="alert red"><b>Falta ativar a leitura no banco</b>Rode o arquivo supabase-leitura.sql no Supabase (SQL Editor) uma vez e recarregue esta página.</div>' : `<div class="alert red"><b>Erro ao carregar</b>${esc(e.message)}</div>`);

// No primeiro ciclo, começa pelo que protege as pessoas. Depois o servidor segue pelos lidos há mais tempo.
const ORDEM = ['006', '010', '007', '005', '003', '002', '004', '012', '011', '008', '009', '015', '014', '013', '001'].map((n) => `POP-ARA-${n}`);
export const ordenar = (pops) => { const i = (p) => (ORDEM.indexOf(p.code) + 1) || 999; return [...pops].sort((a, b) => i(a) - i(b) || a.code.localeCompare(b.code)); };

// Estudo dos POPs: o que cada colaborador abriu e leu até o fim por conta própria. Atualiza sozinho enquanto a aba está aberta.
async function estudo(el, sb, pops) {
  const f = el.querySelector('.esF'), cx = el.querySelector('.esL'); let ult = null, vez = 0;
  const buscar = async (quieto) => {
    const v = ++vez; if (!quieto) cx.innerHTML = '<p class="muted">Carregando…</p>';
    const { data: d, error } = await sb.rpc('pops_leituras_consultar', { p_de: f.elements.de.value, p_ate: f.elements.ate.value, p_colaborador: f.elements.colab.value || null });
    if (v !== vez) return; if (error) { if (!quieto) { ult = null; cx.innerHTML = erroHtml(error); } return; }
    if (quieto && JSON.stringify(d) === JSON.stringify(ult)) return; ult = d;
    const abertos = new Set([...cx.querySelectorAll('details[open]')].map((x) => x.dataset.d));
    const det = (k, t, h) => `<details data-d="${k}"${abertos.has(k) ? ' open' : ''}><summary>${t}</summary>${h}</details>`;
    const leit = (x) => `<div class="aL"><b>${esc(x.nome)}</b> <span class="muted">${dia(x.lido_em)} às ${hora(x.lido_em)}</span><div>${esc(x.code)} · ${esc(x.titulo)}</div><div class="muted">${x.condominio ? `${esc(x.condominio)} · ` : ''}${duracao(x.segundos)} de leitura</div></div>`;
    cx.innerHTML = `<h3>Últimas leituras (${d.leituras.length})</h3>${d.leituras.slice(0, 10).map(leit).join('') || '<p class="muted">Ninguém leu um POP nesse período. Cada leitura aparece aqui assim que o colaborador chega ao fim do texto.</p>'}${d.leituras.length > 10 ? det('mais', `Ver mais ${d.leituras.length - 10}`, d.leituras.slice(10).map(leit).join('')) : ''}
      <h3>Por colaborador</h3>${d.pessoas.map((p) => `<div class="aL"><b>${esc(p.nome)}</b> <span class="tag ${p.lidos.length >= d.total ? '' : 'gold'}">${p.lidos.length} de ${d.total}</span><div class="muted">${esc(p.condominio || '')}${p.ultima ? ` · última leitura em ${dia(p.ultima)} às ${hora(p.ultima)}` : ' · ainda não leu'}</div>${det(p.id, 'Ver quais leu e quais faltam', pops.map((x) => x.code).sort().map((c) => { const t = pops.find((x) => x.code === c); return `<div>${p.lidos.includes(c) ? '✓' : '○'} ${esc(c)} · ${esc(t.title)} <span class="muted">${p.lidos.includes(c) ? 'lido' : 'falta'}</span></div>`; }).join(''))}</div>`).join('') || '<p class="muted">Nenhum colaborador ativo. Cadastre a equipe na aba Colaboradores para que ela possa entrar e estudar.</p>'}`;
  };
  f.onsubmit = (ev) => { ev.preventDefault(); buscar(); };
  el.querySelector('.esCsv').onclick = () => { if (ult) baixar(csvEstudo(ult), `estudo-pops_${f.elements.de.value}_a_${f.elements.ate.value}.csv`); };
  await buscar();
  const rel = setInterval(() => { if (!cx.isConnected) return clearInterval(rel); if (!document.hidden) buscar(true); }, 60e3);
  return ult;
}
const duracao = (s) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}`);
export const csvEstudo = (d) => '\ufeff' + [['Data', 'Hora', 'Colaborador', 'Condomínio', 'POP', 'Título', 'Tempo de leitura (s)'], ...d.leituras.map((x) => [dia(x.lido_em), hora(x.lido_em), x.nome, x.condominio, x.code, x.titulo, x.segundos])].map((l) => l.map(cel).join(';')).join('\r\n');

export async function abaLeitura(el, sb, opts) {
  const txt = await sb.rpc('pops_textos_ler'); if (txt.error || !txt.data.ok) { el.innerHTML = erroHtml(txt.error || new Error(txt.data.mensagem)); return; }
  const pops = ordenar(txt.data.pops);
  const [est, col] = await Promise.all([sb.rpc('leitura_estado', { p_pops: pops }), sb.rpc('ponto_listar_colaboradores')]);
  if (est.error || col.error) { el.innerHTML = erroHtml(est.error || col.error); return; }
  const e = est.data, muda = [...e.novos, ...e.alterados, ...e.retirados].length, hoje = new Date();
  const curto = (l) => l.map((c) => esc(c.replace('POP-ARA-', ''))).join(', ');
  const de = diaISO(new Date(hoje - 29 * 864e5)), ate = diaISO(hoje), pessoas = col.data.map((c) => `<option value="${c.id}">${esc(c.nome)}${c.excluido_em ? ' (excluído)' : ''}</option>`).join('');
  el.innerHTML = `<section class="card"><div class="kicker">Estudo dos POPs</div><p class="muted">Quem leu, qual POP e quando. Só conta quem abriu o texto e chegou ao fim, com um tempo mínimo de leitura.</p>
      <form class="conv-f rF esF"><label class="muted">De<input type="date" name="de" value="${de}" required></label><label class="muted">Até<input type="date" name="ate" value="${ate}" required></label>
      <select name="colab" aria-label="Colaborador"><option value="">Todos os colaboradores</option>${pessoas}</select>
      <button class="primary" type="submit">Consultar</button><button class="ghost esCsv" type="button">Baixar planilha</button></form><div class="esL"></div></section><div class="lTrava"></div><div class="lDiaria"></div>`;
  const est1 = await estudo(el, sb, pops);
  if (est1?.so_pops) el.querySelector('.lTrava').innerHTML = '<div class="alert info"><b>Leitura diária obrigatória travada</b>Por enquanto a equipe só estuda os POPs. Ponto, POP do dia, provinhas, ranking e profissionais não abrem para o colaborador. Os cientes já dados continuam abaixo.</div>';
  const tudo = el; el = el.querySelector('.lDiaria');
  el.innerHTML = `${!e.vigentes ? `<section class="card pop-main"><div class="kicker">Para começar</div><h3>Aprovar e liberar os ${pops.length} POPs</h3>
      <p>Os POPs ainda são minuta 0.1, e o Regulamento não deixa cobrar procedimento sem aprovação. Ao tocar no botão, a diretoria aprova estes textos e a leitura diária começa. Fica gravado quem liberou e quando.</p>
      <details><summary>Ver a lista e os textos</summary>${pops.map((p) => `<details class="cItem"><summary><b>${esc(p.code)}</b> · ${esc(p.title)}</summary>${opts.popCompleto(p)}</details>`).join('')}</details>
      <label class="l-check"><input type="checkbox" class="lConf"> <span>Conferi os textos e aprovo os ${pops.length} POPs para a equipe.</span></label><button class="primary lLib" type="button" disabled>Aprovar e liberar para leitura</button><div class="lEst" role="status"></div></section>`
    : muda ? `<section class="card pop-main"><div class="kicker">Os POPs do app mudaram</div><p>${e.alterados.length ? `Texto alterado: ${curto(e.alterados)}. ` : ''}${e.novos.length ? `Novos: ${curto(e.novos)}. ` : ''}${e.retirados.length ? `Retirados: ${curto(e.retirados)}. ` : ''}A equipe continua lendo a versão anterior até você liberar. Os cientes antigos continuam ligados ao texto antigo.</p>
      <label class="l-check"><input type="checkbox" class="lConf"> <span>Conferi e aprovo as mudanças.</span></label><button class="primary lLib" type="button" disabled>Liberar a versão nova</button><div class="lEst" role="status"></div></section>` : ''}
    <div class="lHoje"></div>
    <section class="card"><div class="kicker">Consultar cientes</div><p class="muted">Cada ciente tem um comprovante com o texto exato que a pessoa leu. Abra e salve em PDF ou imprima.</p>
      <form class="conv-f rF lF"><label class="muted">De<input type="date" name="de" value="${de}" required></label><label class="muted">Até<input type="date" name="ate" value="${ate}" required></label>
      <select name="colab" aria-label="Colaborador"><option value="">Todos os colaboradores</option>${pessoas}</select>
      <button class="primary" type="submit">Consultar</button><button class="ghost lCsv" type="button">Baixar planilha</button></form></section><div class="lLista"></div>`;
  const lib = el.querySelector('.lLib');
  if (lib) {
    const conf = el.querySelector('.lConf'); conf.onchange = () => { lib.disabled = !conf.checked; };
    lib.onclick = async () => { lib.disabled = true; const { error } = await sb.rpc('leitura_liberar', { p_pops: pops }); if (error) { el.querySelector('.lEst').innerHTML = `<div class="conv-erro">${esc(error.message)}</div>`; lib.disabled = false; return; } abaLeitura(tudo, sb, opts); };
  }
  const f = el.querySelector('.lF'), lista = el.querySelector('.lLista'), elHoje = el.querySelector('.lHoje'); let ult = null;
  const buscar = async () => {
    lista.innerHTML = '<div class="card">Carregando…</div>';
    const { data, error } = await sb.rpc('leitura_consultar', { p_de: f.elements.de.value, p_ate: f.elements.ate.value, p_colaborador: f.elements.colab.value || null });
    if (error) { ult = null; lista.innerHTML = erroHtml(error); return; }
    ult = data;
    const leu = data.hoje.filter((h) => h.ciente_em).length;
    elHoje.innerHTML = !data.total || est1?.so_pops ? '' : `<section class="card"><div class="kicker">Hoje · ${leu} de ${data.hoje.length} leram</div>${data.hoje.length ? data.hoje.map((h) => `<div class="aL"><b>${esc(h.nome)}</b> <span class="tag ${h.ciente_em ? '' : 'gold'}">${h.ciente_em ? 'Leu' : 'Não leu'}</span>${!h.ciente_em && h.trabalha ? ' <span class="muted">bateu a entrada hoje</span>' : ''}<div class="muted">${cargoTxt(col.data.find((c) => c.id === h.id)?.cargo)}${esc(h.condominio)} · ${h.ciente_em ? `${esc(h.code)} às ${hora(h.ciente_em)} · ` : ''}${h.lidos} de ${data.total} no ciclo ${h.ciclo}</div></div>`).join('') : '<p class="muted">Cadastre os colaboradores na aba Colaboradores. O login do ponto é o mesmo da leitura.</p>'}</section>`;
    lista.innerHTML = `${data.faltas.length ? `<section class="card"><div class="kicker">Trabalhou e não leu (${data.faltas.length})</div><p class="muted">Dias com entrada no ponto e sem ciente. Folga não conta. O dia de hoje entra depois que o turno termina.</p>${data.faltas.map((x) => `<div class="aL"><b>${esc(x.nome)}</b> <span class="muted">${diaBR(x.dia)} · ${esc(x.condominio)}</span></div>`).join('')}</section>` : ''}
      <section class="card"><div class="kicker">Cientes no período (${data.cientes.length})</div>${data.cientes.length ? data.cientes.map((x) => `<div class="aL"><b>${esc(x.nome)}</b> <span class="muted">${dia(x.ciente_em)} às ${hora(x.ciente_em)}</span><div>${esc(x.code)} · ${esc(x.titulo)}</div><button class="ghost p-peq" type="button" data-compr="${x.id}">Abrir comprovante</button></div>`).join('') : '<p class="muted">Nenhum ciente nesse período.</p>'}</section>`;
    lista.querySelectorAll('[data-compr]').forEach((b) => { b.onclick = async () => { b.disabled = true; const { data: c, error: er } = await sb.rpc('leitura_comprovante', { p_id: Number(b.dataset.compr) }); b.disabled = false; if (er) { b.insertAdjacentHTML('afterend', `<div class="conv-erro">${esc(er.message)}</div>`); return; } comprovante(c, opts); }; });
  };
  f.onsubmit = (ev) => { ev.preventDefault(); buscar(); };
  el.querySelector('.lCsv').onclick = () => { if (ult) baixar(csvLeitura(ult), `leitura-pops_${f.elements.de.value}_a_${f.elements.ate.value}.csv`); };
  await buscar();
}

export function csvLeitura(d) {
  const l = [['Data', 'Hora', 'Colaborador', 'Condomínio', 'POP', 'Título', 'Versão', 'Ciclo', 'Situação', 'Comprovante nº', 'Código de verificação']];
  const linhas = [...d.cientes.map((x) => [x.dia, hora(x.ciente_em), x.nome, x.condominio, x.code, x.titulo, x.versao, x.ciclo, 'Ciente', x.id, x.codigo]), ...d.faltas.map((x) => [x.dia, '', x.nome, x.condominio, '', '', '', '', 'Trabalhou e não leu', '', ''])];
  linhas.sort((a, b) => a[0].localeCompare(b[0]) || String(a[1]).localeCompare(String(b[1]))).forEach((x) => l.push([diaBR(x[0]), ...x.slice(1)]));
  return '\ufeff' + l.map((x) => x.map(cel).join(';')).join('\r\n');
}
function baixar(txt, nome) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/csv;charset=utf-8' })); a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }

function comprovante(c, opts) {
  document.getElementById('compr')?.remove();
  const el = document.createElement('div'); el.id = 'compr'; const tit = document.title, logo = document.querySelector('main .hero img')?.src;
  const li = (k, v) => `<tr><th>${k}</th><td>${v}</td></tr>`;
  el.innerHTML = `<div class="cp-acoes"><button class="primary" type="button" data-imp>Imprimir ou salvar em PDF</button><button class="ghost" type="button" data-fecha>Fechar</button></div>
    <article class="cp"><div class="cp-faixa"><b>ARATAN</b><span>GERENCIAMENTO E SUPERVISÃO • ${esc(c.code)}</span></div>
      <div class="cp-corpo">${logo ? `<img src="${logo}" alt="ARATAN">` : ''}<div class="kicker">Comprovante nº ${c.id}</div><h1>Ciência de Procedimento Operacional Padrão</h1><div class="rule"></div>
      ${c.integro ? '' : '<div class="alert red"><b>Atenção</b>O código de verificação não confere com os dados gravados.</div>'}
      <table>${li('Colaborador', esc(c.nome))}${li('Usuário de acesso', esc(c.usuario))}${li('Condomínio', esc(c.condominio))}${li('POP', `${esc(c.code)} · ${esc(c.titulo)}`)}
        ${li('Versão', `${c.versao}, liberada em ${dia(c.liberado_em)}${c.liberado_por ? ` por ${esc(c.liberado_por)}` : ''}`)}${li('Abriu o texto', `${dia(c.aberto_em)} às ${horaS(c.aberto_em)}`)}${li('Deu ciente', `<b>${dia(c.ciente_em)} às ${horaS(c.ciente_em)}</b> (horário de Brasília)`)}${li('Celular', esc(c.aparelho))}</table>
      <blockquote>${esc(c.declaracao)}</blockquote>
      <p class="muted cp-cod">Código de verificação: ${esc(c.codigo)}<br>Impressão digital do texto: ${esc(c.texto_hash)}</p>
      <p class="muted">Ciente registrado eletronicamente, com usuário e senha individuais e hora do servidor.</p>
      <div class="cp-ass"><span>Assinatura do colaborador (opcional)</span><span>Gerência e Supervisão (opcional)</span></div>
      <h2 class="cp-anexo">Texto lido: ${esc(c.code)} · ${esc(c.titulo)}</h2>${opts.popCompleto(c.conteudo)}<p class="cp-slogan">A excelência de ser bem cuidado, todos os dias.</p></div></article>`;
  document.body.append(el); document.body.classList.add('com-compr');
  const fechar = () => { el.remove(); document.body.classList.remove('com-compr'); window.removeEventListener('hashchange', fechar); };
  window.addEventListener('hashchange', fechar);
  el.querySelector('[data-fecha]').onclick = fechar;
  el.querySelector('[data-imp]').onclick = () => { document.title = `Ciente ${c.id} - ${c.code} - ${c.nome}`; window.print(); setTimeout(() => { document.title = tit; }, 1000); };
}
