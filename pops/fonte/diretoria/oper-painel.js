// Painel (dashboard) da Diretoria Operacional: o dia da equipe em uma tela. Só resume o que as abas já guardam e leva até elas.
// Quem não bateu o ponto aparece como "Sem registro", nunca como falta: o sistema ainda não sabe os dias de folga.
import { jornadas, horas, tempo, TIPOS } from './ponto-admin.js';
import { quando } from './socio-admin.js';
const TZ = 'America/Sao_Paulo', DIAS = 14;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const diaISO = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: TZ });
const hora = (d) => new Date(d).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
const curto = (d) => d.slice(5).split('-').reverse().join('/');
const min = (h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const n = (x, um, varios) => `${x} ${x === 1 ? um : varios}`;
const EST = { posto: ['No posto', '#1FA06A'], almoco: ['No almoço', '#C2963F'], saiu: ['Encerrou', '#35609C'], falta: ['Sem registro', '#8A5BC0'], espera: ['Ainda não é a hora', '#A3ACB6'], livre: ['Sem horário definido', '#6F7B88'] };

/** Onde cada colaborador está agora. js: jornadas dos últimos dias; tol: tolerância em minutos. */
export function equipeAgora(colabs, js, tol, agora = new Date()) {
  const hoje = diaISO(agora), m = min(hora(agora));
  return colabs.filter((c) => c.ativo && !c.excluido_em).map((c) => {
    const j = js.find((x) => x.colaborador_id === c.id && (diaISO(x.inicio) === hoje || (!x.saida && agora - new Date(x.inicio) < 20 * 36e5)));
    if (j) { const u = j.regs[j.regs.length - 1], atraso = j.entrada?.situacao === 'atrasado' ? Math.abs(j.entrada.desvio) : 0; return { c, j, atraso, fora: j.fora, est: j.saida ? 'saiu' : u.tipo === 'almoco_saida' ? 'almoco' : 'posto', txt: `${TIPOS[u.tipo]} às ${hora(u.momento)}` }; }
    const e = c.jornada?.entrada; if (!e) return { c, atraso: 0, est: 'livre', txt: 'Cadastre a jornada para acompanhar' };
    return m <= min(e) + tol ? { c, atraso: 0, est: 'espera', txt: `Entrada prevista às ${e}` } : { c, atraso: 0, est: 'falta', txt: `Entrada prevista às ${e}. Pode ser folga` };
  }).sort((a, b) => (b.atraso > 0) - (a.atraso > 0) || Object.keys(EST).indexOf(a.est) - Object.keys(EST).indexOf(b.est) || a.c.nome.localeCompare(b.c.nome));
}
/** Pontualidade por dia: jornadas com tudo no horário e com alguma marcação fora. */
export function pontualidade(js, agora = new Date(), dias = DIAS) {
  return Array.from({ length: dias }, (_, i) => { const dia = diaISO(agora - (dias - 1 - i) * 864e5), d = js.filter((j) => j.avaliada && diaISO(j.inicio) === dia); return { dia, certo: d.filter((j) => !j.fora).length, fora: d.filter((j) => j.fora).length }; });
}

// Trava "só POPs" (estudo.js): com o ponto travado ninguém bate ponto, então atraso, falta de registro e horas não querem dizer nada e não aparecem.
export const travado = () => localStorage.getItem('ara_so_pops') !== '0';
export const CONGELADO = `<div class="alert info"><b>Horário e jornada congelados</b>O ponto está travado, então o aplicativo não conta horas, atrasos nem faltas e não envia avisos de horário. O que já estava registrado continua guardado e volta a aparecer quando o ponto for ativado para a equipe.</div>`;

export const SO_HISTORICO = `<div class="alert info"><b>Ponto travado para a equipe</b>Você tem acesso a esta aba, mas ela só mostra o que já foi registrado. Enquanto a equipe não bate ponto, o aplicativo não conta horas, atrasos nem faltas.</div>`;

export async function abaPainel(el, sb, ir) {
  let ultimo = '', sel = DIAS - 1;
  const ler = async () => {
    const agora = new Date(), de = diaISO(agora - (DIAS - 1) * 864e5), sem = diaISO(agora - 6 * 864e5), hoje = diaISO(agora);
    const r = await Promise.all([sb.rpc('ponto_listar_colaboradores'), sb.rpc('ponto_consultar', { p_de: de, p_ate: hoje, p_colaborador: null }), sb.rpc('ponto_ler_regras'), sb.rpc('leitura_consultar', { p_de: sem, p_ate: hoje, p_colaborador: null }), sb.rpc('prova_painel', { p_de: sem, p_ate: hoje }),
      sb.from('condominios').select('id, nome, ativo, latitude').order('nome'), sb.from('fin_socios').select('id, nome'), sb.from('fin_acessos').select('socio_id'), sb.from('fin_entradas').select('socio_id, em').order('id', { ascending: false }).limit(200), sb.rpc('pops_leituras_consultar', { p_de: sem, p_ate: hoje, p_colaborador: null })]).catch(() => null);
    if (!el.isConnected) return;
    const d = r?.map((x) => (x.error ? null : x.data)); if (!d?.[0] || !d[1]) { if (!ultimo) { el.innerHTML = '<div class="alert red"><b>Não consegui carregar o painel</b>Verifique a internet e tente de novo. As outras abas continuam disponíveis.</div><button class="ghost oDeNovo" type="button">Tentar de novo</button>'; el.querySelector('.oDeNovo').onclick = ler; } return; }
    const novo = JSON.stringify(d) + Math.floor(agora / 6e4); if (novo === ultimo) return; ultimo = novo; pintar(d, agora);
  };
  const cartao = (tit, corpo, aba, mais, k = '') => `<section class="card ${k}"><h2>${tit}</h2>${corpo}${aba ? `<button class="ctMais oIr" type="button" data-ir="${aba}">${mais}${ic('seta')}</button>` : ''}</section>`;
  const vazio = (t) => `<p class="muted">${t}</p>`, erro = vazio('Não consegui carregar esta parte.');
  const kpi = (i, c, t, v, d, aba, k = '') => `<button class="card${k}" type="button" data-ir="${aba}"><span class="ctPas" style="--c:${c}">${ic(i)}</span><span>${t}</span><b>${v}</b><small>${d}</small></button>`;

  function pintar([colabs, ponto, regras, leitura, provas, condos, socios, acessos, entradas, estudo], agora) {
    const js = jornadas(ponto.registros), eq = equipeAgora(colabs, js, regras?.tolerancia ?? regras?.tolerancia_min ?? 10, agora), total = eq.length, hoje = diaISO(agora);
    const q = (e) => eq.filter((x) => x.est === e).length, chegou = eq.filter((x) => x.j).length, atrasos = eq.filter((x) => x.atraso).length, semReg = q('falta');
    const lh = leitura?.hoje || [], leram = lh.filter((x) => x.ciente_em).length, ph = (provas?.provas || []).filter((p) => p.dia === hoje), fez = ph.filter((p) => p.corrigida_em);
    const vivos = Object.keys(EST).filter(q), aberto = new Set([...el.querySelectorAll('details[open]')].map((x) => x.dataset.d));
    const gelo = estudo ? estudo.so_pops : travado(), leram7 = new Set((estudo?.leituras || []).map((x) => x.colaborador_id)), lidosHoje = (estudo?.leituras || []).filter((x) => diaISO(x.lido_em) === hoje);
    // Quem está onde
    const pes = (x) => `<div class="oP"><i style="background:${EST[x.est][1]}"></i><span><b>${esc(x.c.nome)}</b><small>${esc(condos?.find((k) => k.id === x.c.condominio_id)?.nome || '')}<br>${x.txt}</small></span><span class="oE">${x.atraso ? `<span class="tag tPend">Atrasou ${tempo(x.atraso)}</span>` : x.j && !x.fora && x.j.avaliada ? `<span class="tag tPago">${ic('ok')}No horário</span>` : ''}<small>${EST[x.est][0]}${x.j?.minutos != null ? ` · ${horas(x.j.minutos)}` : ''}</small></span></div>`;
    const lista = !total ? vazio('Nenhum colaborador cadastrado ainda.') : eq.slice(0, 8).map(pes).join('') + (total > 8 ? `<details data-d="eq"${aberto.has('eq') ? ' open' : ''}><summary>Ver mais ${total - 8}</summary>${eq.slice(8).map(pes).join('')}</details>` : '');
    // Precisa de atenção
    const at = [], seteAtras = agora - 7 * 864e5, conf = ponto.registros.filter((r) => r.alertas.length && new Date(r.momento) > seteAtras).length, rec = (ponto.recusas || []).filter((x) => new Date(x.momento) > seteAtras).length, ativos = eq.map((x) => x.c), semJ = ativos.filter((c) => !c.jornada?.entrada).length, semL = (condos || []).filter((c) => c.ativo && c.latitude == null).length, repete = (ponto.recorrencia || []).filter((x) => x.seguidos > 1), saidas = (provas?.provas || []).filter((p) => p.saidas?.length).length;
    if (!gelo) {
    if (rec) at.push(['alerta', `${n(rec, 'tentativa de ponto barrada', 'tentativas de ponto barradas')} em 7 dias`, 'avisos']);
    if (conf) at.push(['local', `${n(conf, 'registro de ponto para conferir', 'registros de ponto para conferir')} em 7 dias`, 'avisos']);
    repete.slice(0, 3).forEach((x) => at.push(['relogio', `${esc(x.nome)}: ${x.seguidos} dias seguidos fora do horário`, 'desvios']));
    if (leitura?.faltas?.length) at.push(['livro', `${n(leitura.faltas.length, 'dia trabalhado', 'dias trabalhados')} sem ler o POP em 7 dias`, 'leitura']);
    if (leitura && !leitura.total) at.push(['livro', 'Os POPs ainda não foram liberados para a leitura diária', 'leitura']);
    if (saidas) at.push(['trofeu', `${n(saidas, 'provinha', 'provinhas')} com saída da tela em 7 dias`, 'provas']);
    if (semJ) at.push(['equipe', `${n(semJ, 'colaborador', 'colaboradores')} sem jornada cadastrada`, 'colaboradores']);
    if (semL) at.push(['local', `${n(semL, 'condomínio', 'condomínios')} sem localização: o ponto não funciona lá`, 'condominios']);
    }
    // Pontualidade
    const pt = pontualidade(js, agora), tem = pt.some((x) => x.certo + x.fora), ok = pt.reduce((s, x) => s + x.certo, 0), nt = pt.reduce((s, x) => s + x.certo + x.fora, 0);
    // Condomínios
    const cds = (condos || []).filter((c) => c.ativo).map((c) => { const a = eq.filter((x) => x.c.condominio_id === c.id); return { nome: c.nome, t: a.length, p: a.filter((x) => ['posto', 'almoco'].includes(x.est)).length }; });
    const rk = (provas?.rankings?.semana || []).filter((x) => x.provas).slice(0, 3);
    const comAcesso = (acessos || []).map((a) => ({ nome: socios?.find((s) => s.id === a.socio_id)?.nome, em: entradas?.find((e) => e.socio_id === a.socio_id)?.em })).filter((x) => x.nome);

    const lidas = cartao('POPs lidos em 7 dias', estudo ? estudo.leituras.slice(0, 6).map((x) => `<div class="oC"><div class="ctLin"><span>${esc(x.nome)}</span><small>${diaISO(x.lido_em) === hoje ? 'Hoje' : curto(diaISO(x.lido_em))} às ${hora(x.lido_em)}</small></div><small class="muted">${esc(x.code)} · ${esc(x.titulo)}</small></div>`).join('') || vazio('Nenhuma leitura ainda. Cada POP que um colaborador ler aparece aqui.') : erro, 'leitura', 'Ver todas as leituras');
    const socs = comAcesso.length ? cartao('Sócios na contabilidade', comAcesso.map((x) => `<div class="oC ctLin"><span>${esc(x.nome)}</span><small>${x.em ? `Entrou ${quando(x.em)}` : 'Ainda não entrou'}</small></div>`).join(''), 'socios', 'Ver acessos') : '';
    if (gelo) {
      const ps = estudo?.pessoas || [];
      el.innerHTML = `<div class="ct opD"><section class="ctSaldo"><div class="ctTopo"><span>Estudo dos POPs · ${agora.toLocaleDateString('pt-BR', { timeZone: TZ, weekday: 'long', day: '2-digit', month: '2-digit' })}</span><small class="oHora">Atualizado às ${hora(agora)}</small></div>
        <strong>${estudo ? lidosHoje.length : '–'}</strong><span class="oLeg">${lidosHoje.length === 1 ? 'POP lido hoje' : 'POPs lidos hoje'}</span></section>
      ${CONGELADO}
      <div class="ctNum">${kpi('equipe', '#35609C', 'Colaboradores ativos', total, 'Podem entrar e estudar', 'colaboradores')}${kpi('livro', 'var(--ok)', 'Estudaram em 7 dias', estudo ? `${leram7.size} de ${total}` : '–', 'Leram ao menos um POP', 'leitura')}</div>
      <div class="ctGrade ctDash">${lidas}
      ${cartao('Quanto cada um já leu', !estudo ? erro : ps.map((p) => `<div class="oC"><div class="ctLin"><span>${esc(p.nome)}</span><b>${p.lidos.length} de ${estudo.total}</b></div><div class="l-barra"><i style="width:${estudo.total ? p.lidos.length / estudo.total * 100 : 0}%"></i></div></div>`).join('') || vazio('Nenhum colaborador cadastrado ainda.'), 'colaboradores', 'Ver colaboradores')}
      ${socs}</div></div>`;
      el.querySelectorAll('[data-ir]').forEach((b) => { b.onclick = () => ir(b.dataset.ir); }); return;
    }
    el.innerHTML = `<div class="ct opD"><section class="ctSaldo"><div class="ctTopo"><span>Equipe hoje · ${agora.toLocaleDateString('pt-BR', { timeZone: TZ, weekday: 'long', day: '2-digit', month: '2-digit' })}</span><small class="oHora">Atualizado às ${hora(agora)}</small></div>
        <strong>${chegou} de ${total}</strong><span class="oLeg">${chegou === 1 ? 'bateu a entrada' : 'bateram a entrada'}</span>
        ${total ? `<div class="oBarra">${vivos.map((e) => `<i style="flex:${q(e)};background:${EST[e][1]}" title="${EST[e][0]}: ${q(e)}"></i>`).join('')}</div><ul class="oLegs">${vivos.map((e) => `<li><i style="background:${EST[e][1]}"></i>${EST[e][0]} <b>${q(e)}</b></li>`).join('')}</ul>` : ''}</section>
      <div class="ctNum">${kpi('relogio', atrasos ? 'var(--red)' : 'var(--ok)', 'Atrasos hoje', atrasos, atrasos ? 'Na entrada' : 'Nenhum até agora', 'registros', atrasos ? ' ctRuim' : '')}${kpi('entrada', EST.falta[1], 'Sem registro', semReg, semReg ? 'Passou da hora. Pode ser folga' : 'Ninguém passou da hora', 'registros')}${kpi('livro', 'var(--ok)', 'Leram o POP hoje', leitura ? `${leram} de ${lh.length}` : '–', 'Leitura diária', 'leitura')}${kpi('trofeu', '#C2963F', 'Provinhas hoje', provas ? fez.length : '–', fez.length ? `${Math.round(fez.reduce((s, p) => s + p.acertos, 0) / fez.reduce((s, p) => s + p.total, 0) * 100)}% de acerto` : 'Nenhuma feita ainda', 'provas')}</div>
      <div class="ctGrade ctDash">
      ${cartao('Quem está onde', lista, total ? 'registros' : 'colaboradores', total ? 'Ver os registros de ponto' : 'Cadastrar colaborador')}
      ${cartao('Precisa de atenção', at.length ? at.map(([i, t, a]) => `<button class="oAt" type="button" data-ir="${a}">${ic(i)}<span>${t}</span>${ic('seta')}</button>`).join('') : `<p class="oOk">${ic('ok')}Tudo certo por aqui.</p>`)}
      ${lidas}
      ${cartao(`Pontualidade em ${DIAS} dias`, tem ? `<p><b class="ctGrande">${Math.round(ok / nt * 100)}%</b><span class="muted">dos dias trabalhados com tudo no horário</span></p><div class="ctLeg"><span><i class="ctCor" style="background:#1FA06A"></i>No horário</span><span><i class="ctCor" style="background:var(--red)"></i>Fora do horário</span></div><div class="oCols"></div><p class="muted oDia" role="status"></p>` : vazio('O gráfico aparece quando a equipe bater os primeiros pontos.'), 'desvios', 'Ver antecipações e atrasos')}
      ${cartao('Condomínios agora', condos ? cds.map((c) => `<div class="oC"><div class="ctLin"><span>${esc(c.nome)}</span><b>${c.p} de ${c.t}</b></div><div class="l-barra"><i style="width:${c.t ? c.p / c.t * 100 : 0}%"></i></div></div>`).join('') || vazio('Nenhum condomínio cadastrado.') : erro, 'condominios', 'Ver condomínios')}
      ${cartao('Ranking da semana', provas ? (rk.length ? `<ol class="rk">${rk.map((x) => `<li class="p${x.geral}"><i>${x.geral}</i><span><b>${esc(x.nome)}</b><small>${esc(x.condominio)} · ${x.aproveitamento}% de acerto</small></span><strong>${x.pontos}<small>pontos</small></strong></li>`).join('')}</ol>` : vazio('Ninguém fez provinha nesta semana ainda.')) : erro, 'provas', 'Ver provinhas e ranking')}
      ${socs}
      </div></div>`;
    el.querySelectorAll('[data-ir]').forEach((b) => { b.onclick = () => ir(b.dataset.ir); });
    if (tem) colunas(el.querySelector('.oCols'), el.querySelector('.oDia'), pt);
  }
  // Uma coluna por dia: verde embaixo, vermelho em cima. Tocar mostra os números do dia.
  function colunas(cx, tx, pt) {
    const max = Math.max(...pt.map((x) => x.certo + x.fora));
    cx.innerHTML = pt.map((x, i) => `<button type="button" aria-label="${curto(x.dia)}: ${x.certo} no horário, ${x.fora} fora"><span>${x.fora ? `<i class="oR" style="height:${x.fora / max * 100}%"></i>` : ''}${x.certo ? `<i style="height:${x.certo / max * 100}%"></i>` : ''}</span><small>${(pt.length - 1 - i) % 3 ? '' : curto(x.dia)}</small></button>`).join('');
    const bs = [...cx.children], ver = (i) => { sel = i; bs.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i))); const x = pt[i]; tx.innerHTML = `<b>${curto(x.dia)}</b>: ${x.certo + x.fora ? `${x.certo} no horário, ${x.fora} fora do horário` : 'nenhum ponto avaliado'}`; };
    bs.forEach((b, i) => { b.onclick = () => ver(i); b.onpointerenter = (e) => { if (e.pointerType === 'mouse') ver(i); }; }); ver(sel);
  }
  await ler();
  const vez = setInterval(() => { if (!el.isConnected) return clearInterval(vez); if (!document.hidden) ler(); }, 60e3);
}
