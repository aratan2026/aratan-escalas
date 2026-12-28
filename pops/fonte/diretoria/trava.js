// Painel da diretoria travado: sempre que a pessoa sai do app e volta, ou abre o app de novo, confere a digital, o rosto ou a senha.
// O acesso continua aberto por trás: as notificações seguem chegando e o que estava na tela não se perde.
import { semInternet, conferirSenha, lembrarSenha } from './rede.js';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let sb, painel, sair, dono = null, tela = null, seguir = null, tentar = false;

export function travaMontar(cliente, raiz, aoSair) {
  sb = cliente; painel = raiz; sair = aoSair;
  // Trava já na saída, para o conteúdo não aparecer na lista de apps abertos.
  // Tirar ou escolher uma foto também esconde o app, mas foi a pessoa que pediu: não trava, a menos que demore mais de 5 minutos.
  let escolheu = 0, saiu = 0;
  document.addEventListener('click', (e) => { if (e.target.type === 'file') escolheu = Date.now(); }, true);
  document.addEventListener('visibilitychange', () => {
    if (bioUsando) return;
    if (document.hidden && dono && !tela && Date.now() - escolheu < 4000) { saiu = Date.now(); escolheu = 0; return; }
    if (!document.hidden && saiu) { const demorou = Date.now() - saiu > 5 * 6e4; saiu = 0; if (demorou && dono) travar(dono); return; }
    if (document.hidden) { if (tela) tentar = true; else if (dono) travar(dono); } else if (tela && tentar) pedir();
  });
  window.addEventListener('hashchange', () => setTimeout(() => { if (tela && tentar) pedir(); }));
}
// Quem está com o painel aberto. Nulo = ninguém, e não há o que travar.
export function travaDono(email) { dono = email; if (!email && tela) abrir(); }

function abrir() { tela?.remove(); tela = null; painel.hidden = false; document.body.classList.remove('travado'); }

// aoAbrir recebe true quando a pessoa usou a senha. Sem ele, o painel volta como estava.
export function travar(email, aoAbrir) {
  dono = email; seguir = aoAbrir || null; tentar = true;
  painel.hidden = true; document.body.classList.add('travado');
  tela?.remove(); tela = document.createElement('section'); tela.id = 'dTrava'; tela.className = 'hero'; painel.after(tela);
  desenhar();
  if (!document.hidden) pedir();
}
async function destravou(comSenha) {
  const f = seguir; abrir(); seguir = null;
  if (f) return f(comSenha);
  const { data } = await sb.auth.getSession(); if (!data.session) sair();   // o acesso caiu enquanto estava travado
}

function desenhar(aviso = '', verSenha = false) {
  const bio = bioTem('diretoria', dono); verSenha ||= !bio;
  tela.innerHTML = `<div class="bio-icone">${ic(bio ? 'digital' : 'cadeado')}</div><h1>Painel travado</h1><p class="lead">Você saiu do app. Confirme que é você para continuar.</p>
    <div id="tMsg" role="alert">${aviso ? `<div class="alert amber" style="margin:0 0 12px;text-align:left">${esc(aviso)}</div>` : ''}</div>
    ${bio ? `<button class="primary p-grande" id="tBio" type="button">${ic('digital')}Destravar com a biometria</button>` : ''}
    ${verSenha ? `<form id="tForm" class="dir-form"><input type="email" autocomplete="username" value="${esc(dono)}" hidden><label>Senha de ${esc(dono)}<input id="tSenha" type="password" autocomplete="current-password" required></label><button class="${bio ? 'ghost' : 'primary'}" id="tEntrar" type="submit">Destravar com a senha</button></form>` : '<button class="ghost" id="tUsar" type="button">Usar a senha</button>'}
    <button class="ghost" id="tSair" type="button">Sair da diretoria</button>`;
  const el = (i) => tela.querySelector(i);
  if (bio) el('#tBio').onclick = () => pedir(true);
  if (el('#tUsar')) el('#tUsar').onclick = () => { desenhar('', true); tela.querySelector('#tSenha').focus(); };
  el('#tSair').onclick = () => { seguir = null; sair(); };
  if (el('#tForm')) el('#tForm').onsubmit = async (e) => {
    e.preventDefault(); const minha = tela, b = el('#tEntrar'); b.disabled = true; b.textContent = 'Conferindo…';
    const senha = el('#tSenha').value, { error } = semInternet() ? { error: { name: 'AuthRetryableFetchError', message: '' } } : await sb.auth.signInWithPassword({ email: dono, password: senha });
    if (tela !== minha) return;
    if (error?.name === 'AuthRetryableFetchError') {   // sem internet: confere no próprio aparelho
      const certa = await conferirSenha(dono, senha); if (tela !== minha) return;
      if (certa) return destravou(false);
      return desenhar(certa === null ? 'Sem internet, este celular ainda não consegue conferir a senha. Entre uma vez com internet, e depois passa a funcionar.' : 'Senha incorreta.', true);
    }
    if (!error) lembrarSenha(dono, senha);
    if (error) return desenhar(/invalid/i.test(error.message) ? 'Senha incorreta.' : 'Não consegui conferir a senha. Verifique a internet e tente de novo.', true);
    destravou(true);
  };
}

// Pede a biometria sozinho ao voltar. Onde o navegador exigir um toque, o botão continua na tela.
async function pedir(toque) {
  if (!document.body.classList.contains('modo-dir')) return;   // está em outra tela do app: pede quando voltar ao painel
  tentar = false;
  if (!bioTem('diretoria', dono) || bioUsando) return;
  const minha = tela, b = tela.querySelector('#tBio'); if (!b || b.disabled) return;
  const h = b.innerHTML; b.disabled = true; b.textContent = 'Confirmando…';
  try { await bioEntrar('diretoria', true); if (tela === minha) destravou(false); }
  catch (e) {
    if (tela !== minha) return;
    if (toque || e.revogada) return desenhar(e.message, !!tela.querySelector('#tForm') || e.revogada);
    if (b.isConnected) { b.disabled = false; b.innerHTML = h; }
  }
}
