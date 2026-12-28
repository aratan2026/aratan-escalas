// Fila do ponto sem internet. O mesmo código roda na página (index.html) e no service worker (ponto-fila.js, gerado pelo build.py).
// Cada ponto guardado tem uma chave única: mandar duas vezes não duplica (ponto_registrar_offline).
const FILA_TAG = "ponto-fila";
function filaBd(){
  return new Promise((ok, falha) => {
    const r = indexedDB.open("aratan-ponto", 1);
    r.onupgradeneeded = () => { r.result.createObjectStore("fila", { keyPath: "n", autoIncrement: true }); r.result.createObjectStore("meta"); };
    r.onsuccess = () => ok(r.result); r.onerror = () => falha(r.error);
  });
}
// Só devolve depois que a gravação terminou de verdade no aparelho.
async function filaOp(loja, modo, f){
  const bd = await filaBd();
  try { return await new Promise((ok, falha) => { const t = bd.transaction(loja, modo), q = f(t.objectStore(loja)); t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => falha(t.error); }); }
  finally { bd.close(); }
}
const filaLer = () => filaOp("fila", "readonly", l => l.getAll());
const filaGuardar = item => filaOp("fila", "readwrite", l => l.put(item));
const filaApagar = n => filaOp("fila", "readwrite", l => l.delete(n));
const filaMeta = k => filaOp("meta", "readonly", l => l.get(k));
const filaMetaGuardar = (k, v) => filaOp("meta", "readwrite", l => l.put(v, k));
// POP lido sem internet: cada ciente espera com a sua própria chave em "meta" ("ciente:..."), separado dos pontos.
const CIENTES = () => IDBKeyRange.bound("ciente:", "ciente:\uffff"), COPIAS = () => IDBKeyRange.bound("copia:", "copia:\uffff");
const cientesLer = () => filaOp("meta", "readonly", l => l.getAll(CIENTES()));
const cienteGuardar = c => filaMetaGuardar("ciente:" + c.chave, c);
const cienteApagar = c => filaOp("meta", "readwrite", l => l.delete("ciente:" + c.chave));
// POP lido no estudo (estudo.js): espera em "meta" ("lido:...") até o servidor receber.
const LIDOS = () => IDBKeyRange.bound("lido:", "lido:\uffff"), lidosLer = () => filaOp("meta", "readonly", l => l.getAll(LIDOS()));
// Vigia da hora do celular. Tempo só anda para a frente: se o relógio marca menos do que já marcou, a hora foi mudada. Fica guardado em "meta" e segue junto com o ponto,
// mesmo que a pessoa volte a hora ao certo antes do envio. "esperado" (só a página tem) é a hora pelo cronômetro interno, que não muda com o relógio.
const RELOGIO_FOLGA = 120000, relogioIso = ms => { try { return new Date(ms).toISOString(); } catch (e) { return null; } };
async function relogioVer(esperado, adiantou){
  const bd = await filaBd();
  try {
    return await new Promise((ok, falha) => {
      const t = bd.transaction("meta", "readwrite"), l = t.objectStore("meta"), q = l.get("vigia"); let mudou = false;
      q.onsuccess = () => {
        const agora = Date.now(), v = q.result || { visto: 0, saltos: [] }, antes = adiantou ? esperado : Math.max(v.visto, esperado || 0);
        mudou = adiantou || agora < antes - RELOGIO_FOLGA;
        if (mudou) v.saltos = [...v.saltos, { de: relogioIso(antes), para: relogioIso(agora) }].slice(-10);
        v.visto = mudou ? agora : Math.max(v.visto, agora); l.put(v, "vigia");
      };
      t.oncomplete = () => ok(mudou); t.onerror = t.onabort = () => falha(t.error);
    });
  } finally { bd.close(); }
}
const relogioSaltos = async () => ((await filaMeta("vigia")) || { saltos: [] }).saltos;
const filaFalta = i => !i.enviado && !i.invalido;

