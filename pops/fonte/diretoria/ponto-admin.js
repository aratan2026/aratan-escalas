// Abas do ponto no acesso da diretoria: colaboradores, registros e avisos.
export const TIPOS = { entrada: 'Entrada', almoco_saida: 'Saída p/ almoço', almoco_volta: 'Volta do almoço', saida: 'Saída' };
const ALERTAS = {
  gps_repetido: 'GPS idêntico ao de outro dia', gps_artificial: 'GPS com valor fora do comum', gps_parado: 'GPS sem nenhuma variação',
  estava_longe: 'Estava longe do posto poucos minutos antes', fora_da_area: 'Feito sem internet e fora da área do posto', relogio: 'Hora do celular alterada ou errada',
  aparelho_diferente: 'Usou um celular diferente do último registro',
};
export const CARGOS = { colaborador: 'Colaborador', supervisor: 'Supervisor', gerente: 'Gerente' };
/** "Supervisor · " antes do condomínio. Vazio enquanto o banco não tiver o cargo. */
export const cargoTxt = (c) => (CARGOS[c] ? `${CARGOS[c]} · ` : '');
const TZ = 'America/Sao_Paulo';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hora = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
const dia = (iso) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: TZ });
const diaISO = (d) => d.toLocaleDateString('en-CA', { timeZone: TZ });
const dist = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${m} m`);
const SEM_PONTO = '<div class="alert red"><b>Falta ativar o ponto no banco</b>Rode o arquivo supabase-ponto.sql no Supabase (SQL Editor) uma vez e recarregue esta página.</div>';
const SEM_JORNADA = '<div class="alert amber"><b>Falta atualizar o banco</b>Para usar a jornada, os avisos e a recorrência, rode o arquivo supabase-ponto-cargo.sql no Supabase (SQL Editor) uma vez e recarregue esta página.</div>';
const SEM_CARGO = '<div class="alert amber"><b>Falta atualizar o banco</b>Para escolher entre Colaborador, Supervisor e Gerente, rode o arquivo supabase-ponto-cargo.sql no Supabase (SQL Editor) uma vez e recarregue esta página.</div>';
const erroHtml = (e) => (e.code === 'PGRST202' ? SEM_PONTO : `<div class="alert red"><b>Erro ao carregar</b>${esc(e.message)}</div>`);

/** Junta as marcações por jornada e calcula o tempo trabalhado (sem o almoço). */
export function jornadas(registros) {
  const m = new Map();
  for (const r of registros) { if (!m.has(r.jornada)) m.set(r.jornada, { id: r.jornada, colaborador: r.colaborador, cargo: r.cargo, colaborador_id: r.colaborador_id, condominio: r.condominio, inicio: r.momento, regs: [] }); m.get(r.jornada).regs.push(r); }
  return [...m.values()].map((j) => {
    const pega = (t, fim) => { const l = j.regs.filter((r) => r.tipo === t); return l.length ? l[fim ? l.length - 1 : 0] : null; };
    j.entrada = pega('entrada'); j.almoco_saida = pega('almoco_saida'); j.almoco_volta = pega('almoco_volta', true); j.saida = pega('saida', true);
    const t = (r) => Math.floor(new Date(r.momento).getTime() / 60000);
    const almocoOk = !!j.almoco_saida === !!j.almoco_volta;
    j.minutos = j.entrada && j.saida && almocoOk ? t(j.saida) - t(j.entrada) - (j.almoco_saida ? t(j.almoco_volta) - t(j.almoco_saida) : 0) : null;
    j.fora = j.regs.some((r) => r.situacao); j.avaliada = j.regs.some((r) => r.previsto);
    j.alertas = [...new Set(j.regs.flatMap((r) => r.alertas))];
    return j;
  }).sort((a, b) => b.id - a.id);
}
export const horas = (min) => (min == null ? '' : `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`);
const situacao = (j) => {
  if (j.saida) return j.entrada && j.minutos != null ? 'Completa' : 'Incompleta';
  if (Date.now() - new Date(j.inicio) > 20 * 3600e3) return 'Sem saída';
  return j.regs[j.regs.length - 1].tipo === 'almoco_saida' ? 'No almoço' : 'Trabalhando';
};

export const tempo = (m) => (m >= 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}` : `${m} min`);
const desvioTxt = (r) => (r.situacao ? `${tempo(Math.abs(r.desvio))} ${r.situacao === 'antecipado' ? 'antes' : 'depois'}` : '');
const seguidosTxt = (n) => (n > 1 ? `${n}º dia seguido fora do horário` : '1º dia fora do horário');

