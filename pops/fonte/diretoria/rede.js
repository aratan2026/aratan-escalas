// Painel sem internet. O que foi lido com conexão fica guardado no aparelho e reaparece quando a rede falha; as fotos esperam aqui para subir.
// Tudo isto é apagado ao sair da diretoria, menos o que ainda não foi enviado.
import { preparar, guardar as guardarAlteracao, somar, enviarAlteracoes, pendentes } from './alteracoes.js';
const SESSAO = 'aratan-pops-diretoria', CONF = 'ara_dir_conf';
// Funções do banco que só leem: a resposta pode ser guardada. As outras nunca são repetidas do aparelho.
const LEITURA = new Set(['is_admin', 'fin_leitor', 'fin_condominios', 'fin_drive_estado', 'fin_lembretes_estado', 'leitura_comprovante', 'leitura_consultar', 'leitura_estado', 'ponto_consultar', 'ponto_ler_regras', 'ponto_listar_colaboradores', 'pops_codigo_definido', 'pops_leituras_consultar', 'pops_minhas_regras', 'pops_textos_ler', 'prova_painel']);
// Chamadas de arrumação: a tela não depende delas, então não vale esperar uma rede ruim.
const RAPIDAS = new Set(['fin_gerar_recorrentes', 'fin_entrar', 'fin_entradas_vistas', 'push_ativar']);

function bd() {
  return new Promise((ok, falha) => {
    const r = indexedDB.open('aratan-diretoria', 2);
    r.onupgradeneeded = () => { const tem = r.result.objectStoreNames, criar = (n, o) => tem.contains(n) || r.result.createObjectStore(n, o); criar('lidos'); criar('fotos', { keyPath: 'c' }); criar('fila', { keyPath: 'n', autoIncrement: true }); };
    r.onsuccess = () => ok(r.result); r.onerror = () => falha(r.error);
  });
}
// Só devolve depois que a gravação terminou de verdade no aparelho.
export async function noAparelho(loja, modo, f) {
  const b = await bd();
  try { return await new Promise((ok, falha) => { const t = b.transaction(loja, modo), q = f(t.objectStore(loja)); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => falha(t.error); }); }
  finally { b.close(); }
}

export const semInternet = () => navigator.onLine === false;
export const prazo = (p, ms, senao) => { let t; return Promise.race([p, new Promise((ok) => { t = setTimeout(() => ok(typeof senao === 'function' ? senao() : senao), ms); })]).finally(() => clearTimeout(t)); };

let antigo = null;   // hora da cópia mais velha mostrada na tela; nulo = tudo veio do banco
export const copiaDe = () => antigo;
const avisar = () => window.dispatchEvent(new Event('dir-rede'));

