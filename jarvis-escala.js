/*
 * Jarvis no Gerador de Escalas: comandos de voz para preencher a escala e gerar o PDF.
 * Não mexe no app.js: só preenche os campos e aperta os botões da própria página.
 * Precisa do núcleo (jarvis.js) carregado antes. Rotas configuráveis na tag <script>:
 *   data-pops="/pops" data-inicio="/admin/inicio"
 */
(function () {
  'use strict';
  var J = window.Jarvis;
  if (!J) return;
  var script = document.currentScript;
  var ROTA_POPS = (script && script.getAttribute('data-pops')) || '/pops';
  var ROTA_INICIO = (script && script.getAttribute('data-inicio')) || '';

  var $ = function (id) { return document.getElementById(id); };
  var MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  var NOMES_MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

  function preencher(id, valor) {
    var e = $(id); if (!e) return false;
    e.value = valor;
    e.dispatchEvent(new Event('input', { bubbles: true }));
    e.dispatchEvent(new Event('change', { bubbles: true }));
    e.dispatchEvent(new Event('blur', { bubbles: true }));
    return true;
  }
  function clicar(el) { if (el && !el.hidden && !el.disabled) { el.click(); return true; } return false; }
  function maiusculaNome(t) {
    return t.replace(/[.!?]+$/, '').trim().toLowerCase().replace(/(^|\s)(\S)/g, function (m, s, c) { return s + c.toUpperCase(); })
      .replace(/\s(Da|De|Do|Das|Dos|E)\s/g, function (m) { return m.toLowerCase(); });
  }

  /** Lista de pendências da conferência legal, como aparece na tela. */
  function pendencias() {
    var itens = [];
    var obrig = { empregadora: 'razão social da empregadora', cnpj: 'CNPJ', condominio: 'condomínio', prepostoNome: 'responsável pela empregadora', prepostoCargo: 'cargo do responsável', cctSindicatos: 'convenção coletiva' };
    Object.keys(obrig).forEach(function (id) { if ($(id) && !$(id).value.trim()) itens.push('falta ' + obrig[id]); });
    var box = $('validacao');
    if (box) {
      box.querySelectorAll('li.al > div').forEach(function (d) { itens.push(d.firstChild ? d.firstChild.textContent : d.textContent); });
      box.querySelectorAll('.aviso.erro > div').forEach(function (d) { itens.push(d.textContent); });
    }
    return itens;
  }

  var CAMPOS = [
    [/^(?:o\s+)?(?:condom[ií]nio|tomador|cliente)\s+(?:[ée]\s+|se chama\s+|chama\s+)?(.+)$/i, 'condominio', 'Condomínio'],
    [/^(?:o\s+)?(?:posto|setor)\s+(?:[ée]\s+)?(.+)$/i, 'posto', 'Posto'],
    [/^(?:a\s+)?(?:empregadora|empresa|raz[aã]o social)\s+(?:[ée]\s+|se chama\s+)?(.+)$/i, 'empregadora', 'Empregadora'],
    [/^(?:o\s+)?(?:munic[ií]pio|cidade)\s+(?:[ée]\s+)?(.+)$/i, 'municipio', 'Município'],
    [/^(?:o\s+)?(?:fiscal|fiscaliza[cç][aã]o)\s+(?:[ée]\s+)?(.+)$/i, 'fiscal', 'Fiscal'],
    [/^(?:o\s+)?(?:respons[aá]vel|preposto)\s+(?:[ée]\s+)?(.+)$/i, 'prepostoNome', 'Responsável'],
    [/^(?:o\s+)?cargo\s+(?:[ée]\s+)?(.+)$/i, 'prepostoCargo', 'Cargo'],
  ];

  function processar(texto, cmd) {
    var n = J.norm(texto);
    var m;
    if (cmd && cmd.tipo === 'ajuda') {
      return { fala: 'No Gerador de Escalas eu entendo: escala 5 por 2 ou escala 12 por 36; mês de janeiro; condomínio, seguido do nome; ' +
        'adicionar colaborador, seguido do nome; distribuir folgas; o que falta; e gerar PDF. Diga voltar ao início para trocar de aplicativo.' };
    }
    if (cmd && cmd.tipo === 'sair') return { fala: 'Para sair, volte ao início e toque em Sair.' };
    if (cmd && cmd.tipo === 'navegar') {
      if (cmd.destino.id === 'escala') return { fala: 'Você já está no Gerador de Escalas. Diga "ajuda" para ouvir os comandos.' };
      if (cmd.destino.id === 'pops') return { fala: 'Abrindo o Assistente de POPs.', depois: function () { location.href = ROTA_POPS + '#pops'; } };
      if (ROTA_INICIO) return { fala: 'Voltando para a tela inicial.', depois: function () { location.href = cmd.destino.id === 'inicio' ? ROTA_INICIO : cmd.destino.rota; } };
      return { fala: 'Aqui eu só abro os POPs. Diga "abrir POPs".' };
    }
    if (cmd && cmd.tipo === 'ocorrencia') {
      return { fala: 'Vou abrir o Assistente de POPs com essa ocorrência.', depois: function () { location.href = ROTA_POPS + '?relato=' + encodeURIComponent(cmd.relato) + '#pops'; } };
    }

    // Tipo de escala
    if (/\b(12\s*(x|por|para)\s*36|doze por trinta e seis|plantao|plantoes)\b/.test(n) && !/explica|como funciona|o que e/.test(n)) {
      clicar(document.querySelector('[data-tipo="12x36"]'));
      return { fala: 'Pronto: escala 12 por 36. Plantão de 12 horas e 36 de descanso.' };
    }
    if (/\b(5\s*(x|por|para)\s*2|cinco por dois)\b/.test(n) && !/explica|como funciona|o que e/.test(n)) {
      clicar(document.querySelector('[data-tipo="5x2"]'));
      return { fala: 'Pronto: escala 5 por 2. Cinco dias de trabalho e dois de folga.' };
    }
    if (/\b(explica|explicar|como funciona|o que e)\b/.test(n) && /\b(12|doze)\b/.test(n)) {
      return { fala: 'Na 12 por 36 cada colaborador trabalha um plantão de 12 horas e descansa 36. Com intervalo gozado são 11 horas efetivas por plantão; indenizado, 12.' };
    }
    if (/\b(explica|explicar|como funciona|o que e)\b/.test(n) && /\b(5|cinco)\b/.test(n)) {
      return { fala: 'Na 5 por 2 o colaborador trabalha cinco dias e folga dois, com carga semanal de 42 ou 40 horas. O gerador distribui as folgas para o posto nunca ficar sem ninguém e confere o descanso semanal e os feriados.' };
    }

    // Mês
    for (var i = 0; i < 12; i++) {
      var re = new RegExp('\\b(?:mes de |mes |escala de |para |pra )?' + MESES[i] + '(?: de (\\d{4}))?\\b');
      if ((m = n.match(re)) && n.split(' ').length <= 6) {
        var hoje = new Date();
        var ano = m[1] ? +m[1] : (i < hoje.getMonth() ? hoje.getFullYear() + 1 : hoje.getFullYear());
        preencher('mes', ano + '-' + String(i + 1).padStart(2, '0'));
        return { fala: 'Mês da escala: ' + NOMES_MES[i] + ' de ' + ano + '.' };
      }
    }
    if (/\b(proximo mes|mes que vem)\b/.test(n)) {
      var d = new Date(); d.setMonth(d.getMonth() + 1, 1);
      preencher('mes', d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'));
      return { fala: 'Mês da escala: ' + NOMES_MES[d.getMonth()] + ' de ' + d.getFullYear() + '.' };
    }

    // Colaborador
    if ((m = texto.match(/^\s*(?:adicion\w*|inclu\w*|inser\w*|cadastr\w*|coloc\w*|bot\w*|p[oô]e|ponha|acrescent\w*)\s+(?:(?:o|a)\s+)?(?:(?:colaborador(?:a)?|funcion[áa]ri[oa]|pessoa|nome|vigilante|porteir[oa]|zelador(?:a)?|ASG)\s+)?(.{3,})$/i))) {
      var nome = maiusculaNome(m[1]);
      if (nome.split(' ').length < 2) return { fala: 'Diga o nome completo do colaborador, por exemplo: adicionar Maria Souza.' };
      var mulher = /\b(colaboradora|funcionaria|porteira|zeladora|a)\b/.test(J.norm(texto.split(m[1])[0] || ''));
      var bt = document.querySelector('[data-sexo="' + (mulher ? 'F' : 'M') + '"]'); if (bt) bt.click();
      preencher('novoNome', nome);
      clicar($('btnAdd'));
      return { fala: nome + ' adicionad' + (mulher ? 'a' : 'o') + '. Confira matrícula e função na lista.' };
    }

    if (/\bdistribu/.test(n) || /\b(organiza|arruma)\w* (as )?folgas\b/.test(n)) {
      if (clicar($('btnDistribuir'))) return { fala: 'Folgas distribuídas para cobrir o posto todos os dias. Confira a grade.' };
      return { fala: 'A distribuição de folgas é para escala 5 por 2 com pelo menos dois colaboradores.' };
    }

    if (/\b(o que falta|falta algo|falta alguma coisa|pendencia|pendencias|conferir|conferencia|esta tudo certo|ta tudo certo|posso gerar)\b/.test(n)) {
      var p = pendencias();
      if (!p.length) return { fala: 'Está tudo conferido. Pode gerar o PDF: diga "gerar PDF".' };
      p = p.map(function (t) { t = t.trim().replace(/[.]$/, ''); return t.charAt(0).toUpperCase() + t.slice(1); });
      return { fala: 'Há ' + p.length + (p.length === 1 ? ' pendência' : ' pendências') + '. ' + p.slice(0, 4).join('. ') + (p.length > 4 ? '. E outras, veja na conferência legal.' : '.') };
    }

    if (/\b(gerar|gera|gere|emitir|emite|imprimir|baixar|fazer|faz|salvar)\b.*\b(pdf|escala|rascunho)\b/.test(n) || /^(pdf|gerar pdf)$/.test(n)) {
      var faltam = pendencias().length;
      clicar($('btnPdf'));
      return { fala: faltam ? 'Gerando o PDF. Atenção: ainda há pendências, então ele sai como rascunho. Diga "o que falta" para ouvir.' : 'Gerando o PDF da escala.' };
    }
    if (/\b(compartilhar|compartilha|enviar|manda|mandar)\b/.test(n)) {
      if (clicar($('btnShare'))) return { fala: 'Abrindo o compartilhamento.' };
      return { fala: 'Gere o PDF primeiro; depois diga "compartilhar".' };
    }

    for (var c = 0; c < CAMPOS.length; c++) {
      if ((m = texto.trim().match(CAMPOS[c][0]))) {
        var v = m[1].replace(/[.!?]+$/, '').trim();
        if (CAMPOS[c][1] !== 'prepostoCargo') v = maiusculaNome(v);
        preencher(CAMPOS[c][1], v);
        return { fala: CAMPOS[c][2] + ': ' + v + '.' };
      }
    }

    // Parece uma ocorrência? Manda para os POPs.
    if (n.split(' ').length >= 4) {
      return { fala: 'Isso parece uma ocorrência. Vou abrir o Assistente de POPs.', depois: function () { location.href = ROTA_POPS + '?relato=' + encodeURIComponent(texto); } };
    }
    return { fala: 'Não entendi. Diga "ajuda" para ouvir o que posso fazer aqui.' };
  }

  J.montar({
    base: 84, // acima da barra "Gerar PDF"
    saudacao: 'Olá! Posso preencher a escala por voz. Diga "ajuda" para ouvir os comandos.',
    dicas: ['Escala 12x36', 'Mês de janeiro', 'Adicionar Maria Souza', 'O que falta?', 'Gerar PDF', 'Abrir POPs'],
    processar: processar,
  });
})();
