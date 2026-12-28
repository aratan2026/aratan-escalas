// Alterações feitas sem internet (lançamentos, contas de todo mês, profissionais, condomínios e comprovantes): esperam no aparelho e sobem sozinhas, na ordem.
// Cada linha já nasce com o código definitivo, então repetir um envio não duplica nada. O que o banco recusar fica guardado e aparece na tela, com o motivo.
import { noAparelho, semInternet, quemSou, copiaDe } from './rede.js';

// Só o que pode ser conferido depois. Senha, acesso de sócio, colaborador e textos precisam da resposta do banco na hora.
const TABELAS = {
  fin_lancamentos: { nome: (x) => `Lançamento "${x.descricao || ''}"`, padrao: { reserva: false } },
  fin_recorrentes: { nome: (x) => `Conta de todo mês "${x.descricao || ''}"`, padrao: { gerada_ate: null, ativa: true, socios: [] } },
  prof_profissionais: { nome: (x) => `Profissional ${x.nome || ''}`, padrao: { ativo: true } },
  condominios: { nome: (x) => `Condomínio ${x.nome || ''}`, padrao: { ativo: true, endereco: null, latitude: null, longitude: null, raio_m: 300 } },
};
const RPCS = { fin_enviar_comprovante: 'Comprovante enviado', fin_comprovante_visto: 'Comprovante conferido' };
const ARQUIVO = '/storage/v1/object/documentos/financeiro/';
const hoje = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const avisar = () => window.dispatchEvent(new Event('dir-rede'));

let fila = null, cli = null, rodando = null;   // fila: o que falta enviar, de quem está usando
async function carregar() { const eu = quemSou(); fila = (await noAparelho('fila', 'readonly', (l) => l.getAll()).catch(() => [])).filter((x) => x.uid === eu); return fila; }
export const pendentes = () => (fila || []).filter((x) => !x.recusado).length;
export const recusadas = () => (fila || []).filter((x) => x.recusado);
export async function descartar(n) { await noAparelho('fila', 'readwrite', (l) => l.delete(n)); await carregar(); await contar().catch(() => {}); avisar(); }
const CONTA = 'ara_dir_fila';   // só para a tela de entrada avisar, sem abrir o banco do aparelho
export const temAlteracao = () => Number(localStorage.getItem(CONTA)) > 0;
async function contar() { const n = (await noAparelho('fila', 'readonly', (l) => l.count())) || 0; if (n) localStorage.setItem(CONTA, n); else localStorage.removeItem(CONTA); }

// ---------- Leitura: soma ao que veio do banco (ou da cópia) o que ainda não subiu ----------
const minhas = (t) => fila.filter((x) => !x.recusado && (x.tabela === t || (t === 'fin_lancamentos' && x.rpc === 'fin_enviar_comprovante') || (t === 'fin_comprovantes' && x.rpc === 'fin_comprovante_visto')));
export async function somar(u, texto, um) {
  const t = u.pathname.slice(9); if (!TABELAS[t] && t !== 'fin_comprovantes') return texto;
  const ops = (fila || await carregar()) && minhas(t); if (!ops.length || um) return texto;
  let xs = JSON.parse(texto); if (!Array.isArray(xs)) return texto; const p = u.searchParams, seguinte = Number(p.get('offset')) > 0;
  for (const o of ops) {
    if (o.acao === 'POST') { if (!seguinte) o.linhas.forEach((l) => { if (!xs.some((x) => x.id === l.id)) xs.push({ ...TABELAS[t].padrao, criado_em: o.em, ...l }); }); }
    else if (o.acao === 'PATCH') xs = xs.map((x) => (x.id === o.id ? { ...x, ...o.muda } : x));
    else if (o.acao === 'DELETE') xs = xs.filter((x) => x.id !== o.id);
    else if (t === 'fin_comprovantes') xs = xs.map((x) => (x.id === o.args.p_id ? { ...x, visto_em: o.em } : x));
    else xs = xs.map((x) => (x.id === o.args.p_lancamento ? { ...x, pago: true, data: o.dia, comprovante: o.args.p_caminho } : x));
  }
  for (const [k, v] of p) if (v === 'is.null') xs = xs.filter((x) => x[k] == null);
  const ordem = (p.get('order') || '').split(',').filter(Boolean).map((x) => x.split('.'));
  xs.sort((a, b) => { for (const [k, d] of ordem) { const r = typeof a[k] === 'string' && typeof b[k] === 'string' ? (k === 'nome' ? a[k].localeCompare(b[k], 'pt-BR') : a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0) : 0; if (r) return d === 'desc' ? -r : r; } return 0; });
  const cols = (p.get('select') || '*').split(',').map((c) => c.trim());
  return JSON.stringify(cols.includes('*') ? xs : xs.map((x) => Object.fromEntries(cols.map((c) => [c, x[c] ?? null]))));
}

