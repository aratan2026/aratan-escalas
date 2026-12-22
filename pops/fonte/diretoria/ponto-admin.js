// Abas do ponto no acesso da diretoria: colaboradores, registros e avisos.
export const TIPOS = { entrada: 'Entrada', almoco_saida: 'Saída p/ almoço', almoco_volta: 'Volta do almoço', saida: 'Saída' };
const ALERTAS = {
  gps_repetido: 'GPS idêntico ao de outro dia', gps_artificial: 'GPS com valor fora do comum', gps_parado: 'GPS sem nenhuma variação',
  estava_longe: 'Estava longe do posto poucos minutos antes', aparelho_diferente: 'Usou um celular diferente do último registro',
};
const TZ = 'America/Sao_Paulo';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hora = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
const dia = (iso) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: TZ });
const diaISO = (d) => d.toLocaleDateString('en-CA', { timeZone: TZ });
const dist = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${m} m`);
const SEM_PONTO = '<div class="alert red"><b>Falta ativar o ponto no banco</b>Rode o arquivo supabase-ponto.sql no Supabase (SQL Editor) uma vez e recarregue esta página.</div>';
const erroHtml = (e) => (e.code === 'PGRST202' ? SEM_PONTO : `<div class="alert red"><b>Erro ao carregar</b>${esc(e.message)}</div>`);

/** Junta as marcações por jornada e calcula o tempo trabalhado (sem o almoço). */
export function jornadas(registros) {
  const m = new Map();
  for (const r of registros) { if (!m.has(r.jornada)) m.set(r.jornada, { id: r.jornada, colaborador: r.colaborador, condominio: r.condominio, inicio: r.momento, regs: [] }); m.get(r.jornada).regs.push(r); }
  return [...m.values()].map((j) => {
    const pega = (t, fim) => { const l = j.regs.filter((r) => r.tipo === t); return l.length ? l[fim ? l.length - 1 : 0] : null; };
    j.entrada = pega('entrada'); j.almoco_saida = pega('almoco_saida'); j.almoco_volta = pega('almoco_volta', true); j.saida = pega('saida', true);
    const t = (r) => Math.floor(new Date(r.momento).getTime() / 60000);
    const almocoOk = !!j.almoco_saida === !!j.almoco_volta;
    j.minutos = j.entrada && j.saida && almocoOk ? t(j.saida) - t(j.entrada) - (j.almoco_saida ? t(j.almoco_volta) - t(j.almoco_saida) : 0) : null;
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

// ---------- Aba Colaboradores ----------
export async function abaColaboradores(el, sb, condos) {
  const { data, error } = await sb.rpc('ponto_listar_colaboradores');
  if (error) { el.innerHTML = erroHtml(error); return; }
  const nomeC = (id) => condos.find((c) => c.id === id)?.nome || 'Condomínio inativo';
  const opcoes = (sel) => `<option value="">Escolher…</option>${condos.map((c) => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${esc(c.nome)}${c.latitude == null ? ' (sem localização)' : ''}</option>`).join('')}`;
  const form = (c) => `<form class="dir-form cForm" data-id="${c ? c.id : ''}">
    <label>Nome completo<input name="nome" required value="${esc(c?.nome)}"></label>
    <label>Usuário para entrar<input name="usuario" required autocapitalize="none" autocomplete="off" placeholder="Ex.: roberto" value="${esc(c?.usuario)}"></label>
    <label>${c ? 'Nova senha (deixe vazio para manter)' : 'Senha (mínimo de 6 caracteres)'}<input name="senha" autocomplete="off" minlength="6" ${c ? '' : 'required'}></label>
    <label>Condomínio onde trabalha<select name="condo" required>${opcoes(c?.condominio_id)}</select></label>
    ${c ? `<label class="cAtivo"><input type="checkbox" name="ativo" ${c.ativo ? 'checked' : ''}> Pode registrar ponto</label>` : ''}
    <button class="primary" type="submit">${c ? 'Salvar alterações' : 'Cadastrar colaborador'}</button><div class="cMsg" role="status"></div></form>`;
  el.innerHTML = `<section class="card"><div class="kicker">Novo colaborador</div><p class="muted">Crie o usuário e a senha e passe para o colaborador. Ele entra em "Ponto", no início do app, e só consegue registrar dentro da área do condomínio escolhido aqui.</p>
      ${condos.length ? form(null) : '<div class="alert amber">Cadastre primeiro um condomínio na aba Condomínios.</div>'}</section>
    <section class="card"><div class="kicker">Colaboradores cadastrados (${data.length})</div>${data.length ? data.map((c) => `<details class="cItem"><summary><b>${esc(c.nome)}</b>${c.ativo ? '' : ' <span class="tag">Desativado</span>'}<div class="muted">Usuário: ${esc(c.usuario)} · ${esc(nomeC(c.condominio_id))}</div></summary>${form(c)}</details>`).join('') : '<p class="muted">Nenhum colaborador ainda.</p>'}</section>`;
  el.querySelectorAll('.cForm').forEach((f) => { f.onsubmit = async (e) => {
    e.preventDefault();
    const b = f.querySelector('button'), msg = f.querySelector('.cMsg'), novo = !f.dataset.id; b.disabled = true;
    const v = { p_id: f.dataset.id || null, p_nome: f.elements.nome.value, p_usuario: f.elements.usuario.value, p_senha: f.elements.senha.value, p_condominio: f.elements.condo.value, p_ativo: novo ? true : f.elements.ativo.checked };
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
  el.innerHTML = `<section class="card"><div class="kicker">Registros de ponto</div><p class="muted">Cada bloco é uma jornada: entrada, almoço e saída. Toque em um horário para ver a selfie, a localização e o mapa.</p>
      <form class="conv-f rF"><label class="muted">De<input type="date" name="de" value="${diaISO(new Date(hoje - 6 * 864e5))}" required></label><label class="muted">Até<input type="date" name="ate" value="${diaISO(hoje)}" required></label>
      <select name="colab" aria-label="Colaborador"><option value="">Todos os colaboradores</option>${colabs.map((c) => `<option value="${c.id}">${esc(c.nome)}</option>`).join('')}</select>
      <button class="primary" type="submit">Consultar</button><button class="ghost rCsv" type="button">Baixar planilha</button></form></section><div class="rLista"></div>`;
  const f = el.querySelector('.rF'), lista = el.querySelector('.rLista'); let js = [];
  const buscar = async () => {
    lista.innerHTML = '<div class="card">Carregando…</div>';
    const { data, error: er } = await sb.rpc('ponto_consultar', { p_de: f.elements.de.value, p_ate: f.elements.ate.value, p_colaborador: f.elements.colab.value || null });
    if (er) { js = []; lista.innerHTML = erroHtml(er); return; }
    js = jornadas(data.registros);
    lista.innerHTML = js.length ? js.map((j) => { const s = situacao(j); return `<section class="card rJ"><div class="rTop"><div><b>${esc(j.colaborador)}</b><div class="muted">${dia(j.inicio)} · ${esc(j.condominio)}</div></div><div class="rSit"><span class="tag ${s === 'Completa' ? '' : 'gold'}">${s}</span>${j.minutos != null ? `<b>${horas(j.minutos)}</b>` : ''}</div></div>
      <div class="rM">${Object.keys(TIPOS).map((t) => (j[t] ? `<button type="button" class="ghost" data-reg="${j[t].id}"><span>${TIPOS[t]}</span><b>${hora(j[t].momento)}</b></button>` : `<div class="rVazio"><span>${TIPOS[t]}</span><b>--:--</b></div>`)).join('')}</div>
      ${j.regs.length > Object.keys(TIPOS).filter((t) => j[t]).length ? `<div class="muted">Há marcações repetidas: ${j.regs.map((r) => `${TIPOS[r.tipo]} ${hora(r.momento)}`).join(', ')}.</div>` : ''}
      ${j.alertas.length ? `<div class="alert amber" style="margin-top:10px"><b>Conferir</b>${j.alertas.map((a) => esc(ALERTAS[a] || a)).join('; ')}.</div>` : ''}<div class="rDet"></div></section>`; }).join('') : '<div class="card">Nenhum registro nesse período.</div>';
    const regs = new Map(data.registros.map((r) => [String(r.id), r]));
    lista.querySelectorAll('[data-reg]').forEach((b) => { b.onclick = () => detalhe(b.closest('.rJ').querySelector('.rDet'), sb, regs.get(b.dataset.reg)); });
  };
  f.onsubmit = (e) => { e.preventDefault(); buscar(); };
  el.querySelector('.rCsv').onclick = () => baixarCsv(js, f.elements.de.value, f.elements.ate.value);
  await buscar();
}
async function detalhe(el, sb, r) {
  el.dataset.reg = r.id;
  const mapa = `https://www.google.com/maps/search/?api=1&query=${r.latitude},${r.longitude}`;
  el.innerHTML = `<div class="rFoto"><div class="rImg muted">Carregando a selfie…</div><div><b>${TIPOS[r.tipo]} · ${dia(r.momento)} às ${hora(r.momento)}</b><div class="muted">Registro nº ${r.id}<br>A ${dist(r.distancia)} do ponto central do condomínio (margem do GPS: ${dist(r.precisao)})</div><a class="dLink" href="${mapa}" target="_blank" rel="noopener">📍 Ver no mapa</a>${r.alertas.length ? `<div class="conv-erro">${r.alertas.map((a) => esc(ALERTAS[a] || a)).join('; ')}</div>` : ''}</div></div>`;
  const { data, error } = await sb.rpc('ponto_foto', { p_registro: r.id });
  if (el.dataset.reg !== String(r.id)) return;
  const alvo = el.querySelector('.rImg');
  if (error || !data) { alvo.textContent = 'Não consegui carregar a selfie.'; return; }
  alvo.innerHTML = `<img src="data:image/jpeg;base64,${data}" alt="Selfie de ${esc(r.colaborador)}">`;
}
export function csv(js) {
  const cel = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
  const linhas = [['Data', 'Colaborador', 'Condomínio', 'Entrada', 'Saída almoço', 'Volta almoço', 'Saída', 'Horas trabalhadas', 'Situação', 'Conferir']];
  [...js].reverse().forEach((j) => linhas.push([dia(j.inicio), j.colaborador, j.condominio, ...Object.keys(TIPOS).map((t) => (j[t] ? hora(j[t].momento) : '')), horas(j.minutos), situacao(j), j.alertas.map((a) => ALERTAS[a] || a).join('; ')]));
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
  const linha = (nome, quando, txt, extra = '') => `<div class="aL"><div><b>${esc(nome)}</b> <span class="muted">${dia(quando)} às ${hora(quando)}</span><div>${txt}</div></div>${extra}</div>`;
  el.innerHTML = `<section class="card"><div class="kicker">Tentativas barradas · últimos 30 dias</div><p class="muted">O app não deixou registrar. Guardamos só a distância, não o lugar onde a pessoa estava.</p>
      ${data.recusas.length ? data.recusas.map((x) => linha(x.colaborador, x.momento, `${esc(TIPOS[x.tipo] || '')}: ${(MOT[x.motivo] || (() => esc(x.motivo)))(x)}`)).join('') : '<p class="muted">Nenhuma tentativa barrada.</p>'}</section>
    <section class="card"><div class="kicker">Registros para conferir · últimos 30 dias</div><p class="muted">O ponto foi registrado, mas algum sinal da localização ou do celular chamou atenção. Não é prova de fraude: confira a selfie e o fundo da foto.</p>
      ${sus.length ? sus.map((r) => linha(r.colaborador, r.momento, `${TIPOS[r.tipo]}: ${r.alertas.map((a) => esc(ALERTAS[a] || a)).join('; ')}`, `<button class="ghost p-peq" type="button" data-reg="${r.id}">Ver selfie</button><div class="rDet"></div>`)).join('') : '<p class="muted">Nada para conferir.</p>'}</section>`;
  el.querySelectorAll('[data-reg]').forEach((b) => { b.onclick = () => detalhe(b.nextElementSibling, sb, sus.find((r) => String(r.id) === b.dataset.reg)); });
}