// ---------- Aba Colaboradores ----------
export async function abaColaboradores(el, sb, condos, aviso = '') {
  const { data: todos, error } = await sb.rpc('ponto_listar_colaboradores');
  if (error) { el.innerHTML = erroHtml(error); return; }
  const data = todos.filter((c) => !c.excluido_em);
  const v2 = await sb.rpc('ponto_ler_regras'), temJornada = !v2.error, temCargo = !!v2.data?.cargos;
  const nomeC = (id) => condos.find((c) => c.id === id)?.nome || 'Condomínio inativo';
  const opcoes = (sel) => `<option value="">Escolher…</option>${condos.map((c) => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${esc(c.nome)}${c.latitude == null ? ' (sem localização)' : ''}</option>`).join('')}`;
  const form = (c) => `<form class="dir-form cForm" data-id="${c ? c.id : ''}">
    <label>Nome completo<input name="nome" required value="${esc(c?.nome)}"></label>
    ${temCargo ? `<label>Cargo<select name="cargo" required>${Object.entries(CARGOS).map(([k, t]) => `<option value="${k}" ${k === (c?.cargo || 'colaborador') ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}
    <label>Usuário para entrar<input name="usuario" required autocapitalize="none" autocomplete="off" placeholder="Ex.: roberto" value="${esc(c?.usuario)}"></label>
    <label>${c ? 'Nova senha (deixe vazio para manter)' : 'Senha (mínimo de 6 caracteres)'}<input name="senha" autocomplete="off" minlength="6" ${c ? '' : 'required'}></label>
    <label>Condomínio onde trabalha<select name="condo" required>${opcoes(c?.condominio_id)}</select></label>
    ${c ? `<label class="cAtivo"><input type="checkbox" name="ativo" ${c.ativo ? 'checked' : ''}> Pode registrar ponto</label>` : ''}
    ${temJornada ? `<fieldset class="cJor"><legend>Jornada de trabalho</legend><p class="muted">Fora destes horários, o colaborador recebe um aviso e precisa dar ciente. Sem almoço ou sem jornada fixa? Deixe vazio.</p>
      <div>${Object.entries(TIPOS).map(([k, t]) => `<label>${t}<input type="time" name="j_${k}" value="${esc(c?.jornada?.[k])}"></label>`).join('')}</div></fieldset>` : ''}
    <button class="primary" type="submit">${c ? 'Salvar alterações' : 'Cadastrar colaborador'}</button>${c && temJornada ? `<button class="ghost cExc" type="button">${ic('lixo')}Excluir colaborador</button>` : ''}<div class="cMsg" role="status"></div></form>`;
  el.innerHTML = `${!temJornada ? SEM_JORNADA : temCargo ? '' : SEM_CARGO}<section class="card"><div class="kicker">Novo colaborador</div><p class="muted">Crie o usuário e a senha e passe para o colaborador. Ele entra em "Ponto", no início do app, e só consegue registrar dentro da área do condomínio escolhido aqui. Depois, ele mesmo pode trocar a senha na tela do ponto. Se esquecer, crie uma nova em Editar.</p>
      ${condos.length ? form(null) : '<div class="alert amber">Cadastre primeiro um condomínio na aba Condomínios.</div>'}</section>
    <section class="card"><div class="kicker">Colaboradores cadastrados (${data.length})</div>${data.length ? '<p class="muted">Toque em Editar para mudar nome, usuário, senha, condomínio, cargo, jornada ou bloquear o ponto. Os registros já feitos não mudam de horário, condomínio nem cargo.</p>' : ''}${aviso}${data.length ? data.map((c) => `<details class="cItem cPes"><summary><span class="cEd" aria-hidden="true"></span><b>${esc(c.nome)}</b>${c.ativo ? '' : ' <span class="tag">Desativado</span>'}<div class="muted">${cargoTxt(c.cargo)}Usuário: ${esc(c.usuario)} · ${esc(nomeC(c.condominio_id))}${temJornada ? ` · ${c.jornada ? `Jornada ${Object.keys(TIPOS).filter((t) => c.jornada[t]).map((t) => c.jornada[t]).join(' · ')}` : '<b>Sem jornada cadastrada</b>'}` : ''}</div></summary>${form(c)}</details>`).join('') : '<p class="muted">Nenhum colaborador ainda.</p>'}</section>`;
  el.querySelectorAll('.cExc').forEach((b) => { b.onclick = () => {
    const f = b.closest('.cForm'), c = data.find((x) => x.id === f.dataset.id), msg = f.querySelector('.cMsg');
    msg.innerHTML = `<div class="alert red" role="alert" style="margin-top:0"><b>Excluir ${esc(c.nome)}?</b>Ele sai do cadastro e não entra mais no app. Se já tiver ponto ou ciente de POP, esse histórico continua guardado para consulta.<div class="row"><button class="primary cSim" type="button">Sim, excluir</button><button class="ghost cNao" type="button">Cancelar</button></div></div>`;
    msg.querySelector('.cNao').onclick = () => { msg.innerHTML = ''; };
    msg.querySelector('.cSim').onclick = async (ev) => {
      ev.target.disabled = true; const { data: fim, error: er } = await sb.rpc('ponto_excluir_colaborador', { p_id: c.id });
      if (er) { msg.innerHTML = `<div class="conv-erro">${esc(er.message)}</div>`; return; }
      abaColaboradores(el, sb, condos, `<div class="alert green cFim"><b>${esc(c.nome)} foi excluído</b>${fim === 'arquivado' ? 'O histórico continua em Registros de ponto e nos relatórios.' : 'Não havia histórico, então nada ficou guardado.'}</div>`);
    };
  }; });
  el.querySelectorAll('.cForm').forEach((f) => { f.onsubmit = async (e) => {
    e.preventDefault();
    const b = f.querySelector('button'), msg = f.querySelector('.cMsg'), novo = !f.dataset.id; b.disabled = true;
    const v = { p_id: f.dataset.id || null, p_nome: f.elements.nome.value, p_usuario: f.elements.usuario.value, p_senha: f.elements.senha.value, p_condominio: f.elements.condo.value, p_ativo: novo ? true : f.elements.ativo.checked };
    if (temJornada) v.p_jornada = Object.fromEntries(Object.keys(TIPOS).map((t) => [t, f.elements[`j_${t}`].value]).filter((x) => x[1]));
    if (temCargo) v.p_cargo = f.elements.cargo.value;
    const { error: er } = await sb.rpc('ponto_salvar_colaborador', v);
    b.disabled = false;
    if (er) { msg.innerHTML = `<div class="conv-erro">${esc(er.message)}</div>`; return; }
    await abaColaboradores(el, sb, condos);
    const alvo = novo ? el.querySelector('.cForm .cMsg') : el.querySelector(`.cForm[data-id="${v.p_id}"] .cMsg`);
    if (alvo) { if (!novo) alvo.closest('details').open = true; alvo.innerHTML = `<div class="alert green" style="margin-top:0"><b>${novo ? 'Cadastrado' : 'Alterado'}</b>${esc(v.p_nome)} entra com o usuário <b>${esc(v.p_usuario.trim())}</b>${v.p_senha ? ` e a senha <b>${esc(v.p_senha)}</b>. Anote agora: a senha não aparece de novo` : ''}.</div>`; }
  }; });
}

// ---------- Aba Registros de ponto ----------
export async function abaRegistros(el, sb) {
  const { data: colabs, error } = await sb.rpc('ponto_listar_colaboradores');
  if (error) { el.innerHTML = erroHtml(error); return; }
  const hoje = new Date();
  el.innerHTML = `<section class="card"><div class="kicker">Registros de ponto</div><p class="muted">Cada bloco é uma jornada: entrada, almoço e saída. Toque em um horário para ver a localização, o aviso e o mapa. <b class="tVerde">Verde</b>: tudo no horário. <b class="tVerm">Vermelho</b>: alguma marcação fora do horário.</p>
      <form class="conv-f rF"><label class="muted">De<input type="date" name="de" value="${diaISO(new Date(hoje - 6 * 864e5))}" required></label><label class="muted">Até<input type="date" name="ate" value="${diaISO(hoje)}" required></label>
      <select name="colab" aria-label="Colaborador"><option value="">Todos os colaboradores</option>${colabs.map((c) => `<option value="${c.id}">${esc(c.nome)}${c.excluido_em ? ' (excluído)' : ''}</option>`).join('')}</select>
      <button class="primary" type="submit">Consultar</button><select name="ver" aria-label="Mostrar"><option value="">Mostrar todos</option><option value="fora">Só fora do horário</option><option value="certo">Só no horário</option></select><button class="ghost rCsv" type="button">Baixar planilha</button></form></section><div class="rEvid"></div><div class="rLista"></div>`;
  const f = el.querySelector('.rF'), lista = el.querySelector('.rLista'), evid = el.querySelector('.rEvid'); let js = [];
  const buscar = async () => {
    lista.innerHTML = '<div class="card">Carregando…</div>';
    const { data, error: er } = await sb.rpc('ponto_consultar', { p_de: f.elements.de.value, p_ate: f.elements.ate.value, p_colaborador: f.elements.colab.value || null });
    if (er) { js = []; lista.innerHTML = erroHtml(er); return; }
    const ver = f.elements.ver.value, seq = new Map((data.dias || []).map((d) => [`${d.colaborador_id}|${d.dia}`, d.seguidos]));
    js = jornadas(data.registros); evid.innerHTML = data.recorrencia ? evidencia(data.recorrencia, js) : SEM_JORNADA;
    js.forEach((j) => { j.seguidos = j.fora ? seq.get(`${j.colaborador_id}|${diaISO(new Date(j.inicio))}`) || 1 : 0; });
    js = js.filter((j) => !ver || (ver === 'fora' ? j.fora : j.avaliada && !j.fora));
    lista.innerHTML = js.length ? js.map((j) => { const s = situacao(j); return `<section class="card rJ ${j.fora ? 'rFora' : j.avaliada ? 'rCerto' : ''}"><div class="rTop"><div><b>${esc(j.colaborador)}</b>${j.fora ? ` <span class="tag tRuim">${seguidosTxt(j.seguidos)}</span>` : j.avaliada ? ' <span class="tag tBom">No horário</span>' : ''}<div class="muted">${dia(j.inicio)} · ${cargoTxt(j.cargo)}${esc(j.condominio)}</div></div><div class="rSit"><span class="tag ${s === 'Completa' ? '' : 'gold'}">${s}</span>${j.minutos != null ? `<b>${horas(j.minutos)}</b>` : ''}</div></div>
      <div class="rM">${Object.keys(TIPOS).map((t) => (j[t] ? `<button type="button" class="ghost" data-reg="${j[t].id}"${j[t].situacao ? ' data-fora' : ''}><span>${TIPOS[t]}</span><b>${hora(j[t].momento)}</b>${j[t].situacao ? `<i>${desvioTxt(j[t])}</i>` : ''}${j[t].offline ? '<small class="semNet">sem internet</small>' : ''}${j[t].alertas.includes('relogio') ? '<small class="semNet horaMud">hora alterada</small>' : ''}</button>` : `<div class="rVazio"><span>${TIPOS[t]}</span><b>--:--</b></div>`)).join('')}</div>
      ${j.regs.length > Object.keys(TIPOS).filter((t) => j[t]).length ? `<div class="muted">Há marcações repetidas: ${j.regs.map((r) => `${TIPOS[r.tipo]} ${hora(r.momento)}`).join(', ')}.</div>` : ''}
      ${j.alertas.length ? `<div class="alert amber" style="margin-top:10px"><b>Conferir</b>${j.alertas.map((a) => esc(ALERTAS[a] || a)).join('; ')}.</div>` : ''}<div class="rDet"></div></section>`; }).join('') : '<div class="card">Nenhum registro nesse período.</div>';
    const regs = new Map(data.registros.map((r) => [String(r.id), r]));
    lista.querySelectorAll('[data-reg]').forEach((b) => { b.onclick = () => detalhe(b.closest('.rJ').querySelector('.rDet'), regs.get(b.dataset.reg)); });
  };
  f.onsubmit = (e) => { e.preventDefault(); buscar(); };
  el.querySelector('.rCsv').onclick = () => baixarCsv(js, f.elements.de.value, f.elements.ate.value);
  await buscar();
}
const semNet = (r) => (r.offline ? `<div class="semNetD"><b>Celular sem internet</b>Neste momento o celular estava sem internet. A hora e o local foram gravados no aparelho e chegaram ao sistema em ${dia(r.recebido_em)} às ${hora(r.recebido_em)}.</div>` : '');
// Hora do ponto sem internet: alterada (o que mudou), conferida com o servidor, ou só a do celular, sem sinal de mudança.
const horaCel = (r) => {
  const x = r.offline && r.relogio; if (!x) return '';
  const q = (iso) => `${dia(iso)} ${hora(iso)}`, s = (x.saltos || []).filter((k) => k.de && k.para);
  if (r.alertas.includes('relogio')) return `<div class="alert red" style="margin-top:10px"><b>Hora do celular alterada ou errada</b>${x.corrigida ? `O celular marcava ${q(x.celular)}. O ponto ficou com a hora do GPS, que não depende do relógio do celular: ${q(r.momento)}.` : `O celular marcava ${q(x.celular)} no registro. Confirme com a supervisão do posto a que horas a pessoa chegou ou saiu.`}${s.length ? `<br>Mudança percebida: ${s.map((k) => `de ${q(k.de)} para ${q(k.para)}`).join('; ')}.` : ''}</div>`;
  return `<div class="muted">${x.prova ? 'Hora conferida: o relógio do celular bateu com o do sistema.' : 'Hora do celular, sem nenhum sinal de alteração.'}</div>`;
};
// Sem ciente só acontece no ponto sem internet, se a jornada mudou enquanto o celular estava desconectado ou se a hora foi corrigida.
const cienteEm = (r) => (r.ciente_em ? `Ciente em ${dia(r.ciente_em)} às ${hora(r.ciente_em)}` : 'Sem ciente: o celular estava sem internet e não mostrou o aviso');
const ciencia = (r) => (r.situacao ? `<div class="alert red" style="margin-top:10px"><b>${desvioTxt(r)} do previsto (${esc(r.previsto)})</b>${r.aviso ? `${esc(r.aviso)}<br>` : ''}<b style="margin-top:6px">${cienteEm(r)}</b>${!r.ciente_em ? '' : r.motivo ? `Motivo informado: ${esc(r.motivo)}` : 'Não informou motivo.'}</div>` : r.previsto ? `<div class="muted">Previsto: ${esc(r.previsto)}. Dentro da tolerância.</div>` : '');

// Quem está em evidência: sequência atual e total do período. Os sem ocorrência aparecem como destaque positivo.
function evidencia(rec, js) {
  if (!rec.length) return '<section class="card"><div class="kicker">Quem está em evidência</div><p class="muted">Ainda não há dias avaliados. Cadastre a jornada de cada colaborador na aba Colaboradores.</p></section>';
  const tipos = (id) => { const n = {}; js.filter((j) => j.colaborador_id === id).flatMap((j) => j.regs).filter((r) => r.situacao).forEach((r) => { const k = `${TIPOS[r.tipo]} ${r.situacao === 'antecipado' ? 'antes' : 'depois'} do horário`; n[k] = (n[k] || 0) + 1; }); return Object.entries(n).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k}: ${v}x`).join(' · '); };
  const ruim = rec.filter((r) => r.fora || r.seguidos), bom = rec.filter((r) => !r.fora && !r.seguidos);
  return `<section class="card"><div class="kicker">Quem está em evidência</div><p class="muted">Conta dias de trabalho com alguma marcação fora da tolerância. Folga não zera a sequência; um dia todo no horário zera.</p>
    ${ruim.map((r) => `<div class="aL"><b>${esc(r.nome)}</b> ${r.seguidos ? `<span class="tag tRuim">${seguidosTxt(r.seguidos)}</span>` : '<span class="tag">Voltou ao horário</span>'}<div>${cargoTxt(r.cargo)}${r.fora} de ${r.dias} ${r.dias === 1 ? 'dia' : 'dias'} fora do horário no período</div><div class="muted">${tipos(r.colaborador_id)}</div></div>`).join('')}
    ${bom.map((r) => `<div class="aL"><b>${esc(r.nome)}</b> <span class="tag tBom">Sempre no horário</span><div class="muted">${cargoTxt(r.cargo)}${r.dias} ${r.dias === 1 ? 'dia' : 'dias'} no período</div></div>`).join('')}</section>`;
}
function detalhe(el, r) {
  const mapa = `https://www.google.com/maps/search/?api=1&query=${r.latitude},${r.longitude}`;
  el.innerHTML = `<div class="rLocal"><b>${TIPOS[r.tipo]} · ${dia(r.momento)} às ${hora(r.momento)}</b><div class="muted">Registro nº ${r.id}<br>A ${dist(r.distancia)} do ponto central do condomínio (margem do GPS: ${dist(r.precisao)})</div>${semNet(r)}${horaCel(r)}<a class="dLink" href="${mapa}" target="_blank" rel="noopener">${ic('local')}Ver no mapa</a>${ciencia(r)}${r.alertas.length ? `<div class="conv-erro">${r.alertas.map((a) => esc(ALERTAS[a] || a)).join('; ')}</div>` : ''}</div>`;
}
export const cel = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
export function csv(js) {
  const linhas = [['Data', 'Colaborador', 'Cargo', 'Condomínio', 'Entrada', 'Saída almoço', 'Volta almoço', 'Saída', 'Horas trabalhadas', 'Situação', 'Horário', 'Conferir', 'Celular sem internet']];
  [...js].reverse().forEach((j) => linhas.push([dia(j.inicio), j.colaborador, CARGOS[j.cargo] || '', j.condominio, ...Object.keys(TIPOS).map((t) => (j[t] ? hora(j[t].momento) : '')), horas(j.minutos), situacao(j), j.fora ? j.regs.filter((r) => r.situacao).map((r) => `${TIPOS[r.tipo]} ${desvioTxt(r)}`).join('; ') : j.avaliada ? 'No horário' : 'Sem jornada', j.alertas.map((a) => ALERTAS[a] || a).join('; '), j.regs.filter((r) => r.offline).map((r) => `${TIPOS[r.tipo]} ${hora(r.momento)}`).join('; ')]));
  return '\ufeff' + linhas.map((l) => l.map(cel).join(';')).join('\r\n');
}
function baixarCsv(js, de, ate) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv(js)], { type: 'text/csv;charset=utf-8' }));
  a.download = `ponto-aratan_${de}_a_${ate}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// ---------- Aba Avisos ----------
export async function abaAvisos(el, sb) {
  const hoje = new Date();
  const { data, error } = await sb.rpc('ponto_consultar', { p_de: diaISO(new Date(hoje - 29 * 864e5)), p_ate: diaISO(hoje), p_colaborador: null });
  if (error) { el.innerHTML = erroHtml(error); return; }
  const MOT = { fora: (x) => `Tentou registrar fora da área, a ${dist(x.distancia)} do posto`, impreciso: (x) => `Localização imprecisa (margem de ${dist(x.precisao)})`, salto: () => 'Possível GPS falso: estava longe e apareceu no posto rápido demais' };
  const sus = data.registros.filter((r) => r.alertas.length).reverse();
  const linha = (x, quando, txt, extra = '') => `<div class="aL"><div><b>${esc(x.colaborador)}</b> <span class="muted">${cargoTxt(x.cargo)}${dia(quando)} às ${hora(quando)}</span><div>${txt}</div></div>${extra}</div>`;
  el.innerHTML = `<section class="card"><div class="kicker">Tentativas barradas · últimos 30 dias</div><p class="muted">O app não deixou registrar. Guardamos só a distância, não o lugar onde a pessoa estava.</p>
      ${data.recusas.length ? data.recusas.map((x) => linha(x, x.momento, `${esc(TIPOS[x.tipo] || '')}: ${(MOT[x.motivo] || (() => esc(x.motivo)))(x)}`)).join('') : '<p class="muted">Nenhuma tentativa barrada.</p>'}</section>
    <section class="card"><div class="kicker">Registros para conferir · últimos 30 dias</div><p class="muted">O ponto foi registrado, mas algum sinal da localização ou do celular chamou atenção. Não é prova de fraude: veja o mapa e converse com o colaborador ou com a supervisão do posto.</p>
      ${sus.length ? sus.map((r) => linha(r, r.momento, `${TIPOS[r.tipo]}: ${r.alertas.map((a) => esc(ALERTAS[a] || a)).join('; ')}`, `<button class="ghost p-peq" type="button" data-reg="${r.id}">Ver detalhes</button><div class="rDet"></div>`)).join('') : '<p class="muted">Nada para conferir.</p>'}</section>`;
  el.querySelectorAll('[data-reg]').forEach((b) => { b.onclick = () => detalhe(b.nextElementSibling, sus.find((r) => String(r.id) === b.dataset.reg)); });
}

// ---------- Aba Antecipações e atrasos (relatório) ----------
export function csvDesvios(regs) {
  const l = [['Data', 'Colaborador', 'Cargo', 'Condomínio', 'Marcação', 'Hora registrada', 'Hora prevista', 'Diferença (min)', 'Situação', 'Ciente em', 'Motivo informado', 'Aviso mostrado', 'Registro nº', 'Celular sem internet']];
  regs.forEach((r) => l.push([dia(r.momento), r.colaborador, CARGOS[r.cargo] || '', r.condominio, TIPOS[r.tipo], hora(r.momento), r.previsto, Math.abs(r.desvio), r.situacao === 'antecipado' ? 'Antecipado' : 'Atrasado', r.ciente_em ? `${dia(r.ciente_em)} ${hora(r.ciente_em)}` : '', r.motivo, r.aviso, r.id, r.offline ? 'Sim' : '']));
  return '\ufeff' + l.map((x) => x.map(cel).join(';')).join('\r\n');
}
export async function abaDesvios(el, sb) {
  const { data: colabs, error } = await sb.rpc('ponto_listar_colaboradores');
  if (error) { el.innerHTML = erroHtml(error); return; }
  const hoje = new Date();
  el.innerHTML = `<section class="card"><div class="kicker">Relatório de antecipações e atrasos</div><p class="muted">Cada linha tem a hora real, a hora prevista, o aviso que a pessoa leu, o ciente e o motivo.</p>
      <form class="conv-f rF"><label class="muted">De<input type="date" name="de" value="${diaISO(new Date(hoje - 29 * 864e5))}" required></label><label class="muted">Até<input type="date" name="ate" value="${diaISO(hoje)}" required></label>
      <select name="colab" aria-label="Colaborador"><option value="">Todos os colaboradores</option>${colabs.map((c) => `<option value="${c.id}">${esc(c.nome)}${c.excluido_em ? ' (excluído)' : ''}</option>`).join('')}</select>
      <button class="primary" type="submit">Consultar</button><button class="ghost dPdf" type="button">Abrir para PDF</button><button class="ghost dCsv" type="button">Baixar planilha</button></form></section><div class="dLista"></div>`;
  const f = el.querySelector('.rF'), lista = el.querySelector('.dLista'); let ult = null;
  const buscar = async () => {
    lista.innerHTML = '<div class="card">Carregando…</div>'; ult = null;
    const { data, error: er } = await sb.rpc('ponto_consultar', { p_de: f.elements.de.value, p_ate: f.elements.ate.value, p_colaborador: f.elements.colab.value || null });
    if (er) { lista.innerHTML = erroHtml(er); return; }
    if (!data.recorrencia) { lista.innerHTML = SEM_JORNADA; return; }
    const regs = data.registros.filter((r) => r.situacao).reverse();
    const res = new Map(); regs.forEach((r) => { const x = res.get(r.colaborador_id) || { nome: r.colaborador, cargo: r.cargo, a: 0, am: 0, t: 0, tm: 0 }; if (r.situacao === 'antecipado') { x.a++; x.am -= r.desvio; } else { x.t++; x.tm += r.desvio; } res.set(r.colaborador_id, x); });
    ult = { regs, res: [...res.values()].sort((x, y) => y.a + y.t - x.a - x.t), rec: new Map(data.recorrencia.map((r) => [r.nome, r])), de: f.elements.de.value, ate: f.elements.ate.value };
    lista.innerHTML = !regs.length ? '<div class="card">Nenhuma marcação fora do horário nesse período.</div>' : `<section class="card"><div class="kicker">Resumo por colaborador</div>${ult.res.map((x) => `<div class="aL"><b>${esc(x.nome)}</b><div>${cargoTxt(x.cargo)}${x.a} antecipada${x.a === 1 ? '' : 's'} (${tempo(x.am)}) · ${x.t} atrasada${x.t === 1 ? '' : 's'} (${tempo(x.tm)})</div></div>`).join('')}</section>
      <section class="card"><div class="kicker">Marcações fora do horário (${regs.length})</div>${regs.map((r) => `<details class="cItem"><summary><b>${esc(r.colaborador)}</b> <span class="muted">${cargoTxt(r.cargo)}${dia(r.momento)}</span><div>${TIPOS[r.tipo]} às <b>${hora(r.momento)}</b>, previsto ${esc(r.previsto)} · <b class="tVerm">${desvioTxt(r)}</b></div></summary>${semNet(r)}${ciencia(r)}</details>`).join('')}</section>`;
  };
  f.onsubmit = (e) => { e.preventDefault(); buscar(); };
  el.querySelector('.dCsv').onclick = () => { if (!ult) return; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csvDesvios(ult.regs)], { type: 'text/csv;charset=utf-8' })); a.download = `antecipacoes-e-atrasos_${ult.de}_a_${ult.ate}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  el.querySelector('.dPdf').onclick = () => { if (ult) relatorio(ult); };
  await buscar();
}
// Usa o mesmo papel timbrado do comprovante de leitura.
function relatorio(u) {
  document.getElementById('compr')?.remove();
  const el = document.createElement('div'), br = (d) => d.split('-').reverse().join('/'), tit = document.title, logo = document.querySelector('main .hero img')?.src; el.id = 'compr';
  el.innerHTML = `<div class="cp-acoes"><button class="primary" type="button" data-imp>Imprimir ou salvar em PDF</button><button class="ghost" type="button" data-fecha>Fechar</button></div>
    <article class="cp"><div class="cp-faixa"><b>ARATAN</b><span>GERENCIAMENTO E SUPERVISÃO • PONTO</span></div><div class="cp-corpo">${logo ? `<img src="${logo}" alt="ARATAN">` : ''}
      <div class="kicker">${br(u.de)} a ${br(u.ate)}</div><h1>Antecipações e atrasos no ponto</h1><div class="rule"></div>
      <h3>Resumo por colaborador</h3><table>${u.res.map((x) => { const r = u.rec.get(x.nome); return `<tr><th>${esc(x.nome)}${CARGOS[x.cargo] ? `<br><small>${CARGOS[x.cargo]}</small>` : ''}</th><td>${x.a} antecipada${x.a === 1 ? '' : 's'} (${tempo(x.am)}) · ${x.t} atrasada${x.t === 1 ? '' : 's'} (${tempo(x.tm)})${r ? `<br>${r.fora} de ${r.dias} dias fora do horário${r.seguidos ? ` · ${seguidosTxt(r.seguidos)}` : ''}` : ''}</td></tr>`; }).join('')}</table>
      <h3>Marcações</h3>${u.regs.map((r) => `<div class="cp-reg"><b>${esc(r.colaborador)}</b> · ${dia(r.momento)} · ${cargoTxt(r.cargo)}${esc(r.condominio)}<br>${TIPOS[r.tipo]} às <b>${hora(r.momento)}</b>, previsto ${esc(r.previsto)} (${desvioTxt(r)}) · registro nº ${r.id}${r.offline ? ' · celular sem internet' : ''}<div class="muted">${r.aviso ? `Aviso mostrado: ${esc(r.aviso)}<br>` : ''}${cienteEm(r)}. ${!r.ciente_em ? '' : r.motivo ? `Motivo informado: ${esc(r.motivo)}` : 'Não informou motivo.'}</div></div>`).join('') || '<p>Nenhuma marcação fora do horário.</p>'}
      <p class="muted">Horas reais, no horário de Brasília. Nos registros com "celular sem internet", a hora foi gravada no aparelho e enviada depois. O ciente confirma que a pessoa leu o aviso.</p><p class="cp-slogan">A excelência de ser bem cuidado, todos os dias.</p></div></article>`;
  document.body.append(el); document.body.classList.add('com-compr');
  const fechar = () => { el.remove(); document.body.classList.remove('com-compr'); window.removeEventListener('hashchange', fechar); };
  window.addEventListener('hashchange', fechar);
  el.querySelector('[data-fecha]').onclick = fechar;
  el.querySelector('[data-imp]').onclick = () => { document.title = `Antecipacoes e atrasos ${u.de} a ${u.ate}`; window.print(); setTimeout(() => { document.title = tit; }, 1000); };
}

