// Função do Supabase "contabilidade-planilha": entrega os lançamentos em CSV para a planilha do Google Drive (IMPORTDATA). Só leitura.
// Publicar sem verificação de JWT: quem confere o acesso é a chave, comparada no banco (fin_ler_planilha). Sem a chave certa, nada é entregue.
const URL_SB = Deno.env.get("SUPABASE_URL")!, CHAVE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const NAT: Record<string, string> = { receita: "Receita", aporte: "Aporte de sócio", despesa: "Despesa", investimento: "Investimento", retirada: "Pagamento a sócio" };
const COLUNAS = ["Data", "Tipo", "Descrição", "Categoria", "Projeto", "Entrada", "Saída", "Aporte em bens", "Sócio", "Condomínio", "Situação", "Comprovante", "Observação"];
// Texto que começa com = + - @ viraria fórmula se alguém copiasse a célula.
const cel = (v: unknown) => { let s = String(v ?? "").replace(/\s+/g, " "); if (typeof v !== "number" && /^[=+\-@]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };

Deno.serve(async (req) => {
  const H = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
  try {
    const r = await fetch(`${URL_SB}/rest/v1/rpc/fin_ler_planilha`, { method: "POST", headers: { apikey: CHAVE, Authorization: `Bearer ${CHAVE}`, "Content-Type": "application/json" }, body: JSON.stringify({ p_chave: new URL(req.url).searchParams.get("chave") ?? "" }) });
    if (!r.ok) throw new Error(`Banco ${r.status}: ${(await r.text()).slice(0, 300)}`);
    const ls = await r.json();
    if (!ls) return new Response("Acesso negado", { status: 403, headers: H });
    const linhas = ls.map((l: Record<string, unknown>) => {
      const entra = l.natureza === "receita" || l.natureza === "aporte", v = Number(l.valor), c = String(l.comprovante);
      return [l.data, NAT[String(l.natureza)], l.descricao, l.categoria, l.projeto, entra && !l.em_bens ? v : "", entra ? "" : v, l.em_bens ? v : "", l.socio, l.condominio, l.pago ? "Pago" : "Previsto", c.startsWith("http") ? c : c ? "Guardado na plataforma" : "", l.observacao];
    });
    return new Response([COLUNAS, ...linhas].map((l) => l.map(cel).join(",")).join("\n"), { headers: { ...H, "Content-Type": "text/csv; charset=utf-8" } });
  } catch (e) { console.error(String(e)); return new Response("Erro ao ler os lançamentos", { status: 500, headers: H }); }
});
