// Os testes das outras funções rodam com a trava "só POPs" desligada, como o banco responde depois de destravar. A trava tem o seu próprio teste: teste-so-pops.cjs.
const pw = require('playwright'), abrir = pw.chromium.launch.bind(pw.chromium);
module.exports = { chromium: { launch: async (o) => { const b = await abrir(o), novo = b.newContext.bind(b); b.newContext = async (c) => { const ctx = await novo(c); await ctx.addInitScript(() => { try { localStorage.setItem('ara_so_pops', '0'); } catch { /* página sem armazenamento */ } }); return ctx; }; return b; } } };
