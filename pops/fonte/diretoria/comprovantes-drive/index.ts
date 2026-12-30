// Função do Supabase "comprovantes-drive": entrega a fila de comprovantes ao script da conta Google da empresa (script-google.js) e recebe a confirmação de cada cópia.
// Entrega também os lembretes de pagamento (fin_lembretes_fila), que o mesmo script manda pelo Gmail da empresa.
// Publicar sem verificação de JWT: quem confere o acesso é a chave, comparada no banco (fin_drive_fila). Sem a chave certa, nada é entregue.
import qrcode from "npm:qrcode-generator@1.4.4";
import { brcode } from "./brcode.js";
import { lembrete } from "./lembrete.js";
const URL_SB = Deno.env.get("SUPABASE_URL")!, CHAVE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const H = { "Content-Type": "application/json", "Cache-Control": "no-store", "Access-Control-Allow-Origin": Deno.env.get("BIO_ORIGEM") ?? "https://aratan2026.github.io" };
const resposta = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: H });
async function sb(caminho: string, corpo: unknown) {
  const r = await fetch(`${URL_SB}${caminho}`, { method: "POST", headers: { apikey: CHAVE, Authorization: `Bearer ${CHAVE}`, "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  if (!r.ok) throw new Error(`${caminho.split("?")[0]} ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return r.json();
}
const LOGO = "https://aratan2026.github.io/aratan-escalas/assets/logo-horizontal.png", UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
// QR Code em GIF, base64.
const qr = (t: string) => { const q = qrcode(0, "M"); q.addData(t); q.make(); return q.createDataURL(8, 32).split(",")[1]; };
type Lembrete = { id: string; para: string };
const email = (x: Lembrete) => { const m = lembrete(x); return { id: x.id, para: x.para, assunto: m.assunto, html: m.html, texto: m.texto, logo: LOGO, qr: m.codigo ? qr(m.codigo) : null }; };
const limpo = (t: string) => t.replace(/[\\/:*?"<>|\s]+/g, " ").trim();

type Item = { id: string; socio_nome: string; descricao: string; valor: number; caminho: string; drive_id: string | null; devolvido: boolean; dia: string };
Deno.serve(async (req) => {
  try {
    if (req.method !== "POST") return resposta({ erro: "metodo" }, 405);
    const p = await req.json().catch(() => ({})), chave = String(p.chave ?? "");
    // Página "Copiar o código Pix" (pasta pix/ do site): o código do lembrete no endereço é sorteado e vale como acesso. Parte já paga não entrega chave.
    if (p.pix !== undefined) {
      const x = UUID.test(String(p.pix)) ? await sb("/rest/v1/rpc/fin_lembrete_pix", { p_id: p.pix }) : null; if (!x) return resposta({ erro: "nao" }, 404);
      return resposta(x.pago || !x.pix_chave ? { pago: x.pago, conta: x.conta } : { conta: x.conta, valor: x.valor, vence: x.vence, nome: x.pix_nome, codigo: brcode({ chave: x.pix_chave, nome: x.pix_nome, valor: x.valor }) });
    }
    if (p.feito) {
      const ok = await sb("/rest/v1/rpc/fin_drive_feito", { p_chave: chave, p_id: p.feito.id, p_drive_id: p.feito.drive_id, p_devolvido: p.feito.devolvido === true });
      return ok === null ? resposta({ erro: "acesso" }, 403) : resposta({ ok });
    }
    if (p.lembrete) { const ok = await sb("/rest/v1/rpc/fin_lembrete_feito", { p_chave: chave, p_id: p.lembrete }); return ok === null ? resposta({ erro: "acesso" }, 403) : resposta({ ok }); }
    const fila: Item[] | null = await sb("/rest/v1/rpc/fin_drive_fila", { p_chave: chave });
    if (!fila) return resposta({ erro: "acesso" }, 403);
    const itens = [];
    for (const c of fila) {
      const [ano, mes] = c.dia.split("-"), valor = `R$ ${Number(c.valor).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+,)/g, ".")}`;
      // O pedaço do código no fim evita confundir dois comprovantes da mesma parte e impede cópia repetida.
      const nome = `${c.devolvido ? "DEVOLVIDO - " : ""}${c.dia} - ${limpo(c.socio_nome)} - ${limpo(c.descricao).slice(0, 90)} - ${valor} (${c.id.slice(0, 6)}).${c.caminho.split(".").pop()}`;
      const item = { id: c.id, drive_id: c.drive_id, devolvido: c.devolvido, nome, pasta: [ano, `${mes} - ${MESES[Number(mes) - 1]}`, limpo(c.socio_nome)], url: "" };
      if (!c.drive_id) {
        // Um arquivo com problema não pode travar os outros da fila.
        try { item.url = `${URL_SB}/storage/v1${(await sb(`/storage/v1/object/sign/documentos/${c.caminho}`, { expiresIn: 600 })).signedURL}`; } catch (e) { console.error(c.id, String(e)); continue; }
      }
      itens.push(item);
    }
    // Script antigo não sabe mandar e-mail: sem este aviso, o lembrete ficaria reservado à toa. Falha aqui não segura os comprovantes.
    let lembretes: unknown[] = [];
    if (p.email === true) try { lembretes = (await sb("/rest/v1/rpc/fin_lembretes_fila", { p_chave: chave })).map(email); } catch (e) { console.error("lembretes", String(e)); }
    return resposta({ itens, lembretes });
  } catch (e) { console.error(String(e)); return resposta({ erro: "interno" }, 500); }
});
