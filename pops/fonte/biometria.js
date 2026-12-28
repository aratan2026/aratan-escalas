// Entrada com a biometria do celular (WebAuthn), para o colaborador ("ponto") e a diretoria ("diretoria").
// A primeira entrada é sempre com usuário e senha; depois a pessoa pode ativar. Sem biometria, nada muda na tela.
// A digital e o rosto não saem do aparelho: quem confere a assinatura dele é a função "biometria" (diretoria/biometria/index.ts).
const BIO_KEY = a => "ara_bio_" + a, BIO_NAO = a => "ara_bio_nao_" + a;
const bioB64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const bioBytes = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const bioChave = u => String(u || "").normalize("NFD").toLowerCase().replace(/[^a-z0-9]/g, "");   // como ponto_chave
const bioIos = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
let bioUsando = false;   // a janela da biometria está aberta: esconder a página agora não é sair do app
let bioPronto = null;   // desafio buscado antes do toque: o iPhone recusa a biometria se houver muita espera depois dele

// O que este aparelho tem ativado: { id, usuario, nome }.
function bioLocal(area){ try { const b = JSON.parse(localStorage.getItem(BIO_KEY(area))); return b && b.id && window.PublicKeyCredential ? b : null; } catch (e) { return null; } }
function bioEsquecer(area){ localStorage.removeItem(BIO_KEY(area)); }
function bioTem(area, usuario){ const b = bioLocal(area); return !!b && (!usuario || bioChave(b.usuario) === bioChave(usuario)); }
async function bioPode(){
  try { return !!window.PublicKeyCredential && (bioIos || await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); }   // no iPhone, fora do Safari, a resposta vem errada
  catch (e) { return false; }
}

async function bioChamar(dados){
  const corte = new AbortController(), t = setTimeout(() => corte.abort(), 15000);
  try {
    const r = await fetch(SB_URL + "/functions/v1/biometria", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(dados), signal: corte.signal });
    if (!r.ok) throw new Error();
    return await r.json();
  } catch (e) { throw new Error("Não consegui conectar para usar a biometria. Verifique a internet e tente de novo."); }
  finally { clearTimeout(t); }
}
function bioPreparar(chave, dados){
  if (!bioPronto || bioPronto.chave !== chave || Date.now() - bioPronto.em > 4 * 6e4) {
    const p = bioPronto = { chave, em: Date.now(), r: bioChamar(dados) };
    p.r.catch(() => { if (bioPronto === p) bioPronto = null; });
  }
  return bioPronto.r;
}
function bioFalha(e, texto){ return new Error(["NotAllowedError", "AbortError", "InvalidStateError", "SecurityError", "NotSupportedError", "UnknownError", "ConstraintError", "NotReadableError"].includes(e.name) ? texto : e.message); }

