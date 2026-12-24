// Função do Supabase "socio-acesso": a diretoria cria e desliga o login do sócio, que só lê a contabilidade (supabase-contabilidade.sql).
// O sócio entra pelo NOME, e essa entrada também passa por aqui. O e-mail do login é sorteado e fica só no banco: sem ele, ninguém
// tenta senhas direto no Supabase, e toda tentativa cai no limite de fin_tentar (5 erradas em 15 minutos).
// Publicar sem verificação de JWT: a função confere, no próprio Supabase Auth, quem chamou e se é da diretoria (menos em "entrar", que confere a senha).
const URL_SB = Deno.env.get("SUPABASE_URL")!, CHAVE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, ORIGEM = Deno.env.get("BIO_ORIGEM") ?? "https://aratan2026.github.io";
const H = { "Content-Type": "application/json", "Access-Control-Allow-Origin": ORIGEM, "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info", "Access-Control-Allow-Methods": "POST", Vary: "Origin" };
const resposta = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: H });
const nao = (erro: string) => resposta({ ok: false, erro });
const DOMINIO = "socio.aratangerenciamento.com.br"; // endereço que não recebe mensagens: só identifica o login
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function sb(metodo: string, caminho: string, corpo?: unknown) {
  const r = await fetch(URL_SB + caminho, { method: metodo, headers: { apikey: CHAVE, Authorization: `Bearer ${CHAVE}`, "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch { /* resposta sem JSON */ }
  return { ok: r.ok, status: r.status, j };
}
async function certo(metodo: string, caminho: string, corpo?: unknown) {
  const r = await sb(metodo, caminho, corpo); if (!r.ok) throw new Error(`${metodo} ${caminho.split("?")[0]} ${r.status} ${r.j?.error_code ?? r.j?.code ?? ""}`); return r.j;
}
async function diretoria(req: Request) {
  const acesso = req.headers.get("authorization") ?? ""; if (!/^Bearer .+/.test(acesso)) return false;
  const r = await fetch(`${URL_SB}/auth/v1/user`, { headers: { apikey: CHAVE, Authorization: acesso } }), u = await r.json().catch(() => null);
  return r.ok && UUID.test(u?.id ?? "") && (await certo("GET", `/rest/v1/admins?select=id&id=eq.${u.id}`)).length === 1;
}
// Apagar o login também tira a linha de fin_acessos: o sócio deixa de ver na mesma hora, mesmo com o app aberto.
const apagar = (id: string) => certo("DELETE", `/auth/v1/admin/users/${id}`);

// "Ana  Sílva", "ana silva" e "ANA.SILVA" são o mesmo nome.
const chaveDe = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 80);
const limpar = (chave: string) => certo("DELETE", `/rest/v1/fin_tentativas?login=eq.${encodeURIComponent(chave)}`);

async function entrar(p: { login?: string; senha?: string }) {
  const chave = chaveDe(p.login), senha = String(p.senha ?? ""); if (!chave || !senha) return nao("Escreva o nome e a senha.");
  // Conta antes de conferir a senha, exista o nome ou não: a resposta não revela quem é sócio.
  if (await certo("POST", "/rest/v1/rpc/fin_tentar", { p_login: chave }) !== true) return nao("Muitas tentativas com este nome. Espere 15 minutos ou peça uma senha nova à diretoria.");
  const [a] = await certo("GET", `/rest/v1/fin_acessos?select=email&login_chave=eq.${encodeURIComponent(chave)}`);
  const r = await sb("POST", "/auth/v1/token?grant_type=password", { email: a?.email ?? `${crypto.randomUUID()}@${DOMINIO}`, password: senha.slice(0, 72) });
  if (!r.ok) { if (r.status === 400) return nao("Nome ou senha incorretos."); throw new Error(`entrar ${r.status} ${r.j?.error_code ?? ""}`); }
  await limpar(chave);
  await certo("DELETE", `/rest/v1/fin_tentativas?desde=lt.${new Date(Date.now() - 36e5).toISOString()}`);
  return resposta({ ok: true, access_token: r.j.access_token, refresh_token: r.j.refresh_token });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: H });
  if (req.method !== "POST") return resposta({ erro: "metodo" }, 405);
  try {
    const p = await req.json(); if (p.acao === "entrar") return await entrar(p);
    if (!(await diretoria(req))) return nao("Só a diretoria pode fazer isso. Saia e entre de novo.");
    const socio = String(p.socio ?? ""); if (!UUID.test(socio)) return nao("Sócio não encontrado.");
    const [atual] = await certo("GET", `/rest/v1/fin_acessos?select=user_id&socio_id=eq.${socio}`);
    if (p.acao === "desligar") { if (atual) await apagar(atual.user_id); return resposta({ ok: true }); }
    if (p.acao !== "criar") return nao("Pedido inválido.");

    const login = String(p.login ?? "").replace(/\s+/g, " ").trim().slice(0, 80), chave = chaveDe(login), senha = String(p.senha ?? "");
    if (chave.length < 3 || login.includes("@")) return nao("Escreva o nome que o sócio vai usar para entrar, sem @.");
    if (senha.length < 8 || senha.length > 72) return nao("A senha precisa ter de 8 a 72 caracteres.");
    if (!(await certo("GET", `/rest/v1/fin_socios?select=id&id=eq.${socio}`)).length) return nao("Sócio não encontrado.");
    if ((await certo("GET", `/rest/v1/fin_acessos?select=socio_id&login_chave=eq.${encodeURIComponent(chave)}&socio_id=neq.${socio}`)).length) return nao("Outro sócio já entra com este nome. Acrescente mais um sobrenome.");
    const email = `${crypto.randomUUID()}@${DOMINIO}`;
    const n = await sb("POST", "/auth/v1/admin/users", { email, password: senha, email_confirm: true, app_metadata: { papel: "socio", login } });
    if (!n.ok) {
      if (n.j?.error_code === "weak_password") return nao("Esta senha é fraca. Use letras e números, com pelo menos 8 caracteres.");
      throw new Error(`criar ${n.status} ${n.j?.error_code ?? ""}`);
    }
    try {
      // Senha nova é um login novo: quem estava com o antigo aberto, em qualquer aparelho, sai.
      if (atual) await apagar(atual.user_id);
      await certo("POST", "/rest/v1/fin_acessos", { user_id: n.j.id, socio_id: socio, email, login, login_chave: chave });
      await limpar(chave);
    } catch (e) { await apagar(n.j.id); throw e; }
    return resposta({ ok: true, login });
  } catch (e) { console.error(String(e)); return resposta({ ok: false, erro: "Não consegui concluir. Tente de novo." }, 500); }
});
