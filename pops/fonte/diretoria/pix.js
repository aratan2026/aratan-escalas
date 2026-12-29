// Chave Pix: confere se o que foi digitado tem o formato certo. Não consulta o banco: quem confirma o nome é o aplicativo do banco, na hora de pagar.
export const TIPOS = { cpf: 'CPF', cnpj: 'CNPJ', celular: 'Celular', email: 'E-mail', aleatoria: 'Chave aleatória' };
// Dígitos verificadores do CPF e do CNPJ. O CNPJ novo aceita letras: cada caractere vale o código dele menos 48.
const digito = (t, max) => { let p = 2, s = 0; for (let i = t.length - 1; i >= 0; i--) { s += (t.charCodeAt(i) - 48) * p; p = p === max ? 2 : p + 1; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
const confere = (t, n, max) => { const b = t.slice(0, n), d1 = digito(b, max), d2 = digito(b + d1, max); return !/^(.)\1+$/.test(t) && t.slice(n) === `${d1}${d2}`; };
/** Devolve a chave limpa, do jeito que o banco aceita, ou '' se estiver errada. */
export function limparPix(tipo, texto) {
  const t = String(texto).trim(), n = t.replace(/\D/g, '');
  if (tipo === 'cpf') return /^[\d.\-\s]+$/.test(t) && n.length === 11 && confere(n, 9, 12) ? n : '';
  if (tipo === 'cnpj') { const c = t.replace(/[.\-/\s]/g, '').toUpperCase(); return /^[0-9A-Z]{12}\d\d$/.test(c) && confere(c, 12, 9) ? c : ''; }
  if (tipo === 'celular') { const c = /^\+/.test(t) || n.length === 13 ? n.replace(/^55/, '') : n.replace(/^0/, ''); return /^[1-9]\d9\d{8}$/.test(c) ? `+55${c}` : ''; }
  if (tipo === 'email') return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t) && t.length <= 77 ? t.toLowerCase() : '';
  if (tipo === 'aleatoria') return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(t) ? t.toLowerCase() : '';
  return '';
}
export const mostrarPix = (tipo, c) => (tipo === 'cpf' ? c.replace(/(\d{3})(\d{3})(\d{3})(\d\d)/, '$1.$2.$3-$4') : tipo === 'cnpj' ? c.replace(/(.{2})(.{3})(.{3})(.{4})(.{2})/, '$1.$2.$3/$4-$5') : tipo === 'celular' ? c.replace(/^\+55(\d\d)(\d{5})(\d{4})$/, '($1) $2-$3') : c);
