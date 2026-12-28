// Visitas do Solutions sem internet: o que foi feito fica no aparelho e sobe sozinho quando a conexão volta.
// Respostas: localStorage ara_sol_<visita>, gravadas a cada toque. Perguntas novas: ara_solp_<id>. Fotos: banco do aparelho (rede.js), com ara_solf = quantas faltam.
// Repetir um envio não duplica nada: a visita, a pergunta e a foto já nascem com o código definitivo.
import { noAparelho, semInternet, prazo } from './rede.js';

const chave = (id) => `ara_sol_${id}`, NOVAP = 'ara_solp_', FALTAM = 'ara_solf';
const ler = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const chaves = (inicio) => Object.keys(localStorage).filter((k) => k.startsWith(inicio));
export const CAMPOS = ['condominio', 'endereco', 'sindico', 'contato', 'responsavel', 'data_visita', 'resumo', 'conclusao', 'respostas', 'melhorias', 'concluida_em'];
export const guardado = (id) => ler(chave(id));
export const guardar = (id, v) => { try { if (v) localStorage.setItem(chave(id), JSON.stringify(v)); else localStorage.removeItem(chave(id)); return true; } catch { return false; } };
export const retrato = (v) => ({ id: v.id, ...(v.nova ? { nova: true } : {}), ...Object.fromEntries(CAMPOS.map((k) => [k, v[k] ?? null])) });
export const visitasNovas = () => chaves('ara_sol_').map(ler).filter((g) => g?.nova);
export const perguntasNovas = () => chaves(NOVAP).map(ler).filter(Boolean);
export const guardarPergunta = (p) => localStorage.setItem(NOVAP + p.id, JSON.stringify(p));

// true quando o banco confirmou.
export async function enviarVisita(sb, v) {
  const corpo = Object.fromEntries(CAMPOS.filter((k) => k in v).map((k) => [k, v[k]])); corpo.atualizado_em = new Date().toISOString();
  if (corpo.melhorias == null) delete corpo.melhorias;
  const t = sb.from('sol_visitas'), { data, error } = await (v.nova ? t.upsert({ id: v.id, ...corpo }) : t.update(corpo).eq('id', v.id)).select('id');
  return !error && data?.length === 1;
}

// ---------- Fotos ----------
let porVisita = {}; const enderecosLocais = new Map(), pasta = (sb) => sb.storage.from('documentos');
export const fotosFaltam = (visita) => porVisita[visita] || 0;
async function contar() {
  const fs = (await noAparelho('fotos', 'readonly', (l) => l.getAll())).filter((f) => f.estado !== 'ok'); porVisita = {};
  fs.forEach((f) => { if (f.estado === 'falta') porVisita[f.visita] = (porVisita[f.visita] || 0) + 1; });
  if (fs.length) localStorage.setItem(FALTAM, fs.length); else localStorage.removeItem(FALTAM);
  window.dispatchEvent(new Event('sol-envio')); return fs;
}
// Guarda no aparelho. Se ele não deixar (sem espaço), tenta subir na hora. Dá erro só quando nenhum dos dois funcionou.
export async function guardarFoto(sb, visita, c, blob) {
  try { await noAparelho('fotos', 'readwrite', por({ c, visita, dados: await blob.arrayBuffer(), estado: 'falta', em: Date.now() })); await contar(); }
  catch { const { error } = await pasta(sb).upload(c, blob, { contentType: 'image/jpeg', upsert: true }); if (error) throw new Error('espaco'); }
}
const por = (f) => (l) => l.put(f);
export async function apagarFotos(sb, cs) {
  for (const c of cs) { enderecosLocais.delete(c); await noAparelho('fotos', 'readwrite', por({ c, estado: 'apagar' })).catch(() => pasta(sb).remove([c])); }
  await contar().catch(() => {}); sincronizar(sb);
}
export async function enderecos(sb, caminhos) {
  const m = new Map();
  for (const c of caminhos) {
    if (!enderecosLocais.has(c)) { const f = await noAparelho('fotos', 'readonly', (l) => l.get(c)).catch(() => null); if (f?.dados) enderecosLocais.set(c, URL.createObjectURL(new Blob([f.dados], { type: 'image/jpeg' }))); }
    if (enderecosLocais.has(c)) m.set(c, enderecosLocais.get(c));
  }
  const resto = caminhos.filter((c) => !m.has(c));
  if (resto.length && !semInternet()) { const r = await prazo(pasta(sb).createSignedUrls(resto, 3600), 12000, {}).catch(() => ({})); (r.data || []).filter((x) => x.signedUrl).forEach((x) => m.set(x.path, x.signedUrl)); }
  return m;
}

// ---------- Envio ----------
let aberta = null, rodando = null, ligado = false;
export const visitaAberta = (id, el) => { aberta = id && { id, el }; };   // a visita na tela se grava sozinha
export const temPendencia = () => chaves('ara_sol').length > 0;
async function enviarTudo(sb) {
  for (const p of perguntasNovas()) { const { error } = await sb.from('sol_perguntas').upsert(p).select('id'); if (!error) localStorage.removeItem(NOVAP + p.id); }
  for (const k of chaves('ara_sol_')) {
    const antes = localStorage.getItem(k), g = ler(k); if (!g) continue; g.id ||= k.slice(8);
    if (aberta?.id === g.id && aberta.el.isConnected) continue;
    if (await enviarVisita(sb, g) && localStorage.getItem(k) === antes) localStorage.removeItem(k);
  }
  for (const f of await contar()) {
    if (f.estado === 'apagar') { const { error } = await pasta(sb).remove([f.c]); if (!error) await noAparelho('fotos', 'readwrite', (l) => l.delete(f.c)); continue; }
    const { error } = await prazo(pasta(sb).upload(f.c, new Blob([f.dados], { type: 'image/jpeg' }), { contentType: 'image/jpeg', upsert: true }), 60000, { error: true }); if (error) break;
    // Se foi apagada enquanto subia, continua marcada para apagar.
    const agora = await noAparelho('fotos', 'readonly', (l) => l.get(f.c)); if (agora?.estado === 'falta') await noAparelho('fotos', 'readwrite', por({ ...f, estado: 'ok' })); await contar();
  }
  // As já enviadas ficam 30 dias no aparelho, para abrir a visita e o relatório sem internet.
  const velhas = (await noAparelho('fotos', 'readonly', (l) => l.getAll())).filter((f) => f.estado === 'ok' && f.em < Date.now() - 30 * 864e5); for (const f of velhas) await noAparelho('fotos', 'readwrite', (l) => l.delete(f.c));
}
let outra = false;
export function sincronizar(sb) {
  if (semInternet() || !temPendencia()) return rodando || Promise.resolve();
  if (rodando) { outra = true; return rodando; }
  rodando = enviarTudo(sb).catch(() => {}).then(() => contar()).catch(() => {}).finally(() => { rodando = null; if (outra) { outra = false; sincronizar(sb); } });
  return rodando;
}
export function ligarFila(sb) {
  if (ligado) return; ligado = true;
  window.addEventListener('online', () => sincronizar(sb)); document.addEventListener('visibilitychange', () => { if (!document.hidden) sincronizar(sb); });
  setInterval(() => sincronizar(sb), 20000); contar().catch(() => {}); sincronizar(sb);
}