async function bioAtivar(area, acesso){
  const o = await bioPreparar("ativar:" + area + acesso, { acao: "ativar", area, acesso }); bioPronto = null;
  if (!o.ok) throw new Error("Seu acesso expirou. Entre de novo com a senha para ativar a biometria.");
  let c; bioUsando = true;
  try {
    c = await navigator.credentials.create({ publicKey: { challenge: bioBytes(o.desafio), rp: { id: location.hostname, name: "ARATAN" }, user: { id: bioBytes(o.pessoa.id), name: o.pessoa.usuario, displayName: o.pessoa.nome },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }], timeout: 60000, attestation: "none",
      authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged", requireResidentKey: false } } });
  } catch (e) { throw bioFalha(e, "A biometria não foi ativada. Você pode tentar de novo ou continuar usando a senha."); }
  finally { bioUsando = false; }
  const r = await bioChamar({ acao: "salvar", area, acesso, aparelho: bioIos ? "iPhone" : /Android/.test(navigator.userAgent) ? "Android" : "Computador",
    resposta: { id: c.id, rawId: bioB64(c.rawId), type: c.type, clientExtensionResults: {}, response: { clientDataJSON: bioB64(c.response.clientDataJSON), attestationObject: bioB64(c.response.attestationObject) } } });
  if (!r.ok) throw new Error("Não consegui ativar a biometria. Tente de novo ou continue usando a senha.");
  localStorage.setItem(BIO_KEY(area), JSON.stringify({ id: c.id, usuario: r.usuario, nome: r.nome })); localStorage.removeItem(BIO_NAO(area));
}

// Devolve a resposta do servidor: { token } para o colaborador, { codigo } para a diretoria. "destravar" só confere a pessoa, sem abrir outro acesso.
async function bioEntrar(area, destravar){
  // Para destravar sem internet, quem confere a digital é o próprio celular: o acesso já estava aberto nele.
  const b = bioLocal(area), semRede = () => { if (!destravar) throw new Error("Não consegui conectar para usar a biometria. Verifique a internet e tente de novo."); return null; };
  const o = navigator.onLine === false ? semRede() : await bioPreparar("entrar:" + area, { acao: "desafio", area }).catch(semRede); bioPronto = null;
  let c; bioUsando = true;
  try { c = await navigator.credentials.get({ publicKey: { challenge: o ? bioBytes(o.desafio) : crypto.getRandomValues(new Uint8Array(32)), rpId: location.hostname, userVerification: "required", timeout: 60000, allowCredentials: [{ type: "public-key", id: bioBytes(b.id), transports: ["internal"] }] } }); }
  catch (e) { throw bioFalha(e, "Não consegui ler sua biometria. Tente de novo ou use a senha."); }
  finally { bioUsando = false; }
  const local = () => { if (!(new Uint8Array(c.response.authenticatorData)[32] & 4)) throw new Error("Não consegui confirmar sua biometria. Tente de novo ou entre com a senha."); return { ok: true }; };   // o aparelho confirmou que é a pessoa
  if (!o) return local();
  const r = await bioChamar({ acao: "entrar", area, destravar: !!destravar, resposta: { id: c.id, rawId: bioB64(c.rawId), type: c.type, clientExtensionResults: {}, response: { clientDataJSON: bioB64(c.response.clientDataJSON), authenticatorData: bioB64(c.response.authenticatorData), signature: bioB64(c.response.signature) } } }).catch(e => { if (destravar) return local(); throw e; });
  if (r.ok) return r;
  if (r.erro === "revogada") { bioEsquecer(area); throw Object.assign(new Error("A biometria deste celular foi desligada, porque a senha ou o cadastro mudou. Entre com a senha e ative de novo."), { revogada: true }); }
  throw new Error("Não consegui confirmar sua biometria. Tente de novo ou entre com a senha.");
}
// Desliga neste aparelho. Se faltar internet, o aparelho esquece do mesmo jeito. "acesso" é uma função: o da diretoria se renova.
async function bioDesligar(area, acesso){ const b = bioLocal(area); bioEsquecer(area); localStorage.setItem(BIO_NAO(area), Date.now()); if (b) try { await bioChamar({ acao: "desligar", area, acesso: await acesso(), id: b.id }); } catch (e) {} }

// Botão da tela de login. Vazio quando a biometria não está ativada neste aparelho.
function bioBotao(area){
  const b = bioLocal(area); if (!b) return "";
  return `<div class="bio"><button class="primary p-grande" id="bioEntrar" type="button">${ic("digital")}Entrar com a biometria</button><p class="muted">Como <b>${esc(b.nome)}</b></p><div id="bioMsg" role="alert"></div><div class="bio-ou"><span>ou use a senha</span></div></div>`;
}
function bioLigarBotao(raiz, area, entrou){
  const bt = raiz.querySelector("#bioEntrar"); if (!bt) return;
  if (navigator.onLine !== false) bioPreparar("entrar:" + area, { acao: "desafio", area }).catch(() => {});
  bt.onclick = async () => {
    const h = bt.innerHTML, msg = raiz.querySelector("#bioMsg"); bt.disabled = true; bt.textContent = "Confirmando…"; msg.innerHTML = "";
    try { const r = await bioEntrar(area); if (bt.isConnected) await entrou(r); }
    catch (e) {
      if (!bt.isConnected) return;
      const aviso = `<div class="alert amber" style="margin:10px 0 0">${esc(e.message)}</div>`;
      if (e.revogada) { raiz.querySelector(".bio").innerHTML = aviso; return; }
      bt.disabled = false; bt.innerHTML = h; msg.innerHTML = aviso;
      bioPreparar("entrar:" + area, { acao: "desafio", area }).catch(() => {});
    }
  };
}

// Convite logo depois de entrar com a senha. "Agora não" silencia por 30 dias; o botão para ativar continua no app.
async function bioConvidar(raiz, area, acesso, usuario, seguir, forcar){
  if (!forcar && (bioTem(area, usuario) || Date.now() - (+localStorage.getItem(BIO_NAO(area)) || 0) < 30 * 864e5)) return seguir();
  if (!(await bioPode())) return seguir();
  const outra = bioLocal(area);
  bioPreparar("ativar:" + area + acesso, { acao: "ativar", area, acesso }).catch(() => {});
  raiz.innerHTML = `<section class="hero bio-convite"><div class="bio-icone">${ic("digital")}</div><h1>Entrar com a biometria</h1><p class="lead">Nas próximas vezes, use a digital ou o rosto, do mesmo jeito que você desbloqueia o celular. Não precisa digitar a senha.</p>
    ${outra && !bioTem(area, usuario) ? `<div class="alert amber" style="margin:0 0 12px">Hoje a biometria deste celular entra como <strong>${esc(outra.nome)}</strong>. Se você ativar, ela passa a entrar com o seu acesso.</div>` : ""}
    <div id="bioMsg" role="alert"></div>
    <button class="primary p-grande" id="bioSim" type="button">${ic("digital")}Ativar a biometria</button><button class="ghost" id="bioNao" type="button">Agora não</button>
    <p class="muted">Ative só no seu próprio celular: quem desbloqueia o aparelho consegue entrar. Sua digital e seu rosto ficam no celular e não são enviados à ARATAN. A senha continua valendo.</p></section>`;
  window.scrollTo(0, 0);
  const sim = raiz.querySelector("#bioSim"), msg = raiz.querySelector("#bioMsg");
  raiz.querySelector("#bioNao").onclick = () => { localStorage.setItem(BIO_NAO(area), Date.now()); seguir(); };
  sim.onclick = async () => {
    const h = sim.innerHTML; sim.disabled = true; sim.textContent = "Ativando…"; msg.innerHTML = "";
    try {
      await bioAtivar(area, acesso); if (!sim.isConnected) return;
      raiz.innerHTML = `<section class="hero" role="status">${pontoFeito}<h1 style="text-align:center">Biometria ativada</h1><p class="lead" style="text-align:center">Na próxima vez, toque em <b>Entrar com a biometria</b>.</p><button class="primary p-grande" id="bioFim" type="button">Continuar</button></section>`;
      raiz.querySelector("#bioFim").onclick = seguir;
    } catch (e) {
      if (!sim.isConnected) return;
      sim.disabled = false; sim.innerHTML = h; msg.innerHTML = `<div class="alert amber" style="margin:0 0 12px">${esc(e.message)}</div>`;
      bioPreparar("ativar:" + area + acesso, { acao: "ativar", area, acesso }).catch(() => {});
    }
  };
}
// Botão de ligar e desligar dentro do app. Só aparece onde o aparelho tem biometria.
async function bioAjuste(bt, area, acesso, usuario, abrir){
  const ligada = bioTem(area, usuario); if (!ligada && !(await bioPode())) return;
  bt.innerHTML = ic("digital") + (ligada ? "Desativar a biometria" : "Ativar a biometria"); bt.hidden = false;
  bt.onclick = () => { if (!ligada) return abrir(); bioDesligar(area, acesso); bioAjuste(bt, area, acesso, usuario, abrir); };
}