// ---------- Aba Regras do horário ----------
const TEXTOS = { inicio_antecipado: ['Chegou antes', 'Entrada ou volta do almoço antes do horário'], inicio_atrasado: ['Chegou atrasado', 'Entrada ou volta do almoço depois do horário'], fim_antecipado: ['Saiu antes', 'Saída ou saída para o almoço antes do horário'], fim_atrasado: ['Saiu depois', 'Saída ou saída para o almoço depois do horário'] };
export async function abaRegras(el, sb, salvo) {
  const { data, error } = await sb.rpc('ponto_ler_regras');
  if (error) { el.innerHTML = error.code === 'PGRST202' ? SEM_JORNADA : erroHtml(error); return; }
  el.innerHTML = `<form class="card gForm dir-form"><div class="kicker">Tolerância e textos</div>
    <label>Tolerância em cada marcação (minutos)<input type="number" name="tol" min="0" max="60" required value="${data.tolerancia}"></label>
    <p class="muted">A CLT (art. 58, § 1º) desconsidera variações de até 5 minutos por marcação, no máximo 10 por dia. Acima disso, o tempo pode ser devido como hora extra mesmo com o ciente do colaborador. Antes de escrever que a empresa não paga, fale com o advogado ou contador.</p>
    ${Object.entries(TEXTOS).map(([k, [t, d]]) => `<label>${t}<span class="muted">${d}</span><textarea name="${k}" rows="6" required minlength="20" maxlength="1500">${esc(data.textos[k])}</textarea></label>`).join('')}
    <p class="muted">O app troca estes códigos na hora: {marcacao}, {hora}, {diferenca} e {previsto}. Mudar o texto não altera os cientes já dados.</p>
    <button class="primary" type="submit">Salvar</button><div class="gMsg" role="status">${salvo ? '<div class="alert green" style="margin-top:0"><b>Salvo</b>Vale a partir da próxima marcação.</div>' : ''}</div></form>`;
  const f = el.querySelector('.gForm');
  f.onsubmit = async (e) => { e.preventDefault(); const { error: er } = await sb.rpc('ponto_salvar_regras', { p_tolerancia: Number(f.elements.tol.value), p_textos: Object.fromEntries(Object.keys(TEXTOS).map((k) => [k, f.elements[k].value])) }); if (er) { f.querySelector('.gMsg').innerHTML = `<div class="conv-erro">${esc(er.message)}</div>`; return; } abaRegras(el, sb, true); };
}
