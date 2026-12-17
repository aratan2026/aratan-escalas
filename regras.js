/*
 * Regras de cálculo das escalas 5x2 e 12x36 (Aratan).
 * Sem dependência de navegador: pode ser testado com Node (node teste.js).
 *
 * Base legal considerada (dez/2026):
 *  - EC 141/2026 (fim da escala 6x1): 5 dias de trabalho e 2 de repouso semanal
 *    remunerado, preferencialmente um deles no domingo. Limite de 42h semanais a
 *    partir de 16/12/2026 e de 40h a partir de 16/12/2027. Máximo de 8h diárias
 *    (CF art. 7º, XIII), salvo convenção/acordo coletivo na fase de transição.
 *  - CLT art. 59-A (12x36), art. 66 (interjornada 11h), art. 71 (intervalo),
 *    art. 73 (trabalho noturno 22h–5h, hora de 52min30s, adicional mínimo de 20%).
 *  - Súmula 60, II, do TST (prorrogação da jornada noturna).
 *  - Lei 605/1949, art. 9º (feriado trabalhado: pagamento em dobro ou folga).
 */
(function (global) {
  'use strict';

  var DIA_MS = 86400000;
  var EPOCA = Date.UTC(2024, 0, 1); // segunda-feira: referência fixa para rodízios contínuos entre meses
  var DIAS_SEMANA = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];
  var DIAS_CURTOS = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];
  var DIAS_ABREV = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
  var MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho',
    'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

  // Pares de folga do rodízio 5x2 (0 = segunda ... 6 = domingo).
  // A sequência faz a folga "andar" um dia por semana; nunca passa de 6 dias seguidos de trabalho.
  var RODIZIO = [[5, 6], [0, 6], [0, 1], [1, 2], [2, 3], [3, 4], [4, 5]];
  // Rodízio para mulheres (CLT art. 386): domingo de folga a cada 15 dias.
  // Ciclos de 2 semanas; a semana "A" sempre tem folga no domingo. Todos com no máximo 6 dias seguidos de trabalho.
  var RODIZIO_F = [
    [[5, 6], [4, 5]], [[0, 6], [1, 2]], [[0, 6], [2, 3]], [[0, 6], [3, 4]],
    [[1, 6], [4, 5]], [[2, 6], [3, 5]], [[0, 6], [4, 5]]
  ];

  function diaNum(a, m, d) { return Math.round((Date.UTC(a, m, d) - EPOCA) / DIA_MS); }
  function mod(n, k) { return ((n % k) + k) % k; }
  function diaSemana(n) { return mod(n, 7); } // 0 = segunda
  function semanaIdx(n) { return Math.floor(n / 7); }
  function diasNoMes(a, m) { return new Date(Date.UTC(a, m + 1, 0)).getUTCDate(); }
  function deNum(n) { var dt = new Date(EPOCA + n * DIA_MS); return { a: dt.getUTCFullYear(), m: dt.getUTCMonth(), d: dt.getUTCDate() }; }

  function pascoa(a) {
    var c = Math.floor(a / 100), n = a - 19 * Math.floor(a / 19);
    var k = Math.floor((c - 17) / 25);
    var i = c - Math.floor(c / 4) - Math.floor((c - k) / 3) + 19 * n + 15;
    i = i - 30 * Math.floor(i / 30);
    i = i - Math.floor(i / 28) * (1 - Math.floor(i / 28) * Math.floor(29 / (i + 1)) * Math.floor((21 - n) / 11));
    var j = a + Math.floor(a / 4) + i + 2 - c + Math.floor(c / 4);
    j = j - 7 * Math.floor(j / 7);
    var l = i - j;
    var mes = 3 + Math.floor((l + 40) / 44);
    var dia = l + 28 - 31 * Math.floor(mes / 4);
    return diaNum(a, mes - 1, dia);
  }

  /** Feriados nacionais do ano: mapa diaNum -> nome. */
  function feriadosNacionais(a) {
    var f = {};
    function add(m, d, nome) { f[diaNum(a, m, d)] = nome; }
    add(0, 1, 'Confraternização Universal');
    add(3, 21, 'Tiradentes');
    add(4, 1, 'Dia do Trabalho');
    add(8, 7, 'Independência do Brasil');
    add(9, 12, 'Nossa Senhora Aparecida');
    add(10, 2, 'Finados');
    add(10, 15, 'Proclamação da República');
    add(10, 20, 'Dia Nacional de Zumbi e da Consciência Negra');
    add(11, 25, 'Natal');
    f[pascoa(a) - 2] = 'Sexta-feira Santa';
    return f;
  }

  // Feriados estaduais e municipais conhecidos (mês 1-12). Lista editável no app; conferir todo ano.
  var FERIADOS_LOCAIS = {
    'PB': [{ dia: 5, mes: 8, nome: 'Fundação do Estado da Paraíba (Data Magna)', tipo: 'estadual' }],
    'PB|JOAO PESSOA': [
      { dia: 24, mes: 6, nome: 'São João', tipo: 'municipal' },
      { dia: 5, mes: 8, nome: 'Aniversário de João Pessoa', tipo: 'municipal' },
      { dia: 8, mes: 12, nome: 'Nossa Senhora da Conceição', tipo: 'municipal' }
    ]
  };
  function chaveLocal(municipio) {
    return String(municipio || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase().replace(/\s+/g, ' ');
  }
  /** Feriados estaduais + municipais padrão para a localidade (cópia editável). */
  function feriadosPadraoLocal(municipio, uf) {
    uf = String(uf || '').trim().toUpperCase();
    var est = (FERIADOS_LOCAIS[uf] || []), mun = (FERIADOS_LOCAIS[uf + '|' + chaveLocal(municipio)] || []);
    return est.concat(mun).map(function (f) { return { dia: f.dia, mes: f.mes, nome: f.nome, tipo: f.tipo }; });
  }
  /** Todos os feriados do ano: nacionais + locais informados. Mapa diaNum -> nome. */
  function feriadosDoAno(a, locais) {
    var f = feriadosNacionais(a);
    (locais || []).forEach(function (x) {
      var d = parseInt(x.dia, 10), m = parseInt(x.mes, 10);
      if (!d || !m || m < 1 || m > 12 || d > diasNoMes(a, m - 1)) return;
      var n = diaNum(a, m - 1, d);
      var nome = (x.nome || 'Feriado').trim() + ' (' + (x.tipo === 'estadual' ? 'estadual' : 'municipal') + ')';
      f[n] = f[n] ? f[n] + ' / ' + nome : nome;
    });
    return f;
  }

  function hhmmParaMin(s) {
    var p = String(s || '0:0').split(':');
    return (parseInt(p[0], 10) || 0) * 60 + (parseInt(p[1], 10) || 0);
  }
  function minParaHHMM(min) {
    min = mod(Math.round(min), 1440);
    return String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0');
  }
  function fmtHoras(min) {
    min = Math.round(min);
    var h = Math.floor(min / 60), m = min % 60;
    return m ? h + 'h' + String(m).padStart(2, '0') : h + 'h';
  }

  /**
   * Minutos noturnos (22h–5h) de um turno que começa em `inicio` (min desde 0h) e dura `duracao` min.
   * Se o turno cobre todo o período 22h–5h, a prorrogação após as 5h também é noturna (Súmula 60, II, TST).
   */
  function minutosNoturnos(inicio, duracao) {
    var fim = inicio + duracao, total = 0, prorrog = 0;
    for (var base = -1440; base <= 1440; base += 1440) {
      var ini = base + 22 * 60, fimN = base + 29 * 60;
      var sobre = Math.max(0, Math.min(fim, fimN) - Math.max(inicio, ini));
      total += sobre;
      if (sobre === 420 && fim > fimN) prorrog += fim - fimN;
    }
    return { reais: total + prorrog, semProrrogacao: total };
  }

  /** Limite semanal vigente na data (EC 141/2026). */
  function limiteSemanal(a, m, d) {
    var n = diaNum(a, m, d || 1);
    if (n >= diaNum(2027, 11, 16)) return 40;
    if (n >= diaNum(2026, 11, 16)) return 42;
    return 44;
  }

  /** Dias de folga (0..6) do colaborador 5x2 numa semana. */
  function folgasSemana5x2(c, semana) {
    if (c.modoFolga === 'fixa') return (c.folgasFixas || [5, 6]).slice(0, 2);
    var g = c.grupo || 0;
    if (c.sexo === 'F') return RODIZIO_F[mod(g, 7)][mod(semana + g, 2)];
    return RODIZIO[mod(g + semana, 7)];
  }

  /**
   * Situação de um colaborador num dia.
   * Retorna { trabalha, turno: 'T'|'D'|'N'|null, feriado: nome|null, codigo }.
   * Códigos: T = trabalho (5x2), D = plantão diurno, N = plantão noturno, F = folga,
   *          FT = feriado trabalhado (5x2), FR = folga de feriado (5x2).
   */
  var TRABALHO = { T: 1, D: 1, N: 1, FT: 1 };
  function ajusteDe(cfg, c, n) {
    var a = cfg.ajustes && c.id && cfg.ajustes[c.id];
    return a ? a[n] || null : null;
  }
  function situacao(cfg, c, n, feriados) {
    var fer = feriados[n] || null;
    var aj = ajusteDe(cfg, c, n);
    if (aj && aj.codigo) {
      var cod = aj.codigo, trabalhaAj = !!TRABALHO[cod];
      var turnoAj = trabalhaAj ? (cfg.tipo === '12x36' ? (c.turno === 'N' ? 'N' : 'D') : 'T') : null;
      if (cod === 'FT' && !fer) { cod = cfg.tipo === '12x36' ? turnoAj : 'T'; }
      return { trabalha: trabalhaAj, turno: turnoAj, feriado: fer, codigo: cod, pag: aj.pag || null, ref: aj.ref, manual: true };
    }
    if (cfg.tipo === '12x36') {
      var trab = mod(n + (c.turma === 'B' ? 1 : 0), 2) === 0;
      var turno = c.turno === 'N' ? 'N' : 'D';
      return { trabalha: trab, turno: trab ? turno : null, feriado: fer, codigo: trab ? turno : 'F' };
    }
    var folgas = folgasSemana5x2(c, semanaIdx(n));
    var dS = diaSemana(n);
    var folga = folgas.indexOf(dS) >= 0;
    if (folga) return { trabalha: false, turno: null, feriado: fer, codigo: 'F' };
    var regra = cfg.trabFeriado || (cfg.folgaFeriado ? 'folga' : 'escolher');
    if (fer && regra === 'folga') return { trabalha: false, turno: null, feriado: fer, codigo: 'FR' };
    return { trabalha: true, turno: 'T', feriado: fer, codigo: fer ? 'FT' : 'T', pag: fer && regra === 'dobro' ? 'dobro' : null };
  }

  function jornada5x2(cfg) {
    var diaria = (cfg.semanal || 42) * 60 / 5; // minutos
    return { diaria: diaria, intervalo: cfg.intervalo5x2 || 60 };
  }

  /** Monta a escala completa do mês. */
  function gerarEscala(cfg) {
    var a = cfg.ano, m = cfg.mes;
    var nDias = diasNoMes(a, m);
    var n0 = diaNum(a, m, 1);
    var feriados = feriadosDoAno(a, cfg.feriadosLocais);
    // inclui feriados do ano anterior/seguinte para as semanas que cruzam a virada do ano
    [a - 1, a + 1].forEach(function (y) { var o = feriadosDoAno(y, cfg.feriadosLocais); Object.keys(o).forEach(function (k) { feriados[k] = o[k]; }); });
    var dias = [];
    for (var i = 0; i < nDias; i++) {
      var n = n0 + i;
      dias.push({ dia: i + 1, n: n, semana: diaSemana(n), feriado: feriados[n] || null });
    }
    var j5 = jornada5x2(cfg);
    var linhas = (cfg.colaboradores || []).map(function (c) {
      var cel = dias.map(function (d) { return situacao(cfg, c, d.n, feriados); });
      var r = { colaborador: c, celulas: cel, trabalhados: 0, folgas: 0, domingosFolga: 0, domingosTrab: 0,
        feriadosTrab: 0, feriadosDobro: 0, feriadosComp: 0, folgasComp: 0, folgasFeriado: 0, minutos: 0, noturnosMin: 0, entrada: '', saida: '' };
      var inicio, dur, efetivo;
      if (cfg.tipo === '12x36') {
        inicio = hhmmParaMin(c.turno === 'N' ? cfg.inicioNoite : cfg.inicioDia);
        dur = 720;
        efetivo = cfg.intervalo12 === 'indenizado' ? 720 : 660;
      } else {
        inicio = hhmmParaMin(c.entrada || cfg.entrada5x2);
        dur = j5.diaria + j5.intervalo;
        efetivo = j5.diaria;
      }
      r.entrada = minParaHHMM(inicio);
      r.saida = minParaHHMM(inicio + dur);
      var noite = minutosNoturnos(inicio, dur).reais;
      cel.forEach(function (s, idx) {
        var dom = dias[idx].semana === 6;
        if (s.trabalha) {
          r.trabalhados++; r.minutos += efetivo; r.noturnosMin += noite;
          if (dom) r.domingosTrab++;
          if (s.feriado) {
            r.feriadosTrab++;
            if (s.pag === 'dobro') r.feriadosDobro++;
            if (s.pag === 'compensa') r.feriadosComp++;
          }
        } else {
          r.folgas++;
          if (s.codigo === 'FC') r.folgasComp++;
          if (s.codigo === 'FR') r.folgasFeriado++;
          if (dom) r.domingosFolga++;
        }
      });
      return r;
    });
    var cobertura = dias.map(function (d, idx) {
      var c = { total: 0, D: 0, N: 0, T: 0 };
      linhas.forEach(function (l) { var s = l.celulas[idx]; if (s.trabalha) { c.total++; c[s.turno]++; } });
      return c;
    });
    return { ano: a, mes: m, dias: dias, linhas: linhas, cobertura: cobertura, feriados: feriados, jornada: j5 };
  }

  /** Verifica a conformidade da escala e devolve uma lista de avisos (texto). */
  function validar(cfg, escala) {
    var avisos = [];
    var feriados = escala.feriados;
    var a = escala.ano, m = escala.mes;
    var lim = limiteSemanal(a, m, 1);
    var limFim = limiteSemanal(a, m, diasNoMes(a, m));
    if (cfg.tipo === '5x2') {
      if (cfg.semanal > limFim) {
        avisos.push({ nivel: 'erro', txt: 'Carga de ' + cfg.semanal + 'h semanais acima do limite de ' + limFim +
          'h em vigor neste mês (EC 141/2026). Selecione ' + limFim + 'h.' });
      } else if (cfg.semanal > 40) {
        avisos.push({ nivel: 'aviso', txt: 'Com 42h semanais a jornada é de 8h24 por dia. Acima de 8h diárias exige previsão em convenção ou acordo coletivo (regra de transição da EC 141/2026).' });
      }
      var n0 = escala.dias[0].n, n1 = escala.dias[escala.dias.length - 1].n;
      escala.linhas.forEach(function (l) {
        var c = l.colaborador, nome = c.nome || 'Colaborador';
        if (c.modoFolga === 'fixa') {
          var ff = c.folgasFixas || [];
          if (ff.length !== 2 || ff[0] === ff[1]) avisos.push({ nivel: 'erro', txt: nome + ': escolha 2 dias diferentes de folga.' });
        }
        // 2 folgas (repouso semanal) em cada semana de segunda a domingo
        for (var sem = semanaIdx(n0); sem <= semanaIdx(n1); sem++) {
          var nf = 0;
          for (var k = 0; k < 7; k++) { var sc = situacao(cfg, c, sem * 7 + k, feriados).codigo; if (sc === 'F') nf++; }
          if (nf < 2) {
            var ini = deNum(sem * 7);
            avisos.push({ nivel: 'erro', txt: nome + ': só ' + nf + ' folga(s) na semana que começa em ' + String(ini.d).padStart(2, '0') + '/' + String(ini.m + 1).padStart(2, '0') + '. São obrigatórias 2 folgas semanais (EC 141/2026).' });
          }
        }
        // feriado trabalhado: precisa da escolha entre pagamento em dobro e folga compensatória
        l.celulas.forEach(function (s, i) {
          var d = escala.dias[i];
          var data = String(d.dia).padStart(2, '0') + '/' + String(m + 1).padStart(2, '0');
          if (s.codigo === 'FT' && !s.pag) {
            avisos.push({ nivel: 'erro', acao: { colab: c.id, n: d.n }, txt: nome + ' trabalha no feriado de ' + data + ' (' + s.feriado + '). Escolha: pagamento em dobro, folga compensatória ou folga no feriado.' });
          }
          if (s.codigo === 'FT' && s.pag === 'compensa') {
            var temFC = false;
            for (var x = d.n + 1; x <= d.n + 60; x++) { var a2 = ajusteDe(cfg, c, x); if (a2 && a2.codigo === 'FC' && a2.ref === d.n) { temFC = true; break; } }
            if (!temFC) avisos.push({ nivel: 'erro', acao: { colab: c.id, n: d.n }, txt: nome + ': falta marcar o dia da folga compensatória do feriado de ' + data + '.' });
          }
        });
        // maior sequência de dias trabalhados (olhando 7 dias antes do mês)
        var seq = 0, maior = 0;
        for (var n = n0 - 7; n <= n1; n++) {
          var s = situacao(cfg, c, n, feriados);
          seq = s.trabalha ? seq + 1 : 0;
          if (n >= n0 && seq > maior) maior = seq;
        }
        if (maior > 6) avisos.push({ nivel: 'erro', txt: nome + ': ' + maior + ' dias seguidos de trabalho. O repouso deve ocorrer em até 7 dias.' });
        // repouso dominical: mulheres a cada 15 dias (CLT art. 386); demais ao menos 1 a cada 7 semanas (Portaria MTP 671/2021)
        var primeiroDom = n0 + mod(6 - diaSemana(n0), 7);
        var seguidos = 0, maiorDom = 0;
        for (var dn = primeiroDom - 49; dn <= n1; dn += 7) {
          seguidos = situacao(cfg, c, dn, {}).trabalha ? seguidos + 1 : 0;
          if (dn >= n0 && seguidos > maiorDom) maiorDom = seguidos;
        }
        if (c.sexo === 'F' && maiorDom >= 2) {
          avisos.push({ nivel: 'erro', txt: nome + ': trabalha 2 domingos seguidos. Para mulheres a folga no domingo deve ocorrer a cada 15 dias (CLT art. 386). Use o rodízio automático.' });
        } else if (maiorDom >= 7) {
          avisos.push({ nivel: 'erro', txt: nome + ': 7 domingos seguidos sem folga. O repouso deve coincidir com o domingo ao menos 1 vez a cada 7 semanas.' });
        } else if (l.domingosFolga === 0) {
          avisos.push({ nivel: 'info', txt: nome + ': sem folga em domingo neste mês. A EC 141/2026 prevê um repouso preferencialmente no domingo.' });
        }
      });
    } else {
      if (limFim < 42) {
        avisos.push({ nivel: 'aviso', txt: 'A 12x36 tem média de 42h semanais, acima do limite de 40h em vigor. Só use com convenção ou acordo coletivo que a autorize.' });
      }
      avisos.push({ nivel: 'info', txt: 'Após a EC 141/2026, recomenda-se que a 12x36 esteja prevista em convenção ou acordo coletivo da categoria.' });
      ['D', 'N'].forEach(function (t) {
        var temTurno = escala.linhas.some(function (l) { return (l.colaborador.turno === 'N' ? 'N' : 'D') === t; });
        if (!temTurno) return;
        var vazios = escala.dias.filter(function (d, i) { return escala.cobertura[i][t] === 0; }).map(function (d) { return d.dia; });
        if (vazios.length) avisos.push({ nivel: 'aviso', txt: 'Plantão ' + (t === 'D' ? 'diurno' : 'noturno') + ' sem cobertura nos dias: ' + vazios.join(', ') + '. Coloque alguém na turma oposta (A/B).' });
      });
    }
    return avisos;
  }

  global.Regras = {
    DIAS_SEMANA: DIAS_SEMANA, DIAS_CURTOS: DIAS_CURTOS, DIAS_ABREV: DIAS_ABREV, MESES: MESES, RODIZIO: RODIZIO, RODIZIO_F: RODIZIO_F,
    diaNum: diaNum, deNum: deNum, diaSemana: diaSemana, semanaIdx: semanaIdx, diasNoMes: diasNoMes,
    feriadosNacionais: feriadosNacionais, feriadosDoAno: feriadosDoAno, feriadosPadraoLocal: feriadosPadraoLocal, pascoa: pascoa, minutosNoturnos: minutosNoturnos,
    hhmmParaMin: hhmmParaMin, minParaHHMM: minParaHHMM, fmtHoras: fmtHoras, limiteSemanal: limiteSemanal,
    folgasSemana5x2: folgasSemana5x2, situacao: situacao, gerarEscala: gerarEscala, validar: validar,
    jornada5x2: jornada5x2
  };
})(typeof window !== 'undefined' ? window : globalThis);
