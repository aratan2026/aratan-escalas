// Painel da diretoria travado: depois de 1 hora sem usar o app, aberto ou fechado, confere a digital, o rosto ou a senha.
// O acesso continua aberto por trás: as notificações seguem chegando e o que estava na tela não se perde.
import { semInternet, conferirSenha, lembrarSenha } from './rede.js';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let sb, painel, sair, dono = null, tela = null, seguir = null, tentar = false;

// Último uso do app neste aparelho por quem já confirmou que é a pessoa: { email, em }. Fica guardado para valer também ao fechar e abrir.
const USO = 'ara_dir_uso', PRAZO = 60 * 6e4;
function uso() { try { const u = JSON.parse(localStorage.getItem(USO)), d = Date.now() - u.em; return d >= 0 && d < PRAZO ? u : null; } catch (e) { return null; } }
export const travaRecente = (email) => uso()?.email === email;
export const travaEsquecer = () => localStorage.removeItem(USO);
const marcar = (email) => localStorage.setItem(USO, JSON.stringify({ email, em: Date.now() }));

export function travaMontar(cliente, raiz, aoSair) {
  sb = cliente; painel = raiz; sair = aoSair;
  const venceu = () => { if (!dono || tela || travaRecente(dono)) return false; travar(dono); return true; };
  // Só renova o que ainda está no prazo: depois de 1 hora, só a biometria ou a senha.
  const usou = () => { const u = !tela && uso(); if (u) marcar(u.email); };
  let visto = 0;
  const mexeu = () => { if (!venceu() && Date.now() - visto > 5000) { visto = Date.now(); usou(); } };
  for (const ev of ['pointerdown', 'keydown', 'scroll']) document.addEventListener(ev, mexeu, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (tela) tentar = true; else if (!venceu()) usou(); } else if (!venceu() && tela && tentar) pedir();
  });
  setInterval(venceu, 30000);   // tela aberta e parada
  window.addEventListener('hashchange', () => setTimeout(() => { if (tela && tentar) pedir(); }));
}
// Quem está com o painel aberto. Nulo = ninguém, e não há o que travar.
export function travaDono(email) { dono = email; if (email) marcar(email); if (!email && tela) abrir(); }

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
  const f = seguir; marcar(dono); abrir(); seguir = null;
  if (f) return f(comSenha);
  const { data } = await sb.auth.getSession(); if (!data.session) sair();   // o acesso caiu enquanto estava travado
}

function desenhar(aviso = '', verSenha = false) {
  const bio = bioTem('diretoria', dono); verSenha ||= !bio;
  tela.innerHTML = `<div class="bio-icone">${ic(bio ? 'digital' : 'cadeado')}</div><h1>Painel travado</h1><p class="lead">O app ficou mais de 1 hora sem uso. Confirme que é você para continuar.</p>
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