async function filaChamar(srv, fn, args){
  const c = new AbortController(), t = setTimeout(() => c.abort(), 15000);
  try {
    const r = await fetch(srv.url + "/rest/v1/rpc/" + fn, { method: "POST", headers: { apikey: srv.chave, "Content-Type": "application/json" }, body: JSON.stringify(args), signal: c.signal });
    const j = await r.json().catch(() => null);
    if (!r.ok) throw Object.assign(new Error((j && j.message) || "Erro " + r.status), { codigo: j && j.code });
    return j;
  } finally { clearTimeout(t); }
}

// Manda, em ordem, o que falta. Devolve { faltam, falhou }. O que não foi aceito continua guardado.
async function filaEnviarAgora(){
  const srv = await filaMeta("servidor"), acesso = await filaMeta("acesso"); let falhou = false;
  if (!srv) return { faltam: (await filaLer()).filter(filaFalta).length, falhou: true };
  try {
    const pontos = (await filaLer()).filter(filaFalta); let saltos = [];
    if (pontos.length) { await relogioVer(); saltos = await relogioSaltos(); }
    for (const i of pontos) {
      // O cronômetro desde o ponto só vale se a página ainda é a mesma em que ele foi feito.
      const passou = typeof RELOGIO !== "undefined" && i.pagina === RELOGIO.pagina ? { cron: performance.now() - i.cron, rel: Date.now() - new Date(i.dados.em) } : null;
      const dados = { ...i.dados, saltos, prova: !!i.dados.prova || !!passou && Math.abs(passou.rel - passou.cron) < RELOGIO_FOLGA };
      // Se a senha mudou depois do ponto, vale o acesso novo da mesma pessoa.
      const tokens = [...new Set([acesso && acesso.numero === i.numero ? acesso.token : i.token, i.token])];
      for (const token of tokens) {
        const r = await filaChamar(srv, "ponto_registrar_offline", { p_token: token, p_dados: dados, p_agora: new Date().toISOString() });
        if (r.ok) { await filaGuardar({ ...i, enviado: true }); break; }
        if (r.erro === "dados") { await filaGuardar({ ...i, invalido: true }); break; }
      }
    }
    for (const c of await cientesLer()) {
      const tokens = [...new Set([acesso && c.numero && acesso.numero === c.numero ? acesso.token : c.token, c.token])];
      for (const token of tokens) {
        const r = await filaChamar(srv, "leitura_ciente_offline", { p_token: token, p_dados: c.dados, p_agora: new Date().toISOString() });
        if (r.ok || r.erro === "dados") { await cienteApagar(c); break; }
      }
    }
    for (const c of await lidosLer()) {
      const tokens = [...new Set([acesso && c.numero && acesso.numero === c.numero ? acesso.token : c.token, c.token])];
      for (const token of tokens) {
        const r = await filaChamar(srv, "pops_leitura_registrar", { p_token: token, p_dados: c.dados, p_agora: new Date().toISOString() });
        if (r.ok || r.erro === "dados") { await filaOp("meta", "readwrite", l => l.delete("lido:" + c.dados.chave)); break; }
      }
    }
    // Quem tocou em Sair com ponto guardado só tem o acesso encerrado depois do envio.
    const sair = (await filaMeta("sair")) || [];
    if (sair.length) {
      const usados = [...(await filaLer()).filter(filaFalta), ...await cientesLer(), ...await lidosLer()].map(i => i.token);
      for (const t of sair.filter(t => !usados.includes(t))) await filaChamar(srv, "ponto_sair", { p_token: t });
      await filaMetaGuardar("sair", sair.filter(t => usados.includes(t)));
    }
    // O que já foi enviado só interessa a quem está com o acesso aberto (a tela dele usa até atualizar).
    for (const i of (await filaLer()).filter(i => i.enviado && !(acesso && acesso.numero === i.numero))) await filaApagar(i.n);
  } catch (e) { falhou = true; }
  return { faltam: (await filaLer()).filter(filaFalta).length, falhou };
}
// A página e o service worker podem tentar juntos: um espera o outro.
const filaEnviar = () => navigator.locks ? navigator.locks.request(FILA_TAG, filaEnviarAgora) : filaEnviarAgora();
