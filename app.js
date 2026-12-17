/* Gerador de Escalas ARATAN: interface e PDF */
(function () {
  'use strict';
  var R = window.Regras;
  var CHAVE = 'aratan-escala-v1';
  var NAVY = [15, 39, 71], NAVY2 = [58, 96, 148], GOLD = [201, 169, 106], GOLD_ESC = [184, 134, 46], BEGE = [237, 231, 221];
  var CORES = {
    T: { bg: [220, 230, 243], fg: NAVY }, D: { bg: [246, 231, 200], fg: [107, 74, 15] },
    N: { bg: NAVY, fg: [255, 255, 255] }, F: { bg: [255, 255, 255], fg: [154, 163, 173] },
    FT: { bg: [243, 201, 139], fg: [90, 53, 0] }, FR: { bg: [227, 239, 229], fg: [46, 115, 71] },
    FC: { bg: [233, 227, 245], fg: [75, 47, 134] }
  };
  var ROTULOS = { T: 'T', D: 'D', N: 'N', F: 'F', FT: 'FT', FR: 'FR', FC: 'FC' };
  var NOMES = { T: 'Trabalho', D: 'Plantão diurno', N: 'Plantão noturno', F: 'Folga', FT: 'Feriado trabalhado', FR: 'Folga no feriado', FC: 'Folga compensatória' };
  var LEGENDA = {
    '5x2': [['T', 'Trabalho'], ['F', 'Folga (repouso semanal)'], ['FT', 'Feriado trabalhado'], ['FR', 'Folga no feriado'], ['FC', 'Folga compensatória']],
    '12x36': [['D', 'Plantão diurno'], ['N', 'Plantão noturno'], ['F', 'Descanso (36h)']]
  };

  var $ = function (id) { return document.getElementById(id); };
  var hoje = new Date();
  var estado = carregar();
  var sexoNovo = 'M';

  function padrao() {
    var m = hoje.getMonth() + 1, a = hoje.getFullYear();
    if (hoje.getDate() > 20) { m++; if (m > 12) { m = 1; a++; } }
    return {
      condominio: '', posto: '', responsavel: '', mes: a + '-' + String(m).padStart(2, '0'), tipo: '5x2',
      semanal: 42, entrada5x2: '07:00', intervalo5x2: 60, trabFeriado: 'escolher',
      municipio: 'João Pessoa', uf: 'PB', convencao: '', feriadosLocais: R.feriadosPadraoLocal('João Pessoa', 'PB'), ajustes: {},
      inicioDia: '07:00', inicioNoite: '19:00', intervalo12: 'gozado',
      fichas: true, contatoTel: '', contatoInsta: '', contatoSite: '', colaboradores: []
    };
  }
  function carregar() {
    try {
      var s = JSON.parse(localStorage.getItem(CHAVE));
      if (s && s.colaboradores) {
        if (!s.trabFeriado) s.trabFeriado = s.folgaFeriado ? 'folga' : 'escolher';
        delete s.folgaFeriado;
        return Object.assign(padrao(), s);
      }
    } catch (e) { /* ignora */ }
    return padrao();
  }
  function salvar() { try { localStorage.setItem(CHAVE, JSON.stringify(estado)); } catch (e) { /* sem espaço */ } }

  function cfgAtual() {
    var p = (estado.mes || '').split('-');
    return Object.assign({}, estado, { ano: parseInt(p[0], 10), mes: parseInt(p[1], 10) - 1, semanal: Number(estado.semanal), intervalo5x2: Number(estado.intervalo5x2) });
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

  // ---------- Colaboradores ----------
  function novoId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function adicionar(nome, funcao, sexo) {
    nome = (nome || '').trim();
    if (!nome) return false;
    var lista = estado.colaboradores;
    var mesmoSexo = lista.filter(function (c) { return c.sexo === sexo; }).length;
    var i = lista.length;
    lista.push({
      id: novoId(), nome: nome.slice(0, 60), funcao: (funcao || '').trim().slice(0, 40), sexo: sexo === 'F' ? 'F' : 'M',
      modoFolga: 'revezamento', grupo: mesmoSexo % 7, folgasFixas: [5, 6], entrada: '',
      turma: i % 2 === 0 ? 'A' : 'B', turno: Math.floor(i / 2) % 2 === 0 ? 'D' : 'N'
    });
    return true;
  }

  function textoFolgas(c) {
    if (c.modoFolga === 'fixa') return 'Folga fixa: ' + (c.folgasFixas || []).map(function (d) { return R.DIAS_ABREV[d]; }).join(' e ');
    return 'Rodízio' + (c.sexo === 'F' ? ' quinzenal, com domingo de folga a cada 15 dias' : ' semanal') + ': as folgas mudam de dia a cada semana (veja a grade)';
  }

  function renderLista(escala) {
    var ul = $('lista'); ul.innerHTML = '';
    $('vazio').style.display = estado.colaboradores.length ? 'none' : 'block';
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
      var cab = el('div', { classe: 'cab' }, [
        el('div', { classe: 'quem' }, [
          el('b', {}, [c.nome, el('span', { classe: 'tag ' + c.sexo, texto: c.sexo === 'F' ? 'Mulher' : 'Homem' })]),
          el('small', { texto: c.funcao || 'Sem função informada' })
        ]),
        el('button', { classe: 'rem', type: 'button', 'aria-label': 'Remover ' + c.nome, texto: '×', onclick: function () {
          if (confirm('Remover ' + c.nome + ' da escala?')) { estado.colaboradores.splice(idx, 1); delete estado.ajustes[c.id]; atualizar(); }
        } })
      ]);
      li.appendChild(cab);
      var op = el('div', { classe: 'opcoes' });
      function sel(rot, valor, opcoes, aoMudar) {
        var s = el('select');
        opcoes.forEach(function (o) { var e = el('option', { value: o[0], texto: o[1] }); if (String(o[0]) === String(valor)) e.selected = true; s.appendChild(e); });
        s.addEventListener('change', function () { aoMudar(s.value); atualizar(); });
        return el('label', {}, [rot, s]);
      }
      op.appendChild(sel('Sexo', c.sexo, [['M', 'Homem'], ['F', 'Mulher']], function (v) { c.sexo = v; }));
      if (estado.tipo === '12x36') {
        op.appendChild(sel('Turno', c.turno, [['D', 'Diurno'], ['N', 'Noturno']], function (v) { c.turno = v; }));
        op.appendChild(sel('Turma', c.turma, [['A', 'Turma A'], ['B', 'Turma B']], function (v) { c.turma = v; }));
      } else {
        op.appendChild(sel('Folgas', c.modoFolga, [['revezamento', 'Rodízio'], ['fixa', 'Dias fixos']], function (v) { c.modoFolga = v; }));
        if (c.modoFolga === 'fixa') {
          var dias = R.DIAS_SEMANA.map(function (d, i) { return [i, d]; });
          op.appendChild(sel('1ª folga', c.folgasFixas[0], dias, function (v) { c.folgasFixas[0] = Number(v); }));
          op.appendChild(sel('2ª folga', c.folgasFixas[1], dias, function (v) { c.folgasFixas[1] = Number(v); }));
        } else {
          op.appendChild(sel('Grupo de rodízio', c.grupo, [0, 1, 2, 3, 4, 5, 6].map(function (g) { return [g, 'Grupo ' + (g + 1)]; }), function (v) { c.grupo = Number(v); }));
        }
        var ent = el('input', { type: 'time', value: c.entrada || estado.entrada5x2 });
        ent.addEventListener('change', function () { c.entrada = ent.value === estado.entrada5x2 ? '' : ent.value; atualizar(); });
        op.appendChild(el('label', {}, ['Entrada', ent]));
      }
      li.appendChild(op);
      if (linha) {
        var txt = 'Horário ' + linha.entrada + ' às ' + linha.saida + ' · ' + linha.trabalhados + (estado.tipo === '12x36' ? ' plantões' : ' dias') +
          ' · ' + R.fmtHoras(linha.minutos) + ' no mês';
        if (estado.tipo === '5x2') txt += ' · ' + textoFolgas(c);
        li.appendChild(el('div', { classe: 'resumo', texto: txt }));
      }
      ul.appendChild(li);
    });
  }

  // ---------- Pré-visualização ----------
  function renderGrade(escala) {
    var t = $('grade'); t.innerHTML = '';
    var leg = $('legenda'); leg.innerHTML = '';
    LEGENDA[estado.tipo].forEach(function (l) {
      leg.appendChild(el('span', {}, [el('i', { classe: 'c-' + l[0], texto: ROTULOS[l[0]] }), l[1]]));
    });
    if (!escala) return;
    var thead = el('thead'), tr = el('tr');
    tr.appendChild(el('th', { classe: 'nome', texto: 'Colaborador' }));
    escala.dias.forEach(function (d) {
      var cl = d.feriado ? 'fer' : (d.semana >= 5 ? 'fds' : '');
      var th = el('th', { classe: cl, title: d.feriado || '' }, [String(d.dia), el('small', { texto: R.DIAS_CURTOS[d.semana] })]);
      tr.appendChild(th);
    });
    thead.appendChild(tr); t.appendChild(thead);
    var tb = el('tbody');
    escala.linhas.forEach(function (l) {
      var r = el('tr');
      r.appendChild(el('td', { classe: 'nome', title: l.colaborador.nome, texto: l.colaborador.nome }));
      l.celulas.forEach(function (s, i) {
        var td = el('td', { classe: 'dia c-' + s.codigo + (s.manual ? ' manual' : ''), texto: ROTULOS[s.codigo] === 'F' ? '' : ROTULOS[s.codigo],
          title: NOMES[s.codigo] + (s.pag === 'dobro' ? ' (pago em dobro)' : s.pag === 'compensa' ? ' (com folga compensatória)' : '') });
        td.addEventListener('click', function () { abrirDia(l.colaborador, escala.dias[i], s); });
        r.appendChild(td);
      });
      tb.appendChild(r);
    });
    if (escala.linhas.length) {
      var rc = el('tr', { classe: 'cob' });
      rc.appendChild(el('td', { classe: 'nome', texto: 'Em serviço' }));
      escala.cobertura.forEach(function (c) {
        rc.appendChild(el('td', { texto: estado.tipo === '12x36' ? c.D + '/' + c.N : String(c.total), title: estado.tipo === '12x36' ? 'Dia/Noite' : '' }));
      });
      tb.appendChild(rc);
    }
    t.appendChild(tb);
  }

  function renderAvisos(avisos) {
    var box = $('validacao'); box.innerHTML = '';
    if (!estado.colaboradores.length) {
      box.appendChild(el('div', { classe: 'aviso info', texto: 'Adicione os colaboradores para conferir a escala.' }));
      return;
    }
    var erros = avisos.filter(function (a) { return a.nivel === 'erro'; }).length;
    box.appendChild(el('div', { classe: 'aviso ' + (erros ? 'erro' : 'ok'), texto: erros
      ? erros + ' ponto(s) impedem a emissão do PDF. Corrija os itens em vermelho.'
      : 'Escala conferida: folgas, descanso semanal, domingos e carga horária dentro das regras.' }));
    avisos.forEach(function (a) {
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
      p.textContent = 'Jornada de ' + R.fmtHoras(j.diaria) + ' por dia, 5 dias por semana, com 2 folgas semanais. Limite legal neste mês: ' + lim + 'h semanais (EC 141/2026).';
    } else {
      p.textContent = 'Plantões de 12h em dias alternados (média de 42h semanais). Feriados e repouso semanal já ficam compensados (CLT art. 59-A).';
    }
  }

  // ---------- Ajustes por dia ----------
  function colabPorId(id) { return estado.colaboradores.filter(function (c) { return c.id === id; })[0]; }
  function setAjuste(id, n, v) {
    var a = estado.ajustes[id] || (estado.ajustes[id] = {});
    // ao desfazer uma compensação, remove a folga compensatória ligada a ela
    var antes = a[n];
    if (antes && antes.pag === 'compensa') Object.keys(a).forEach(function (k) { if (a[k].codigo === 'FC' && a[k].ref === n) delete a[k]; });
    if (antes && antes.codigo === 'FC' && antes.ref != null && a[antes.ref] && a[antes.ref].pag === 'compensa') { /* mantém o feriado; a validação pede novo dia */ }
    if (v) a[n] = v; else delete a[n];
    if (!Object.keys(a).length) delete estado.ajustes[id];
  }
  function fmtData(n) { var d = R.deNum(n); return String(d.d).padStart(2, '0') + '/' + String(d.m + 1).padStart(2, '0'); }
  function diasLivresParaFC(c, nFer) {
    var u = ultimo.escala; if (!u) return [];
    var idx = u.linhas.map(function (l) { return l.colaborador.id; }).indexOf(c.id);
    var out = [];
    u.dias.forEach(function (d, i) { var s = u.linhas[idx].celulas[i]; if (d.n > nFer && s.codigo === 'T') out.push(d.n); });
    return out;
  }
  function escolherFC(c, nFer) {
    var livres = diasLivresParaFC(c, nFer);
    if (!livres.length) { toast('Não há dia de trabalho depois do feriado neste mês para a folga compensatória.'); return; }
    abrirFolha('Folga compensatória de ' + c.nome, 'Escolha o dia da folga que compensa o feriado de ' + fmtData(nFer) + '.',
      livres.map(function (n) {
        return { rot: fmtData(n) + ' (' + R.DIAS_SEMANA[R.diaSemana(n)] + ')', acao: function () {
          setAjuste(c.id, nFer, { codigo: 'FT', pag: 'compensa' }); setAjuste(c.id, n, { codigo: 'FC', ref: nFer }); atualizar();
        } };
      }));
  }
  function acoesFeriado(id, n) {
    var c = colabPorId(id), box = el('div', { classe: 'acoes' });
    if (!c) return box;
    box.appendChild(el('button', { type: 'button', classe: 'pri', texto: 'Pagar em dobro', onclick: function () { setAjuste(id, n, { codigo: 'FT', pag: 'dobro' }); atualizar(); } }));
    box.appendChild(el('button', { type: 'button', texto: 'Folga compensatória', onclick: function () { escolherFC(c, n); } }));
    box.appendChild(el('button', { type: 'button', texto: 'Folga no feriado', onclick: function () { setAjuste(id, n, { codigo: 'FR' }); atualizar(); } }));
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
    var sub = d.feriado ? 'Feriado: ' + d.feriado : 'Situação atual: ' + NOMES[s.codigo];
    var ops = [];
    var atual = s.codigo + (s.pag ? ':' + s.pag : '');
    if (estado.tipo === '12x36') {
      ops.push({ rot: 'Plantão', atual: s.trabalha, acao: function () { setAjuste(c.id, d.n, { codigo: c.turno === 'N' ? 'N' : 'D' }); atualizar(); } });
      ops.push({ rot: 'Descanso', atual: !s.trabalha, acao: function () { setAjuste(c.id, d.n, { codigo: 'F' }); atualizar(); } });
    } else if (d.feriado) {
      ops.push({ rot: 'Trabalha e recebe em dobro', sub: 'Lei 605/1949, art. 9º, e Súmula 146 do TST', atual: atual === 'FT:dobro', acao: function () { setAjuste(c.id, d.n, { codigo: 'FT', pag: 'dobro' }); atualizar(); } });
      ops.push({ rot: 'Trabalha e folga em outro dia', sub: 'Folga compensatória', atual: atual === 'FT:compensa', acao: function () { escolherFC(c, d.n); } });
      ops.push({ rot: 'Folga no feriado', atual: s.codigo === 'FR', acao: function () { setAjuste(c.id, d.n, { codigo: 'FR' }); atualizar(); } });
      ops.push({ rot: 'Folga (repouso semanal)', atual: s.codigo === 'F', acao: function () { setAjuste(c.id, d.n, { codigo: 'F' }); atualizar(); } });
    } else {
      ops.push({ rot: 'Trabalho', atual: s.codigo === 'T', acao: function () { setAjuste(c.id, d.n, { codigo: 'T' }); atualizar(); } });
      ops.push({ rot: 'Folga (repouso semanal)', atual: s.codigo === 'F', acao: function () { setAjuste(c.id, d.n, { codigo: 'F' }); atualizar(); } });
      var pend = [];
      var aj = estado.ajustes[c.id] || {};
      Object.keys(aj).forEach(function (k) { if (aj[k].pag === 'compensa' && Number(k) < d.n) pend.push(Number(k)); });
      pend.forEach(function (nf) {
        ops.push({ rot: 'Folga compensatória do feriado de ' + fmtData(nf), atual: s.codigo === 'FC' && s.ref === nf, acao: function () {
          Object.keys(aj).forEach(function (k) { if (aj[k].codigo === 'FC' && aj[k].ref === nf) delete aj[k]; });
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
  var ultimo = { escala: null, avisos: [] };
  function atualizar() {
    salvar();
    document.querySelectorAll('.segmentado button').forEach(function (b) {
      var at = b.dataset.tipo === estado.tipo; b.classList.toggle('ativo', at); b.setAttribute('aria-checked', at);
    });
    $('cfg5x2').classList.toggle('ativo', estado.tipo === '5x2');
    $('cfg12x36').classList.toggle('ativo', estado.tipo === '12x36');
    var cfg = cfgAtual();
    var escala = null, avisos = [];
    if (mesValido()) {
      // ajusta automaticamente a carga semanal ao limite vigente
      var lim = R.limiteSemanal(cfg.ano, cfg.mes, R.diasNoMes(cfg.ano, cfg.mes));
      $('semanal').querySelector('option[value="42"]').disabled = lim < 42;
      if (lim < 42 && Number(estado.semanal) > lim) { estado.semanal = 40; $('semanal').value = '40'; cfg.semanal = 40; salvar(); }
      escala = R.gerarEscala(cfg);
      avisos = R.validar(cfg, escala);
      if (!String(estado.convencao || '').trim()) avisos.unshift({ nivel: 'aviso', txt: 'Preencha a convenção coletiva aplicável (categoria da empregadora em ' + (estado.municipio || 'seu município') + '/' + (estado.uf || 'UF') + ').' });
      if (!(estado.feriadosLocais || []).length) avisos.unshift({ nivel: 'aviso', txt: 'Nenhum feriado estadual ou municipal cadastrado para ' + (estado.municipio || 'o município') + '/' + (estado.uf || 'UF') + '.' });
    }
    infoJornada(cfg);
    renderFeriados();
    renderLista(escala);
    renderAvisos(avisos);
    renderGrade(escala);
    ultimo = { escala: escala, avisos: avisos, cfg: cfg };
    $('btnShare').hidden = true;
  }

  function ligarCampos() {
    ['condominio', 'posto', 'responsavel', 'mes', 'semanal', 'entrada5x2', 'intervalo5x2', 'inicioDia', 'inicioNoite', 'intervalo12',
      'trabFeriado', 'municipio', 'uf', 'convencao', 'contatoTel', 'contatoInsta', 'contatoSite'].forEach(function (id) {
      var e = $(id); e.value = estado[id];
      e.addEventListener(e.tagName === 'SELECT' || e.type === 'month' || e.type === 'time' ? 'change' : 'input', function () {
        estado[id] = id === 'uf' ? e.value.toUpperCase() : e.value; atualizar();
      });
    });
    ligarFeriados();
    ['fichas'].forEach(function (id) {
      var e = $(id); e.checked = !!estado[id];
      e.addEventListener('change', function () { estado[id] = e.checked; atualizar(); });
    });
    document.querySelectorAll('.segmentado button').forEach(function (b) {
      b.addEventListener('click', function () { estado.tipo = b.dataset.tipo; atualizar(); });
    });
    document.querySelectorAll('.sexo button').forEach(function (b) {
      b.addEventListener('click', function () {
        sexoNovo = b.dataset.sexo;
        document.querySelectorAll('.sexo button').forEach(function (x) { var a = x === b; x.classList.toggle('ativo', a); x.setAttribute('aria-checked', a); });
      });
    });
    function add() {
      if (adicionar($('novoNome').value, $('novaFuncao').value, sexoNovo)) {
        toast($('novoNome').value.trim() + ' adicionado(a)');
        $('novoNome').value = ''; $('novoNome').focus(); atualizar();
      } else { toast('Digite o nome do colaborador'); $('novoNome').focus(); }
    }
    $('btnAdd').addEventListener('click', add);
    $('novoNome').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); add(); } });
    $('btnLote').addEventListener('click', function () {
      var n = 0;
      $('lote').value.split(/\r?\n/).forEach(function (l) {
        var p = l.split(';').map(function (x) { return x.trim(); });
        var sx = (p[2] || '').toUpperCase().charAt(0);
        if (adicionar(p[0], p[1], sx === 'F' || sx === 'M' ? sx : sexoNovo)) n++;
      });
      $('lote').value = '';
      toast(n + ' colaborador(es) adicionado(s)');
      atualizar();
    });
    $('btnPdf').addEventListener('click', gerarPdf);
    $('btnShare').addEventListener('click', compartilhar);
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

  function textoJornada(cfg) {
    if (cfg.tipo === '5x2') {
      var j = R.jornada5x2(cfg);
      var ent = R.hhmmParaMin(cfg.entrada5x2);
      return '5x2 · ' + cfg.semanal + 'h semanais · ' + R.fmtHoras(j.diaria) + '/dia · entrada padrão ' + cfg.entrada5x2 + ', saída ' +
        R.minParaHHMM(ent + j.diaria + j.intervalo) + ' · intervalo ' + R.fmtHoras(j.intervalo);
    }
    return '12x36 · diurno ' + cfg.inicioDia + '–' + R.minParaHHMM(R.hhmmParaMin(cfg.inicioDia) + 720) + ' · noturno ' + cfg.inicioNoite + '–' +
      R.minParaHHMM(R.hhmmParaMin(cfg.inicioNoite) + 720) + ' · intervalo de 1h ' + (cfg.intervalo12 === 'indenizado' ? 'indenizado' : 'gozado');
  }

  function baseLegal(cfg) {
    var comum = [
      'Intervalo intrajornada mínimo de 1h para jornadas acima de 6h e descanso mínimo de 11h entre jornadas (CLT arts. 71 e 66).',
      'Trabalho entre 22h e 5h: adicional noturno mínimo de 20% e hora noturna de 52min30s (CLT art. 73), estendido à prorrogação após as 5h (Súmula 60, II, TST).',
      'Mulheres: repouso semanal coincidente com o domingo a cada 15 dias, em escala de revezamento quinzenal (CLT art. 386).',
      'Horas além da jornada desta escala são horas extras, com adicional mínimo de 50% (CF art. 7º, XVI), salvo compensação prevista em acordo ou convenção.',
      'Convenção coletiva aplicável: ' + (cfg.convencao || 'não informada') + '. Nos pontos do art. 611-A da CLT, a convenção prevalece sobre a lei.'
    ];
    if (cfg.tipo === '5x2') {
      return [
        'Emenda Constitucional 141/2026 (fim da escala 6x1): 5 dias de trabalho e 2 dias de repouso semanal remunerado, um deles preferencialmente no domingo.',
        'Limite de 42h semanais a partir de 16/12/2026 e de 40h a partir de 16/12/2027. Jornada diária de até 8h (CF art. 7º, XIII); 8h24 diárias apenas com previsão em convenção ou acordo coletivo durante a transição.',
        'Repouso semanal concedido no máximo após 6 dias seguidos de trabalho, e coincidente com o domingo ao menos 1 vez a cada 7 semanas.',
        'Feriado trabalhado sem folga compensatória é pago em dobro, sem prejuízo do repouso semanal (Lei 605/1949, art. 9º, e Súmula 146 do TST). Feriados nacionais, estaduais e municipais de ' + (cfg.municipio || '-') + '/' + (cfg.uf || '-') + ' marcados na escala.'
      ].concat(comum);
    }
    return [
      'Jornada 12x36 (CLT art. 59-A): 12h de trabalho seguidas de 36h de descanso. Após a EC 141/2026, recomenda-se que esteja prevista em convenção ou acordo coletivo da categoria.',
      'A remuneração mensal da 12x36 já abrange o repouso semanal remunerado e os feriados, considerados compensados (CLT art. 59-A, parágrafo único).',
      'O intervalo de 1h pode ser gozado ou indenizado (CLT art. 59-A).',
      'Média de 42h semanais (7 plantões a cada 14 dias), compatível com o limite de 42h vigente desde 16/12/2026.'
    ].concat(comum);
  }

  function conferencias(cfg, escala, avisos) {
    var ok = [];
    if (cfg.tipo === '5x2') {
      ok.push('2 folgas em todas as semanas para todos os colaboradores');
      ok.push('No máximo 6 dias seguidos de trabalho');
      ok.push('Carga de ' + cfg.semanal + 'h semanais dentro do limite vigente');
    } else {
      ok.push('Plantões de 12h com 36h de descanso entre eles');
      ok.push('Média de 42h semanais');
    }
    ok.push('Domingo de folga a cada 15 dias para as mulheres');
    ok.push('Feriados nacionais, estaduais e municipais de ' + (cfg.municipio || '-') + '/' + (cfg.uf || '-') + ' marcados' + (cfg.tipo === '5x2' ? ', com pagamento em dobro ou folga compensatória definido para cada feriado trabalhado' : ''));
    var obs = avisos.filter(function (a) { return a.nivel !== 'erro'; }).map(function (a) { return a.txt; });
    return { ok: ok, obs: obs };
  }

  function gerarPdf() {
    var u = ultimo;
    if (!u.escala) { toast('Escolha o mês da escala'); return; }
    if (!estado.colaboradores.length) { toast('Adicione pelo menos um colaborador'); $('novoNome').focus(); return; }
    if (!estado.condominio.trim()) { toast('Informe o condomínio'); $('condominio').focus(); return; }
    if (u.avisos.some(function (a) { return a.nivel === 'erro'; })) {
      toast('Corrija os itens em vermelho da conferência legal');
      $('validacao').scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    var btn = $('btnPdf'); btn.disabled = true; btn.textContent = 'Gerando...';
    Promise.all(['assets/logo-horizontal.png', 'assets/simbolo.png', 'assets/marca-dagua.png'].map(carregarImagem))
      .then(function (imgs) { return montarPdf(u.cfg, u.escala, u.avisos, { logo: imgs[0], simbolo: imgs[1], marca: imgs[2] }); })
      .then(function (doc) {
        var nome = ('Escala_' + estado.tipo + '_' + (estado.condominio || 'condominio') + '_' + estado.mes)
          .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9_-]+/g, '_') + '.pdf';
        var blob = doc.output('blob');
        ultimo.pdf = { blob: blob, nome: nome };
        baixar(blob, nome);
        var arq = new File([blob], nome, { type: 'application/pdf' });
        $('btnShare').hidden = !(navigator.canShare && navigator.canShare({ files: [arq] }));
        toast('PDF gerado: ' + nome);
      })
      .catch(function (e) { console.error(e); toast('Não foi possível gerar o PDF. Tente novamente.'); })
      .then(function () { btn.disabled = false; btn.textContent = 'Gerar PDF'; });
  }

  function baixar(blob, nome) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a'); a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }
  function compartilhar() {
    if (!ultimo.pdf) return;
    var arq = new File([ultimo.pdf.blob], ultimo.pdf.nome, { type: 'application/pdf' });
    navigator.share({ files: [arq], title: 'Escala de trabalho - ARATAN', text: 'Escala de trabalho ' + estado.condominio })
      .catch(function () { /* cancelado */ });
  }

  function montarPdf(cfg, escala, avisos, img) {
    var jsPDF = window.jspdf.jsPDF;
    var doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    var W = 297, M = 10;
    var tituloTipo = cfg.tipo === '5x2' ? 'ESCALA DE TRABALHO 5x2' : 'ESCALA DE TRABALHO 12x36';
    var homens = cfg.colaboradores.filter(function (c) { return c.sexo !== 'F'; }).length;
    var mulheres = cfg.colaboradores.length - homens;

    function cabecalho(compacto) {
      var lw = compacto ? 48 : 62, lh = lw * img.logo.h / img.logo.w;
      doc.addImage(img.logo.data, 'PNG', M, 7, lw, lh);
      doc.setTextColor.apply(doc, NAVY); doc.setFont('helvetica', 'bold'); doc.setFontSize(compacto ? 13 : 17);
      doc.text(tituloTipo, W - M, 13, { align: 'right' });
      doc.setTextColor.apply(doc, GOLD_ESC); doc.setFontSize(compacto ? 10 : 12);
      doc.text(nomeMes(cfg).toUpperCase(), W - M, 19, { align: 'right' });
      doc.setTextColor(90, 96, 110); doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
      doc.text(cfg.condominio + (cfg.posto ? ' · ' + cfg.posto : ''), W - M, 24.5, { align: 'right' });
      doc.setDrawColor.apply(doc, GOLD); doc.setLineWidth(0.8); doc.line(M, 7 + lh + 2.5, W - M, 7 + lh + 2.5);
      return 7 + lh + 5;
    }

    // ----- Página 1: quadro geral -----
    var y = cabecalho(false);
    var info = [
      ['Condomínio', cfg.condominio || '-'], ['Posto / setor', cfg.posto || '-'], ['Município / UF', (cfg.municipio || '-') + ' / ' + (cfg.uf || '-')],
      ['Responsável', cfg.responsavel || '-'],
      ['Equipe', cfg.colaboradores.length + ' colaboradores: ' + homens + (homens === 1 ? ' homem' : ' homens') + ' e ' + mulheres + (mulheres === 1 ? ' mulher' : ' mulheres')]
    ];
    var bw = (W - 2 * M - 12) / 5;
    info.forEach(function (it, i) {
      var x = M + i * (bw + 3);
      doc.setFillColor.apply(doc, BEGE); doc.roundedRect(x, y, bw, 11, 1.5, 1.5, 'F');
      doc.setFontSize(6.5); doc.setTextColor.apply(doc, GOLD_ESC); doc.setFont('helvetica', 'bold');
      doc.text(it[0].toUpperCase(), x + 2.5, y + 4);
      doc.setFontSize(8.5); doc.setTextColor.apply(doc, NAVY);
      doc.text(doc.splitTextToSize(it[1], bw - 5)[0], x + 2.5, y + 8.6);
    });
    y += 13.5;
    doc.setFontSize(8); doc.setFont('helvetica', 'normal'); doc.setTextColor(70, 76, 88);
    doc.text('Jornada: ' + textoJornada(cfg), M, y + 1.5);
    doc.text(doc.splitTextToSize('Convenção coletiva: ' + (cfg.convencao || 'não informada'), W - 2 * M)[0], M, y + 5.5);
    y += 8;

    // Quadro da escala
    var nDias = escala.dias.length;
    var colNome = 44, colTot = 11;
    var colDia = (W - 2 * M - colNome - 3 * colTot) / nDias;
    var head1 = [{ content: 'Colaborador', styles: { halign: 'left' } }].concat(escala.dias.map(function (d) { return String(d.dia); }))
      .concat([cfg.tipo === '12x36' ? 'Plant.' : 'Dias', cfg.tipo === '12x36' ? 'Desc.' : 'Folgas', 'Horas']);
    var head2 = [{ content: 'Função · horário', styles: { halign: 'left', fontStyle: 'normal' } }].concat(escala.dias.map(function (d) { return R.DIAS_CURTOS[d.semana]; }))
      .concat(['', '', '']);
    var body = escala.linhas.map(function (l) {
      var c = l.colaborador;
      l.celulas.forEach(function (s) { if (s.codigo === 'FT' && s.pag === 'dobro') s.rotPdf = 'FT2'; });
      return [{ content: c.nome + '\n' + (c.funcao ? c.funcao + ' · ' : '') + l.entrada + '–' + l.saida + (c.sexo === 'F' ? ' · Fem.' : ' · Masc.'), raw: 'nome' }]
        .concat(l.celulas.map(function (s) { return s.codigo === 'F' ? '' : (s.rotPdf || ROTULOS[s.codigo]); }))
        .concat([String(l.trabalhados), String(l.folgas), R.fmtHoras(l.minutos)]);
    });
    var cobRow = [{ content: cfg.tipo === '12x36' ? 'Em serviço (dia/noite)' : 'Em serviço no dia', styles: { halign: 'left' } }]
      .concat(escala.cobertura.map(function (c) { return cfg.tipo === '12x36' ? c.D + '/' + c.N : String(c.total); })).concat(['', '', '']);
    body.push(cobRow);
    var colStyles = { 0: { cellWidth: colNome, halign: 'left' } };
    for (var i = 1; i <= nDias; i++) colStyles[i] = { cellWidth: colDia };
    colStyles[nDias + 1] = colStyles[nDias + 2] = colStyles[nDias + 3] = { cellWidth: colTot };

    doc.autoTable({
      startY: y, head: [head1, head2], body: body, theme: 'grid', margin: { left: M, right: M, bottom: 16 },
      styles: { fontSize: 6.5, cellPadding: 0.8, halign: 'center', valign: 'middle', lineColor: [225, 220, 210], lineWidth: 0.15, textColor: [43, 43, 43], minCellHeight: 6.2 },
      headStyles: { fillColor: NAVY, textColor: 255, fontStyle: 'bold', fontSize: 6.5 },
      columnStyles: colStyles,
      didParseCell: function (d) {
        var idx = d.column.index - 1;
        if (d.section === 'head' && idx >= 0 && idx < nDias) {
          var dia = escala.dias[idx];
          if (dia.feriado) { d.cell.styles.fillColor = GOLD; d.cell.styles.textColor = NAVY; }
          else if (dia.semana >= 5) d.cell.styles.fillColor = NAVY2;
        }
        if (d.section === 'body') {
          var ehCob = d.row.index === escala.linhas.length;
          if (ehCob) { d.cell.styles.fillColor = BEGE; d.cell.styles.fontStyle = 'bold'; d.cell.styles.textColor = NAVY; return; }
          if (d.column.index === 0) { d.cell.styles.fontSize = 6.3; d.cell.styles.textColor = NAVY; }
          if (idx >= 0 && idx < nDias) {
            var cod = escala.linhas[d.row.index].celulas[idx].codigo;
            d.cell.styles.fillColor = CORES[cod].bg; d.cell.styles.textColor = CORES[cod].fg; d.cell.styles.fontStyle = 'bold';
          }
          if (idx >= nDias) { d.cell.styles.fontStyle = 'bold'; d.cell.styles.textColor = NAVY; }
        }
      }
    });
    y = doc.lastAutoTable.finalY + 4;

    // Legenda + feriados
    var lx = M;
    doc.setFontSize(7.5);
    LEGENDA[cfg.tipo].forEach(function (l) {
      var c = CORES[l[0]];
      doc.setFillColor.apply(doc, c.bg); doc.setDrawColor(200, 195, 185); doc.setLineWidth(0.15); doc.rect(lx, y - 3, 6, 4, 'FD');
      doc.setTextColor.apply(doc, c.fg); doc.setFont('helvetica', 'bold'); doc.text(ROTULOS[l[0]] === 'F' ? '' : ROTULOS[l[0]], lx + 3, y - 0.2, { align: 'center' });
      doc.setTextColor(70, 76, 88); doc.setFont('helvetica', 'normal'); doc.text(l[1], lx + 7.5, y);
      lx += 9 + doc.getTextWidth(l[1]) + 4;
    });
    var fers = escala.dias.filter(function (d) { return d.feriado; });
    y += 4.5;
    doc.setFillColor.apply(doc, GOLD); doc.rect(M, y - 3, 6, 4, 'F');
    var tf = 'Feriados do mês (nacionais, estaduais e municipais de ' + (cfg.municipio || '-') + '/' + (cfg.uf || '-') + '): ' +
      (fers.length ? fers.map(function (d) { return String(d.dia).padStart(2, '0') + '/' + String(cfg.mes + 1).padStart(2, '0') + ' ' + d.feriado; }).join('; ') : 'nenhum') + '.';
    doc.setTextColor(70, 76, 88); doc.setFontSize(7.5);
    var tfl = doc.splitTextToSize(tf, W - 2 * M - 9);
    doc.text(tfl, M + 7.5, y);
    y += tfl.length * 3.2;
    doc.setFontSize(6.5); doc.setTextColor(110, 116, 128);
    doc.text((cfg.tipo === '5x2' ? 'FT2 = feriado trabalhado pago em dobro. FT = feriado trabalhado com folga compensatória (FC). ' : '') + 'Fins de semana com cabeçalho azul-claro.', M, y + 1);

    // ----- Página 2: resumo, conformidade e assinaturas -----
    doc.addPage('a4', 'landscape');
    y = cabecalho(true);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor.apply(doc, NAVY);
    doc.text('Resumo por colaborador', M, y + 2);
    var resumoHead = cfg.tipo === '5x2'
      ? [['Colaborador', 'Sexo', 'Função', 'Horário', 'Regime de folgas', 'Dias trab.', 'Folgas', 'Dom. folga', 'Feriados trab.', 'Pagos em dobro', 'Folgas comp.', 'Horas no mês', 'H. noturnas']]
      : [['Colaborador', 'Sexo', 'Função', 'Horário', 'Turno / turma', 'Plantões', 'Descansos', 'Dom. trab.', 'Feriados trab.*', 'Horas no mês', 'H. noturnas']];
    var resumoBody = escala.linhas.map(function (l) {
      var c = l.colaborador;
      var regime = cfg.tipo === '5x2'
        ? (c.modoFolga === 'fixa' ? 'Fixa: ' + c.folgasFixas.map(function (d) { return R.DIAS_ABREV[d]; }).join(' e ') : (c.sexo === 'F' ? 'Rodízio quinzenal G' : 'Rodízio G') + (c.grupo + 1))
        : (c.turno === 'N' ? 'Noturno' : 'Diurno') + ' / Turma ' + c.turma;
      var base = [c.nome, c.sexo === 'F' ? 'F' : 'M', c.funcao || '-', l.entrada + '–' + l.saida, regime, String(l.trabalhados), String(l.folgas),
        String(cfg.tipo === '5x2' ? l.domingosFolga : l.domingosTrab), String(l.feriadosTrab)];
      if (cfg.tipo === '5x2') base.push(String(l.feriadosDobro), String(l.folgasComp));
      return base.concat([R.fmtHoras(l.minutos), l.noturnosMin ? R.fmtHoras(l.noturnosMin) : '-']);
    });
    doc.autoTable({
      startY: y + 4, head: resumoHead, body: resumoBody, theme: 'grid', margin: { left: M, right: M, bottom: 16 },
      styles: { fontSize: 7.5, cellPadding: 1.4, lineColor: [225, 220, 210], lineWidth: 0.15, textColor: [43, 43, 43] },
      headStyles: { fillColor: NAVY, textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [250, 248, 244] },
      columnStyles: { 0: { fontStyle: 'bold', textColor: NAVY, cellWidth: 44 }, 1: { halign: 'center', cellWidth: 10 }, 5: { halign: 'center' }, 6: { halign: 'center' }, 7: { halign: 'center' }, 8: { halign: 'center' }, 9: { halign: 'center' }, 10: { halign: 'center' }, 11: { halign: 'center' }, 12: { halign: 'center' } }
    });
    y = doc.lastAutoTable.finalY + 2;
    doc.setFontSize(6.5); doc.setTextColor(110, 116, 128); doc.setFont('helvetica', 'normal');
    var nota = 'Equipe: ' + homens + (homens === 1 ? ' homem' : ' homens') + ' e ' + mulheres + (mulheres === 1 ? ' mulher' : ' mulheres') + '. Horas no mês = horas efetivas sem o intervalo. H. noturnas = horas reais entre 22h e 5h, mais a prorrogação (base do adicional noturno).';
    if (cfg.tipo === '12x36') nota += ' *Na 12x36 os feriados trabalhados já são considerados compensados (CLT art. 59-A, parágrafo único).';
    doc.text(doc.splitTextToSize(nota, W - 2 * M), M, y + 2);
    y += 8;

    // Conformidade (coluna esquerda) e base legal (coluna direita)
    var conf = conferencias(cfg, escala, avisos);
    var colW = (W - 2 * M - 6) / 2;
    if (y > 120) { doc.addPage('a4', 'landscape'); y = cabecalho(true) + 2; }
    function caixa(x, yy, w, titulo, linhas, marcador) {
      doc.setFontSize(7.3); doc.setFont('helvetica', 'normal');
      var txt = []; linhas.forEach(function (l) { doc.splitTextToSize(l, w - 10).forEach(function (t, k) { txt.push({ t: t, primeiro: k === 0 }); }); });
      var h = 9 + txt.length * 3.3 + 2;
      doc.setFillColor(250, 248, 244); doc.setDrawColor.apply(doc, GOLD); doc.setLineWidth(0.4); doc.roundedRect(x, yy, w, h, 2, 2, 'FD');
      doc.setFillColor.apply(doc, NAVY); doc.roundedRect(x, yy, w, 7, 2, 2, 'F'); doc.rect(x, yy + 4, w, 3, 'F');
      doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.text(titulo, x + 3, yy + 4.9);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.3); doc.setTextColor(50, 55, 65);
      var yl = yy + 11;
      txt.forEach(function (l) {
        if (l.primeiro) { doc.setTextColor.apply(doc, GOLD_ESC); doc.setFont('helvetica', 'bold'); doc.text(marcador, x + 3, yl); doc.setFont('helvetica', 'normal'); doc.setTextColor(50, 55, 65); }
        doc.text(l.t, x + 7, yl); yl += 3.3;
      });
      return h;
    }
    var linhasConf = conf.ok.map(function (t) { return 'Conferido: ' + t + '.'; }).concat(conf.obs.map(function (t) { return 'Observação: ' + t; }));
    var h1 = caixa(M, y, colW, 'CONFERÊNCIA LEGAL AUTOMÁTICA', linhasConf, '>');
    var h2 = caixa(M + colW + 6, y, colW, 'BASE LEGAL APLICADA (dezembro de 2026)', baseLegal(cfg), '§');
    y += Math.max(h1, h2) + 4;

    doc.setFontSize(6.8); doc.setTextColor(90, 96, 110); doc.setFont('helvetica', 'italic');
    doc.text(doc.splitTextToSize('Esta escala foi elaborada pela ARATAN Gerenciamento e Supervisão com base na legislação vigente na data de emissão. Deve ser afixada em local visível ou entregue aos colaboradores, e mantida junto ao controle de ponto. Ajustes exigidos pela convenção coletiva da categoria no município prevalecem sobre este documento.', W - 2 * M), M, y);
    y += 9;

    // Assinaturas
    if (y > 172) { doc.addPage('a4', 'landscape'); y = cabecalho(true) + 20; }
    var ass = [['Responsável ARATAN', cfg.responsavel], ['Síndico(a) / Administração', ''], ['Data', '____/____/________']];
    var aw = (W - 2 * M - 20) / 3;
    ass.forEach(function (a, i) {
      var x = M + i * (aw + 10);
      doc.setDrawColor.apply(doc, NAVY); doc.setLineWidth(0.3); doc.line(x, y + 10, x + aw, y + 10);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor.apply(doc, NAVY);
      doc.text(a[0], x + aw / 2, y + 14, { align: 'center' });
      if (a[1]) { doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.text(a[1], x + aw / 2, i === 2 ? y + 8.5 : y + 18, { align: 'center' }); }
    });

    // ----- Fichas individuais (retrato) -----
    if (cfg.fichas) escala.linhas.forEach(function (l) { fichaIndividual(doc, cfg, escala, l, img); });

    // Rodapé e marca d'água em todas as páginas
    var total = doc.getNumberOfPages();
    for (var p = 1; p <= total; p++) {
      doc.setPage(p);
      var pw = doc.internal.pageSize.getWidth(), ph = doc.internal.pageSize.getHeight();
      var mw = 52, mh = mw * img.marca.h / img.marca.w;
      doc.addImage(img.marca.data, 'PNG', (pw - mw) / 2, (ph - mh) / 2 + 8, mw, mh);
      doc.setDrawColor.apply(doc, GOLD); doc.setLineWidth(0.5); doc.line(M, ph - 12, pw - M, ph - 12);
      doc.addImage(img.simbolo.data, 'PNG', M, ph - 10.5, 6.5 * img.simbolo.w / img.simbolo.h, 6.5);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor.apply(doc, NAVY);
      doc.text('ARATAN Gerenciamento e Supervisão', M + 8, ph - 7.6);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor.apply(doc, GOLD_ESC);
      var contatos = [cfg.contatoTel, cfg.contatoInsta, cfg.contatoSite].filter(function (x) { return x && x.trim(); }).join('  ·  ');
      doc.text('Valorizando pessoas. Preservando patrimônios.' + (contatos ? '   ' + contatos : ''), M + 8, ph - 4.6);
      doc.setTextColor(120, 126, 138);
      doc.text('Gerado em ' + agora() + '  ·  Página ' + p + ' de ' + total, pw - M, ph - 6, { align: 'right' });
    }
    return doc;
  }

  function fichaIndividual(doc, cfg, escala, l, img) {
    doc.addPage('a4', 'portrait');
    var W = 210, M = 12, c = l.colaborador;
    var lw = 58, lh = lw * img.logo.h / img.logo.w;
    doc.addImage(img.logo.data, 'PNG', M, 8, lw, lh);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor.apply(doc, NAVY);
    doc.text('FICHA INDIVIDUAL DE ESCALA', W - M, 14, { align: 'right' });
    doc.setFontSize(10.5); doc.setTextColor.apply(doc, GOLD_ESC);
    doc.text((cfg.tipo === '5x2' ? 'Escala 5x2 · ' : 'Escala 12x36 · ') + nomeMes(cfg), W - M, 20, { align: 'right' });
    doc.setDrawColor.apply(doc, GOLD); doc.setLineWidth(0.8); doc.line(M, 8 + lh + 3, W - M, 8 + lh + 3);
    var y = 8 + lh + 7;

    doc.setFillColor.apply(doc, NAVY); doc.roundedRect(M, y, W - 2 * M, 17, 2, 2, 'F');
    doc.setTextColor(255); doc.setFontSize(13); doc.text(c.nome, M + 4, y + 7);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor.apply(doc, GOLD);
    var sub = [c.funcao, c.sexo === 'F' ? 'Feminino' : 'Masculino', cfg.condominio + (cfg.posto ? ' · ' + cfg.posto : '')].filter(Boolean).join('  ·  ');
    doc.text(doc.splitTextToSize(sub, W - 2 * M - 8)[0], M + 4, y + 13);
    y += 21;

    var dados = [
      ['Horário', l.entrada + ' às ' + l.saida],
      [cfg.tipo === '12x36' ? 'Plantões no mês' : 'Dias de trabalho', String(l.trabalhados)],
      [cfg.tipo === '12x36' ? 'Dias de descanso' : 'Folgas no mês', String(l.folgas)],
      ['Horas no mês', R.fmtHoras(l.minutos)]
    ];
    var bw = (W - 2 * M - 9) / 4;
    dados.forEach(function (d, i) {
      var x = M + i * (bw + 3);
      doc.setFillColor.apply(doc, BEGE); doc.roundedRect(x, y, bw, 13, 1.5, 1.5, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(6.5); doc.setTextColor.apply(doc, GOLD_ESC); doc.text(d[0].toUpperCase(), x + 3, y + 4.5);
      doc.setFontSize(11); doc.setTextColor.apply(doc, NAVY); doc.text(d[1], x + 3, y + 10.5);
    });
    y += 17;
    if (cfg.tipo === '5x2') {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(70, 76, 88);
      var reg = c.modoFolga === 'fixa' ? 'Folgas fixas: ' + c.folgasFixas.map(function (d) { return R.DIAS_SEMANA[d]; }).join(' e ') + '.'
        : 'Folgas em rodízio semanal' + (c.sexo === 'F' ? ', com domingo de folga a cada 15 dias (CLT art. 386).' : ', com domingo de folga periódico.');
      doc.text(reg + ' Intervalo de ' + R.fmtHoras(R.jornada5x2(cfg).intervalo) + ' para refeição e descanso.', M, y);
      y += 5;
    } else {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(70, 76, 88);
      doc.text('Plantão ' + (c.turno === 'N' ? 'noturno' : 'diurno') + ', turma ' + c.turma + '. Intervalo de 1h ' + (cfg.intervalo12 === 'indenizado' ? 'indenizado.' : 'para refeição e descanso.'), M, y);
      y += 5;
    }

    // Calendário mensal (semana começa na segunda)
    var semanas = [], semana = new Array(7).fill(null);
    escala.dias.forEach(function (d, i) {
      semana[d.semana] = { d: d, s: l.celulas[i] };
      if (d.semana === 6) { semanas.push(semana); semana = new Array(7).fill(null); }
    });
    if (semana.some(Boolean)) semanas.push(semana);
    var nomes = { T: 'Trabalho', D: 'Plantão dia', N: 'Plantão noite', F: cfg.tipo === '12x36' ? 'Descanso' : 'Folga', FT: 'Feriado trab.', FR: 'Folga feriado', FC: 'Folga comp.' };
    doc.autoTable({
      startY: y, theme: 'grid', margin: { left: M, right: M },
      head: [R.DIAS_SEMANA.map(function (d) { return d; })],
      body: semanas.map(function (s) { return s.map(function (x) { return x ? String(x.d.dia) + '\n' + nomes[x.s.codigo] + (x.s.codigo === 'FT' && x.s.pag === 'dobro' ? '\n(pago em dobro)' : x.s.codigo === 'FT' && x.s.pag === 'compensa' ? '\n(com folga comp.)' : '') : ''; }); }),
      styles: { fontSize: 8, halign: 'center', valign: 'middle', minCellHeight: 15, lineColor: [225, 220, 210], lineWidth: 0.2 },
      headStyles: { fillColor: NAVY, textColor: 255, minCellHeight: 7 },
      didParseCell: function (d) {
        if (d.section !== 'body') return;
        var x = semanas[d.row.index][d.column.index];
        if (!x) { d.cell.styles.fillColor = [246, 244, 240]; return; }
        var cor = CORES[x.s.codigo];
        d.cell.styles.fillColor = cor.bg; d.cell.styles.textColor = cor.fg;
        d.cell.styles.fontStyle = x.s.codigo === 'F' ? 'normal' : 'bold';
        if (x.s.codigo === 'F') d.cell.styles.textColor = [120, 126, 138];
      },
      didDrawCell: function (d) {
        if (d.section !== 'body') return;
        var x = semanas[d.row.index][d.column.index];
        if (x && x.d.feriado) { doc.setFillColor.apply(doc, GOLD); doc.rect(d.cell.x, d.cell.y, d.cell.width, 1.6, 'F'); }
      }
    });
    y = doc.lastAutoTable.finalY + 3;
    var fer = escala.dias.filter(function (d) { return d.feriado; });
    doc.setFontSize(7); doc.setTextColor(110, 116, 128); doc.setFont('helvetica', 'normal');
    var lf = fer.length ? doc.splitTextToSize('Faixa dourada = feriado (' + fer.map(function (d) { return d.dia + ': ' + d.feriado; }).join('; ') + ').', W - 2 * M) : [];
    if (lf.length) doc.text(lf, M, y + 1);
    y += 3 + lf.length * 3;
    if (cfg.tipo === '5x2' && l.feriadosTrab) {
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor.apply(doc, NAVY);
      doc.text('Feriados trabalhados: ' + l.feriadosTrab + ' (pagos em dobro: ' + l.feriadosDobro + '; com folga compensatória: ' + l.feriadosComp + ').', M, y + 1);
      y += 5;
    }

    // Termo de ciência
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor.apply(doc, NAVY);
    doc.text('Termo de ciência', M, y + 2);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.3); doc.setTextColor(50, 55, 65);
    var termo = 'Declaro que recebi e li esta escala de trabalho referente a ' + nomeMes(cfg) + ', com ' + l.trabalhados +
      (cfg.tipo === '12x36' ? ' plantões' : ' dias de trabalho') + ' e ' + l.folgas + (cfg.tipo === '12x36' ? ' dias de descanso' : ' folgas') +
      ', no horário de ' + l.entrada + ' às ' + l.saida + '. Estou ciente dos dias de folga, do intervalo para refeição e descanso e de que ' +
      'qualquer alteração será comunicada com antecedência. Horas trabalhadas além desta escala serão registradas no ponto e pagas ou compensadas conforme a lei e a convenção coletiva.';
    var linhas = doc.splitTextToSize(termo, W - 2 * M);
    doc.text(linhas, M, y + 8);
    y += 8 + linhas.length * 3.8 + 14;
    var aw = (W - 2 * M - 12) / 2;
    [['Assinatura do(a) colaborador(a)', c.nome], ['Responsável ARATAN', cfg.responsavel || '']].forEach(function (a, i) {
      var x = M + i * (aw + 12);
      doc.setDrawColor.apply(doc, NAVY); doc.setLineWidth(0.3); doc.line(x, y, x + aw, y);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor.apply(doc, NAVY); doc.text(a[0], x + aw / 2, y + 4, { align: 'center' });
      if (a[1]) { doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.text(a[1], x + aw / 2, y + 8, { align: 'center' }); }
    });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(70, 76, 88);
    doc.text('Data: ____/____/________', M, y + 16);
  }

  // ---------- Início ----------
  ligarCampos();
  atualizar();
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(function () { /* offline opcional */ });
  }
})();
