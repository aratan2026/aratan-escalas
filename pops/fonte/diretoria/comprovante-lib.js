// Lê o comprovante no próprio aparelho, sem custo e sem mandar o arquivo a outra empresa: PDF com pdf.js, foto ou print com Tesseract (pasta pops/ocr/).
// Só diz se o valor esperado está escrito no arquivo. Não prova que o dinheiro caiu na conta.
import * as pdfjs from 'pdfjs-dist';
import { lerPdf } from './docs-lib.js';
const OCR = new URL('./ocr/', import.meta.url).href;

/** O valor (em centavos) aparece no texto? Aceita 1.234,56 e 1234,56; não aceita como pedaço de outro número. */
export function temValor(texto, centavos) {
  const [int, dec] = [String(Math.floor(centavos / 100)), String(centavos % 100).padStart(2, '0')], mil = int.replace(/\B(?=(\d{3})+$)/g, '\\.?');
  return new RegExp(`(^|[^\\d.,])${mil},${dec}(?!\\d)`).test(texto.replace(/(\d)\s*([.,])\s*(?=\d)/g, '$1$2'));
}

let carga;
const tesseract = () => (carga ||= new Promise((ok, erro) => { const s = document.createElement('script'); s.src = `${OCR}tesseract.min.js`; s.onload = () => ok(window.Tesseract); s.onerror = () => { carga = null; s.remove(); erro(new Error('leitor')); }; document.head.append(s); }));
async function lerImagem(tela) {
  const T = await tesseract(), w = await T.createWorker('por', 1, { workerPath: `${OCR}worker.min.js`, corePath: `${OCR}tesseract-core-simd-lstm.wasm.js`, langPath: OCR.slice(0, -1), errorHandler: () => {} });
  try { return (await w.recognize(tela)).data.text; } finally { w.terminate(); }
}
function tela(w, h, max = 2000) { const k = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); return c; }
async function texto(arq) {
  if (arq.type === 'application/pdf') {
    const t = (await lerPdf(arq)).join('\n'); if (t.replace(/\s/g, '').length > 40) return t;
    const pg = await (await pdfjs.getDocument({ data: new Uint8Array(await arq.arrayBuffer()) }).promise).getPage(1), v = pg.getViewport({ scale: 2 }), c = tela(v.width, v.height, Infinity);   // PDF que é só uma imagem
    await pg.render({ canvasContext: c.getContext('2d'), viewport: v }).promise; return lerImagem(c);
  }
  const url = URL.createObjectURL(arq);
  try { const i = new Image(); i.src = url; await i.decode(); const c = tela(i.naturalWidth, i.naturalHeight); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); return await lerImagem(c); } finally { URL.revokeObjectURL(url); }
}
/** 'achou', 'nao' (leu e o valor não está lá) ou 'ilegivel' (não deu para ler, ou demorou demais). */
export async function conferir(arq, centavos, prazo = 45e3) {
  try {
    const t = await Promise.race([texto(arq), new Promise((_, e) => setTimeout(() => e(new Error('demorou')), prazo))]);
    return temValor(t, centavos) ? 'achou' : /\d,\d\d/.test(t) ? 'nao' : 'ilegivel';
  } catch { return 'ilegivel'; }
}
