// E-mail de lembrete de pagamento do sócio. Usado pela função "comprovantes-drive"; nenhum nome ou valor fica aqui: o repositório é público.
import { brcode } from "./brcode.js";
const SITE = "https://aratan2026.github.io/aratan-escalas/", APP = SITE + "pops/";
const mostrar = (tipo, c) => (tipo === "cpf" ? c.replace(/(\d{3})(\d{3})(\d{3})(\d\d)/, "$1.$2.$3-$4") : tipo === "celular" ? c.replace(/^\+55(\d\d)(\d{5})(\d{4})$/, "($1) $2-$3") : c);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const reais = (v) => `R$ ${Number(v).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+,)/g, ".")}`;
const br = (d) => d.split("-").reverse().join("/");
const TIPOS = { cpf: "CPF", cnpj: "CNPJ", celular: "celular", email: "e-mail", aleatoria: "chave aleatória" };
const dias = (n) => `${n} ${n === 1 ? "dia" : "dias"}`;

/** x: { nome, conta, valor, total, vence: 'AAAA-MM-DD', faltam: dias até o vencimento (negativo = venceu), id, pix_tipo, pix_chave, pix_nome: para onde pagar, opcional }.
 *  As imagens vão dentro do e-mail (cid:logo e cid:qr), porque alguns aplicativos bloqueiam imagem de fora. codigo = conteúdo do QR Code. */
export function lembrete(x) {
  const venceu = x.faltam < 0, quando = venceu ? `venceu há ${dias(-x.faltam)}` : x.faltam === 0 ? "vence hoje" : x.faltam === 1 ? "vence amanhã" : `vence em ${dias(x.faltam)}`;
  const assunto = `${venceu ? "Pagamento em aberto" : "Lembrete de pagamento"}: ${x.conta}, ${reais(x.valor)}, ${venceu ? `venceu em ${br(x.vence)}` : `vence em ${br(x.vence)}`}`;
  const frase = venceu ? `A sua parte da conta <b>${esc(x.conta)}</b> ${quando} e ainda aparece como pendente na plataforma da Aratan.` : `A sua parte da conta <b>${esc(x.conta)}</b> ${quando}.`;
  const lin = (a, b, f = "") => `<tr><td style="padding:12px 0;border-top:1px solid #E3E7EC;color:#5B6673;font-size:15px">${a}</td><td align="right" style="padding:12px 0;border-top:1px solid #E3E7EC;color:#0E2545;font-size:15px;${f}">${b}</td></tr>`;
  const codigo = x.pix_chave ? brcode({ chave: x.pix_chave, nome: x.pix_nome, valor: x.valor }) : "", rotulo = `${TIPOS[x.pix_tipo] ?? ""}`;
  const botao = (url, t, cheio) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 12px"><tr><td align="center" style="${cheio ? "background:#0E2545;border:2px solid #0E2545" : "background:#ffffff;border:2px solid #0E2545"};border-radius:12px"><a href="${url}" style="display:block;padding:14px 20px;color:${cheio ? "#ffffff" : "#0E2545"};font-size:16px;font-weight:bold;text-decoration:none">${t}</a></td></tr></table>`;
  const pix = codigo ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #E3E7EC;border-radius:12px;margin:0 0 18px"><tr><td align="center" style="padding:20px"><div style="color:#0E2545;font-size:18px;font-weight:bold">Pague com Pix</div><div style="color:#5B6673;font-size:14px;margin:4px 0 12px">Aponte a câmera do aplicativo do banco. O valor já vem preenchido.</div><img src="cid:qr" alt="QR Code do Pix" width="220" height="220" style="display:block;width:220px;height:220px;border:0"><div style="color:#26313D;font-size:15px;line-height:1.5;margin:12px 0 16px">Pix (${rotulo}): <b>${esc(mostrar(x.pix_tipo, x.pix_chave))}</b><br>Em nome de <b>${esc(x.pix_nome)}</b></div>${botao(`${SITE}pix/#${x.id}`, "Copiar o código Pix", true)}</td></tr></table>` : "";
  const html = `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#EEF1F5;padding:24px 12px;font-family:Lato,Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#ffffff;padding:26px 28px 18px;border-bottom:4px solid #C2963F"><img src="cid:logo" alt="ARATAN Gerenciamento e Supervisão" width="190" style="display:block;width:190px;height:auto;border:0"></td></tr>
<tr><td style="padding:26px 28px 8px;color:#26313D;font-size:16px;line-height:1.55"><p style="margin:0 0 14px">Olá, ${esc(x.nome)}!</p><p style="margin:0 0 20px">${frase}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F6FA;border-radius:12px"><tr><td style="padding:18px 20px"><div style="color:#5B6673;font-size:14px">Sua parte</div><div style="color:#0E2545;font-size:32px;font-weight:bold;line-height:1.25">${reais(x.valor)}</div></td><td align="right" style="padding:18px 20px"><span style="display:inline-block;background:#B3261E;color:#ffffff;font-size:14px;font-weight:bold;border-radius:8px;padding:6px 12px">${venceu ? "Em aberto" : "Pendente"}</span></td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:10px 0 22px">${x.total ? lin("Valor total da conta", reais(x.total)).replace("border-top:1px solid #E3E7EC;color:#5B6673", "color:#5B6673").replace("border-top:1px solid #E3E7EC;color:#0E2545", "color:#0E2545") : ""}${lin("Vencimento", br(x.vence), `font-weight:bold;${venceu ? "color:#B3261E" : ""}`)}</table>${pix}
${botao(`${APP}#diretoria-contabilidade`, codigo ? "Já paguei: enviar o comprovante" : "Abrir a plataforma e enviar o comprovante", !codigo)}
<p style="margin:20px 0 14px">Depois de pagar, entre em <b>Acesso Sócio Investidor</b> e envie a foto ou o PDF do comprovante. A sua parte passa para <b style="color:#1E6B3A">Pago</b> na hora, e os lembretes param.</p>
<p style="margin:0 0 20px;color:#5B6673;font-size:14px">Se já enviou o comprovante, desconsidere esta mensagem.</p></td></tr>
<tr><td style="padding:16px 28px 24px;border-top:1px solid #E3E7EC;color:#5B6673;font-size:13px;line-height:1.5">ARATAN Gerenciamento e Supervisão<br>A excelência de ser bem cuidado, todos os dias.</td></tr></table></td></tr></table></body></html>`;
  const texto = `Olá, ${x.nome}!\n\nA sua parte da conta ${x.conta} ${quando}.\n\nSua parte: ${reais(x.valor)}\n${x.total ? `Valor total da conta: ${reais(x.total)}\n` : ""}Vencimento: ${br(x.vence)}\n${codigo ? `\nPix (${rotulo}): ${mostrar(x.pix_tipo, x.pix_chave)}, em nome de ${x.pix_nome}\nPix copia e cola:\n${codigo}\n` : ""}\nDepois de pagar, entre em Acesso Sócio Investidor e envie o comprovante:\n${APP}#diretoria-contabilidade\n\nSe já enviou o comprovante, desconsidere esta mensagem.\n\nARATAN Gerenciamento e Supervisão`;
  return { assunto, html, texto, codigo };
}
