// Código "copia e cola" do Pix (BR Code do Banco Central), com o valor já preenchido. A chave vem do banco: nunca fica aqui, porque o repositório é público.
const campo = (id, v) => `${id}${String(v.length).padStart(2, "0")}${v}`;
const puro = (t, n) => String(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 .-]/g, " ").replace(/\s+/g, " ").trim().slice(0, n).trim();
export function crc16(t) { let c = 0xffff; for (const x of t) { c ^= x.charCodeAt(0) << 8; for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff; } return c.toString(16).toUpperCase().padStart(4, "0"); }
export function brcode({ chave, nome, valor, cidade = "BRASIL" }) {
  const t = campo("00", "01") + campo("26", campo("00", "br.gov.bcb.pix") + campo("01", chave)) + campo("52", "0000") + campo("53", "986") + (valor ? campo("54", Number(valor).toFixed(2)) : "") + campo("58", "BR") + campo("59", puro(nome, 25) || "RECEBEDOR") + campo("60", puro(cidade, 15)) + campo("62", campo("05", "***")) + "6304";
  return t + crc16(t);
}
