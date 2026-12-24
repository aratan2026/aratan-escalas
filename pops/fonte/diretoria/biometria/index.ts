// Função do Supabase "biometria": entrada com a digital ou o rosto do celular (WebAuthn), para colaborador e diretoria.
// O aparelho confere a biometria e assina um desafio; aqui só se confere a assinatura com a chave pública guardada.
// Publicar sem verificação de JWT: quem ainda não entrou precisa chamar. Ativar e desligar exigem o acesso atual da pessoa.
import { verifyAuthenticationResponse, verifyRegistrationResponse } from "npm:@simplewebauthn/server@14.2.1";

const URL_SB = Deno.env.get("SUPABASE_URL")!, CHAVE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
// A biometria fica presa a este endereço: se o app mudar de endereço, todos precisam ativar de novo.
const ORIGEM = Deno.env.get("BIO_ORIGEM") ?? "https://aratan2026.github.io", RP = new URL(ORIGEM).hostname;
const VALE_MS = 5 * 60e3;
const H = { "Content-Type": "application/json", "Access-Control-Allow-Origin": ORIGEM, "Access-Control-Allow-Headers": "content-type", "Access-Control-Allow-Methods": "POST", Vary: "Origin" };
const resposta = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: H });
const nao = (erro: string) => resposta({ ok: false, erro });
const txt = new TextEncoder();
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function banco(fn: string, args: unknown) {
  const r = await fetch(`${URL_SB}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: CHAVE, Authorization: `Bearer ${CHAVE}`, "Content-Type": "application/json" }, body: JSON.stringify(args) });
  if (!r.ok) throw new Error(`${fn} ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return r.status === 204 ? null : await r.json();
}

// Desafio sem guardar nada: hora + sorteio + assinatura deste servidor. "para" amarra o desafio ao uso e à pessoa.
const segredo = crypto.subtle.digest("SHA-256", txt.encode("aratan-biometria:" + CHAVE)).then((k) => crypto.subtle.importKey("raw", k, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]));
const junta = (a: Uint8Array, b: Uint8Array) => { const r = new Uint8Array(a.length + b.length); r.set(a); r.set(b, a.length); return r; };
async function criarDesafio(para: string) {
  const d = new Uint8Array(24); new DataView(d.buffer).setBigUint64(0, BigInt(Date.now())); crypto.getRandomValues(d.subarray(8));
  return b64(junta(d, new Uint8Array(await crypto.subtle.sign("HMAC", await segredo, junta(d, txt.encode(para))))));
}
async function lerDesafio(s: string, para: string) { // devolve a hora do desafio, ou 0 se não vale
  const b = bytes(s); if (b.length !== 56) return 0;
  const d = b.slice(0, 24), quando = Number(new DataView(d.buffer).getBigUint64(0));
  if (!(await crypto.subtle.verify("HMAC", await segredo, b.slice(24), junta(d, txt.encode(para))))) return 0;
  return Date.now() - quando < VALE_MS ? quando : 0;
}

// Quem está com o acesso aberto agora. Nulo = ninguém.
async function quem(area: string, acesso: unknown): Promise<{ id: string; nome: string; usuario: string } | null> {
  if (typeof acesso !== "string" || !acesso) return null;
  let id: string | null = null;
  if (area === "ponto") id = await banco("bio_dono", { p_token: acesso });
  else {
    const r = await fetch(`${URL_SB}/auth/v1/user`, { headers: { apikey: CHAVE, Authorization: `Bearer ${acesso}` } });
    if (r.ok) id = (await r.json()).id; else await r.body?.cancel();
  }
  const c = id && await banco("bio_conta", { p_area: area, p_conta: id });
  return c ? { id: id!, nome: c.nome, usuario: c.usuario } : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: H });
  if (req.method !== "POST") return resposta({ erro: "metodo" }, 405);
  try {
    const t = await req.text(); if (t.length > 20000) return nao("pedido");
    const p = JSON.parse(t), area = p.area;
    if (area !== "ponto" && area !== "diretoria") return nao("pedido");

    if (p.acao === "desafio") return resposta({ ok: true, desafio: await criarDesafio("entrar:" + area) });

    if (p.acao === "entrar") {
      const id = String(p.resposta?.id ?? ""), c = await banco("bio_ler", { p_id: id, p_area: area });
      if (!c) return nao("revogada");
      let quando = 0, v;
      try {
        v = await verifyAuthenticationResponse({ response: p.resposta, expectedOrigin: ORIGEM, expectedRPID: RP, requireUserVerification: true,
          expectedChallenge: async (d) => (quando = await lerDesafio(d, "entrar:" + area)) > 0, credential: { id, publicKey: bytes(c.chave), counter: c.contador } });
      } catch (e) { console.warn("entrar", String(e)); return nao("assinatura"); }
      if (!v.verified || !quando) return nao("assinatura");
      const r = await banco("bio_usar", { p_id: id, p_area: area, p_contador: v.authenticationInfo.newCounter, p_desafio: quando });
      if (!r.ok) return nao("assinatura");
      if (area === "diretoria" && p.destravar) return resposta({ ok: true }); // painel travado: o acesso já está aberto, basta conferir
      if (area === "ponto") return resposta({ ok: true, token: r.token });
      // Diretoria: código de uso único do Supabase Auth. Não envia e-mail; o painel troca pelo acesso normal.
      const g = await fetch(`${URL_SB}/auth/v1/admin/generate_link`, { method: "POST", headers: { apikey: CHAVE, Authorization: `Bearer ${CHAVE}`, "Content-Type": "application/json" }, body: JSON.stringify({ type: "magiclink", email: r.email }) });
      const j = await g.json(); if (!g.ok || !j.hashed_token) throw new Error(`generate_link ${g.status}`);
      return resposta({ ok: true, codigo: j.hashed_token });
    }

    // Daqui para baixo, só com o acesso aberto.
    const eu = await quem(area, p.acesso); if (!eu) return nao("sessao");
    const para = `ativar:${area}:${eu.id}`;
    if (p.acao === "ativar") {
      const u = new Uint8Array(await crypto.subtle.digest("SHA-256", txt.encode(`${area}:${eu.id}`)));
      return resposta({ ok: true, desafio: await criarDesafio(para), pessoa: { id: b64(u), nome: eu.nome, usuario: eu.usuario } });
    }
    if (p.acao === "salvar") {
      let v;
      try {
        v = await verifyRegistrationResponse({ response: p.resposta, expectedOrigin: ORIGEM, expectedRPID: RP, requireUserVerification: true, supportedAlgorithmIDs: [-7, -257],
          expectedChallenge: async (d) => (await lerDesafio(d, para)) > 0 });
      } catch (e) { console.warn("salvar", String(e)); return nao("assinatura"); }
      if (!v.verified) return nao("assinatura");
      const c = v.registrationInfo.credential;
      const ok = await banco("bio_salvar", { p_area: area, p_conta: eu.id, p_id: c.id, p_chave: b64(c.publicKey), p_contador: c.counter, p_aparelho: String(p.aparelho ?? "") });
      return ok ? resposta({ ok: true, usuario: eu.usuario, nome: eu.nome }) : nao("sessao");
    }
    if (p.acao === "desligar") { await banco("bio_desligar", { p_id: String(p.id ?? ""), p_area: area, p_conta: eu.id }); return resposta({ ok: true }); }
    return nao("pedido");
  } catch (e) { console.error(String(e)); return resposta({ ok: false, erro: "interno" }, 500); }
});
