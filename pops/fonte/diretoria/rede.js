// Painel sem internet. O que foi lido com conexão fica guardado no aparelho e reaparece quando a rede falha; as fotos esperam aqui para subir.
// Tudo isto é apagado ao sair da diretoria, menos o que ainda não foi enviado.
const SESSAO = 'aratan-pops-diretoria', CONF = 'ara_dir_conf';
// Funções do banco que só leem: a resposta pode ser guardada. As outras nunca são repetidas do aparelho.
const LEITURA = new Set(['is_admin', 'fin_leitor']);

function bd() {
  return new Promise((ok, falha) => {
    const r = indexedDB.open('aratan-diretoria', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('lidos'); r.result.createObjectStore('fotos', { keyPath: 'c' }); };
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

export async function buscar(url, o = {}) {
  const u = new URL(typeof url === 'string' ? url : url.url), metodo = (o.method || 'GET').toUpperCase(), rpc = u.pathname.split('/rest/v1/rpc/')[1];
  if (!u.pathname.startsWith('/rest/v1/')) return fetch(url, o);
  const le = metodo === 'GET' || (metodo === 'POST' && LEITURA.has(rpc)), chave = `${metodo} ${u.pathname}${u.search} ${new Headers(o.headers).get('accept') || ''} ${le && o.body ? o.body : ''}`;
  try {
    if (semInternet()) throw 0;
    const corte = new AbortController(), t = setTimeout(() => corte.abort(), le ? 10000 : 25000); let r, texto;
    try { r = await fetch(url, { ...o, signal: o.signal || corte.signal }); if (le && r.ok) texto = await r.clone().text(); } finally { clearTimeout(t); }
    if (texto !== undefined) { if (antigo) { antigo = null; avisar(); } noAparelho('lidos', 'readwrite', (l) => l.put({ em: Date.now(), texto, tipo: r.headers.get('content-type'), faixa: r.headers.get('content-range') }, chave)).catch(() => {}); }
    return r;
  } catch (e) {
    const c = le && await noAparelho('lidos', 'readonly', (l) => l.get(chave)).catch(() => null);
    if (c) { if (!antigo || c.em < antigo) { antigo = c.em; avisar(); } return new Response(c.texto, { status: 200, headers: { 'content-type': c.tipo || 'application/json', ...(c.faixa ? { 'content-range': c.faixa } : {}) } }); }
    throw Object.assign(new Error(le ? 'esta tela ainda não foi aberta com conexão neste aparelho.' : 'esta alteração precisa de conexão. Tente de novo quando a internet voltar.'), { name: 'Sem internet' });
  }
}

// O acesso vence a cada hora e só se renova com internet. Sem ela, vale o acesso que já estava aberto neste aparelho.
const guardada = () => { try { const s = JSON.parse(localStorage.getItem(SESSAO)); return s?.user ? s : null; } catch { return null; } };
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
