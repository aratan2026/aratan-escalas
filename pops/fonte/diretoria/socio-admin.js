// Aba Sócios investidores, na Diretoria Operacional: cadastro, acesso com a senha padrão e quem abriu o painel da contabilidade.
// O login é criado pela função "socio-acesso". Nomes e a senha padrão ficam só no banco: o repositório é público.
import { enviar } from './contab-admin.js';
import { TIPOS, limparPix, mostrarPix } from './pix.js';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const LINK = 'https://aratan2026.github.io/aratan-escalas/pops/#diretoria-contabilidade';
// Nome para entrar: o primeiro nome e o último sobrenome. A entrada aceita com ou sem acento, maiúscula ou minúscula.
const curto = (n) => { const p = n.trim().split(/\s+/); return p.length > 1 ? `${p[0]} ${p[p.length - 1]}` : p[0]; };
const sugestao = () => { const a = 'abcdefghjkmnpqrstuvwxyz23456789', r = crypto.getRandomValues(new Uint32Array(10)); return [...r].map((n) => a[n % a.length]).join(''); };
export function quando(iso) {
  const d = new Date(iso), dia = (x) => x.toLocaleDateString('pt-BR'), hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }), ontem = new Date(); ontem.setDate(ontem.getDate() - 1);
  return `${dia(d) === dia(new Date()) ? 'hoje' : dia(d) === dia(ontem) ? 'ontem' : dia(d)} às ${hora}`;
}

// Aviso no alto do painel, em qualquer aba: sócios que entraram e a diretoria ainda não viu.
export async function avisoEntradas(el, sb, ver) {
  const [e, s] = await Promise.all([sb.from('fin_entradas').select('*').is('vista_em', null).order('id', { ascending: false }).limit(100), sb.from('fin_socios').select('id, nome')]);
  const novos = (await sb.from('fin_comprovantes').select('id, socio_nome, descricao').is('visto_em', null).is('desfeito_em', null).order('enviado_em', { ascending: false }).limit(20)).data || [];
  if (!el.isConnected) return; if (e.error || s.error) return;
  const nome = new Map(s.data.map((x) => [x.id, x.nome])), ult = new Map(); e.data.forEach((x) => { if (!ult.has(x.socio_id)) ult.set(x.socio_id, x); });
  const comp = novos.length ? `<section class="card sEnt sComp" role="status"><h3>${ic('recibo')}Comprovante recebido</h3>${novos.map((x) => `<p><b>${esc(x.socio_nome)}</b> enviou o comprovante de ${esc(x.descricao)}.</p>`).join('')}<div class="row"><a class="primary p-peq btnlink" href="#diretoria-contabilidade">Conferir</a></div></section>` : '';
  el.innerHTML = comp + (ult.size ? `<section class="card sEnt sEntrou" role="status"><h3>${ic('sino')}Sócio investidor no painel</h3>${[...ult.values()].map((x) => `<p><b>${esc(nome.get(x.socio_id))}</b> abriu a contabilidade ${quando(x.em)}.</p>`).join('')}<div class="row"><button class="primary p-peq sVer" type="button">Ver acessos</button><button class="ghost p-peq sOk" type="button">Ok, vi</button></div></section>` : '');
  if (!ult.size) return;
  el.querySelector('.sVer').onclick = ver; el.querySelector('.sOk').onclick = async () => { el.querySelector('.sEntrou').remove(); await sb.rpc('fin_entradas_vistas'); };
}

