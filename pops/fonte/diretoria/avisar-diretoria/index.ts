// Função do Supabase "avisar-diretoria": recebe o ponto do gatilho push_ao_registrar, ou a entrada de um sócio (fin_avisar_entrada), e envia a notificação (Web Push)
// para os aparelhos da diretoria. Só aceita chamadas do banco, com o segredo de push_config.
// Publicar sem verificação de JWT: quem confere o acesso é o segredo.
import webpush from "npm:web-push@3.6.7";

const BASE = Deno.env.get("SUPABASE_URL")! + "/rest/v1/", CHAVE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CONTATO = "https://aratan2026.github.io/aratan-escalas/pops/";

async function banco(caminho: string, metodo = "GET", corpo?: unknown, prefer = "return=representation") {
  const r = await fetch(BASE + caminho, { method: metodo, headers: { apikey: CHAVE, Authorization: `Bearer ${CHAVE}`, "Content-Type": "application/json", Prefer: prefer }, body: corpo ? JSON.stringify(corpo) : undefined });
  if (!r.ok) throw new Error(`Banco ${r.status}: ${await r.text()}`);
  return r.status === 204 ? [] : await r.json();
}
const resposta = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });

async function iguais(a: string, b: string) {
  const h = async (s: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  return x.reduce((d, v, i) => d | (v ^ y[i]), 0) === 0;
}

async function enviar(a: { endpoint: string; p256dh: string; auth: string }, texto: string, vapid: { publicKey: string; privateKey: string }) {
  let status = 0;
  for (let t = 0; t < 3; t++) {
    if (t) await new Promise((ok) => setTimeout(ok, 1500 * t));
    try {
      const d = webpush.generateRequestDetails({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, texto, { TTL: 43200, urgency: "high", vapidDetails: { subject: CONTATO, ...vapid } });
      const r = await fetch(d.endpoint, { method: "POST", headers: d.headers as Record<string, string>, body: d.body, signal: AbortSignal.timeout(6000) });
      status = r.status;
      if (!r.ok) console.error("push", status, (await r.text()).slice(0, 200)); else await r.body?.cancel();
    } catch (e) { status = 0; console.error("push", String(e)); }
    if (status && status !== 429 && status < 500) break; // entregue, ou erro que não adianta repetir
  }
  // 404 e 410: o navegador cancelou esta inscrição (app removido ou permissão retirada)
  await banco(`push_aparelhos?endpoint=eq.${encodeURIComponent(a.endpoint)}`, "PATCH", { ultimo_status: status, ultimo_envio: new Date().toISOString(), ...(status === 404 || status === 410 ? { ativo: false } : {}) }, "return=minimal");
  return status >= 200 && status < 300;
}

Deno.serve(async (req) => {
  try {
    if (req.method !== "POST") return resposta({ erro: "metodo" }, 405);
    let [c] = await banco("push_config?id=eq.1&select=segredo,vapid_publica,vapid_privada");
    if (!c || !(await iguais(req.headers.get("x-aratan-segredo") ?? "", c.segredo))) return resposta({ erro: "acesso" }, 401);
    if (!c.vapid_privada) { // primeira vez: cria o par de chaves (o filtro is.null impede duas criações)
      const k = webpush.generateVAPIDKeys();
      await banco("push_config?id=eq.1&vapid_privada=is.null", "PATCH", { vapid_publica: k.publicKey, vapid_privada: k.privateKey });
      [c] = await banco("push_config?id=eq.1&select=segredo,vapid_publica,vapid_privada");
    }
    const p = await req.json();
    if (p.preparar) return resposta({ ok: true });
    if (p.registro && !(await banco("push_envios?on_conflict=registro_id", "POST", { registro_id: p.registro }, "return=representation,resolution=ignore-duplicates")).length) return resposta({ ok: true, repetido: true });
    const lista = await banco("push_aparelhos?ativo=is.true&select=endpoint,p256dh,auth" + (p.teste ? `&endpoint=eq.${encodeURIComponent(p.teste)}` : ""));
    const texto = JSON.stringify({ titulo: p.titulo, corpo: p.corpo, tag: p.registro ? `ponto-${p.registro}` : p.tag ?? "teste", abrir: p.abrir });
    const vapid = { publicKey: c.vapid_publica, privateKey: c.vapid_privada };
    const r = await Promise.all(lista.map((a: { endpoint: string; p256dh: string; auth: string }) => enviar(a, texto, vapid)));
    const entregues = r.filter(Boolean).length, falhas = r.length - entregues;
    if (p.registro) await banco(`push_envios?registro_id=eq.${Number(p.registro)}`, "PATCH", { entregues, falhas }, "return=minimal");
    return resposta({ ok: true, entregues, falhas });
  } catch (e) { console.error(String(e)); return resposta({ erro: "interno" }, 500); }
});
