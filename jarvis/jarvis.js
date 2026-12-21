/*
 * Assistente de voz (código interno: Jarvis) da ARATAN (Gerência e Supervisão)
 * Sem IA e sem custo: o próprio navegador reconhece a fala (Web Speech API)
 * e lê a resposta em voz alta (speechSynthesis). Nada é enviado a servidores da ARATAN.
 *
 * Usado pelo app React (Início da Diretoria, Painel e Assistente de POPs) e pelo
 * Gerador de Escalas (página estática). Expõe window.Jarvis.
 */
(function (global) {
  'use strict';

  var doc = global.document;
  var Reconhecedor = global.SpeechRecognition || global.webkitSpeechRecognition || null;
  var sintese = global.speechSynthesis || null;

  /* ---------------- Texto ---------------- */

  /** Minúsculas, sem acento, só letras/números e espaços simples. */
  function norm(t) {
    return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ').trim();
  }

  /** Tira o chamado "Jarvis" / "ok Jarvis" / "ei Jarvis" do começo e do fim da frase. */
  function limparChamado(t) {
    return String(t || '').trim()
      .replace(/^\s*(?:(?:ok|ok[eê]|ei|e[ií]|oi|ol[aá]|fala|al[oô])[\s,]+)?(?:jarvis|j[aá]rvis|jarves|j[aá]rbas|jarbis|djarvis|assistente(?: de voz)?)[\s,.:!?-]*/i, '')
      .replace(/[\s,]+(?:jarvis|j[aá]rvis)[\s.!?]*$/i, '')
      .trim();
  }

  /* ---------------- Destinos (navegação entre os apps) ---------------- */

  var DESTINOS = [
    { id: 'pops', rota: '/pops', nome: 'Assistente de POPs', termos: ['assistente de pops', 'assistente de pop', 'pops', 'pop', 'procedimentos', 'procedimento', 'procedimento operacional'] },
    { id: 'escala', rota: '/escala/', nome: 'Gerador de Escalas', termos: ['gerador de escalas', 'gerador de escala', 'escalas', 'escala'] },
    { id: 'inicio', rota: '/admin/inicio', nome: 'tela inicial', termos: ['tela inicial', 'pagina inicial', 'inicio', 'menu', 'menu principal', 'aplicativos', 'apps'] },
    { id: 'hoje', rota: '/admin/hoje', nome: 'Linha do tempo', termos: ['linha do tempo', 'painel', 'registro', 'registros', 'registros de hoje', 'hoje'] },
    { id: 'ocorrencias', rota: '/admin/ocorrencias', nome: 'Ocorrências', termos: ['ocorrencias', 'lista de ocorrencias'] },
    { id: 'relatorios', rota: '/admin/relatorios', nome: 'Relatórios', termos: ['relatorios', 'relatorio'] },
    { id: 'condominios', rota: '/admin/condominios', nome: 'Condomínios', termos: ['condominios', 'cadastro de condominios'] },
    { id: 'funcionarios', rota: '/admin/funcionarios', nome: 'Funcionários', termos: ['funcionarios', 'colaboradores', 'equipe'] },
    { id: 'convencoes', rota: '/admin/convencoes', nome: 'Convenções', termos: ['convencoes', 'convencao', 'regimentos', 'regimento', 'documentos'] },
    { id: 'supervisores', rota: '/admin/supervisores', nome: 'Supervisores', termos: ['supervisores', 'supervisor', 'gerentes'] },
    { id: 'diretoria', rota: '/admin/diretoria', nome: 'Diretoria', termos: ['diretoria', 'diretores'] },
  ];
  var VERBOS_IR = ['abrir', 'abre', 'abra', 'ir', 'vai', 'va', 'vamos', 'acessar', 'acessa', 'acesse', 'mostrar', 'mostra', 'mostre',
    'entrar', 'entra', 'entre', 'ver', 'leva', 'levar', 'leve', 'voltar', 'volta', 'volte', 'quero', 'queria', 'gostaria', 'abrir o', 'navegar'];
  var VAZIAS = ['me', 'pra', 'para', 'pro', 'o', 'a', 'os', 'as', 'de', 'do', 'da', 'dos', 'das', 'no', 'na', 'ao', 'um', 'uma', 'tela', 'app',
    'aplicativo', 'aplicacao', 'sistema', 'area', 'por', 'favor', 'agora', 'eu', 'ai', 'la', 'pagina', 'aba', 'e', 'acessar', 'abrir', 'ver'];

  function contemTermo(n, termo) { return (' ' + n + ' ').indexOf(' ' + termo + ' ') >= 0; }

  /** Quer ir para outro app ou aba? Devolve o destino ou null. */
  function destinoDe(texto) {
    var n = norm(texto);
    if (!n) return null;
    var palavras = n.split(' ');
    var comVerbo = VERBOS_IR.indexOf(palavras[0]) >= 0 || /^(me leva|quero ir|vamos para|vamos pra|abre ai)/.test(n);
    var melhor = null;
    DESTINOS.forEach(function (d) {
      d.termos.forEach(function (t) {
        if (contemTermo(n, t) && (!melhor || t.length > melhor.termo.length)) melhor = { d: d, termo: t };
      });
    });
    if (!melhor) return null;
    // Sobra de palavras que não são verbo, artigo ou o próprio destino.
    var resto = (' ' + n + ' ').replace(' ' + melhor.termo + ' ', ' ').trim().split(' ').filter(function (p) {
      return p && VERBOS_IR.indexOf(p) < 0 && VAZIAS.indexOf(p) < 0;
    });
    if (resto.length === 0 || (comVerbo && palavras.length <= 8 && resto.length <= 2)) return melhor.d;
    return null;
  }

  /**
   * Entende comandos comuns a todos os apps.
   * Devolve { tipo: 'calar'|'repetir'|'ajuda'|'sair'|'navegar'|'ocorrencia', ... } ou null.
   */
  function entender(texto) {
    var limpo = limparChamado(texto);
    var n = norm(limpo);
    if (!n) return { tipo: 'vazio' };
    var qtd = n.split(' ').length;
    if (qtd <= 3 && /^(parar|para|pare|silencio|chega|cala a boca|cala|quieto|cancelar|cancela|obrigado|obrigada|valeu)\b/.test(n)) return { tipo: 'calar' };
    if (qtd <= 5 && /\b(repete|repetir|repita|fala de novo|de novo|nao entendi)\b/.test(n)) return { tipo: 'repetir' };
    if (/\b(ajuda|o que voce faz|o que voce sabe|o que eu posso|quais comandos|comandos|como funciona|como te uso|como usar)\b/.test(n) && qtd <= 8) return { tipo: 'ajuda' };
    if (qtd <= 4 && /^(sair|deslogar|logout|fazer logout|encerrar sessao|sair do app|sair do aplicativo)\b/.test(n)) return { tipo: 'sair' };
    var m = limpo.match(/^\s*(?:registrar\s+)?(?:uma\s+)?(?:ocorr[eê]ncia|relato|relatar|aconteceu|emerg[eê]ncia)\s*[:,.-]?\s+(.{5,})$/i);
    if (m) return { tipo: 'ocorrencia', relato: m[1].trim() };
    var d = destinoDe(limpo);
    if (d) return { tipo: 'navegar', destino: d };
    return null;
  }

  /* ---------------- Voz ---------------- */

  // Voz do Jarvis: masculina (pedido da diretoria). Procura uma voz masculina em português;
  // se o aparelho não tiver, usa a melhor voz em português com o tom mais grave.
  var MASCULINAS = /antonio|ant[oô]nio|daniel|felipe|f[aá]bio|humberto|j[uú]lio|nicolau|val[eé]rio|donato|leonel|mac[eé]rio|eddy|reed|rocko|grandpa|ricardo|male|masculin|homem|pt-br-x-ptd|ptd-|-ptd/i;
  var FEMININAS = /luciana|francisca|thalita|maria|female|feminin|mulher|joana|catarina|fernanda|helo|vit[oó]ria|yara|leila|leticia|let[ií]cia|manuela|giovanna|brenda|elza|raquel|afs|pte/i;
  var CHAVE_VOZ = 'jarvis-voz';
  var vozPt = null, vozMasculina = false;
  function vozesPt() {
    if (!sintese) return [];
    return (sintese.getVoices() || []).filter(function (v) { return /^pt/i.test(v.lang); });
  }
  function ehMasculina(v) { return !!v && MASCULINAS.test(v.name + ' ' + (v.voiceURI || '')); }
  function escolherVoz() {
    var vs = vozesPt();
    var salva = null; try { salva = global.localStorage && global.localStorage.getItem(CHAVE_VOZ); } catch (e) { /* ignora */ }
    var escolhida = salva && vs.filter(function (v) { return v.name === salva; })[0];
    if (!escolhida) {
      var nota = function (v) {
        var n = 0;
        if (ehMasculina(v)) n -= 10;
        else if (FEMININAS.test(v.name)) n += 5;
        if (/^pt[-_]BR/i.test(v.lang)) n -= 3;
        if (/natural|online|neural|premium|enhanced|melhorad|google/i.test(v.name)) n -= 1;
        return n;
      };
      escolhida = vs.slice().sort(function (a, b) { return nota(a) - nota(b); })[0] || null;
    }
    vozPt = escolhida;
    vozMasculina = ehMasculina(escolhida);
    if (ui && ui.atualizarVozes) ui.atualizarVozes();
  }
  // Tom: no Android o navegador só mostra "Português (Brasil)" e usa a voz escolhida nas
  // configurações do celular, sem dizer se é de homem ou de mulher. Por isso o tom é ajustável.
  var CHAVE_TOM = 'jarvis-tom';
  function tomAtual() {
    var t = null; try { t = global.localStorage && global.localStorage.getItem(CHAVE_TOM); } catch (e) { /* ignora */ }
    return t || (vozMasculina ? 'normal' : 'grave');
  }
  function definirTom(t) { try { global.localStorage.setItem(CHAVE_TOM, t); } catch (e) { /* ignora */ } }
  function ehAndroid() { return /Android/i.test((global.navigator && global.navigator.userAgent) || ''); }
  function definirVoz(nome) {
    try { if (nome) global.localStorage.setItem(CHAVE_VOZ, nome); else global.localStorage.removeItem(CHAVE_VOZ); } catch (e) { /* ignora */ }
    escolherVoz();
  }
  if (sintese) {
    escolherVoz();
    if (typeof sintese.addEventListener === 'function') sintese.addEventListener('voiceschanged', escolherVoz);
    else sintese.onvoiceschanged = escolherVoz;
  }

  /** Divide em frases curtas: o Chrome corta falas longas (~15 s). */
  function emFrases(t) {
    var partes = String(t || '').replace(/\s+/g, ' ').match(/[^.!?;:]+[.!?;:]*/g) || [];
    var out = [];
    partes.forEach(function (p) {
      p = p.trim(); if (!p) return;
      while (p.length > 180) {
        var corte = p.lastIndexOf(',', 180); if (corte < 60) corte = p.lastIndexOf(' ', 180);
        out.push(p.slice(0, corte + 1)); p = p.slice(corte + 1).trim();
      }
      out.push(p);
    });
    return out;
  }

  /** Ajusta a pronúncia de siglas e códigos. */
  function paraFala(t) {
    return String(t || '')
      .replace(/POP-ARA-0*(\d+)/g, 'POP $1')
      .replace(/RIC-ARA-0*(\d+)/g, 'Regulamento Interno')
      .replace(/\bPOPs\b/g, 'pópis').replace(/\bPOP\b/g, 'póp')
      .replace(/\b12x36\b/gi, '12 por 36').replace(/\b5x2\b/gi, '5 por 2')
      .replace(/\bapto\b/gi, 'apartamento').replace(/\bArt\.\s*/g, 'artigo ')
      .replace(/\s*·\s*/g, ', ')
      .replace(/[*_#>]/g, '');
  }

  var ultimaFala = '';
  var falando = false;
  function falar(texto, aoTerminar) {
    ultimaFala = texto;
    if (!sintese || !global.SpeechSynthesisUtterance) { if (aoTerminar) aoTerminar(); return; }
    sintese.cancel();
    var frases = emFrases(paraFala(texto));
    if (!frases.length) { if (aoTerminar) aoTerminar(); return; }
    falando = true; notificar();
    frases.forEach(function (f, i) {
      var u = new global.SpeechSynthesisUtterance(f);
      u.lang = (vozPt && vozPt.lang) || 'pt-BR'; if (vozPt) u.voice = vozPt; u.rate = 1.0;
      // Sem voz masculina no aparelho: deixa a voz disponível mais grave.
      u.pitch = tomAtual() === 'grave' ? 0.6 : 1;
      if (i === frases.length - 1) {
        u.onend = u.onerror = function () { falando = false; notificar(); if (aoTerminar) aoTerminar(); };
      }
      sintese.speak(u);
    });
  }
  function calar() { if (sintese) sintese.cancel(); falando = false; notificar(); }

  /** iPhone/Safari só liberam a voz se a primeira fala nascer de um toque. */
  var destravado = false;
  function destravarVoz() {
    if (destravado || !sintese || !global.SpeechSynthesisUtterance) return;
    destravado = true;
    try { var u = new global.SpeechSynthesisUtterance(' '); u.volume = 0; sintese.speak(u); } catch (e) { /* ignora */ }
  }

  var rec = null;
  /** Ouve uma frase. cb: { parcial(t), final(t), erro(msg), fim() } */
  function ouvir(cb) {
    cb = cb || {};
    if (!Reconhecedor) { if (cb.erro) cb.erro('Este navegador não reconhece fala. Use o Chrome (Android) ou o Safari (iPhone), ou digite abaixo.'); return; }
    pararDeOuvir();
    calar();
    var r = new Reconhecedor();
    rec = r;
    r.lang = 'pt-BR'; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
    var final = '';
    var deuErro = false;
    r.onresult = function (e) {
      var parcial = '';
      for (var i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) final += e.results[i][0].transcript; else parcial += e.results[i][0].transcript;
      }
      if (cb.parcial) cb.parcial((final + ' ' + parcial).trim());
    };
    r.onerror = function (e) {
      deuErro = true;
      var msg = { 'not-allowed': 'O microfone está bloqueado. Toque no cadeado da barra de endereço e permita o microfone.',
        'service-not-allowed': 'O microfone está bloqueado neste aparelho. Permita o microfone para o navegador.',
        'no-speech': 'Não ouvi nada. Toque no microfone e fale de novo.',
        'audio-capture': 'Não encontrei um microfone neste aparelho.',
        network: 'O reconhecimento de voz precisa de internet. Verifique a conexão ou digite abaixo.',
        aborted: '' }[e.error];
      if (msg !== '' && cb.erro) cb.erro(msg || 'Não consegui ouvir. Tente de novo.');
    };
    r.onend = function () {
      if (rec === r) rec = null;
      notificar();
      if (final.trim()) { if (cb.final) cb.final(final.trim()); }
      else if (!deuErro && cb.erro) cb.erro('Não ouvi nada. Toque no microfone e fale de novo.');
      if (cb.fim) cb.fim();
    };
    try { r.start(); notificar(); } catch (e) { rec = null; if (cb.erro) cb.erro('Não consegui ligar o microfone. Tente de novo.'); }
  }
  function pararDeOuvir() { if (rec) { var r = rec; rec = null; try { r.abort(); } catch (e) { /* ignora */ } } }

  /* ---------------- Interface (botão flutuante + painel) ---------------- */

  var CSS = '' +
    '.jv-fab{position:fixed;right:16px;bottom:calc(var(--jv-base,16px) + env(safe-area-inset-bottom));z-index:9000;display:flex;align-items:center;gap:8px;' +
    'background:#0f2747;color:#fff;border:2px solid #c9a96a;border-radius:99px;padding:10px 16px 10px 12px;font:700 15px/1 Montserrat,Lato,Arial,sans-serif;' +
    'box-shadow:0 6px 22px rgba(15,39,71,.35);cursor:pointer;-webkit-tap-highlight-color:transparent}' +
    '.jv-fab svg{width:22px;height:22px;fill:#c9a96a}.jv-fab:active{transform:scale(.97)}' +
    '.jv-fab.jv-ativo{background:#c9a96a;color:#0f2747}.jv-fab.jv-ativo svg{fill:#0f2747}' +
    '.jv-fab.jv-ouvindo::after{content:"";position:absolute;inset:-6px;border-radius:99px;border:2px solid #c9a96a;animation:jvPulso 1.2s infinite}' +
    '@keyframes jvPulso{0%{opacity:1;transform:scale(1)}100%{opacity:0;transform:scale(1.18)}}' +
    '.jv-painel{position:fixed;right:12px;left:12px;bottom:calc(var(--jv-base,16px) + 64px + env(safe-area-inset-bottom));z-index:9001;max-width:440px;margin-left:auto;' +
    'background:#fff;color:#2b2b2b;border-radius:16px;box-shadow:0 14px 40px rgba(15,39,71,.35);overflow:hidden;font:15px/1.45 Montserrat,Lato,Arial,sans-serif;' +
    'max-height:min(62vh,calc(100vh - var(--jv-base,16px) - 100px));display:flex;flex-direction:column}' +
    '.jv-painel[hidden]{display:none}' +
    '.jv-cab{background:#0f2747;color:#fff;padding:12px 14px;display:flex;align-items:center;gap:10px;border-bottom:3px solid #c9a96a}' +
    '.jv-cab b{display:block;letter-spacing:2px;font-size:15px}.jv-cab small{display:block;color:#c9a96a;font-size:11px;letter-spacing:.5px}' +
    '.jv-cab .jv-x{margin-left:auto;background:none;border:1px solid #ffffff40;color:#fff;border-radius:10px;padding:6px 10px;font:inherit;font-size:13px;cursor:pointer}' +
    '.jv-corpo{padding:14px;overflow:auto;display:grid;gap:10px}' +
    '.jv-status{font-size:12px;font-weight:800;letter-spacing:1px;text-transform:uppercase;color:#a07d3c}' +
    '.jv-voce{background:#fbfaf7;border:1px solid #ede7dd;border-radius:12px;padding:10px 12px;font-style:italic;color:#0f2747;line-height:1.4;display:block;overflow-wrap:anywhere}' +
    '.jv-voce:empty{display:none}' +
    '.jv-resp{white-space:pre-line}.jv-resp:empty{display:none}' +
    '.jv-resp.jv-alerta{background:#f8e5e3;color:#b3302a;border-left:5px solid #b3302a;border-radius:10px;padding:10px 12px;font-weight:600}' +
    '.jv-acoes{display:flex;gap:8px;flex-wrap:wrap}' +
    '.jv-btn{flex:1 1 120px;border:0;border-radius:12px;padding:12px;font:700 15px Montserrat,Lato,Arial,sans-serif;cursor:pointer;background:#0f2747;color:#fff}' +
    '.jv-btn.jv-sec{background:#fff;color:#0f2747;border:1.5px solid #ede7dd}' +
    '.jv-form{display:flex;gap:8px}.jv-form input{flex:1;min-width:0;border:1.5px solid #ede7dd;border-radius:12px;padding:10px 12px;font:inherit;color:#2b2b2b;background:#fff}' +
    '.jv-form input:focus{outline:none;border-color:#c9a96a}' +
    '.jv-dicas{display:flex;flex-wrap:wrap;gap:6px}.jv-dicas button{font:13px Montserrat,Lato,Arial,sans-serif;padding:6px 10px;border-radius:99px;border:1px solid #ede7dd;background:#fbfaf7;color:#0f2747;cursor:pointer;text-align:left}' +
    '.jv-nota{font-size:11px;color:#7a828b}' +
    '.jv-voz{display:flex;align-items:center;gap:8px;font-size:12px;color:#5d6670}.jv-voz select{flex:1;min-width:0;border:1.5px solid #ede7dd;border-radius:10px;padding:6px 8px;font:13px Montserrat,Lato,Arial,sans-serif;color:#0f2747;background:#fff}' +
    '@media print{.jv-fab,.jv-painel{display:none!important}}';

  var MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z"/></svg>';

  var ui = null;
  var ouvintes = [];
  function notificar() {
    var st = { ouvindo: !!rec, falando: falando };
    ouvintes.forEach(function (f) { try { f(st); } catch (e) { /* ignora */ } });
  }

  function el(tag, attrs, html) {
    var e = doc.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (html != null) e.innerHTML = html;
    return e;
  }

  /**
   * Monta o botão "Jarvis" e o painel.
   * opcoes: {
   *   processar(texto) -> resposta | Promise<resposta>, onde resposta = { fala, texto?, alerta?, depois?() }
   *   dicas: [frases de exemplo], saudacao: texto ao abrir, base: distância do rodapé em px
   * }
   */
  function montar(opcoes) {
    if (!doc) return null;
    desmontar();
    var o = opcoes || {};
    if (!doc.getElementById('jv-estilo')) { var s = el('style', { id: 'jv-estilo' }); s.textContent = CSS; doc.head.appendChild(s); }

    var fab = el('button', { type: 'button', 'class': 'jv-fab', 'aria-label': 'Falar com o assistente de voz', 'aria-expanded': 'false' }, MIC + '<span>Assistente de voz</span>');
    var painel = el('section', { 'class': 'jv-painel', role: 'dialog', 'aria-label': 'Assistente de voz da ARATAN', hidden: '' });
    painel.innerHTML = '' +
      '<div class="jv-cab">' + MIC.replace('<svg', '<svg style="width:26px;height:26px;fill:#c9a96a"') +
      '<div><b>ASSISTENTE DE VOZ</b><small>ARATAN · Gerência e Supervisão</small></div><button type="button" class="jv-x">Fechar</button></div>' +
      '<div class="jv-corpo">' +
      '<div class="jv-status" aria-live="polite"></div>' +
      '<div class="jv-voce"></div>' +
      '<div class="jv-resp" aria-live="polite"></div>' +
      '<div class="jv-acoes"><button type="button" class="jv-btn jv-falar">🎤 Falar</button><button type="button" class="jv-btn jv-sec jv-parar">⏹ Parar</button></div>' +
      '<form class="jv-form"><input type="text" placeholder="Ou digite aqui…" enterkeyhint="send" aria-label="Digite para o assistente"><button type="submit" class="jv-btn" style="flex:0 0 auto">Enviar</button></form>' +
      '<div class="jv-dicas"></div>' +
      '<label class="jv-voz">Voz <select aria-label="Voz do assistente"></select></label>' +
      '<label class="jv-voz jv-tom">Tom <select aria-label="Tom da voz"><option value="normal">Normal</option><option value="grave">Grave (mais masculino)</option></select></label>' +
      '<div class="jv-nota jv-android" hidden>No Android, a voz masculina se escolhe no celular: Configurações › Acessibilidade › Saída de texto para fala › ⚙ do Google › Instalar dados de voz › Português (Brasil) › escolha uma voz de homem. Depois deixe o Tom em Normal.</div>' +
      '<div class="jv-nota">A voz é reconhecida pelo próprio celular. Sem custo.</div>' +
      '</div>';
    if (o.base) painel.style.setProperty('--jv-base', o.base + 'px');
    if (o.base) fab.style.setProperty('--jv-base', o.base + 'px');
    doc.body.appendChild(painel); doc.body.appendChild(fab);

    var $ = function (sel) { return painel.querySelector(sel); };
    var status = $('.jv-status'), voce = $('.jv-voce'), resp = $('.jv-resp'), entrada = $('.jv-form input');

    function setStatus(t) { status.textContent = t || ''; }
    function mostrarResposta(r) {
      resp.textContent = r.texto || r.fala || '';
      resp.className = 'jv-resp' + (r.alerta ? ' jv-alerta' : '');
    }

    function responder(r) {
      if (!r) return;
      mostrarResposta(r);
      if (r.fala) { setStatus('Falando'); falar(r.fala, function () { setStatus(''); if (r.depois) r.depois(); }); }
      else { setStatus(''); if (r.depois) r.depois(); }
    }

    function tratar(texto) {
      voce.textContent = '“' + texto + '”';
      setStatus('Pensando');
      var c = entender(texto);
      if (c && c.tipo === 'calar') { calar(); setStatus(''); mostrarResposta({ texto: 'Ok.' }); return; }
      if (c && c.tipo === 'repetir') { responder({ fala: ultimaFala || 'Ainda não falei nada.' }); return; }
      if (c && c.tipo === 'vazio') { setStatus(''); return; }
      Promise.resolve(o.processar ? o.processar(limparChamado(texto), c) : null).then(function (r) {
        responder(r || { fala: 'Não entendi. Diga, por exemplo: abrir POPs, abrir escalas, ou descreva a ocorrência.' });
      }, function () { responder({ fala: 'Tive um problema para responder. Tente de novo.' }); });
    }

    function escutar() {
      destravarVoz();
      setStatus('Ouvindo… pode falar'); voce.textContent = '';
      ouvir({
        parcial: function (t) { voce.textContent = t; },
        final: tratar,
        erro: function (m) { setStatus(''); mostrarResposta({ texto: m }); },
      });
    }

    function abrir(comVoz) {
      painel.hidden = false; fab.setAttribute('aria-expanded', 'true'); fab.classList.add('jv-ativo');
      if (!resp.textContent && o.saudacao) mostrarResposta({ texto: o.saudacao });
      if (comVoz !== false && Reconhecedor) escutar();
    }
    function fechar() {
      painel.hidden = true; fab.setAttribute('aria-expanded', 'false'); fab.classList.remove('jv-ativo');
      pararDeOuvir(); calar(); setStatus('');
    }

    var dicas = $('.jv-dicas');
    (o.dicas || []).forEach(function (d) {
      var b = el('button', { type: 'button' }); b.textContent = d;
      b.addEventListener('click', function () { destravarVoz(); tratar(d); });
      dicas.appendChild(b);
    });

    fab.addEventListener('click', function () { if (painel.hidden) abrir(); else if (rec) pararDeOuvir(); else escutar(); });
    $('.jv-x').addEventListener('click', fechar);
    $('.jv-falar').addEventListener('click', escutar);
    $('.jv-parar').addEventListener('click', function () { pararDeOuvir(); calar(); setStatus(''); });
    $('.jv-form').addEventListener('submit', function (e) {
      e.preventDefault(); destravarVoz();
      var t = entrada.value.trim(); if (!t) return; entrada.value = ''; tratar(t);
    });
    if (!Reconhecedor) $('.jv-falar').style.display = 'none';

    var sel = $('.jv-voz select');
    function atualizarVozes() {
      var vs = vozesPt();
      var caixa = sel.parentNode;
      if (vs.length < 2) { caixa.style.display = 'none'; return; }
      caixa.style.display = '';
      sel.innerHTML = '';
      vs.slice().sort(function (a, b) { return (ehMasculina(b) ? 1 : 0) - (ehMasculina(a) ? 1 : 0); }).forEach(function (v) {
        var op = doc.createElement('option'); op.value = v.name;
        op.textContent = (ehMasculina(v) ? '♂ ' : '') + v.name.replace(/^(Microsoft|Google)\s*/, '').slice(0, 40);
        if (vozPt && v.name === vozPt.name) op.selected = true;
        sel.appendChild(op);
      });
    }
    var selTom = $('.jv-tom select');
    selTom.value = tomAtual();
    selTom.addEventListener('change', function () { destravarVoz(); definirTom(selTom.value); falar('Olá, eu sou o assistente de voz da ARATAN. Esta é a minha voz.'); });
    if (ehAndroid() && !vozMasculina) $('.jv-android').hidden = false;
    sel.addEventListener('change', function () { destravarVoz(); definirVoz(sel.value); falar('Olá, eu sou o assistente de voz da ARATAN. Esta é a minha voz.'); });
    atualizarVozes();

    var aoMudar = function (st) {
      fab.classList.toggle('jv-ouvindo', st.ouvindo);
      $('.jv-falar').textContent = st.ouvindo ? '🎤 Ouvindo…' : '🎤 Falar';
    };
    ouvintes.push(aoMudar);

    ui = { fab: fab, painel: painel, abrir: abrir, fechar: fechar, responder: responder, tratar: tratar, aoMudar: aoMudar, atualizarVozes: atualizarVozes };
    return ui;
  }

  function desmontar() {
    if (!ui) return;
    pararDeOuvir(); calar();
    ouvintes = ouvintes.filter(function (f) { return f !== ui.aoMudar; });
    ui.fab.remove(); ui.painel.remove(); ui = null;
  }

  /* ---------------- Respostas prontas ---------------- */

  function ajudaGeral() {
    return 'Eu sou o assistente de voz da ARATAN. Posso abrir os aplicativos: diga "abrir POPs" ou "abrir escalas". ' +
      'Para uma ocorrência, descreva o que aconteceu, por exemplo: "morador embriagado no bloco B". Eu indico o POP e leio os passos. ' +
      'Diga "repetir" para ouvir de novo e "parar" para eu me calar.';
  }

  global.Jarvis = {
    versao: '1.0',
    suporte: { ouvir: !!Reconhecedor, falar: !!sintese },
    norm: norm, limparChamado: limparChamado, entender: entender, destinoDe: destinoDe, DESTINOS: DESTINOS,
    falar: falar, calar: calar, ouvir: ouvir, pararDeOuvir: pararDeOuvir, paraFala: paraFala, emFrases: emFrases,
    montar: montar, desmontar: desmontar, ajudaGeral: ajudaGeral, definirVoz: definirVoz, definirTom: definirTom, tomAtual: tomAtual, ehMasculina: ehMasculina,
    get voz() { return vozPt; },
    get ui() { return ui; },
  };
})(typeof window !== 'undefined' ? window : globalThis);
