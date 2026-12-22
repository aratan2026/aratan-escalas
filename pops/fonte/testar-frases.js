// Uso: node pops/fonte/testar-frases.js
const fs = require("fs"), path = require("path"), assert = require("assert");
const { FRASES, fraseDoDia } = new Function(fs.readFileSync(path.join(__dirname, "frases.js"), "utf8") + "; return { FRASES, fraseDoDia };")();
const textos = FRASES.map(f => Array.isArray(f) ? f[0] : f), t0 = Date.parse("2026-12-22T12:00:00-03:00");
assert(textos.length >= 100, "menos de 100 frases");
assert.strictEqual(new Set(textos.map(t => t.toLowerCase())).size, textos.length, "frase repetida");
assert(textos.every(t => t.length <= 130), "frase longa demais para o celular");
const ciclo = textos.map((_, i) => fraseDoDia(t0 + i * 864e5).texto);
assert.strictEqual(new Set(ciclo).size, textos.length, "repete antes de passar por todas");
assert.strictEqual(fraseDoDia("2026-12-22T00:01:00-03:00").texto, fraseDoDia("2026-12-22T23:59:00-03:00").texto, "mudou no meio do dia");
assert.notStrictEqual(fraseDoDia("2026-12-22T23:59:00-03:00").texto, fraseDoDia("2026-12-23T00:01:00-03:00").texto, "não mudou à meia-noite de Brasília");
console.log(`${textos.length} frases (${FRASES.filter(Array.isArray).length} com autor), sem repetir em ${textos.length} dias. Próximas:`); ciclo.slice(0, 8).forEach(t => console.log("- " + t));