// ---------- Escrita ----------
// Devolve o que será guardado se a rede falhar, ou nulo quando a alteração precisa de conexão. Também dá o código definitivo às linhas novas.
export async function preparar(u, metodo, rpc, o) {
  const t = u.pathname.slice(9), base = { uid: quemSou(), em: new Date().toISOString(), dia: hoje() };
  if (!base.uid) return null;
  if (metodo === 'POST' && u.pathname.startsWith(ARQUIVO)) {
    const f = o.body instanceof FormData ? o.body.get('') : o.body; if (!(f instanceof Blob)) return null;
    return { item: { ...base, arquivo: decodeURIComponent(u.pathname.slice('/storage/v1/object/documentos/'.length)), tipo: f.type, dados: await f.arrayBuffer() } };
  }
  if (rpc && RPCS[rpc]) return { item: { ...base, rpc, args: JSON.parse(o.body) } };
  if (rpc || !TABELAS[t]) return null;
  if (metodo === 'POST') {
    const corpo = JSON.parse(o.body), linhas = [].concat(corpo).map((l) => ({ id: crypto.randomUUID(), ...l })); if (u.searchParams.has('on_conflict')) return null;
    if (u.searchParams.has('columns') && !u.searchParams.get('columns').includes('"id"')) u.searchParams.set('columns', `"id",${u.searchParams.get('columns')}`);
    return { url: u.href, corpo: JSON.stringify(Array.isArray(corpo) ? linhas : linhas[0]), item: { ...base, tabela: t, acao: 'POST', linhas } };
  }
  const id = (u.searchParams.get('id') || '').match(/^eq\.(.+)$/)?.[1]; if (!id || !['PATCH', 'DELETE'].includes(metodo)) return null;
  return { item: { ...base, tabela: t, acao: metodo, id, ...(metodo === 'PATCH' ? { muda: JSON.parse(o.body) } : {}) } };
}
// "antes": a linha como a pessoa viu. Só vai o que ela mudou, para não desfazer o que outra pessoa alterou enquanto isso.
export async function guardar(item, antes, tentado) {
  await carregar();
  for (const x of fila.filter((y) => !y.recusado && y.tabela && y.tabela === item.tabela)) { const l = x.linhas?.find((y) => y.id === item.id) || (x.acao === 'PATCH' && x.id === item.id && x.muda); if (l) antes = { ...antes, ...l }; }
  if (item.acao === 'PATCH' && antes) { item.muda = Object.fromEntries(Object.entries(item.muda).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(antes[k]) && !(typeof v === 'number' && Number(antes[k]) === v))); }
  item.nome = item.tabela ? TABELAS[item.tabela].nome(item.linhas?.[0] || antes || {}) : item.rpc ? RPCS[item.rpc] : 'Arquivo do comprovante';
  if (tentado) item.tentado = true;
  await noAparelho('fila', 'readwrite', (l) => l.add(item)); await carregar(); await contar().catch(() => {}); avisar();
}

