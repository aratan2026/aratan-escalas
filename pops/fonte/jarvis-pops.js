// Jarvis no Assistente de POPs (página estática): ouve o relato, indica o POP e lê os passos.
// Sem IA e sem custo. Usa as funções da própria página (render, nivel, BY, PASSOS_ALTERADO).
(function () {
  if (!window.Jarvis) return;
  var J = window.Jarvis;
  var NUMERO = { obito: '190', violencia: '190', domestica: '190', crime: '190', sexual: '190', autoexterminio: '192', saude: '192', vulneravel: '190', sinistro: '193' };
  var NOME_NUM = { 190: '190, a Polícia', 192: '192, o SAMU', 193: '193, os Bombeiros' };
  var ponto = function (t) { t = String(t).trim(); return /[.!?]$/.test(t) ? t : t + '.'; };

  function fala(r, completo) {
    if (!r) return { fala: 'Descreva a ocorrência para eu indicar o POP.' };
    var partes = [];
    var grave = r.risco && r.risco.grave;
    if (grave) {
      var nums = [];
      r.risco.categorias.forEach(function (c) { var n = NUMERO[c.id]; if (n && nums.indexOf(n) < 0) nums.push(n); });
      partes.push('Atenção: risco de vida. ' + r.risco.categorias.map(function (c) { return c.nome; }).join(', ') + '.');
      partes.push('Proteja a sua vida primeiro, não entre em confronto.');
      partes.push('Ligue agora para ' + (nums.map(function (n) { return NOME_NUM[n]; }).join(', ou ') || '190, 192 ou 193') + '. Depois avise a Gerência.');
    }
    if (!r.principal) {
      partes.push('Não encontrei um POP claro para esse relato. Diga o que aconteceu, onde, quem está envolvido e se há risco.');
      return { fala: partes.join(' '), alerta: !!grave };
    }
    var p = BY[r.principal];
    var g = nivel(r);
    if (!grave) partes.push('Gravidade ' + ({ alto: 'alta', medio: 'média', baixo: 'baixa' })[g.id] + '.');
    partes.push('Aplique o ' + p.code + ': ' + ponto(p.title));
    var loc = Object.keys(r.local || {}).filter(function (k) { return k !== 'Referência'; }).map(function (k) { return k + ' ' + r.local[k]; }).join(', ');
    if (loc) partes.push('Local: ' + loc + '.');
    if (r.alterado && r.alterado.alterado) {
      partes.push('Abordagem segura:');
      PASSOS_ALTERADO.slice(0, completo ? PASSOS_ALTERADO.length : 5).forEach(function (t) { partes.push(ponto(t)); });
    }
    p.etapas.slice(0, completo ? p.etapas.length : 3).forEach(function (e, i) { partes.push('Passo ' + (i + 1) + ': ' + ponto(e[1])); });
    if (!completo && p.etapas.length > 3) partes.push('Os outros passos estão na tela. Diga "ler todos os passos" para ouvir tudo.');
    if (r.compl && r.compl.length) partes.push('Aplique também: ' + r.compl.join(', ') + '.');
    var resumo = [grave ? 'RISCO DE VIDA: ligue já (190 / 192 / 193).' : 'Nível de gravidade ' + g.nome + '.', p.code + ' · ' + p.title,
      loc ? 'Local: ' + loc : '', 'Os passos estão na tela. Diga "ler todos os passos" para ouvir tudo.'].filter(Boolean).join('\n');
    return { fala: partes.join(' '), texto: resumo, alerta: !!grave };
  }

  function analisarTexto(t) { $('#relato').value = t; window.__ultimoResultado = null; render(); return window.__ultimoResultado; }

  J.montar({
    base: innerWidth < 760 ? 88 : 16, // no celular, acima do menu de baixo
    saudacao: 'Olá! Descreva a ocorrência e eu indico o POP e leio os passos.',
    dicas: ['Morador embriagado no bloco B', 'Cheiro de gás no hall', 'Ler todos os passos'].concat(soPops() ? [] : ['Abrir escalas'], ['O que você faz?']),
    processar: function (texto, cmd) {
      var n = J.norm(texto);
      if (cmd && cmd.tipo === 'ajuda') return { fala: J.ajudaGeral() };
      if (cmd && cmd.tipo === 'sair') return { fala: 'Aqui não há login. Para trocar de aplicativo, diga "abrir escalas".' };
      if (cmd && cmd.tipo === 'navegar') {
        if (cmd.destino.id === 'pops') return { fala: 'Você já está no Assistente de POPs. Descreva a ocorrência.' };
        if (soPops() && !acessoDiretoria()) return { fala: 'Por enquanto, só o estudo dos POPs está liberado.' };
        if (cmd.destino.id === 'escala') return { fala: 'Abrindo o Gerador de Escalas.', depois: function () { location.href = '../'; } };
        return { fala: 'Essa área fica no aplicativo Registro, da diretoria.' };
      }
      if (/\b(todos os passos|ler tudo|le tudo|leia tudo|passo a passo completo|ler os passos|leia os passos|quais os passos)\b/.test(n)) {
        return window.__ultimoResultado ? fala(window.__ultimoResultado, true) : { fala: 'Primeiro descreva a ocorrência.' };
      }
      if (/\b(copiar|copia|copie)\b.*\bregistro\b/.test(n)) {
        var b = $('#copiar'); if (!b && soPops() && !acessoDiretoria()) return { fala: 'Por enquanto, só o estudo dos POPs está liberado.' }; if (!b) return { fala: 'Primeiro descreva a ocorrência.' };
        b.click(); return { fala: 'Registro copiado. Agora é só colar no WhatsApp da Gerência.' };
      }
      var relato = cmd && cmd.tipo === 'ocorrencia' ? cmd.relato : texto;
      if (relato.trim().length < 5) return null;
      return fala(analisarTexto(relato));
    },
  });

  // Relato que chegou por link (?relato= ou ?q=), por exemplo vindo do Jarvis das escalas.
  window.__jarvisResponder = function () { if (window.__ultimoResultado && J.ui) { J.ui.abrir(false); J.ui.responder(fala(window.__ultimoResultado)); } };
})();