export async function abaSocios(el, sb, aviso = '', depois) {
  const [s, a, e, c, k, lb, le] = await Promise.all([sb.from('fin_socios').select('*').order('nome'), sb.from('fin_acessos').select('*'), sb.from('fin_entradas').select('*').order('id', { ascending: false }).limit(200), sb.from('fin_config').select('*'), sb.from('fin_contatos').select('*'), sb.from('fin_lembretes').select('*').order('reservado_em', { ascending: false }).limit(20), sb.rpc('fin_lembretes_estado')]);
  const erro = s.error || a.error || e.error || c.error; if (!el.isConnected) return;
  if (erro) { el.innerHTML = `<div class="alert red"><b>Não consegui carregar</b>${/PGRST205|42P01/.test(erro.code) ? 'Rode o arquivo supabase-contabilidade.sql no Supabase (SQL Editor) uma vez.' : 'Verifique a internet e tente de novo.'}</div>`; return; }
  const acesso = new Map(a.data.map((x) => [x.socio_id, x])), nome = new Map(s.data.map((x) => [x.id, x.nome])), contato = new Map((k.data || []).map((x) => [x.socio_id, x.email])), padrao = c.data[0]?.senha_padrao || sugestao(), denovo = (t, f) => abaSocios(el, sb, t, f);
  const campoSenha = `<label>Senha padrão<input name="senha" required minlength="8" maxlength="72" autocomplete="off" value="${esc(padrao)}"><span class="muted">Fica guardada para os próximos cadastros. O sócio recebe a recomendação de trocar ao entrar.</span></label>`;
  const campoLogin = (v) => `<label>Nome para entrar<input name="login" required minlength="3" maxlength="80" autocomplete="off" value="${esc(v)}"><span class="muted">É o login do sócio. Pode digitar com ou sem acento, maiúscula ou minúscula.</span></label>`;
  const dados = (x) => `<label>Nome completo<input name="nome" required maxlength="120" value="${esc(x?.nome)}"></label><label>E-mail (opcional)<input name="email" type="email" maxlength="254" autocomplete="off" value="${esc(contato.get(x?.id))}"><span class="muted">Só para contato: a entrada continua pelo nome. Um sócio não vê o e-mail do outro.</span></label>`, obs = (x) => `<label>Observação (opcional)<input name="obs" maxlength="300" placeholder="Ex.: sócio investidor" value="${esc(x?.observacao)}"></label>`;
  const ficha = (x) => { const ac = acesso.get(x.id), ult = e.data.find((y) => y.socio_id === x.id);
    return `<details class="cItem cPes" data-s="${x.id}"><summary><span class="cEd" aria-hidden="true"></span><b>${esc(x.nome)}</b> <span class="tag${ac ? ' tBom' : ''}">${ac ? 'Acesso ligado' : 'Sem acesso'}</span>${x.investidor === false ? ' <span class="tag gold">Fora da contabilidade</span>' : ''}<div class="muted">${ac ? `Entra como <b>${esc(ac.login || ac.email)}</b> · ${ac.trocou_em ? 'já criou a própria senha' : '<b>ainda usa a senha padrão</b>'} · ${ult ? `último acesso ${quando(ult.em)}` : 'ainda não entrou'}` : 'Ainda não entra na plataforma.'}${contato.has(x.id) ? `<br>E-mail: <b class="sMail">${esc(contato.get(x.id))}</b>` : ''}</div></summary>
      <form class="dir-form sDados">${dados(x)}${obs(x)}<label class="sInv"><input type="checkbox" name="investidor"${x.investidor === false ? '' : ' checked'}><span>Mostrar como investidor na contabilidade<small class="muted">Desmarque para diretores: o nome e o aporte em bens não aparecem nas telas nem no relatório.</small></span></label><button class="primary" type="submit">Salvar cadastro</button><div class="sMsg" role="status"></div></form>
      <form class="dir-form sAcesso"><h3>${ac ? 'Acesso ao painel' : 'Dar acesso ao painel'}</h3><p class="muted">${ac ? 'Esqueceu a senha, ou quer mudar o nome de entrada? Salve de novo: o acesso antigo para de funcionar e o sócio entra com a senha abaixo.' : 'O sócio vê toda a contabilidade, com os comprovantes, e só pode enviar o comprovante da própria parte.'}</p>${campoLogin(ac?.login || curto(x.nome))}${campoSenha}<button class="primary" type="submit">${ac ? 'Salvar novo acesso' : 'Criar acesso'}</button>${ac ? '<button class="ghost sDes" type="button">Desligar acesso</button>' : ''}<button class="ghost sExc" type="button">${ic('lixo')}Excluir sócio</button><div class="sMsg" role="status"></div></form></details>`; };
  const cartaoLembretes = () => { const cf = c.data[0], on = cf.lembretes_ligados, sem = s.data.filter((x) => x.investidor !== false && !contato.has(x.id));
    return `<section class="card sLemb"><div class="kicker">Lembretes de pagamento por e-mail</div><p><span class="tag${on ? ' tBom' : ' gold'}">${on ? 'Ligado' : 'Desligado'}</span></p><p class="muted">Quem tem parte pendente recebe 10 e 3 dias antes do vencimento${cf.lembretes_depois ? ', no dia e, se vencer, no dia seguinte e depois uma vez por semana' : ''}. Para quando a parte vira "Pago".</p>
      ${le.data ? `<p class="muted">Conta Google conectada: último contato ${quando(le.data)}.</p>` : '<p class="tVerm"><b>Falta autorizar o envio na conta Google da empresa.</b> Sem isso, nenhum e-mail sai.</p>'}${sem.length ? `<p class="tVerm"><b>Sem e-mail:</b> ${sem.map((x) => esc(x.nome)).join(', ')}.</p>` : ''}
      <form class="dir-form fLemb"><label>Pix para o sócio pagar (opcional)<select name="tipo"><option value="">Não mostrar no e-mail</option>${Object.entries(TIPOS).map(([q, t]) => `<option value="${q}"${cf.pix_empresa_tipo === q ? ' selected' : ''}>${t}</option>`).join('')}</select></label><label>Chave Pix<input name="chave" maxlength="80" autocomplete="off" autocapitalize="none" spellcheck="false" value="${esc(cf.pix_empresa_chave ? mostrarPix(cf.pix_empresa_tipo, cf.pix_empresa_chave) : '')}"></label><label>Nome de quem recebe<input name="quem" maxlength="60" autocomplete="off" value="${esc(cf.pix_empresa_nome)}"></label><label class="sInv"><input type="checkbox" name="depois"${cf.lembretes_depois ? ' checked' : ''}><span>Lembrar também no dia e depois de vencer</span></label><label class="sInv"><input type="checkbox" name="liga"${on ? ' checked' : ''}><span>Enviar os lembretes<small class="muted">Desmarcado, nenhum e-mail vai para os sócios.</small></span></label><button class="primary" type="submit">Salvar</button><div class="sMsg" role="status"></div></form>
      ${lb.data.length ? `<h3>Últimos lembretes</h3>${lb.data.map((x) => `<div class="aL"><b>${esc(nome.get(x.socio_id))}</b>${x.etapa === 'teste' ? ' <span class="tag gold">Teste</span>' : x.enviado_em ? '' : ' <span class="tag gold">Não confirmado</span>'}<div class="muted">${esc(x.conta)} · ${quando(x.enviado_em || x.reservado_em)} · ${esc(x.email)}</div></div>`).join('')}` : ''}</section>`; };
  el.innerHTML = `<div class="sAviso" role="status">${aviso}</div><section class="card"><div class="kicker">Novo sócio investidor</div><p class="muted">Cadastre com a senha padrão e envie o acesso. Ele entra em "Acesso Sócio Investidor" e só vê a contabilidade.</p>
      <form class="dir-form sNovo">${dados()}${campoLogin('')}${campoSenha}${obs()}<button class="primary" type="submit">Cadastrar sócio</button><div class="sMsg" role="status"></div></form></section>
    <section class="card"><div class="kicker">Sócios cadastrados (${s.data.length})</div>${s.data.map(ficha).join('') || '<p class="muted">Nenhum sócio ainda.</p>'}</section>
    ${lb.error || !c.data[0] ? '' : cartaoLembretes()}
    <section class="card"><div class="kicker">Acessos ao painel</div>${e.data.length ? e.data.slice(0, 50).map((x) => `<div class="aL"><b>${esc(nome.get(x.socio_id))}</b>${x.vista_em ? '' : ' <span class="tag gold">Novo</span>'}<div class="muted">${quando(x.em)} · ${esc(x.aparelho)}</div></div>`).join('') : '<p class="muted">Quando um sócio abrir a contabilidade, o dia e a hora aparecem aqui.</p>'}</section>`;
  if (depois) depois(el.querySelector('.sAviso'));
  if (e.data.some((x) => !x.vista_em)) sb.rpc('fin_entradas_vistas').then(() => {});

  const verde = (t, d) => `<div class="alert green"><b>${t}</b>${d}</div>`;
  const falha = (f, t) => { f.querySelectorAll('button').forEach((b) => { b.disabled = false; }); f.querySelector('.sMsg').innerHTML = `<div class="conv-erro">${esc(t)}</div>`; };
  const ocupar = (f) => { f.querySelectorAll('button').forEach((b) => { b.disabled = true; }); f.querySelector('.sMsg').innerHTML = '<div class="muted">Salvando…</div>'; };
  const chamar = async (dados) => { const { data, error } = await sb.functions.invoke('socio-acesso', { body: dados }); return !error && data?.ok ? '' : data?.erro || 'Não consegui concluir. Verifique a internet e tente de novo.'; };
  const guardarEmail = async (id, f) => {
    const email = f.elements.email.value.trim().toLowerCase(); if (email === (contato.get(id) || '')) return '';
    const { error } = email ? await sb.from('fin_contatos').upsert({ socio_id: id, email }) : await sb.from('fin_contatos').delete().eq('socio_id', id); return !error ? '' : error.code === '23514' ? 'Confira o e-mail.' : `Não consegui salvar o e-mail: ${error.message}`;
  };
  const criar = async (id, login, senha) => {
    const er = await chamar({ acao: 'criar', socio: id, login, senha }); if (er) return er;
    if (senha !== c.data[0]?.senha_padrao) await sb.from('fin_config').update({ senha_padrao: senha }).eq('id', 1); return '';
  };
  const mostrar = (n, login, senha) => { denovo(verde(`Acesso de ${esc(n)} pronto`, `Nome para entrar: <strong>${esc(login)}</strong><br>Senha: <strong>${esc(senha)}</strong><div class="row"><button class="primary p-peq sEnv" type="button">Enviar ao sócio</button></div>`),
    (v) => { v.querySelector('.sEnv').onclick = () => enviar(`*ARATAN · Acesso Sócio Investidor*\nSeu acesso está pronto.\n\nLink: ${LINK}\nNome para entrar: ${login}\nSenha: ${senha}\n\nAo entrar, troque por uma senha só sua.`); v.scrollIntoView({ block: 'center' }); }); };
  const repetido = (er) => (er.code === '23505' ? 'Já existe um sócio com este nome.' : er.message);

  const fl = el.querySelector('.fLemb'); if (fl) fl.onsubmit = async (ev) => {
    ev.preventDefault(); const q = fl.elements, tipo = q.tipo.value, chave = tipo ? limparPix(tipo, q.chave.value) : ''; if (!tipo && q.chave.value.trim()) return falha(fl, 'Escolha o tipo da chave Pix.'); if (tipo && !chave) return falha(fl, `Esta chave não é válida para ${TIPOS[tipo]}. Confira o que foi digitado.`); if (chave && !q.quem.value.trim()) return falha(fl, 'Escreva o nome de quem recebe o Pix.');
    ocupar(fl); const { error } = await sb.from('fin_config').update({ lembretes_ligados: q.liga.checked, pix_empresa_tipo: tipo, pix_empresa_chave: chave, pix_empresa_nome: q.quem.value.trim(), lembretes_depois: q.depois.checked }).eq('id', 1); if (error) return falha(fl, `Não consegui salvar: ${error.message}`); denovo(verde('Lembretes salvos', q.liga.checked ? 'O envio está ligado.' : 'O envio está desligado.'), (v) => v.scrollIntoView({ block: 'center' }));
  };
  const nv = el.querySelector('.sNovo').elements; let mexeu = false; nv.login.oninput = () => { mexeu = !!nv.login.value; }; nv.nome.oninput = () => { if (!mexeu) nv.login.value = curto(nv.nome.value); };
  el.querySelector('.sNovo').onsubmit = async (ev) => {
    ev.preventDefault(); const f = ev.target, n = f.elements.nome.value.trim(), login = f.elements.login.value.trim(), senha = f.elements.senha.value; if (!n) return falha(f, 'Escreva o nome.');
    ocupar(f); const { data, error } = await sb.from('fin_socios').insert({ nome: n, observacao: f.elements.obs.value.trim() }).select('id').single(); if (error) return falha(f, repetido(error));
    const em = await guardarEmail(data.id, f), er = await criar(data.id, login, senha);
    if (er) return denovo(`<div class="alert amber"><b>${esc(n)} foi cadastrado, mas ainda sem acesso</b>${esc(er)} Abra o cadastro abaixo e toque em "Criar acesso".</div>`, (v) => v.scrollIntoView({ block: 'center' }));
    if (em) await denovo(`<div class="alert amber"><b>${esc(n)} já tem acesso, mas o e-mail não foi salvo</b>${esc(em)}</div>`, (v) => v.scrollIntoView({ block: 'center' })); else mostrar(n, login, senha);
  };
  el.querySelectorAll('[data-s]').forEach((d) => {
    const x = s.data.find((y) => y.id === d.dataset.s), f1 = d.querySelector('.sDados'), f2 = d.querySelector('.sAcesso'), des = d.querySelector('.sDes'), exc = d.querySelector('.sExc');
    f1.onsubmit = async (ev) => { ev.preventDefault(); const n = f1.elements.nome.value.trim(); if (!n) return falha(f1, 'Escreva o nome.'); ocupar(f1); const { error } = await sb.from('fin_socios').update({ nome: n, observacao: f1.elements.obs.value.trim(), investidor: f1.elements.investidor.checked }).eq('id', x.id); if (error) return falha(f1, repetido(error)); const em = await guardarEmail(x.id, f1); if (em) return falha(f1, em); denovo(verde('Alterado', esc(n)), (v) => v.scrollIntoView({ block: 'center' })); };
    f2.onsubmit = async (ev) => { ev.preventDefault(); const login = f2.elements.login.value.trim(), senha = f2.elements.senha.value; ocupar(f2); const er = await criar(x.id, login, senha); if (er) return falha(f2, er); mostrar(x.nome, login, senha); };
    const duas = (b, t, fn) => { b.onclick = async () => { if (!b.dataset.sim) { b.dataset.sim = 1; b.textContent = t; return; } ocupar(f2); fn(); }; };
    if (des) duas(des, 'Toque de novo para desligar', async () => { const er = await chamar({ acao: 'desligar', socio: x.id }); if (er) return falha(f2, er); denovo(verde('Acesso desligado', `${esc(x.nome)} não entra mais na plataforma.`), (v) => v.scrollIntoView({ block: 'center' })); });
    duas(exc, 'Toque de novo para excluir', async () => { const { error } = await sb.from('fin_socios').delete().eq('id', x.id); if (error) return falha(f2, error.code === '23503' ? acesso.has(x.id) ? 'Este sócio tem acesso ao painel. Desligue o acesso antes de excluir.' : 'Este sócio tem lançamentos na contabilidade. Exclua ou corrija os lançamentos antes.' : error.message); denovo(verde('Sócio excluído', esc(x.nome)), (v) => v.scrollIntoView({ block: 'center' })); });
  });
}