// Manda uma alteração. true = o banco recebeu (agora ou antes); texto = recusou; nulo = sem conexão, tenta depois.
async function mandar(x, token) {
  const h = { apikey: cli.supabaseKey, Authorization: `Bearer ${token}` }, json = { ...h, 'Content-Type': 'application/json' }, corte = new AbortController(), t = setTimeout(() => corte.abort(), 60000);
  try {
    const ir = (c, o) => fetch(cli.supabaseUrl + c, { ...o, signal: corte.signal });
    const r = await (x.arquivo ? ir(`/storage/v1/object/documentos/${x.arquivo.split('/').map(encodeURIComponent).join('/')}`, { method: 'POST', headers: { ...h, 'Content-Type': x.tipo }, body: x.dados })
      : x.rpc ? ir(`/rest/v1/rpc/${x.rpc}`, { method: 'POST', headers: json, body: JSON.stringify(x.args) })
      : x.acao === 'POST' ? ir(`/rest/v1/${x.tabela}?on_conflict=id`, { method: 'POST', headers: { ...json, Prefer: 'resolution=ignore-duplicates' }, body: JSON.stringify(x.linhas) })
      : x.acao === 'PATCH' && !Object.keys(x.muda).length ? { ok: true }
      : ir(`/rest/v1/${x.tabela}?id=eq.${x.id}`, { method: x.acao, headers: json, body: x.acao === 'PATCH' ? JSON.stringify(x.muda) : undefined }));
    if (r.ok) return true;
    const e = await r.json().catch(() => ({})), m = e.message || `Erro ${r.status}`;
    if (x.arquivo && /exists|duplicate/i.test(m + e.error)) return true;
    if (x.rpc && x.tentado && /já está paga/.test(m)) return true;
    if (r.status === 401 || r.status === 408 || r.status === 429 || r.status >= 500) return null;
    return e.code === '23505' ? 'já existe um cadastro igual.' : m;
  } catch { return null; } finally { clearTimeout(t); }
}
async function enviarTudo() {
  await carregar(); if (!pendentes()) return;
  const { data } = await cli.auth.getSession(), s = data.session; if (!s || semInternet()) return;
  for (const x of fila.filter((y) => !y.recusado && y.uid === s.user.id)) {
    const r = await mandar(x, s.access_token);
    if (r === true) await noAparelho('fila', 'readwrite', (l) => l.delete(x.n));
    else if (r) await noAparelho('fila', 'readwrite', (l) => l.put({ ...x, recusado: r }));
    else { await noAparelho('fila', 'readwrite', (l) => l.put({ ...x, tentado: true })); break; }
  }
  await carregar(); await contar(); avisar();
}
// Duas abas não enviam ao mesmo tempo.
export function enviarAlteracoes() {
  if (!cli || semInternet() || !temAlteracao()) return rodando || Promise.resolve();
  return rodando ||= (navigator.locks ? navigator.locks.request('dir-fila', enviarTudo) : enviarTudo()).catch(() => {}).finally(() => { rodando = null; });
}
let ligado = false;
export function ligarAlteracoes(sb) {
  cli = sb; if (ligado) return; ligado = true; carregar().then(avisar); sb.auth.onAuthStateChange(() => setTimeout(() => carregar().then(() => { avisar(); enviarAlteracoes(); })));
  window.addEventListener('online', enviarAlteracoes); document.addEventListener('visibilitychange', () => { if (!document.hidden) enviarAlteracoes(); });
  setInterval(enviarAlteracoes, 20000); enviarAlteracoes();
}

// ---------- Aviso no alto da tela ----------
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export function avisoRede(el, extra, deNovo) {
  const EV = ['dir-rede', 'online', 'offline'], pintar = () => {
    if (!el.isConnected) return EV.forEach((x) => window.removeEventListener(x, pintar));
    const c = copiaDe(), n = pendentes(), sem = semInternet(), espera = n ? `${n === 1 ? '1 alteração guardada' : `${n} alterações guardadas`} neste aparelho: ${n === 1 ? 'vai' : 'vão'} sozinha${n === 1 ? '' : 's'} quando a internet voltar.` : '';
    const h = c && new Date(c).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    const avisos = sem || c || n ? `<div class="alert amber" style="margin:0 0 12px"><b>${sem ? 'Sem internet' : c ? 'Mostrando a cópia do aparelho' : 'Falta enviar'}</b>${sem ? `${extra} ` : ''}${espera}${h ? ` O que aparece na tela é a cópia de ${h}.` : ''}${c && !sem ? '<div class="row"><button class="ghost rNovo" type="button">Atualizar agora</button></div>' : ''}</div>` : '';
    el.innerHTML = avisos + recusadas().map((x) => `<div class="alert red" style="margin:0 0 12px"><b>Uma alteração não foi aceita</b>${esc(x.nome)}, de ${new Date(x.em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}: ${esc(x.recusado)} Refaça na tela, se ainda precisar.<div class="row"><button class="ghost" type="button" data-desc="${x.n}">Entendi, tirar daqui</button></div></div>`).join('');
    el.querySelectorAll('[data-desc]').forEach((b) => { b.onclick = () => descartar(Number(b.dataset.desc)); }); const r = el.querySelector('.rNovo'); if (r) r.onclick = deNovo;
  };
  EV.forEach((x) => window.addEventListener(x, pintar)); pintar();
}
