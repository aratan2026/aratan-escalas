/* Gerador de Escalas ARATAN: interface e PDF */
(function () {
  'use strict';
  var R = window.Regras;
  var CHAVE = 'aratan-escala-v1';
  var VERSAO = 2;
  var NAVY = [15, 39, 71], NAVY2 = [58, 96, 148], GOLD = [201, 169, 106], GOLD_ESC = [184, 134, 46], BEGE = [237, 231, 221];
  var VERMELHO = [179, 48, 42];
  var CORES = {
    T: { bg: [220, 230, 243], fg: NAVY }, D: { bg: [246, 231, 200], fg: [107, 74, 15] },
    N: { bg: NAVY, fg: [255, 255, 255] }, F: { bg: [255, 255, 255], fg: [140, 149, 160] },
    FT: { bg: [243, 201, 139], fg: [90, 53, 0] }, FT2: { bg: [236, 170, 92], fg: [70, 38, 0] }, 'FT?': { bg: [251, 216, 212], fg: VERMELHO },
    FR: { bg: [227, 239, 229], fg: [46, 115, 71] }, FC: { bg: [233, 227, 245], fg: [75, 47, 134] }
  };
  var NOMES = {
    T: 'Trabalho', D: 'Plantão diurno', N: 'Plantão noturno', F: 'Folga (RSR)', FR: 'Feriado (não trabalhado)', FC: 'Folga compensatória',
    FT: 'Feriado trabalhado'
  };
  var LEGENDA = {
    T: 'Trabalho', D: 'Plantão diurno (12h)', N: 'Plantão noturno (12h)', F: 'Folga: repouso semanal remunerado (RSR)',
    F12: 'Descanso (36h)', FR: 'Feriado (não trabalhado, não é RSR)', FT: 'Feriado trabalhado com folga compensatória (FC)',
    FT2: 'Feriado trabalhado: pagamento em dobro (Súmula 146 TST)', 'FT?': 'Feriado trabalhado sem definição (pendente)',
    FC: 'Folga compensatória de feriado trabalhado'
  };
  var ORDEM_LEG = ['T', 'D', 'N', 'F', 'FR', 'FT', 'FT2', 'FT?', 'FC'];
  var INSALUBRIDADE = [['', 'Não informado'], ['nao', 'Não'], ['minimo', 'Sim, grau mínimo'], ['medio', 'Sim, grau médio'], ['maximo', 'Sim, grau máximo']];

  var $ = function (id) { return document.getElementById(id); };
  var hoje = new Date();
  var estado = carregar();
  var sexoNovo = 'M';

  function padrao() {
    var m = hoje.getMonth() + 1, a = hoje.getFullYear();
    if (hoje.getDate() > 20) { m++; if (m > 12) { m = 1; a++; } }
    return {
      versao: VERSAO,
      empregadora: '', cnpj: '', condominio: '', posto: '', mes: a + '-' + String(m).padStart(2, '0'), tipo: '5x2',
      municipio: 'João Pessoa', uf: 'PB', prepostoNome: '', prepostoCargo: '', fiscal: '',
      cctSindicatos: '', cctVigencia: '', cctRegistro: '',
      semanal: 42, entrada5x2: '07:00', intervalo5x2: 60, trabFeriado: 'compensa', acordoCompensacao: 'nao', minPorDia: 1,
      feriadosLocais: R.feriadosPadraoLocal('João Pessoa', 'PB'), ajustes: {},
      inicioDia: '07:00', inicioNoite: '19:00', intervalo12: 'gozado',
      fichas: true, contatoTel: '', contatoInsta: '', contatoSite: '', colaboradores: []
    };
  }
  /** Aceita dados salvos de versões anteriores. */
  function migrar(s) {
    if (!s || !s.colaboradores) return null;
    if (!s.versao) {
      if (s.responsavel && !s.fiscal) s.fiscal = s.responsavel;
      if (s.convencao && !s.cctSindicatos) s.cctSindicatos = s.convencao;
      if (!s.trabFeriado || s.trabFeriado === 'escolher') s.trabFeriado = s.folgaFeriado ? 'folga' : 'compensa';
    }
    delete s.responsavel; delete s.convencao; delete s.folgaFeriado;
    s.versao = VERSAO;
    s.colaboradores.forEach(function (c) {
      if (c.matricula == null) c.matricula = '';
      if (c.ultimoDomingo == null) c.ultimoDomingo = '';
      if (c.insalubridade == null) c.insalubridade = '';
      if (!c.folgasFixas) c.folgasFixas = [5, 6];
      c.grupo = Math.min(Number(c.grupo) || 0, R.qtdGrupos(c.sexo) - 1);
    });
    return Object.assign(padrao(), s);
  }
  function carregar() {
    try { var s = migrar(JSON.parse(localStorage.getItem(CHAVE))); if (s) return s; } catch (e) { /* ignora */ }
    return padrao();
  }
  function salvar() { try { localStorage.setItem(CHAVE, JSON.stringify(estado)); } catch (e) { /* sem espaço */ } }

  function cfgAtual() {
    var p = (estado.mes || '').split('-');
    return Object.assign({}, estado, {
      ano: parseInt(p[0], 10), mes: parseInt(p[1], 10) - 1, semanal: Number(estado.semanal), intervalo5x2: Number(estado.intervalo5x2),
      minPorDia: Math.max(1, parseInt(estado.minPorDia, 10) || 1)
    });
  }
  function mesValido() { return /^\d{4}-\d{2}$/.test(estado.mes || ''); }

  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.add('mostrar');
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('mostrar'); }, 3200);
  }
  function el(tag, attrs, filhos) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'texto') e.textContent = attrs[k];
      else if (k === 'classe') e.className = attrs[k];
      else if (k.indexOf('on') === 0) e.addEventListener(k.slice(2), attrs[k]);
      else e.setAttribute(k, attrs[k]);
    });
    (filhos || []).forEach(function (f) { if (f) e.appendChild(typeof f === 'string' ? document.createTextNode(f) : f); });
    return e;
  }

  // ---------- CNPJ (numérico ou alfanumérico) ----------
  function cnpjLimpo(s) { return String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, ''); }
  function cnpjValido(s) {
    var c = cnpjLimpo(s);
    if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(c) || /^(.)\1{13}$/.test(c)) return false;
    function dv(base) {
      var soma = 0, peso = 2;
      for (var i = base.length - 1; i >= 0; i--) { soma += (base.charCodeAt(i) - 48) * peso; peso = peso === 9 ? 2 : peso + 1; }
      var r = soma % 11; return r < 2 ? 0 : 11 - r;
    }
    var d1 = dv(c.slice(0, 12)), d2 = dv(c.slice(0, 12) + d1);
    return c.slice(12) === String(d1) + String(d2);
  }
  function cnpjFormatado(s) {
    var c = cnpjLimpo(s);
    return c.length === 14 ? c.slice(0, 2) + '.' + c.slice(2, 5) + '.' + c.slice(5, 8) + '/' + c.slice(8, 12) + '-' + c.slice(12) : String(s || '');
  }

  // ---------- Colaboradores ----------
  function novoId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function adicionar(nome, matricula, funcao, sexo) {
    nome = R.nomeProprio(nome);
    if (!nome) return false;
    var lista = estado.colaboradores, i = lista.length;
    sexo = sexo === 'F' ? 'F' : 'M';
    var mesmoSexo = lista.filter(function (c) { return c.sexo === sexo; }).length;
    lista.push({
      id: novoId(), nome: nome.slice(0, 70), matricula: String(matricula || '').trim().slice(0, 20), funcao: String(funcao || '').trim().slice(0, 40), sexo: sexo,
      modoFolga: 'revezamento', grupo: (mesmoSexo * 3) % R.qtdGrupos(sexo), folgasFixas: [5, 6], entrada: '', ultimoDomingo: '', insalubridade: '',
      turma: i % 2 === 0 ? 'A' : 'B', turno: Math.floor(i / 2) % 2 === 0 ? 'D' : 'N'
    });
    return true;
  }
  /** Escolhe os grupos de rodízio que cobrem melhor o posto (só quem está em rodízio). */
  function distribuir(silencioso) {
    if (estado.tipo !== '5x2' || !mesValido()) return;
    var g = R.distribuirFolgas(cfgAtual());
    var n = 0;
    estado.colaboradores.forEach(function (c) { if (g[c.id] != null && g[c.id] !== c.grupo) { c.grupo = g[c.id]; n++; } });
    if (!silencioso) toast(Object.keys(g).length ? 'Folgas distribuídas (' + n + ' alteração(ões))' : 'Só colaboradores em rodízio são redistribuídos');
  }
  function temAjustes() { return Object.keys(estado.ajustes || {}).length > 0; }

  function textoFolgas(c) {
    if (c.modoFolga === 'fixa') return 'RSR fixos: ' + (c.folgasFixas || []).map(function (d) { return R.DIAS_ABREV[d]; }).join(' e ');
    return 'Rodízio ' + (Number(c.grupo) + 1) + (c.sexo === 'F' ? ' (domingo de folga a cada 15 dias)' : ' (domingo de folga a cada 4 semanas)');
  }

  function renderLista(escala) {
    var ul = $('lista'); ul.innerHTML = '';
    $('vazio').style.display = estado.colaboradores.length ? 'none' : 'block';
    $('btnDistribuir').hidden = estado.tipo !== '5x2' || estado.colaboradores.length < 2;
    var h = estado.colaboradores.filter(function (c) { return c.sexo !== 'F'; }).length;
    var m = estado.colaboradores.length - h;
    var cont = $('contagem'); cont.innerHTML = '';
    if (estado.colaboradores.length) {
      cont.appendChild(el('span', { texto: estado.colaboradores.length + ' colaboradores' }));
      cont.appendChild(el('span', { texto: h + (h === 1 ? ' homem' : ' homens') }));
      cont.appendChild(el('span', { texto: m + (m === 1 ? ' mulher' : ' mulheres') }));
    }
    estado.colaboradores.forEach(function (c, idx) {
      var linha = escala && escala.linhas[idx];
      var li = el('li');
      var nomeIn = el('input', { type: 'text', value: c.nome, classe: 'nomeEdit', 'aria-label': 'Nome completo', autocapitalize: 'words' });
      nomeIn.addEventListener('change', function () { var v = R.nomeProprio(nomeIn.value); if (v) c.nome = v.slice(0, 70); atualizar(); });
      var cab = el('div', { classe: 'cab' }, [
        el('div', { classe: 'quem' }, [nomeIn, el('small', {}, [el('span', { classe: 'tag ' + c.sexo, texto: c.sexo === 'F' ? 'Mulher' : 'Homem' }),
          ' ' + (c.matricula ? 'Matrícula ' + c.matricula : 'Sem matrícula')])]),
        el('button', { classe: 'rem', type: 'button', 'aria-label': 'Remover ' + c.nome, texto: '×', onclick: function () {
          if (confirm('Remover ' + c.nome + ' da escala?')) { estado.colaboradores.splice(idx, 1); delete estado.ajustes[c.id]; atualizar(); }
        } })
      ]);
      li.appendChild(cab);
      var op = el('div', { classe: 'opcoes' });
      function sel(rot, valor, opcoes, aoMudar, classe) {
        var s = el('select');
        opcoes.forEach(function (o) { var e = el('option', { value: o[0], texto: o[1] }); if (String(o[0]) === String(valor)) e.selected = true; s.appendChild(e); });
        s.addEventListener('change', function () { aoMudar(s.value); atualizar(); });
        return el('label', classe ? { classe: classe } : {}, [rot, s]);
      }
      function campo(rot, tipo, valor, aoMudar, classe) {
        var i = el('input', { type: tipo, value: valor || '' });
        i.addEventListener('change', function () { aoMudar(i.value); atualizar(); });
        return el('label', classe ? { classe: classe } : {}, [rot, i]);
      }
      op.appendChild(campo('Matrícula', 'text', c.matricula, function (v) { c.matricula = v.trim().slice(0, 20); }));
      op.appendChild(campo('Função', 'text', c.funcao, function (v) { c.funcao = v.trim().slice(0, 40); }));
      op.appendChild(sel('Sexo', c.sexo, [['M', 'Homem'], ['F', 'Mulher']], function (v) { c.sexo = v; c.grupo = Math.min(c.grupo, R.qtdGrupos(v) - 1); }));
      if (estado.tipo === '12x36') {
        op.appendChild(sel('Turno', c.turno, [['D', 'Diurno'], ['N', 'Noturno']], function (v) { c.turno = v; }));
        op.appendChild(sel('Turma', c.turma, [['A', 'Turma A'], ['B', 'Turma B']], function (v) { c.turma = v; }));
      } else {
        op.appendChild(sel('Folgas (RSR)', c.modoFolga, [['revezamento', 'Rodízio'], ['fixa', 'Dias fixos']], function (v) { c.modoFolga = v; }));
        if (c.modoFolga === 'fixa') {
          var dias = R.DIAS_SEMANA.map(function (d, i) { return [i, d]; });
          op.appendChild(sel('1º RSR', c.folgasFixas[0], dias, function (v) { c.folgasFixas[0] = Number(v); }));
          op.appendChild(sel('2º RSR', c.folgasFixas[1], dias, function (v) { c.folgasFixas[1] = Number(v); }));
        } else {
          var gs = []; for (var g = 0; g < R.qtdGrupos(c.sexo); g++) gs.push([g, 'Rodízio ' + (g + 1)]);
          op.appendChild(sel('Grupo de rodízio', c.grupo, gs, function (v) { c.grupo = Number(v); }));
        }
        var ent = el('input', { type: 'time', value: c.entrada || estado.entrada5x2 });
        ent.addEventListener('change', function () { c.entrada = ent.value === estado.entrada5x2 ? '' : ent.value; atualizar(); });
        op.appendChild(el('label', {}, ['Entrada', ent]));
        op.appendChild(campo('Último domingo de folga no mês anterior', 'date', c.ultimoDomingo, function (v) { c.ultimoDomingo = v; }, 'largo'));
      }
      op.appendChild(sel('Adicional de insalubridade (informativo, conforme PGR/LTCAT)', c.insalubridade || '', INSALUBRIDADE, function (v) { c.insalubridade = v; }, 'largo'));
      li.appendChild(op);
      if (linha) {
        var txt = 'Horário ' + linha.entrada + ' às ' + linha.saida + ' · ' + linha.trabalhados + (estado.tipo === '12x36' ? ' plantões' : ' dias') +
          ' · ' + R.fmtHoras(linha.minutos) + ' no mês';
        if (estado.tipo === '5x2') txt += ' · ' + linha.rsr + ' RSR · ' + textoFolgas(c);
        li.appendChild(el('div', { classe: 'resumo', texto: txt }));
      }
      ul.appendChild(li);
    });
  }

  // ---------- Pré-visualização ----------
  function rotulo(s) {
    if (s.codigo === 'FT') return s.pag === 'dobro' ? 'FT2' : s.pag === 'compensa' ? 'FT' : 'FT?';
    return s.codigo;
  }
  function codigosUsados(escala) {
    var u = {};
    escala.linhas.forEach(function (l) { l.celulas.forEach(function (s) { u[rotulo(s)] = 1; }); });
    return ORDEM_LEG.filter(function (k) { return u[k]; });
  }
  function textoLegenda(k) { return k === 'F' && estado.tipo === '12x36' ? LEGENDA.F12 : LEGENDA[k]; }

  function renderGrade(escala) {
    var t = $('grade'); t.innerHTML = '';
    var leg = $('legenda'); leg.innerHTML = '';
    if (!escala) return;
    codigosUsados(escala).forEach(function (k) {
      leg.appendChild(el('span', {}, [el('i', { classe: 'c-' + k.replace('?', 'p'), texto: k }), textoLegenda(k)]));
    });
    var thead = el('thead'), tr = el('tr');
    tr.appendChild(el('th', { classe: 'nome', texto: 'Colaborador' }));
    escala.dias.forEach(function (d) {
      var cl = d.feriado ? 'fer' : (d.semana >= 5 ? 'fds' : '');
      tr.appendChild(el('th', { classe: cl, title: d.feriado || '' }, [String(d.dia), el('small', { texto: R.DIAS_CURTOS[d.semana] })]));
    });
    thead.appendChild(tr); t.appendChild(thead);
    var tb = el('tbody');
    escala.linhas.forEach(function (l) {
      var r = el('tr');
      r.appendChild(el('td', { classe: 'nome', title: l.colaborador.nome, texto: l.colaborador.nome }));
      l.celulas.forEach(function (s, i) {
        var k = rotulo(s);
        var td = el('td', { classe: 'dia c-' + k.replace('?', 'p') + (s.manual ? ' manual' : ''), texto: k,
          title: (estado.tipo === '12x36' && k === 'F' ? 'Descanso' : LEGENDA[k] || NOMES[s.codigo]) + (s.feriado ? ' · ' + s.feriado : '') + (s.auto ? ' · ajustado para não deixar o posto vazio' : '') });
        td.addEventListener('click', function () { abrirDia(l.colaborador, escala.dias[i], s); });
        r.appendChild(td);
      });
      tb.appendChild(r);
    });
    if (escala.linhas.length) {
      var rc = el('tr', { classe: 'cob' });
      rc.appendChild(el('td', { classe: 'nome', texto: 'Em serviço' }));
      var min = cfgAtual().minPorDia;
      escala.cobertura.forEach(function (c) {
        var td = el('td', { texto: estado.tipo === '12x36' ? c.D + '/' + c.N : String(c.total), title: estado.tipo === '12x36' ? 'Dia/Noite' : '' });
        if (estado.tipo === '5x2' && c.total < min) td.classList.add('baixo');
        rc.appendChild(td);
      });
      tb.appendChild(rc);
    }
    t.appendChild(tb);
  }

  /** Pendências de cadastro que impedem a versão final (o PDF sai como rascunho). */
  function cadastro(cfg) {
    var p = [];
    function exige(ok, item, campo) { p.push({ item: item, ok: !!ok, base: 'Formalização', campo: campo }); }
    exige(String(cfg.empregadora || '').trim(), 'Razão social da empregadora', 'empregadora');
    exige(cnpjValido(cfg.cnpj), 'CNPJ da empregadora válido', 'cnpj');
    exige(String(cfg.condominio || '').trim(), 'Tomador (condomínio / cliente)', 'condominio');
    exige(String(cfg.prepostoNome || '').trim() && String(cfg.prepostoCargo || '').trim(), 'Responsável pela empregadora (nome e cargo)', 'prepostoNome');
    exige(String(cfg.cctSindicatos || '').trim() && String(cfg.cctVigencia || '').trim() && String(cfg.cctRegistro || '').trim(),
      'Convenção coletiva: sindicatos, vigência e registro no MTE', 'cctSindicatos');
    var semMat = (cfg.colaboradores || []).filter(function (c) { return !String(c.matricula || '').trim(); }).map(function (c) { return c.nome; });
    exige(!semMat.length, 'Matrícula de todos os colaboradores' + (semMat.length ? ' (falta: ' + semMat.join(', ') + ')' : ''), 'novaMatricula');
    return p;
  }

  function renderAvisos(res) {
    var box = $('validacao'); box.innerHTML = '';
    if (!estado.colaboradores.length) {
      box.appendChild(el('div', { classe: 'aviso info', texto: 'Adicione os colaboradores para conferir a escala.' }));
      return;
    }
    var pend = res.pendencias;
    box.appendChild(el('div', { classe: 'aviso ' + (pend ? 'erro' : 'ok'), texto: pend
      ? pend + ' pendência(s). O PDF sai como RASCUNHO até que todos os itens estejam conferidos.'
      : 'Escala conferida: todos os itens da revisão legal e da formalização estão em ordem.' }));
    var ul = el('ul', { classe: 'checks' });
    res.checks.forEach(function (k) {
      ul.appendChild(el('li', { classe: k.ok ? 'ok' : 'al' }, [el('b', { texto: k.ok ? 'Conferido' : 'Alerta' }),
        el('div', {}, [k.item, k.base ? el('small', { texto: k.base }) : null])]));
    });
    box.appendChild(ul);
    res.avisos.forEach(function (a) {
      var d = el('div', { classe: 'aviso ' + a.nivel }, [el('div', { texto: a.txt })]);
      if (a.acao) d.appendChild(acoesFeriado(a.acao.colab, a.acao.n));
      box.appendChild(d);
    });
  }

  function infoJornada(cfg) {
    var p = $('infoJornada');
    if (!mesValido()) { p.textContent = 'Escolha o mês da escala.'; return; }
    var lim = R.limiteSemanal(cfg.ano, cfg.mes, R.diasNoMes(cfg.ano, cfg.mes));
    if (estado.tipo === '5x2') {
      var j = R.jornada5x2(cfg);
      p.textContent = 'Jornada de ' + R.fmtHoras(j.diaria) + ' por dia, 5 dias por semana, com 2 repousos semanais (RSR). Limite neste mês: ' + lim + 'h semanais (EC 141/2026). ' + R.notaDivisor(cfg.ano, cfg.mes);
    } else {
      p.textContent = 'Plantões de 12h em dias alternados (média de 42h semanais). Feriados e repouso semanal já ficam compensados (CLT art. 59-A).';
    }
  }

  // ---------- Ajustes por dia ----------
  function colabPorId(id) { return estado.colaboradores.filter(function (c) { return c.id === id; })[0]; }
  function setAjuste(id, n, v) {
    var a = estado.ajustes[id] || (estado.ajustes[id] = {});
    var antes = a[n];
    // ao desfazer uma compensação, remove a folga compensatória ligada a ela
    if (antes && antes.pag === 'compensa') Object.keys(a).forEach(function (k) { if (a[k].codigo === 'FC' && a[k].ref === n) delete a[k]; });
    if (v) a[n] = v; else delete a[n];
    if (!Object.keys(a).length) delete estado.ajustes[id];
  }
  var fmtData = R.fmtDia;
  function diasLivresParaFC(c, nFer) {
    var u = ultimo.escala; if (!u) return [];
    var idx = u.linhas.map(function (l) { return l.colaborador.id; }).indexOf(c.id);
    var out = [];
    u.dias.forEach(function (d, i) { var s = u.linhas[idx].celulas[i]; if (d.n !== nFer && s.codigo === 'T' && !d.feriado) out.push(d.n); });
    return out;
  }
  function escolherFC(c, nFer) {
    var livres = diasLivresParaFC(c, nFer);
    if (!livres.length) { toast('Não há dia de trabalho livre neste mês para a folga compensatória.'); return; }
    var semFer = R.semanaIdx(nFer);
    livres.sort(function (a, b) { return (R.semanaIdx(a) !== semFer) - (R.semanaIdx(b) !== semFer) || a - b; });
    abrirFolha('Folga compensatória de ' + c.nome, 'Escolha o dia da folga que compensa o feriado de ' + fmtData(nFer) + '. De preferência na mesma semana; em outra semana, confira se a convenção permite.',
      livres.map(function (n) {
        return { rot: fmtData(n) + ' (' + R.DIAS_SEMANA[R.diaSemana(n)] + ')', sub: R.semanaIdx(n) === semFer ? 'Mesma semana do feriado' : 'Outra semana', acao: function () {
          setAjuste(c.id, nFer, { codigo: 'FT', pag: 'compensa' }); setAjuste(c.id, n, { codigo: 'FC', ref: nFer }); atualizar();
        } };
      }));
  }
  function acoesFeriado(id, n) {
    var c = colabPorId(id), box = el('div', { classe: 'acoes' });
    if (!c) return box;
    box.appendChild(el('button', { type: 'button', classe: 'pri', texto: 'Folga compensatória', onclick: function () { escolherFC(c, n); } }));
    box.appendChild(el('button', { type: 'button', texto: 'Pagar em dobro', onclick: function () { setAjuste(id, n, { codigo: 'FT', pag: 'dobro' }); atualizar(); } }));
    box.appendChild(el('button', { type: 'button', texto: 'Não trabalha (FR)', onclick: function () { setAjuste(id, n, { codigo: 'FR' }); atualizar(); } }));
    return box;
  }
  function abrirFolha(titulo, sub, opcoes) {
    $('folhaTitulo').textContent = titulo; $('folhaSub').textContent = sub || '';
    var box = $('folhaOpcoes'); box.innerHTML = '';
    opcoes.forEach(function (o) {
      var b = el('button', { type: 'button', classe: o.atual ? 'atual' : '' }, [o.rot, o.sub ? el('small', { texto: o.sub }) : null]);
      b.addEventListener('click', function () { fecharFolha(); o.acao(); });
      box.appendChild(b);
    });
    $('folha').hidden = false;
  }
  function fecharFolha() { $('folha').hidden = true; }
  function abrirDia(c, d, s) {
    var titulo = c.nome + ' · ' + fmtData(d.n) + ' (' + R.DIAS_SEMANA[d.semana] + ')';
    var sub = d.feriado ? 'Feriado: ' + d.feriado + '. Feriado não conta como repouso semanal.' : 'Situação atual: ' + NOMES[s.codigo];
    var ops = [];
    var atual = s.codigo + (s.pag ? ':' + s.pag : '');
    if (estado.tipo === '12x36') {
      ops.push({ rot: 'Plantão', atual: s.trabalha, acao: function () { setAjuste(c.id, d.n, { codigo: c.turno === 'N' ? 'N' : 'D' }); atualizar(); } });
      ops.push({ rot: 'Descanso', atual: !s.trabalha, acao: function () { setAjuste(c.id, d.n, { codigo: 'F' }); atualizar(); } });
    } else if (d.feriado) {
      ops.push({ rot: 'Trabalha e folga em outro dia', sub: 'Folga compensatória (FC), de preferência na mesma semana', atual: atual === 'FT:compensa', acao: function () { escolherFC(c, d.n); } });
      ops.push({ rot: 'Trabalha e recebe em dobro', sub: 'Lei 605/1949, art. 9º, e Súmula 146 do TST', atual: atual === 'FT:dobro', acao: function () { setAjuste(c.id, d.n, { codigo: 'FT', pag: 'dobro' }); atualizar(); } });
      ops.push({ rot: 'Não trabalha no feriado (FR)', sub: 'Os 2 RSR da semana continuam em outros dias', atual: s.codigo === 'FR', acao: function () { setAjuste(c.id, d.n, { codigo: 'FR' }); atualizar(); } });
    } else {
      ops.push({ rot: 'Trabalho', atual: s.codigo === 'T', acao: function () { setAjuste(c.id, d.n, { codigo: 'T' }); atualizar(); } });
      ops.push({ rot: 'Folga: repouso semanal (RSR)', atual: s.codigo === 'F', acao: function () { setAjuste(c.id, d.n, { codigo: 'F' }); atualizar(); } });
      var aj = estado.ajustes[c.id] || {};
      Object.keys(aj).forEach(function (k) {
        var nf = Number(k);
        if (aj[k].pag !== 'compensa') return;
        ops.push({ rot: 'Folga compensatória do feriado de ' + fmtData(nf), atual: s.codigo === 'FC' && s.ref === nf, acao: function () {
          Object.keys(aj).forEach(function (x) { if (aj[x].codigo === 'FC' && aj[x].ref === nf) delete aj[x]; });
          setAjuste(c.id, d.n, { codigo: 'FC', ref: nf }); atualizar();
        } });
      });
    }
    if (s.manual) ops.push({ rot: 'Voltar ao automático', sub: 'Desfaz o ajuste deste dia', acao: function () { setAjuste(c.id, d.n, null); atualizar(); } });
    abrirFolha(titulo, sub, ops);
  }

  // ---------- Feriados locais ----------
  function renderFeriados() {
    var ul = $('listaFeriados'); ul.innerHTML = '';
    var lista = (estado.feriadosLocais || []).slice().sort(function (a, b) { return a.mes - b.mes || a.dia - b.dia; });
    $('qtdFeriados').textContent = lista.length;
    lista.forEach(function (f) {
      ul.appendChild(el('li', {}, [
        el('b', { texto: String(f.dia).padStart(2, '0') + '/' + String(f.mes).padStart(2, '0') }),
        el('span', { texto: f.nome }), el('small', { texto: f.tipo === 'estadual' ? 'Estadual' : 'Municipal' }),
        el('button', { type: 'button', 'aria-label': 'Remover ' + f.nome, texto: '×', onclick: function () {
          estado.feriadosLocais.splice(estado.feriadosLocais.indexOf(f), 1); atualizar();
        } })
      ]));
    });
    if (!lista.length) ul.appendChild(el('li', {}, [el('span', { texto: 'Nenhum feriado local cadastrado para ' + (estado.municipio || 'o município') + '/' + (estado.uf || 'UF') + '. Inclua abaixo.' })]));
  }
  function ligarFeriados() {
    $('btnFer').addEventListener('click', function () {
      var m = /^(\d{1,2})\/(\d{1,2})$/.exec($('ferData').value.trim());
      var nome = $('ferNome').value.trim();
      if (!m || Number(m[1]) < 1 || Number(m[1]) > 31 || Number(m[2]) < 1 || Number(m[2]) > 12) { toast('Data no formato dd/mm'); $('ferData').focus(); return; }
      if (!nome) { toast('Informe o nome do feriado'); $('ferNome').focus(); return; }
      estado.feriadosLocais.push({ dia: Number(m[1]), mes: Number(m[2]), nome: nome.slice(0, 60), tipo: $('ferTipo').value });
      $('ferData').value = ''; $('ferNome').value = ''; atualizar();
    });
    $('btnFerPadrao').addEventListener('click', function () {
      var p = R.feriadosPadraoLocal(estado.municipio, estado.uf);
      if (!p.length) { toast('Ainda não há lista padrão para ' + (estado.municipio || '') + '/' + (estado.uf || '') + '. Inclua os feriados à mão.'); return; }
      estado.feriadosLocais = p; atualizar(); toast('Lista de ' + estado.municipio + '/' + estado.uf + ' restaurada');
    });
    ['municipio', 'uf'].forEach(function (id) {
      $(id).addEventListener('change', function () {
        var p = R.feriadosPadraoLocal(estado.municipio, estado.uf);
        if (p.length) { estado.feriadosLocais = p; toast('Feriados de ' + estado.municipio + '/' + estado.uf + ' carregados'); }
        else { estado.feriadosLocais = []; $('boxFeriados').open = true; toast('Cadastre os feriados estaduais e municipais de ' + (estado.municipio || 'seu município')); }
        atualizar();
      });
    });
    document.querySelectorAll('[data-fechar]').forEach(function (b) { b.addEventListener('click', fecharFolha); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') fecharFolha(); });
  }

  // ---------- Atualização geral ----------
  var ultimo = { escala: null, avisos: [], checks: [], pendencias: 0 };
  function atualizar() {
    salvar();
    document.querySelectorAll('.segmentado button').forEach(function (b) {
      var at = b.dataset.tipo === estado.tipo; b.classList.toggle('ativo', at); b.setAttribute('aria-checked', at);
    });
    $('cfg5x2').classList.toggle('ativo', estado.tipo === '5x2');
    $('cfg12x36').classList.toggle('ativo', estado.tipo === '12x36');
    var cfg = cfgAtual();
    var escala = null, res = { avisos: [], checks: [] };
    if (mesValido()) {
      // ajusta automaticamente a carga semanal ao limite vigente
      var lim = R.limiteSemanal(cfg.ano, cfg.mes, R.diasNoMes(cfg.ano, cfg.mes));
      $('semanal').querySelector('option[value="42"]').disabled = lim < 42;
      if (lim < 42 && Number(estado.semanal) > lim) { estado.semanal = 40; $('semanal').value = '40'; cfg.semanal = 40; salvar(); }
      if (estado.tipo === '5x2') {
        // nunca deixa dia sem ninguém no posto: ajustes automáticos refeitos a cada mudança
        estado.ajustes = R.garantirCobertura(cfg); cfg.ajustes = estado.ajustes; salvar();
      }
      escala = R.gerarEscala(cfg);
      res = R.conferir(cfg, escala);
    }
    var cad = cadastro(cfg);
    res.checks = cad.concat(res.checks);
    res.pendencias = res.checks.filter(function (k) { return !k.ok; }).length + res.avisos.filter(function (a) { return a.nivel === 'erro'; }).length;
    infoJornada(cfg);
    renderFeriados();
    renderLista(escala);
    renderAvisos(res);
    renderGrade(escala);
    ultimo = { escala: escala, avisos: res.avisos, checks: res.checks, pendencias: res.pendencias, cfg: cfg };
    var btn = $('btnPdf');
    btn.textContent = res.pendencias ? 'Gerar RASCUNHO' : 'Gerar PDF';
    btn.classList.toggle('btn-rascunho', !!res.pendencias);
    $('btnShare').hidden = true;
  }

  function ligarCampos() {
    ['empregadora', 'cnpj', 'condominio', 'posto', 'mes', 'municipio', 'uf', 'prepostoNome', 'prepostoCargo', 'fiscal',
      'cctSindicatos', 'cctVigencia', 'cctRegistro', 'semanal', 'entrada5x2', 'intervalo5x2', 'trabFeriado', 'acordoCompensacao', 'minPorDia',
      'inicioDia', 'inicioNoite', 'intervalo12', 'contatoTel', 'contatoInsta', 'contatoSite'].forEach(function (id) {
      var e = $(id); e.value = estado[id] == null ? '' : estado[id];
      e.addEventListener(e.tagName === 'SELECT' || e.type === 'month' || e.type === 'time' || e.type === 'number' ? 'change' : 'input', function () {
        estado[id] = id === 'uf' ? e.value.toUpperCase() : e.value; atualizar();
      });
    });
    $('cnpj').addEventListener('blur', function () { if (cnpjValido(estado.cnpj)) { estado.cnpj = cnpjFormatado(estado.cnpj); $('cnpj').value = estado.cnpj; salvar(); } });
    ['prepostoNome', 'fiscal'].forEach(function (id) {
      $(id).addEventListener('blur', function () { estado[id] = R.nomeProprio(estado[id]); $(id).value = estado[id]; atualizar(); });
    });
    ligarFeriados();
    var f = $('fichas'); f.checked = !!estado.fichas;
    f.addEventListener('change', function () { estado.fichas = f.checked; atualizar(); });
    document.querySelectorAll('.segmentado button').forEach(function (b) {
      b.addEventListener('click', function () { estado.tipo = b.dataset.tipo; atualizar(); });
    });
    document.querySelectorAll('.sexo button').forEach(function (b) {
      b.addEventListener('click', function () {
        sexoNovo = b.dataset.sexo;
        document.querySelectorAll('.sexo button').forEach(function (x) { var a = x === b; x.classList.toggle('ativo', a); x.setAttribute('aria-checked', a); });
      });
    });
    function aposIncluir() { if (!temAjustes()) distribuir(true); atualizar(); }
    function add() {
      var nome = R.nomeProprio($('novoNome').value);
      if (adicionar(nome, $('novaMatricula').value, $('novaFuncao').value, sexoNovo)) {
        toast(nome + ' adicionado(a)');
        $('novoNome').value = ''; $('novaMatricula').value = ''; $('novoNome').focus(); aposIncluir();
      } else { toast('Digite o nome do colaborador'); $('novoNome').focus(); }
    }
    $('btnAdd').addEventListener('click', add);
    $('novoNome').addEventListener('blur', function () { $('novoNome').value = R.nomeProprio($('novoNome').value); });
    $('novoNome').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); add(); } });
    $('btnLote').addEventListener('click', function () {
      var n = 0;
      $('lote').value.split(/\r?\n/).forEach(function (l) {
        var p = l.split(';').map(function (x) { return x.trim(); });
        var sx = (p[3] || '').toUpperCase().charAt(0);
        if (adicionar(p[0], p[1], p[2], sx === 'F' || sx === 'M' ? sx : sexoNovo)) n++;
      });
      $('lote').value = '';
      toast(n + ' colaborador(es) adicionado(s)');
      aposIncluir();
    });
    $('btnDistribuir').addEventListener('click', function () {
      if (temAjustes() && !confirm('Há ajustes manuais na grade. Redistribuir as folgas pode desalinhar esses ajustes. Continuar?')) return;
      distribuir(false); atualizar();
    });
    $('btnPdf').addEventListener('click', gerarPdf);
    $('btnShare').addEventListener('click', compartilhar);
    $('btnExportar').addEventListener('click', function () {
      var blob = new Blob([JSON.stringify(estado, null, 1)], { type: 'application/json' });
      baixar(blob, nomeArquivo('Dados_escala') + '.json');
    });
    $('btnImportar').addEventListener('click', function () { $('arqImportar').click(); });
    $('arqImportar').addEventListener('change', function () {
      var arq = this.files && this.files[0]; if (!arq) return;
      var fr = new FileReader();
      fr.onload = function () {
        try {
          var s = migrar(JSON.parse(fr.result));
          if (!s) throw new Error('formato');
          estado = s; preencherCampos(); atualizar(); toast('Dados da escala carregados');
        } catch (e) { toast('Arquivo inválido'); }
      };
      fr.readAsText(arq);
      this.value = '';
    });
  }
  function preencherCampos() {
    document.querySelectorAll('main input[id], main select[id]').forEach(function (e) {
      if (e.type === 'file' || !(e.id in estado)) return;
      if (e.type === 'checkbox') e.checked = !!estado[e.id]; else e.value = estado[e.id] == null ? '' : estado[e.id];
    });
  }

  // ---------- PDF ----------
  var imagens = {};
  function carregarImagem(src) {
    if (imagens[src]) return Promise.resolve(imagens[src]);
    return fetch(src).then(function (r) { return r.blob(); }).then(function (b) {
      return new Promise(function (ok) {
        var fr = new FileReader(); fr.onload = function () {
          var img = new Image(); img.onload = function () { imagens[src] = { data: fr.result, w: img.naturalWidth, h: img.naturalHeight }; ok(imagens[src]); };
          img.src = fr.result;
        }; fr.readAsDataURL(b);
      });
    });
  }

  function nomeMes(cfg) { return R.MESES[cfg.mes] + ' de ' + cfg.ano; }
  function agora() {
    var d = new Date();
    return d.toLocaleDateString('pt-BR') + ' às ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }
  function nomeArquivo(prefixo) {
    return (prefixo + '_' + estado.tipo + '_' + (estado.condominio || 'condominio') + '_' + estado.mes)
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9_-]+/g, '_');
  }
  function textoConvencao(cfg) {
    var p = [cfg.cctSindicatos, cfg.cctVigencia ? 'vigência ' + cfg.cctVigencia : '', cfg.cctRegistro ? 'registro MTE ' + cfg.cctRegistro : '']
      .map(function (x) { return String(x || '').trim(); }).filter(Boolean);
    return p.length ? p.join(' · ') : 'não informada';
  }
  function textoInsalubridade(v) {
    var m = { nao: 'não', minimo: 'sim, grau mínimo', medio: 'sim, grau médio', maximo: 'sim, grau máximo' };
    return 'Adicional de insalubridade: ' + (m[v] || 'não informado') + ', conforme PGR/LTCAT da empregadora.';
  }
  function listaDias(nums) {
    if (!nums.length) return 'nenhum';
    if (nums.length === 1) return String(nums[0]);
    return nums.slice(0, -1).join(', ') + ' e ' + nums[nums.length - 1];
  }
  function textoFT(l) {
    if (!l.ft) return '-';
    var p = [];
    if (l.ftComp) p.push(l.ftComp + ' compensado' + (l.ftComp > 1 ? 's' : ''));
    if (l.ftDobro) p.push(l.ftDobro + ' em dobro');
    var pend = l.ft - l.ftComp - l.ftDobro;
    if (pend) p.push(pend + ' pendente' + (pend > 1 ? 's' : ''));
    return l.ft + ' (' + p.join('; ') + ')';
  }

  function textoJornada(cfg) {
    if (cfg.tipo === '5x2') {
      var j = R.jornada5x2(cfg);
      var ent = R.hhmmParaMin(cfg.entrada5x2);
      return '5x2 · ' + cfg.semanal + 'h semanais · ' + R.fmtHoras(j.diaria) + ' por dia · entrada padrão ' + cfg.entrada5x2 + ', saída ' +
        R.minParaHHMM(ent + j.diaria + j.intervalo) + ' · intervalo de ' + R.fmtHoras(j.intervalo) + ' · mínimo de ' + cfg.minPorDia + ' no posto por dia';
    }
    return '12x36 · diurno ' + cfg.inicioDia + '–' + R.minParaHHMM(R.hhmmParaMin(cfg.inicioDia) + 720) + ' · noturno ' + cfg.inicioNoite + '–' +
      R.minParaHHMM(R.hhmmParaMin(cfg.inicioNoite) + 720) + ' · intervalo de 1h ' + (cfg.intervalo12 === 'indenizado' ? 'indenizado' : 'gozado');
  }

  function baseLegal(cfg) {
    var local = (cfg.municipio || '-') + '/' + (cfg.uf || '-');
    var comum = [
      'Feriados: feriado não é repouso semanal. Feriado trabalhado: pagamento em dobro, salvo folga compensatória em outro dia (Lei 605/1949, art. 9º; Súmula 146 TST). Feriados nacionais, estaduais e municipais de ' + local + ' marcados na escala.',
      'Mulheres: repouso semanal coincidente com o domingo a cada 15 dias (CLT art. 386).',
      'Intervalo intrajornada de 1h a 2h (CLT art. 71) e 11h de descanso entre jornadas (CLT art. 66).',
      'Trabalho noturno (22h às 5h): adicional mínimo de 20% e hora noturna de 52min30s (CLT art. 73), inclusive na prorrogação (Súmula 60, II, TST).',
      'Horas extras: adicional mínimo de 50% (CF art. 7º, XVI), salvo compensação válida.',
      'Convenção coletiva aplicável: ' + textoConvencao(cfg) + '. Nos temas do art. 611-A da CLT, a convenção prevalece sobre a lei.'
    ];
    if (cfg.tipo === '5x2') {
      return [
        'EC 141/2026: escala 5x2, com 2 repousos semanais remunerados, um deles preferencialmente no domingo; limite de 42h semanais desde 16/12/2026 e de 40h desde 16/12/2027, sem redução salarial.',
        'Jornada de 8h24: até 15/12/2026 (regime de 44h), jornada acima de 8h diárias exige acordo de compensação (CLT art. 59; Súmula 85 TST); sem acordo, os minutos acima de 8h são horas extras. A partir de 16/12/2026, 5 jornadas de até 8h24 sem adicional até 15/12/2027 onde não houver acordo ou convenção firmado até 15/12/2026 (cautelar do STF nas ADIs 8.041 e 8.042, de 12/11/2026, provisória). Havendo convenção, prevalece a convenção.',
        'Portaria MTE 2.041/2026: 2 repousos semanais de 24h; ao menos 1 repouso a cada 6 dias seguidos de trabalho; repouso no domingo preferencialmente ao menos 1 vez a cada 4 semanas, fora do comércio.',
        'Decreto 13.173/2026, art. 5º: divisor 210 para 42h e 200 para 40h, salvo divisor mais favorável.'
      ].concat(comum);
    }
    return [
      'Jornada 12x36 (CLT art. 59-A): 12h de trabalho seguidas de 36h de descanso. Após a EC 141/2026, recomenda-se previsão em convenção ou acordo coletivo da categoria.',
      'A remuneração mensal da 12x36 já abrange o repouso semanal remunerado e os feriados, considerados compensados (CLT art. 59-A, parágrafo único).',
      'Média de 42h semanais (7 plantões a cada 14 dias). Decreto 13.173/2026, art. 5º: divisor 210 para 42h e 200 para 40h.'
    ].concat(comum.slice(1));
  }

  function gerarPdf() {
    var u = ultimo;
    if (!u.escala) { toast('Escolha o mês da escala'); return; }
    if (!estado.colaboradores.length) { toast('Adicione pelo menos um colaborador'); $('novoNome').focus(); return; }
    var rascunho = u.pendencias > 0;
    var btn = $('btnPdf'); btn.disabled = true; btn.textContent = 'Gerando...';
    Promise.all(['assets/logo-horizontal.png', 'assets/simbolo.png', 'assets/marca-dagua.png'].map(carregarImagem))
      .then(function (imgs) { return montarPdf(u.cfg, u.escala, u, { logo: imgs[0], simbolo: imgs[1], marca: imgs[2] }, rascunho); })
      .then(function (doc) {
        var nome = nomeArquivo(rascunho ? 'RASCUNHO_Escala' : 'Escala') + '.pdf';
        var blob = doc.output('blob');
        ultimo.pdf = { blob: blob, nome: nome };
        baixar(blob, nome);
        var arq = new File([blob], nome, { type: 'application/pdf' });
        $('btnShare').hidden = !(navigator.canShare && navigator.canShare({ files: [arq] }));
        toast((rascunho ? 'Rascunho gerado (há pendências): ' : 'PDF gerado: ') + nome);
      })
      .catch(function (e) { console.error(e); toast('Não foi possível gerar o PDF. Tente novamente.'); })
      .then(function () { btn.disabled = false; btn.textContent = ultimo.pendencias ? 'Gerar RASCUNHO' : 'Gerar PDF'; });
  }

  function baixar(blob, nome) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a'); a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }
  function compartilhar() {
    if (!ultimo.pdf) return;
    var arq = new File([ultimo.pdf.blob], ultimo.pdf.nome, { type: 'application/pdf' });
    navigator.share({ files: [arq], title: 'Escala de trabalho', text: 'Escala de trabalho ' + estado.condominio })
      .catch(function () { /* cancelado */ });
  }

  /** Cabeçalho comum: empregadora à esquerda, título ao centro, ARATAN (fiscalização) à direita. */
  function cabecalho(doc, cfg, img, W, M, titulo, sub) {
    var ret = W < 250;
    var lw = ret ? 34 : 40, lh = lw * img.logo.h / img.logo.w;
    var xLogo = W - M - lw;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(5.2); doc.setTextColor.apply(doc, GOLD_ESC);
    doc.text('FISCALIZAÇÃO / SUPERVISÃO DO CONTRATO', W - M, 7.6, { align: 'right' });
    doc.addImage(img.logo.data, 'PNG', xLogo, 9, lw, lh);
    var largEsq = ret ? 78 : 92;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(6); doc.setTextColor.apply(doc, GOLD_ESC);
    doc.text('EMPREGADORA', M, 8);
    var emp = String(cfg.empregadora || '').trim();
    doc.setFontSize(ret ? 10 : 11);
    if (emp) doc.setTextColor.apply(doc, NAVY); else doc.setTextColor.apply(doc, VERMELHO);
    var le = doc.splitTextToSize(emp || '[razão social da empregadora]', largEsq).slice(0, 2);
    doc.text(le, M, 12.6);
    var yE = 12.6 + (le.length - 1) * 4.4 + 4.6;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
    if (cnpjValido(cfg.cnpj)) doc.setTextColor(70, 76, 88); else doc.setTextColor.apply(doc, VERMELHO);
    doc.text('CNPJ ' + (cnpjValido(cfg.cnpj) ? cnpjFormatado(cfg.cnpj) : (cfg.cnpj ? cfg.cnpj + ' (inválido)' : '[não informado]')), M, yE);
    var cx = ret ? M + largEsq + (xLogo - 4 - M - largEsq) / 2 : W / 2;
    var cw = ret ? xLogo - 4 - M - largEsq : 100;
    if (ret) { cx = W - M; }
    var al = ret ? 'right' : 'center';
    var yT = ret ? 9 + lh + 5.5 : 12.5;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(ret ? 12 : 15); doc.setTextColor.apply(doc, NAVY);
    doc.text(titulo, cx, yT, { align: al });
    doc.setFontSize(ret ? 9.5 : 11); doc.setTextColor.apply(doc, GOLD_ESC);
    doc.text(sub, cx, yT + 5.5, { align: al });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.3); doc.setTextColor(70, 76, 88);
    var tom = 'Tomador: ' + (cfg.condominio || '-') + (cfg.posto ? ' · ' + cfg.posto : '');
    doc.text(doc.splitTextToSize(tom, ret ? 110 : cw)[0], cx, yT + 10.3, { align: al });
    var yLinha = Math.max(yT + 13, 9 + lh + 2.5, yE + 3);
    doc.setDrawColor.apply(doc, GOLD); doc.setLineWidth(0.8); doc.line(M, yLinha, W - M, yLinha);
    return yLinha + 3.5;
  }

  function carimboRascunho(doc) {
    var pw = doc.internal.pageSize.getWidth(), ph = doc.internal.pageSize.getHeight();
    doc.saveGraphicsState();
    doc.setGState(new doc.GState({ opacity: 0.13 }));
    doc.setFont('helvetica', 'bold'); doc.setFontSize(pw > 250 ? 110 : 90); doc.setTextColor.apply(doc, VERMELHO);
    doc.text('RASCUNHO', pw / 2, ph / 2 + 18, { align: 'center', angle: 28 });
    doc.restoreGraphicsState();
    doc.setFillColor.apply(doc, VERMELHO); doc.rect(0, 0, pw, 4.2, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(6.8); doc.setTextColor(255);
    doc.text('RASCUNHO · NÃO VÁLIDO PARA ASSINATURA · resolva as pendências da conferência e gere de novo', pw / 2, 2.9, { align: 'center' });
  }

  function montarPdf(cfg, escala, conf, img, rascunho) {
    var jsPDF = window.jspdf.jsPDF;
    var doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    var W = 297, M = 10;
    var eh5 = cfg.tipo === '5x2';
    var tituloTipo = eh5 ? 'ESCALA DE TRABALHO 5x2' : 'ESCALA DE TRABALHO 12x36';
    var homens = cfg.colaboradores.filter(function (c) { return c.sexo !== 'F'; }).length;
    var mulheres = cfg.colaboradores.length - homens;
    var txtEquipe = cfg.colaboradores.length + ' (' + homens + (homens === 1 ? ' homem' : ' homens') + ' e ' + mulheres + (mulheres === 1 ? ' mulher' : ' mulheres') + ')';
    function cab() { return cabecalho(doc, cfg, img, W, M, tituloTipo, nomeMes(cfg).toUpperCase()); }

    // ----- Página 1: quadro geral -----
    var y = cab();
    var info = [
      ['Tomador', cfg.condominio || '-'], ['Posto / setor', cfg.posto || '-'], ['Município / UF', (cfg.municipio || '-') + ' / ' + (cfg.uf || '-')],
      ['Responsável pela empregadora', (cfg.prepostoNome || '-') + (cfg.prepostoCargo ? ' · ' + cfg.prepostoCargo : '')],
      ['Equipe', txtEquipe]
    ];
    var bw = (W - 2 * M - 12) / 5;
    info.forEach(function (it, i) {
      var x = M + i * (bw + 3);
      doc.setFillColor.apply(doc, BEGE); doc.roundedRect(x, y, bw, 11, 1.5, 1.5, 'F');
      doc.setFontSize(6.2); doc.setTextColor.apply(doc, GOLD_ESC); doc.setFont('helvetica', 'bold');
      doc.text(it[0].toUpperCase(), x + 2.5, y + 4);
      doc.setFontSize(8.2); doc.setTextColor.apply(doc, NAVY);
      doc.text(doc.splitTextToSize(it[1], bw - 5)[0], x + 2.5, y + 8.6);
    });
    y += 14.5;
    doc.setFontSize(7.6); doc.setFont('helvetica', 'normal'); doc.setTextColor(70, 76, 88);
    var linhasTopo = ['Jornada: ' + textoJornada(cfg), 'Convenção coletiva: ' + textoConvencao(cfg)];
    if (eh5) linhasTopo.push('Feriado trabalhado: ' + ({ compensa: 'folga compensatória na mesma semana (padrão)', dobro: 'pagamento em dobro', folga: 'não trabalha no feriado', escolher: 'definido caso a caso' })[cfg.trabFeriado || 'compensa'] +
      '  ·  Acordo de compensação (dias até 15/12/2026): ' + (cfg.acordoCompensacao === 'sim' ? 'assinado' : 'não assinado') + '  ·  Fiscalização ARATAN: ' + (cfg.fiscal || '-'));
    linhasTopo.forEach(function (t) { doc.text(doc.splitTextToSize(t, W - 2 * M)[0], M, y); y += 3.8; });
    y += 0.6;

    // Quadro da escala
    var nDias = escala.dias.length;
    var colNome = 46, colTot = 10.5;
    var colDia = (W - 2 * M - colNome - 3 * colTot) / nDias;
    var head1 = [{ content: 'Colaborador', styles: { halign: 'left' } }].concat(escala.dias.map(function (d) { return String(d.dia); }))
      .concat([eh5 ? 'Dias' : 'Plant.', eh5 ? 'RSR' : 'Desc.', 'Horas']);
    var head2 = [{ content: 'Matrícula · função · horário', styles: { halign: 'left', fontStyle: 'normal' } }].concat(escala.dias.map(function (d) { return R.DIAS_CURTOS[d.semana]; }))
      .concat(['trab.', '', 'no mês']);
    var body = escala.linhas.map(function (l) {
      var c = l.colaborador;
      var sub = [c.matricula ? 'Mat. ' + c.matricula : 'Mat. -', c.funcao, l.entrada + '–' + l.saida].filter(Boolean).join(' · ');
      return [{ content: c.nome + '\n' + sub }]
        .concat(l.celulas.map(function (s) { return rotulo(s); }))
        .concat([String(l.trabalhados), String(eh5 ? l.rsr : l.folgas), R.fmtHoras(l.minutos)]);
    });
    body.push([{ content: cfg.tipo === '12x36' ? 'Em serviço (dia/noite)' : 'Em serviço no dia', styles: { halign: 'left' } }]
      .concat(escala.cobertura.map(function (c) { return cfg.tipo === '12x36' ? c.D + '/' + c.N : String(c.total); })).concat(['', '', '']));
    var colStyles = { 0: { cellWidth: colNome, halign: 'left' } };
    for (var i = 1; i <= nDias; i++) colStyles[i] = { cellWidth: colDia };
    colStyles[nDias + 1] = colStyles[nDias + 2] = colStyles[nDias + 3] = { cellWidth: colTot };
    var hLinha = escala.linhas.length > 14 ? 6.2 : escala.linhas.length > 8 ? 8 : 9.5;

    doc.autoTable({
      startY: y, head: [head1, head2], body: body, theme: 'grid', margin: { left: M, right: M, bottom: 16, top: 34 },
      styles: { fontSize: 6.5, cellPadding: 0.7, halign: 'center', valign: 'middle', lineColor: [225, 220, 210], lineWidth: 0.15, textColor: [43, 43, 43], minCellHeight: hLinha, overflow: 'ellipsize' },
      headStyles: { fillColor: NAVY, textColor: 255, fontStyle: 'bold', fontSize: 6.5, minCellHeight: 4.6 },
      columnStyles: colStyles,
      didAddPage: function () { if (doc.getNumberOfPages() > 1) cab(); },
      didParseCell: function (d) {
        var idx = d.column.index - 1;
        if (d.section === 'head' && idx >= 0 && idx < nDias) {
          var dia = escala.dias[idx];
          if (dia.feriado) { d.cell.styles.fillColor = GOLD; d.cell.styles.textColor = NAVY; }
          else if (dia.semana >= 5) d.cell.styles.fillColor = NAVY2;
        }
        if (d.section === 'body') {
          var ehCob = d.row.index === escala.linhas.length;
          if (ehCob) {
            d.cell.styles.fillColor = BEGE; d.cell.styles.fontStyle = 'bold'; d.cell.styles.textColor = NAVY; d.cell.styles.minCellHeight = 5.5;
            if (eh5 && idx >= 0 && idx < nDias && escala.cobertura[idx].total < cfg.minPorDia) { d.cell.styles.fillColor = [251, 216, 212]; d.cell.styles.textColor = VERMELHO; }
            return;
          }
          if (d.column.index === 0) { d.cell.styles.fontSize = 6.3; d.cell.styles.textColor = NAVY; d.cell.styles.overflow = 'linebreak'; }
          if (idx >= 0 && idx < nDias) {
            var k = rotulo(escala.linhas[d.row.index].celulas[idx]);
            d.cell.styles.fillColor = CORES[k].bg; d.cell.styles.textColor = CORES[k].fg; d.cell.styles.fontStyle = k === 'F' ? 'normal' : 'bold';
            if (k.length > 2) d.cell.styles.fontSize = 5.6;
          }
          if (idx >= nDias) { d.cell.styles.fontStyle = 'bold'; d.cell.styles.textColor = NAVY; }
        }
      }
    });
    y = doc.lastAutoTable.finalY + 4.5;

    // Legenda (só os códigos usados) + feriados + divisor
    if (y > 178) { doc.addPage('a4', 'landscape'); y = cab() + 4; }
    var lx = M;
    doc.setFontSize(7.2);
    codigosUsados(escala).forEach(function (k) {
      var c = CORES[k], t = (k === 'F' && !eh5) ? LEGENDA.F12 : LEGENDA[k];
      var larg = 9 + doc.getTextWidth(t) + 5;
      if (lx + larg > W - M) { lx = M; y += 4.6; }
      doc.setFillColor.apply(doc, c.bg); doc.setDrawColor(200, 195, 185); doc.setLineWidth(0.15); doc.rect(lx, y - 3, 7, 4, 'FD');
      doc.setTextColor.apply(doc, c.fg); doc.setFont('helvetica', 'bold'); doc.setFontSize(k.length > 2 ? 5.4 : 6.4);
      doc.text(k, lx + 3.5, y - 0.2, { align: 'center' });
      doc.setFontSize(7.2); doc.setTextColor(70, 76, 88); doc.setFont('helvetica', 'normal'); doc.text(t, lx + 8.5, y);
      lx += larg;
    });
    var fers = escala.dias.filter(function (d) { return d.feriado; });
    y += 5;
    doc.setFillColor.apply(doc, GOLD); doc.rect(M, y - 3, 7, 4, 'F');
    var tf = 'Feriados do mês (nacionais, estaduais e municipais de ' + (cfg.municipio || '-') + '/' + (cfg.uf || '-') + '): ' +
      (fers.length ? fers.map(function (d) { return String(d.dia).padStart(2, '0') + '/' + String(cfg.mes + 1).padStart(2, '0') + ' ' + d.feriado; }).join('; ') : 'nenhum') + '.';
    doc.setTextColor(70, 76, 88); doc.setFontSize(7.2);
    var tfl = doc.splitTextToSize(tf, W - 2 * M - 9);
    doc.text(tfl, M + 8.5, y);
    y += tfl.length * 3.2 + 1.2;
    doc.setFontSize(7); doc.setFont('helvetica', 'bold'); doc.setTextColor.apply(doc, NAVY);
    doc.text(R.notaDivisor(cfg.ano, cfg.mes) + (eh5 ? '  Feriado não conta como repouso semanal (RSR).' : ''), M, y + 0.6);

    // ----- Página 2: resumo, conferência, base legal e assinaturas -----
    doc.addPage('a4', 'landscape');
    y = cab();
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.setTextColor.apply(doc, NAVY);
    doc.text('Resumo por colaborador', M, y + 2.5);
    var resumoHead, resumoBody;
    if (eh5) {
      resumoHead = [['Colaborador', 'Matrícula', 'Função', 'Horário', 'Dias trab.', 'RSR', 'Domingos de folga', 'Feriados (FR)', 'FT (resultado)', 'Folgas comp. (FC)', 'Horas no mês', 'Horas noturnas', 'HE de compensação']];
      resumoBody = escala.linhas.map(function (l) {
        var c = l.colaborador;
        return [c.nome, c.matricula || '-', c.funcao || '-', l.entrada + '–' + l.saida, String(l.trabalhados), String(l.rsr),
          l.domingosFolga + (l.domingosLista && l.domingosLista.length ? ' (' + listaDias(l.domingosLista) + ')' : ''), String(l.fr), textoFT(l), String(l.fc),
          R.fmtHoras(l.minutos), l.noturnosMin ? R.fmtHoras(l.noturnosMin) : '-', l.heMin ? R.fmtHoras(l.heMin) + ' (' + l.heDias + ' dias x ' + R.fmtHoras(l.heMin / l.heDias) + ')' : '-'];
      });
    } else {
      resumoHead = [['Colaborador', 'Matrícula', 'Função', 'Horário', 'Turno / turma', 'Plantões', 'Descansos', 'Dom. trab.', 'Feriados trab.*', 'Horas no mês', 'Horas noturnas']];
      resumoBody = escala.linhas.map(function (l) {
        var c = l.colaborador;
        return [c.nome, c.matricula || '-', c.funcao || '-', l.entrada + '–' + l.saida, (c.turno === 'N' ? 'Noturno' : 'Diurno') + ' / ' + c.turma,
          String(l.trabalhados), String(l.folgas), String(l.domingosTrab), String(l.feriadosTrab), R.fmtHoras(l.minutos), l.noturnosMin ? R.fmtHoras(l.noturnosMin) : '-'];
      });
    }
    var centro = {};
    for (var ci = 4; ci < resumoHead[0].length; ci++) centro[ci] = { halign: 'center' };
    centro[0] = { fontStyle: 'bold', textColor: NAVY, cellWidth: 42 };
    centro[3] = { cellWidth: 19 };
    doc.autoTable({
      startY: y + 4.5, head: resumoHead, body: resumoBody, theme: 'grid', margin: { left: M, right: M, bottom: 16, top: 34 },
      styles: { fontSize: 7.2, cellPadding: 1.3, lineColor: [225, 220, 210], lineWidth: 0.15, textColor: [43, 43, 43], valign: 'middle' },
      headStyles: { fillColor: NAVY, textColor: 255, fontStyle: 'bold', fontSize: 6.8, halign: 'center' },
      alternateRowStyles: { fillColor: [250, 248, 244] },
      columnStyles: centro,
      didAddPage: function () { cab(); }
    });
    y = doc.lastAutoTable.finalY + 3;
    doc.setFontSize(6.6); doc.setTextColor(100, 106, 118); doc.setFont('helvetica', 'normal');
    var nota = 'Equipe: ' + txtEquipe.replace('(', 'colaboradores (') + '. Horas no mês = horas efetivas, sem o intervalo. Horas noturnas = horas reais entre 22h e 5h, mais a prorrogação (base do adicional noturno).';
    if (eh5) nota += ' Dias trab. + RSR + FR + FC = ' + escala.dias.length + ' dias do mês. FT conta como dia trabalhado. HE de compensação = minutos acima de 8h em dias até 15/12/2026 sem acordo de compensação assinado (adicional de 50%).';
    else nota += ' *Na 12x36 os feriados trabalhados já são considerados compensados (CLT art. 59-A, parágrafo único).';
    var nl = doc.splitTextToSize(nota, W - 2 * M);
    doc.text(nl, M, y + 1.5);
    y += nl.length * 2.8 + 1;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.setTextColor.apply(doc, NAVY);
    doc.text(R.notaDivisor(cfg.ano, cfg.mes), M, y + 1.8);
    y += 5;

    // Conferência (esquerda) e base legal (direita)
    var colW = (W - 2 * M - 6) / 2;
    var linhasConf = conf.checks.map(function (k) { return { tag: k.ok ? 'Conferido' : 'Alerta', ok: k.ok, t: k.item + (k.base ? ' (' + k.base + ')' : '') }; })
      .concat(conf.avisos.filter(function (a) { return a.nivel !== 'erro'; }).map(function (a) { return { tag: a.nivel === 'info' ? 'Obs.' : 'Alerta', ok: a.nivel === 'info', t: a.txt }; }))
      .concat(conf.avisos.filter(function (a) { return a.nivel === 'erro'; }).map(function (a) { return { tag: 'Alerta', ok: false, t: a.txt }; }));
    function medir(linhas, w, fs) {
      doc.setFontSize(fs); var n = 0;
      linhas.forEach(function (l) { n += doc.splitTextToSize(typeof l === 'string' ? l : l.t, w).length; });
      return n;
    }
    var fs = 6.6, lhT = 2.75;
    var nConf = medir(linhasConf, colW - 21, fs), nBase = medir(baseLegal(cfg), colW - 9, fs);
    var hBox = 10 + Math.max(nConf + linhasConf.length * 0.25, nBase + baseLegal(cfg).length * 0.25) * lhT;
    if (y + hBox > 168) { doc.addPage('a4', 'landscape'); y = cab() + 2; }
    function caixa(x, yy, w, h, titulo) {
      doc.setFillColor(250, 248, 244); doc.setDrawColor.apply(doc, GOLD); doc.setLineWidth(0.4); doc.roundedRect(x, yy, w, h, 2, 2, 'FD');
      doc.setFillColor.apply(doc, NAVY); doc.roundedRect(x, yy, w, 7, 2, 2, 'F'); doc.rect(x, yy + 4, w, 3, 'F');
      doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(8.2); doc.text(titulo, x + 3, yy + 4.9);
    }
    caixa(M, y, colW, hBox, 'CONFERÊNCIA AUTOMÁTICA');
    var yl = y + 10.5;
    linhasConf.forEach(function (l) {
      doc.setFont('helvetica', 'bold'); doc.setFontSize(5.8);
      if (l.ok) doc.setTextColor(46, 115, 71); else doc.setTextColor.apply(doc, VERMELHO);
      doc.text(l.tag.toUpperCase(), M + 3, yl);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(fs); doc.setTextColor(50, 55, 65);
      var t = doc.splitTextToSize(l.t, colW - 21);
      doc.text(t, M + 18, yl, { lineHeightFactor: 1.18 });
      yl += t.length * lhT + 0.7;
    });
    var xb = M + colW + 6;
    caixa(xb, y, colW, hBox, 'BASE LEGAL APLICADA (dezembro de 2026)');
    yl = y + 10.5;
    baseLegal(cfg).forEach(function (b) {
      doc.setFont('helvetica', 'bold'); doc.setFontSize(fs); doc.setTextColor.apply(doc, GOLD_ESC); doc.text('§', xb + 3, yl);
      doc.setFont('helvetica', 'normal'); doc.setTextColor(50, 55, 65);
      var t = doc.splitTextToSize(b, colW - 9);
      doc.text(t, xb + 6.5, yl, { lineHeightFactor: 1.18 });
      yl += t.length * lhT + 0.7;
    });
    y += hBox + 4;

    doc.setFontSize(6.6); doc.setTextColor(90, 96, 110); doc.setFont('helvetica', 'italic');
    var decl = doc.splitTextToSize('Escala emitida pela empregadora acima identificada, com base na legislação vigente na data de emissão, a ser afixada em local visível ou entregue aos colaboradores e mantida junto ao controle de ponto. A ARATAN atua como fiscalização e supervisão do contrato no posto. A convenção coletiva da categoria prevalece nos temas do art. 611-A da CLT.', W - 2 * M);
    doc.text(decl, M, y);
    y += decl.length * 2.8 + 2;

    // Assinaturas do resumo
    if (y > 170) { doc.addPage('a4', 'landscape'); y = cab() + 14; }
    var ass = [
      ['Responsável pela empregadora', [cfg.prepostoNome, cfg.prepostoCargo].filter(Boolean).join(' · ')],
      ['Fiscalização / Supervisão do contrato (ARATAN)', cfg.fiscal || ''],
      ['Ciência do tomador quanto à cobertura do posto', cfg.condominio || '']
    ];
    var aw = (W - 2 * M - 20) / 3;
    ass.forEach(function (a, i) {
      var x = M + i * (aw + 10);
      doc.setDrawColor.apply(doc, NAVY); doc.setLineWidth(0.3); doc.line(x, y + 10, x + aw, y + 10);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(7.6); doc.setTextColor.apply(doc, NAVY);
      doc.text(a[0], x + aw / 2, y + 13.6, { align: 'center' });
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.2);
      if (a[1]) doc.text(doc.splitTextToSize(a[1], aw)[0], x + aw / 2, y + 17, { align: 'center' });
      doc.text('Data: ____/____/________', x + aw / 2, y + 21, { align: 'center' });
    });

    // ----- Fichas individuais (retrato) -----
    if (cfg.fichas) escala.linhas.forEach(function (l) { fichaIndividual(doc, cfg, escala, l, img); });

    // Rodapé, marca d'água e carimbo de rascunho em todas as páginas
    var total = doc.getNumberOfPages();
    for (var p = 1; p <= total; p++) {
      doc.setPage(p);
      var pw = doc.internal.pageSize.getWidth(), ph = doc.internal.pageSize.getHeight();
      var mw = 52, mh = mw * img.marca.h / img.marca.w;
      doc.addImage(img.marca.data, 'PNG', (pw - mw) / 2, (ph - mh) / 2 + 8, mw, mh);
      if (rascunho) carimboRascunho(doc);
      doc.setDrawColor.apply(doc, GOLD); doc.setLineWidth(0.5); doc.line(M, ph - 12, pw - M, ph - 12);
      doc.addImage(img.simbolo.data, 'PNG', M, ph - 10.5, 6.5 * img.simbolo.w / img.simbolo.h, 6.5);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(7.2); doc.setTextColor.apply(doc, NAVY);
      doc.text('Fiscalização e supervisão: ARATAN Gerenciamento e Supervisão', M + 8, ph - 7.6);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(6.3); doc.setTextColor.apply(doc, GOLD_ESC);
      var contatos = [cfg.contatoTel, cfg.contatoInsta, cfg.contatoSite].filter(function (x) { return x && x.trim(); }).join('  ·  ');
      doc.text('Valorizando pessoas. Preservando patrimônios.' + (contatos ? '   ' + contatos : ''), M + 8, ph - 4.6);
      doc.setTextColor(120, 126, 138);
      doc.text((rascunho ? 'RASCUNHO · ' : '') + 'Gerado em ' + agora() + '  ·  Página ' + p + ' de ' + total, pw - M, ph - 6, { align: 'right' });
    }
    return doc;
  }

  function fichaIndividual(doc, cfg, escala, l, img) {
    doc.addPage('a4', 'portrait');
    var W = 210, M = 12, c = l.colaborador, eh5 = cfg.tipo === '5x2';
    var y = cabecalho(doc, cfg, img, W, M, 'FICHA INDIVIDUAL DE ESCALA', (eh5 ? 'Escala 5x2 · ' : 'Escala 12x36 · ') + nomeMes(cfg));

    doc.setFillColor.apply(doc, NAVY); doc.roundedRect(M, y, W - 2 * M, 16, 2, 2, 'F');
    doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(12.5); doc.text(c.nome, M + 4, y + 6.6);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.3); doc.setTextColor.apply(doc, GOLD);
    var sub = ['Matrícula ' + (c.matricula || '-'), c.funcao, c.sexo === 'F' ? 'Feminino' : 'Masculino', cfg.posto].filter(Boolean).join('  ·  ');
    doc.text(doc.splitTextToSize(sub, W - 2 * M - 8)[0], M + 4, y + 12.2);
    y += 19.5;

    var dados = eh5 ? [
      ['Horário', l.entrada + ' às ' + l.saida], ['Dias de trabalho', String(l.trabalhados)], ['RSR (folgas)', String(l.rsr)],
      ['Feriados (FR)', String(l.fr)], ['Feriados trab. (FT)', String(l.ft)], ['Horas no mês', R.fmtHoras(l.minutos)]
    ] : [
      ['Horário', l.entrada + ' às ' + l.saida], ['Plantões no mês', String(l.trabalhados)], ['Dias de descanso', String(l.folgas)], ['Horas no mês', R.fmtHoras(l.minutos)]
    ];
    var n = dados.length, bw = (W - 2 * M - (n - 1) * 2.5) / n;
    dados.forEach(function (d, i) {
      var x = M + i * (bw + 2.5);
      doc.setFillColor.apply(doc, BEGE); doc.roundedRect(x, y, bw, 12.5, 1.5, 1.5, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(5.8); doc.setTextColor.apply(doc, GOLD_ESC); doc.text(d[0].toUpperCase(), x + 2.2, y + 4.3);
      doc.setFontSize(eh5 && i === 0 ? 9 : 10.5); doc.setTextColor.apply(doc, NAVY); doc.text(d[1], x + 2.2, y + 10);
    });
    y += 16.5;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.8); doc.setTextColor(60, 66, 78);
    var info = [];
    if (eh5) {
      info.push('Repousos semanais (RSR) em ' + R.MESES[cfg.mes].toLowerCase() + ': dias ' + listaDias(l.celulas.map(function (s, i) { return s.codigo === 'F' ? escala.dias[i].dia : 0; }).filter(Boolean)) +
        '. Domingos de folga: ' + listaDias(l.domingosLista || []) + '. Intervalo de ' + R.fmtHoras(R.jornada5x2(cfg).intervalo) + ' para refeição e descanso.');
      var fts = [];
      l.celulas.forEach(function (s, i) {
        var d = escala.dias[i];
        if (s.codigo === 'FT') fts.push(fmtData(d.n) + ': ' + (s.pag === 'dobro' ? 'pagamento em dobro (Súmula 146 TST)' : s.pag === 'compensa' ? 'folga compensatória' + (function () {
          var j = l.celulas.findIndex(function (x) { return x.codigo === 'FC' && x.ref === d.n; }); return j >= 0 ? ' em ' + fmtData(escala.dias[j].n) : ' em outro dia';
        })() : 'PENDENTE de definição'));
        if (s.codigo === 'FR') fts.push(fmtData(d.n) + ': feriado não trabalhado (não conta como RSR)');
      });
      if (fts.length) info.push('Feriados: ' + fts.join('; ') + '.');
      if (l.heMin) info.push('Hora extra de compensação: ' + R.fmtHoras(l.heMin) + ' (' + l.heDias + ' dias até 15/12/2026 x ' + R.fmtHoras(l.heMin / l.heDias) + ', adicional de 50%), por falta de acordo de compensação assinado.');
    } else {
      info.push('Plantão ' + (c.turno === 'N' ? 'noturno' : 'diurno') + ', turma ' + c.turma + '. Intervalo de 1h ' + (cfg.intervalo12 === 'indenizado' ? 'indenizado.' : 'para refeição e descanso.'));
    }
    info.push(textoInsalubridade(c.insalubridade));
    info.forEach(function (t) { var ls = doc.splitTextToSize(t, W - 2 * M); doc.text(ls, M, y); y += ls.length * 3.4 + 0.8; });
    y += 1;

    // Calendário mensal (semana começa na segunda)
    var semanas = [], semana = new Array(7).fill(null);
    escala.dias.forEach(function (d, i) {
      semana[d.semana] = { d: d, s: l.celulas[i] };
      if (d.semana === 6) { semanas.push(semana); semana = new Array(7).fill(null); }
    });
    if (semana.some(Boolean)) semanas.push(semana);
    function textoCel(x) {
      var s = x.s, t = String(x.d.dia) + '\n';
      if (s.codigo === 'F') return t + (eh5 ? 'Folga (RSR)' : 'Descanso');
      if (s.codigo === 'FR') return t + 'Feriado';
      if (s.codigo === 'FT') return t + 'Feriado trab.\n' + (s.pag === 'dobro' ? 'em dobro' : s.pag === 'compensa' ? 'compensado' : 'PENDENTE');
      if (s.codigo === 'FC') return t + 'Folga comp.\n(fer. ' + fmtData(s.ref) + ')';
      return t + ({ T: 'Trabalho', D: 'Plantão dia', N: 'Plantão noite' })[s.codigo];
    }
    var hCel = semanas.length > 5 ? 13 : 14.5;
    doc.autoTable({
      startY: y, theme: 'grid', margin: { left: M, right: M },
      head: [R.DIAS_SEMANA.slice()],
      body: semanas.map(function (s) { return s.map(function (x) { return x ? textoCel(x) : ''; }); }),
      styles: { fontSize: 7.6, halign: 'center', valign: 'middle', minCellHeight: hCel, lineColor: [225, 220, 210], lineWidth: 0.2, cellPadding: 0.8 },
      headStyles: { fillColor: NAVY, textColor: 255, minCellHeight: 6.5 },
      didParseCell: function (d) {
        if (d.section !== 'body') return;
        var x = semanas[d.row.index][d.column.index];
        if (!x) { d.cell.styles.fillColor = [246, 244, 240]; return; }
        var cor = CORES[rotulo(x.s)];
        d.cell.styles.fillColor = cor.bg; d.cell.styles.textColor = cor.fg;
        d.cell.styles.fontStyle = x.s.codigo === 'F' ? 'normal' : 'bold';
      },
      didDrawCell: function (d) {
        if (d.section !== 'body') return;
        var x = semanas[d.row.index][d.column.index];
        if (x && x.d.feriado) { doc.setFillColor.apply(doc, GOLD); doc.rect(d.cell.x, d.cell.y, d.cell.width, 1.4, 'F'); }
      }
    });
    y = doc.lastAutoTable.finalY + 3;
    var fer = escala.dias.filter(function (d) { return d.feriado; });
    doc.setFontSize(6.8); doc.setTextColor(110, 116, 128); doc.setFont('helvetica', 'normal');
    var lf = fer.length ? doc.splitTextToSize('Faixa dourada = feriado (' + fer.map(function (d) { return d.dia + ': ' + d.feriado; }).join('; ') + ').', W - 2 * M) : [];
    if (lf.length) doc.text(lf, M, y + 1);
    y += 3 + lf.length * 2.9;

    // Termo de ciência
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor.apply(doc, NAVY);
    doc.text('Termo de ciência', M, y + 2);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.9); doc.setTextColor(50, 55, 65);
    var termo = 'Declaro que recebi e li esta escala de trabalho de ' + nomeMes(cfg) + ', emitida pela empregadora ' + (cfg.empregadora || '[razão social]') +
      ', com ' + l.trabalhados + (eh5 ? ' dias de trabalho, ' + l.rsr + ' repousos semanais remunerados' + (l.fr ? ', ' + l.fr + ' feriado(s) não trabalhado(s)' : '') + (l.fc ? ', ' + l.fc + ' folga(s) compensatória(s)' : '') : ' plantões e ' + l.folgas + ' dias de descanso') +
      ', no horário de ' + l.entrada + ' às ' + l.saida + '. Estou ciente dos dias de folga, do intervalo para refeição e descanso e de que qualquer alteração será comunicada com antecedência. ' +
      'Horas trabalhadas além desta escala serão registradas no ponto e pagas ou compensadas conforme a lei e a convenção coletiva.';
    var linhas = doc.splitTextToSize(termo, W - 2 * M);
    doc.text(linhas, M, y + 7);
    y += 7 + linhas.length * 3.5 + 13;
    var ph = doc.internal.pageSize.getHeight();
    if (y > ph - 34) y = ph - 34;
    var aw = (W - 2 * M - 12) / 2;
    [['Assinatura do(a) colaborador(a)', c.nome + (c.matricula ? ' · Mat. ' + c.matricula : '')],
      ['Responsável pela empregadora', [cfg.prepostoNome, cfg.prepostoCargo].filter(Boolean).join(' · ')]].forEach(function (a, i) {
      var x = M + i * (aw + 12);
      doc.setDrawColor.apply(doc, NAVY); doc.setLineWidth(0.3); doc.line(x, y, x + aw, y);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(7.8); doc.setTextColor.apply(doc, NAVY); doc.text(a[0], x + aw / 2, y + 3.8, { align: 'center' });
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.3);
      if (a[1]) doc.text(doc.splitTextToSize(a[1], aw)[0], x + aw / 2, y + 7.4, { align: 'center' });
    });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.8); doc.setTextColor(70, 76, 88);
    doc.text('Data: ____/____/________', M, y + 14);
  }

  // ---------- Início ----------
  ligarCampos();
  atualizar();
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(function () { /* offline opcional */ });
  }
})();