const recente = (d) => d && Date.parse(d) > Date.now() - 2 * 864e5;
// Telas de período ("últimos 7 dias") mudam de pedido a cada dia: sem internet, vale a última cópia do mesmo tamanho de período, se for da última semana.
function periodo(chave, corpo) {
  try { const c = JSON.parse(corpo); if (!c.p_de || !c.p_ate) return null; const { p_de, p_ate, ...resto } = c; return { ate: p_ate, k: `ultimo ${chave.split(' {')[0]} ${Math.round((Date.parse(p_ate) - Date.parse(p_de)) / 864e5)} ${JSON.stringify(resto)}` }; } catch { return null; }
}
async function copiaGuardada(chave, per) {
  const ler = (k) => noAparelho('lidos', 'readonly', (l) => l.get(k)).catch(() => null), c = await ler(chave); if (c || !per) return c;
  const u = await ler(per.k); return u && Date.parse(per.ate) - Date.parse(u.ate) <= 7 * 864e5 ? ler(u.chave) : null;
}
const resposta = (texto, tipo, faixa, status = 200) => new Response(texto, { status, headers: { 'content-type': tipo || 'application/json', ...(faixa ? { 'content-range': faixa } : {}) } });
export async function buscar(url, o = {}) {
  const u = new URL(typeof url === 'string' ? url : url.url), metodo = (o.method || 'GET').toUpperCase(), rpc = u.pathname.split('/rest/v1/rpc/')[1], banco = u.pathname.startsWith('/rest/v1/');
  if (!banco && !(metodo === 'POST' && u.pathname.startsWith('/storage/v1/object/documentos/financeiro/'))) return fetch(url, o);
  const cab = new Headers(o.headers), um = (cab.get('accept') || '').includes('vnd.pgrst.object');
  const le = banco && (metodo === 'GET' || (metodo === 'POST' && LEITURA.has(rpc))), chave = `${quemSou()} ${metodo} ${u.pathname}${u.search} ${cab.get('accept') || ''} ${le && o.body ? o.body : ''}`, per = le && rpc && periodo(chave, o.body);
  const alt = le ? null : await preparar(u, metodo, rpc, o); if (alt?.corpo) { url = alt.url; o = { ...o, body: alt.corpo }; }
  let tentado = false;
  try {
    if (semInternet()) throw 0;
    if (alt) { await enviarAlteracoes(); if (pendentes()) throw 0; }   // primeiro o que já esperava, para manter a ordem
    const corte = new AbortController(), t = setTimeout(() => corte.abort(), le ? 10000 : RAPIDAS.has(rpc) ? 6000 : alt?.item.arquivo ? 60000 : 25000); let r, texto; tentado = true;
    try { r = await fetch(url, { ...o, signal: o.signal || corte.signal }); if (le && r.ok) texto = await r.clone().text(); } finally { clearTimeout(t); }
    if (texto === undefined) return r;
    if (u.pathname === '/rest/v1/fin_recebedores') return r;   // chave Pix não fica guardada no aparelho
    if (antigo) { antigo = null; avisar(); }
    const em = Date.now(); noAparelho('lidos', 'readwrite', (l) => { if (per && recente(per.ate)) l.put({ em, ate: per.ate, chave }, per.k); return l.put({ em, texto, tipo: r.headers.get('content-type'), faixa: r.headers.get('content-range') }, chave); }).catch(() => {});
    if (metodo !== 'GET') return r;
    const junto = await somar(u, texto, um); return junto === texto ? r : resposta(junto, r.headers.get('content-type'), null);
  } catch (e) {
    const c = le && await copiaGuardada(chave, per);
    if (c) { if (!antigo || c.em < antigo) { antigo = c.em; avisar(); } return resposta(metodo === 'GET' ? await somar(u, c.texto, um) : c.texto, c.tipo, c.faixa); }
    if (alt) {
      try { await guardarAlteracao(alt.item, alt.item.id && await linhaVista(alt.item), tentado); } catch { throw Object.assign(new Error('o aparelho está sem espaço para guardar esta alteração.'), { name: 'Sem internet' }); }
      if (alt.item.arquivo) return resposta(JSON.stringify({ Key: `documentos/${alt.item.arquivo}`, Id: '' }));
      const volta = /return=representation/.test(cab.get('prefer') || '') && alt.item.linhas; return volta ? resposta(JSON.stringify(um ? volta[0] : volta), 'application/json', null, 201) : new Response(null, { status: 204 });
    }
    throw Object.assign(new Error(le ? 'esta tela ainda não foi aberta com conexão neste aparelho.' : 'esta alteração precisa de conexão. Tente de novo quando a internet voltar.'), { name: 'Sem internet' });
  }
}
// A linha como estava na última cópia do aparelho.
async function linhaVista({ tabela, id }) {
  const b = await noAparelho('lidos', 'readonly', (l) => l.getAll()).catch(() => []), ks = await noAparelho('lidos', 'readonly', (l) => l.getAllKeys()).catch(() => []); let melhor = null;
  ks.forEach((k, i) => { if (!k.startsWith(`${quemSou()} GET /rest/v1/${tabela}?`) || !b[i].texto || (melhor && b[i].em < melhor.em)) return; const x = JSON.parse(b[i].texto); const l = Array.isArray(x) && x.find((y) => y.id === id); if (l) melhor = { em: b[i].em, l }; });
  return melhor?.l;
}
// Cópias com mais de 60 dias não servem mais.
export async function limparVelhas() {
  const ks = await noAparelho('lidos', 'readonly', (l) => l.getAllKeys()), vs = await noAparelho('lidos', 'readonly', (l) => l.getAll()), velhas = ks.filter((k, i) => vs[i].em < Date.now() - 60 * 864e5);
  if (velhas.length) await noAparelho('lidos', 'readwrite', (l) => { velhas.forEach((k) => l.delete(k)); });
}

// O acesso vence a cada hora e só se renova com internet. Sem ela, vale o acesso que já estava aberto neste aparelho.
const guardada = () => { try { const s = JSON.parse(localStorage.getItem(SESSAO)); return s?.user ? s : null; } catch { return null; } };
export const quemSou = () => guardada()?.user.id || '';
export function sessaoSemRede(sb) {
  const pedir = sb.auth.getSession.bind(sb.auth), local = () => ({ data: { session: guardada() }, error: null });
  sb.auth.getSession = async () => {
    if (semInternet()) return local();
    const r = await prazo(pedir(), 8000, local);
    return r.error && !r.data.session && r.error.name === 'AuthRetryableFetchError' ? local() : r;
  };
}

// Senha conferida no próprio aparelho, só para destravar a tela sem internet. Fica guardado um resumo que não dá para desfazer, nunca a senha.
const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))), bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function resumo(senha, sal) { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveBits']); return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: 600000 }, k, 256)); }
export async function lembrarSenha(email, senha) { try { const sal = crypto.getRandomValues(new Uint8Array(16)); localStorage.setItem(CONF, JSON.stringify({ email, sal: b64(sal), h: await resumo(senha, sal) })); } catch { /* sem isto, só não destrava sem internet */ } }
// true, false ou null (este aparelho ainda não tem como conferir).
export async function conferirSenha(email, senha) { try { const c = JSON.parse(localStorage.getItem(CONF)); return c?.email === email ? await resumo(senha, bytes(c.sal)) === c.h : null; } catch { return null; } }

export async function esquecer() { antigo = null; localStorage.removeItem(CONF); await noAparelho('lidos', 'readwrite', (l) => l.clear()).catch(() => {}); }
