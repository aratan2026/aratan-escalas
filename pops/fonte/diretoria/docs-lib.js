// Copiado de aratan-registro/src/pops/documentos.js (mesma separação de artigos).
// Documentos (convenção, regimento do condomínio e Regulamento Interno da ARATAN):
// 1) na hora do envio, separa o texto em artigos (uma vez só);
// 2) na consulta, acha os artigos que tratam do assunto do relato (sem IA, sem custo).
import * as pdfjs from 'pdfjs-dist';

export const TIPOS_DOC = {
  convencao: 'Convenção do condomínio',
  regimento: 'Regimento interno do condomínio',
  regulamento: 'Regulamento Interno da ARATAN',
};

const RE_SECAO = /^\s*((?:CAP[ÍI]TULO|T[ÍI]TULO|SE[ÇC][ÃA]O|SUBSE[ÇC][ÃA]O)\s+[IVXLCDM\d]+[^\n]{0,140})/i;
const RE_ARTIGO = /(^|\n)\s*(Art(?:igo)?\.?\s*(\d+)\s*(?:[ºo°.])?(?:\s*-\s*[A-Z])?)(?=[\s.–:-])/gi;

/**
 * Recebe o texto de cada página e devolve os trechos: [{ ordem, referencia, secao, texto }].
 * Se o documento não tiver "Art.", divide por parágrafos (cerca de 900 caracteres).
 */
export function dividirEmTrechos(paginas) {
  // Marca o início de cada página para saber em que página está cada artigo.
  const partes = []; let pos = 0; const inicioPag = [];
  paginas.forEach((p, i) => { inicioPag.push([pos, i + 1]); const t = `${p}\n`; partes.push(t); pos += t.length; });
  const texto = partes.join('');
  const paginaDe = (idx) => { let pg = 1; for (const [ini, n] of inicioPag) { if (ini <= idx) pg = n; else break; } return pg; };

  // Seções (capítulos/títulos) com a posição onde começam.
  const secoes = []; let off = 0;
  const linhas = texto.split('\n');
  linhas.forEach((ln, i) => {
    const m = ln.match(RE_SECAO);
    if (m) {
      let nome = m[1].trim();
      const prox = (linhas[i + 1] || '').trim();
      if (nome.split(/\s+/).length <= 3 && prox && prox === prox.toUpperCase() && prox.length < 120 && /[A-Z]/.test(prox)) nome += ` – ${prox}`;
      secoes.push([off, nome.replace(/\s+/g, ' ')]);
    }
    off += ln.length + 1;
  });
  const secaoDe = (idx) => { let s = ''; for (const [ini, nome] of secoes) { if (ini <= idx) s = nome; else break; } return s; };

  const marcas = [];
  let m; RE_ARTIGO.lastIndex = 0;
  while ((m = RE_ARTIGO.exec(texto))) marcas.push({ idx: m.index + m[1].length, num: m[3] });

  const limpar = (s) => s.replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').replace(/ ?\n ?/g, '\n').trim();
  const trechos = [];
  if (marcas.length >= 3) {
    marcas.forEach((mk, i) => {
      const fim = i + 1 < marcas.length ? marcas[i + 1].idx : texto.length;
      let corpo = limpar(texto.slice(mk.idx, fim));
      // Tira um título de capítulo que tenha ficado no fim do artigo.
      corpo = corpo.replace(/\n(?:CAP[ÍI]TULO|T[ÍI]TULO|SE[ÇC][ÃA]O)\s+[IVXLCDM\d]+[\s\S]*$/i, '').trim();
      if (corpo.length < 15) return;
      trechos.push({ ordem: trechos.length + 1, referencia: `Art. ${mk.num} (pág. ${paginaDe(mk.idx)})`, secao: secaoDe(mk.idx), texto: corpo.slice(0, 6000) });
    });
  } else {
    let buf = ''; let ini = 0; let cursor = 0;
    for (const par of texto.split(/\n\s*\n|\n(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9])/)) {
      if (!buf) ini = cursor;
      buf += (buf ? '\n' : '') + par;
      cursor += par.length + 1;
      if (buf.length > 900) { trechos.push({ ordem: trechos.length + 1, referencia: `Trecho ${trechos.length + 1} (pág. ${paginaDe(ini)})`, secao: secaoDe(ini), texto: limpar(buf) }); buf = ''; }
    }
    if (limpar(buf).length > 15) trechos.push({ ordem: trechos.length + 1, referencia: `Trecho ${trechos.length + 1} (pág. ${paginaDe(ini)})`, secao: secaoDe(ini), texto: limpar(buf) });
  }
  return trechos;
}

/** Lê o PDF no próprio navegador (pdf.js). Devolve o texto de cada página. */
export async function lerPdf(arquivo, aoProgredir) {
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('./pdf.worker.min.mjs', import.meta.url).href;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()) }).promise;
  const paginas = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const pg = await doc.getPage(i);
    const c = await pg.getTextContent();
    let t = '';
    for (const it of c.items) { t += it.str; t += it.hasEOL ? '\n' : (it.str && !it.str.endsWith(' ') ? ' ' : ''); }
    paginas.push(t);
    aoProgredir?.(i, doc.numPages);
  }
  return paginas;
}

/** O PDF parece escaneado (imagem, sem texto)? */
export const pareceEscaneado = (paginas) => paginas.join('').replace(/\s/g, '').length < paginas.length * 200;

