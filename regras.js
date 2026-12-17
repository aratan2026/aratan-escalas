/*
 * Regras de cálculo e conferência das escalas 5x2 e 12x36 (Aratan).
 * Sem dependência de navegador: testado com Node (node testes/regras.test.js).
 *
 * Base legal considerada (dez/2026):
 *  - EC 141/2026: escala 5x2, 2 repousos semanais remunerados (RSR), um deles preferencialmente
 *    no domingo; 42h semanais desde 16/12/2026 e 40h desde 16/12/2027, sem redução salarial.
 *  - Portaria MTE 2.041/2026: RSR de 24h; ao menos 1 repouso a cada 6 dias seguidos; domingo de
 *    repouso preferencialmente ao menos 1 vez a cada 4 semanas (fora do comércio).
 *  - Decreto 13.173/2026, art. 5º: divisor 210 (42h) e 200 (40h), salvo divisor mais favorável.
 *  - Jornada de 8h24: até 15/12/2026 exige acordo de compensação (CLT art. 59; Súmula 85 TST);
 *    desde 16/12/2026, cautelar do STF (ADIs 8.041/8.042, 12/11/2026, provisória) admite 5 jornadas
 *    de até 8h24 sem adicional até 15/12/2027 onde não houver acordo/convenção firmado até 15/12/2026.
 *  - Feriado não é RSR. Feriado trabalhado: pagamento em dobro, salvo folga compensatória em outro
 *    dia (Lei 605/1949, art. 9º; Súmula 146 TST).
 *  - CLT art. 386 (mulher: domingo de folga a cada 15 dias), 59-A (12x36), 66 (11h entre jornadas),
 *    71 (intervalo de 1h a 2h), 73 (noturno 22h–5h, hora de 52min30s, adicional mínimo de 20%);
 *    Súmula 60, II, TST; CF art. 7º, XVI (hora extra ≥ 50%); CLT art. 611-A (convenção prevalece).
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


  // ---------------------------------------------------------------------------
  // Ciclos de folga (RSR) do rodízio 5x2. Pares de dias de cada semana (0 = segunda ... 6 = domingo).
  // Homens: ciclos de 4 semanas com domingo de folga ao menos 1 vez a cada 4 semanas (Portaria MTE 2.041/2026).
  // Mulheres: ciclos de 2 semanas com domingo de folga a cada 15 dias (CLT art. 386).
  // Todos os ciclos têm no máximo 6 dias seguidos de trabalho, inclusive na virada do ciclo.
  var CICLOS_M = [
    [[5, 6], [2, 3], [3, 4], [4, 5]],
    [[5, 6], [0, 1], [1, 2], [0, 6]],
    [[5, 6], [1, 2], [2, 3], [0, 6]],
    [[5, 6], [3, 4], [4, 5], [0, 6]]
  ];
  var CICLOS_F = [
    [[5, 6], [4, 5]], [[0, 6], [1, 2]], [[0, 6], [2, 3]], [[0, 6], [3, 4]],
    [[1, 6], [4, 5]], [[2, 6], [3, 5]], [[0, 6], [4, 5]]
  ];
  var GRUPOS_M = CICLOS_M.length * 4, GRUPOS_F = CICLOS_F.length * 2;
  function qtdGrupos(sexo) { return sexo === 'F' ? GRUPOS_F : GRUPOS_M; }

  /** Par de folgas (RSR) previsto para a semana, antes de feriados e ajustes. */
  function folgasSemana5x2(c, semana) {
    if (c.modoFolga === 'fixa') return (c.folgasFixas || [5, 6]).slice(0, 2).map(Number);
    var g = mod(c.grupo || 0, qtdGrupos(c.sexo));
    if (c.sexo === 'F') { var cf = CICLOS_F[Math.floor(g / 2)]; return cf[mod(semana + g, 2)]; }
    var cm = CICLOS_M[Math.floor(g / 4)];
    return cm[mod(semana + g, 4)];
  }

  var TRABALHO = { T: 1, D: 1, N: 1, FT: 1 };
  function ajusteDe(cfg, c, n) {
    var a = cfg.ajustes && c.id && cfg.ajustes[c.id];
    return a ? a[n] || null : null;
  }
  function regraFeriado(cfg) { return cfg.trabFeriado || (cfg.folgaFeriado ? 'folga' : 'compensa'); }

  /**
   * Situação dos 7 dias de uma semana (5x2), já com feriados e ajustes manuais.
   * Códigos: T trabalho; F repouso semanal (RSR); FR feriado não trabalhado; FT feriado trabalhado
   * (pag: 'dobro' ou 'compensa'); FC folga compensatória de feriado trabalhado (ref = dia do feriado).
   */
  function semana5x2(cfg, c, sem, feriados) {
    var dias = [], k, n;
    var par = folgasSemana5x2(c, sem);
    for (k = 0; k < 7; k++) {
      n = sem * 7 + k;
      var aj = ajusteDe(cfg, c, n);
      var fer = feriados[n] || null;
      if (aj && aj.codigo) {
        var cod = aj.codigo;
        if (cod === 'FT' && !fer) cod = 'T';
        if (cod === 'FR' && !fer) cod = 'F';
        dias.push({ codigo: cod, pag: cod === 'FT' ? (aj.pag || null) : null, ref: aj.ref, manual: true, auto: !!aj.auto, feriado: fer });
      } else {
        dias.push({ codigo: par.indexOf(k) >= 0 ? 'F' : 'T', feriado: fer, manual: false, pag: null });
      }
    }
    function livre(i) { return dias[i] && !dias[i].manual && !dias[i].feriado && dias[i].codigo === 'T'; }
    function escolherDia(perto) {
      // dia útil livre da semana: primeiro o vizinho de uma folga, depois os seguintes ao feriado, depois os anteriores
      var ordem = [], i;
      perto.forEach(function (p) { [p + 1, p - 1].forEach(function (x) { if (x >= 0 && x < 7) ordem.push(x); }); });
      for (i = 0; i < 7; i++) ordem.push(i);
      for (i = 0; i < ordem.length; i++) if (livre(ordem[i])) return ordem[i];
      return -1;
    }
    var folgasIdx = function () { var r = []; dias.forEach(function (d, i) { if (d.codigo === 'F') r.push(i); }); return r; };
    // 1) RSR que cai em feriado: o dia vira FR (feriado) e o RSR passa para outro dia da semana
    for (k = 0; k < 7; k++) {
      var d = dias[k];
      if (!d.manual && d.feriado && d.codigo === 'F') {
        d.codigo = 'FR';
        var r = escolherDia(folgasIdx().concat([k]));
        if (r >= 0) dias[r].codigo = 'F';
      }
    }
    // 2) feriado em dia de trabalho: aplica a regra escolhida
    var regra = regraFeriado(cfg);
    for (k = 0; k < 7; k++) {
      var e = dias[k];
      if (e.manual || !e.feriado || e.codigo !== 'T') continue;
      if (regra === 'folga') { e.codigo = 'FR'; continue; }
      e.codigo = 'FT';
      if (regra === 'dobro') { e.pag = 'dobro'; continue; }
      if (regra === 'compensa') {
        // folga compensatória na mesma semana: de preferência depois do feriado; antes dele, só no mesmo mês;
        // sem dia livre, o feriado fica pago em dobro (Súmula 146 TST)
        var nFer = sem * 7 + k, mesFer = deNum(nFer).m, fc = -1, i2;
        for (i2 = k + 1; i2 < 7 && fc < 0; i2++) if (livre(i2)) fc = i2;
        for (i2 = k - 1; i2 >= 0 && fc < 0; i2--) if (livre(i2) && deNum(sem * 7 + i2).m === mesFer) fc = i2;
        if (fc >= 0) { dias[fc].codigo = 'FC'; dias[fc].ref = nFer; e.pag = 'compensa'; }
        else { e.pag = 'dobro'; e.auto = true; }
      }
    }
    return dias;
  }

  var cacheSemana = null;
  /**
   * Situação de um colaborador num dia.
   * Retorna { trabalha, turno: 'T'|'D'|'N'|null, feriado, codigo, pag, ref, manual }.
   */
  function situacao(cfg, c, n, feriados) {
    var fer = feriados[n] || null;
    if (cfg.tipo === '12x36') {
      var aj = ajusteDe(cfg, c, n);
      var turno = c.turno === 'N' ? 'N' : 'D';
      var trab = aj && aj.codigo ? !!TRABALHO[aj.codigo] : mod(n + (c.turma === 'B' ? 1 : 0), 2) === 0;
      return { trabalha: trab, turno: trab ? turno : null, feriado: fer, codigo: trab ? turno : 'F', manual: !!(aj && aj.codigo) };
    }
    var sem = semanaIdx(n), chave = (c.id || c.nome) + '|' + sem;
    var dias;
    if (cacheSemana && cacheSemana.cfg === cfg && cacheSemana.fer === feriados) {
      dias = cacheSemana.mapa[chave] || (cacheSemana.mapa[chave] = semana5x2(cfg, c, sem, feriados));
    } else {
      dias = semana5x2(cfg, c, sem, feriados);
    }
    var d = dias[diaSemana(n)];
    var trabalha = !!TRABALHO[d.codigo];
    return { trabalha: trabalha, turno: trabalha ? 'T' : null, feriado: fer, codigo: d.codigo, pag: d.pag || null, ref: d.ref, manual: d.manual && !d.auto, auto: !!d.auto };
  }
  function comCache(cfg, feriados, fn) {
    var antes = cacheSemana;
    cacheSemana = { cfg: cfg, fer: feriados, mapa: {} };
    try { return fn(); } finally { cacheSemana = antes; }
  }

  function jornada5x2(cfg) {
    var diaria = (cfg.semanal || 42) * 60 / 5; // minutos
    return { diaria: diaria, intervalo: Number(cfg.intervalo5x2) || 60 };
  }

  function todosFeriados(a, locais) {
    var f = {};
    [a - 1, a, a + 1].forEach(function (y) { var o = feriadosDoAno(y, locais); Object.keys(o).forEach(function (k) { f[k] = o[k]; }); });
    return f;
  }

  var INICIO_42H = diaNum(2026, 11, 16), INICIO_40H = diaNum(2027, 11, 16);

  /** Monta a escala completa do mês. */
  function gerarEscala(cfg) {
    var a = cfg.ano, m = cfg.mes;
    var nDias = diasNoMes(a, m);
    var n0 = diaNum(a, m, 1);
    var feriados = todosFeriados(a, cfg.feriadosLocais);
    return comCache(cfg, feriados, function () {
      var dias = [];
      for (var i = 0; i < nDias; i++) {
        var n = n0 + i;
        dias.push({ dia: i + 1, n: n, semana: diaSemana(n), feriado: feriados[n] || null });
      }
      var j5 = jornada5x2(cfg);
      var linhas = (cfg.colaboradores || []).map(function (c) {
        var cel = dias.map(function (d) { return situacao(cfg, c, d.n, feriados); });
        var r = { colaborador: c, celulas: cel, trabalhados: 0, folgas: 0, rsr: 0, fr: 0, fc: 0, ft: 0, ftDobro: 0, ftComp: 0,
          domingosFolga: 0, domingosTrab: 0, feriadosTrab: 0, minutos: 0, noturnosMin: 0, heMin: 0, heDias: 0, entrada: '', saida: '' };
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
          var dom = dias[idx].semana === 6, n = dias[idx].n;
          if (s.trabalha) {
            r.trabalhados++; r.minutos += efetivo; r.noturnosMin += noite;
            if (dom) r.domingosTrab++;
            if (s.feriado) r.feriadosTrab++;
            if (s.codigo === 'FT') { r.ft++; if (s.pag === 'dobro') r.ftDobro++; if (s.pag === 'compensa') r.ftComp++; }
            // até 15/12/2026 (regime de 44h), jornada acima de 8h sem acordo de compensação gera hora extra
            if (cfg.tipo === '5x2' && efetivo > 480 && n < INICIO_42H && cfg.acordoCompensacao !== 'sim') { r.heMin += efetivo - 480; r.heDias++; }
          } else {
            r.folgas++;
            if (dom) r.domingosFolga++;
            if (s.codigo === 'F') r.rsr++;
            if (s.codigo === 'FR') r.fr++;
            if (s.codigo === 'FC') r.fc++;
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
    });
  }

  function fmtDia(n) { var d = deNum(n); return String(d.d).padStart(2, '0') + '/' + String(d.m + 1).padStart(2, '0'); }

  /**
   * Confere a escala. Devolve { avisos: [{nivel, txt, acao?}], checks: [{item, ok, base}] }.
   * nivel: 'erro' bloqueia o PDF final; 'aviso' é alerta; 'info' é observação.
   */
  function conferir(cfg, escala) {
    var avisos = [], checks = [];
    var feriados = escala.feriados;
    var a = escala.ano, m = escala.mes;
    var n0 = escala.dias[0].n, n1 = escala.dias[escala.dias.length - 1].n;
    var limFim = limiteSemanal(a, m, diasNoMes(a, m));
    function check(item, ok, base) { checks.push({ item: item, ok: !!ok, base: base || '' }); }
    function add(nivel, txt, acao) { var x = { nivel: nivel, txt: txt }; if (acao) x.acao = acao; avisos.push(x); }

    return comCache(cfg, feriados, function () {
      // 1) Localidade e feriados
      var locOk = !!(cfg.municipio && cfg.uf && (cfg.feriadosLocais || []).length);
      check('Feriados nacionais, estaduais e municipais de ' + (cfg.municipio || '?') + '/' + (cfg.uf || '?') + ' marcados', locOk, 'Lei 605/1949');
      if (!locOk) add('aviso', 'Informe município e UF e confira a lista de feriados estaduais e municipais.');

      var minDia = Math.max(1, parseInt(cfg.minPorDia, 10) || 1);
      if (cfg.tipo === '5x2') {
        // 6) jornada e limite semanal
        var j5 = escala.jornada, diaria = j5.diaria;
        var limOk = cfg.semanal <= limFim;
        if (!limOk) add('erro', 'Carga de ' + cfg.semanal + 'h semanais acima do limite de ' + limFim + 'h em vigor neste mês (EC 141/2026). Selecione ' + limFim + 'h.');
        check('Limite semanal de ' + limFim + 'h (' + cfg.semanal + 'h na escala)', limOk, 'EC 141/2026');
        var intOk = j5.intervalo >= 60 && j5.intervalo <= 120 && (1440 - diaria - j5.intervalo) >= 660;
        check('Intervalo de 1h a 2h e 11h de descanso entre jornadas', intOk, 'CLT arts. 71 e 66');
        if (!intOk) add('erro', 'O intervalo deve ficar entre 1h e 2h e o descanso entre jornadas não pode ser menor que 11h.');
        if (diaria > 480) {
          var temAntes = n0 < INICIO_42H, temDepois = n1 >= INICIO_42H && n0 < INICIO_40H;
          if (temAntes && cfg.acordoCompensacao !== 'sim') {
            add('aviso', 'Até 15/12/2026 (regime de 44h), jornada de ' + fmtHoras(diaria) + ' sem acordo de compensação assinado: os ' + (diaria - 480) + ' minutos diários acima de 8h contam como hora extra (50%). Veja a coluna HE no resumo.');
          }
          check('Jornada de ' + fmtHoras(diaria) + ': ' + (temAntes ? (cfg.acordoCompensacao === 'sim' ? 'acordo de compensação assinado até 15/12/2026' : 'HE de compensação calculada até 15/12/2026') + '; ' : '') +
            (temDepois || !temAntes ? 'até 8h24 sem adicional desde 16/12/2026 (cautelar STF, ADIs 8.041/8.042)' : ''), true, 'CLT art. 59; Súmula 85 TST; STF');
          if (n1 >= INICIO_40H) add('erro', 'Desde 16/12/2027 o limite é de 40h semanais (8h por dia). Selecione 40h.');
        } else {
          check('Jornada diária de até 8h', true, 'CF art. 7º, XIII');
        }

        var okRsr = true, okSeq = true, okDomF = true, okDomM = true, okFT = true, temMulher = false, temHomem = false;
        escala.linhas.forEach(function (l) {
          var c = l.colaborador, nome = c.nome || 'Colaborador';
          if (c.sexo === 'F') temMulher = true; else temHomem = true;
          if (c.modoFolga === 'fixa') {
            var ff = c.folgasFixas || [];
            if (ff.length !== 2 || Number(ff[0]) === Number(ff[1])) add('erro', nome + ': escolha 2 dias diferentes de folga.');
          }
          // 2) 2 RSR por semana (segunda a domingo), sem contar feriados nem folgas compensatórias
          for (var sem = semanaIdx(n0); sem <= semanaIdx(n1); sem++) {
            var nf = 0;
            for (var k = 0; k < 7; k++) if (situacao(cfg, c, sem * 7 + k, feriados).codigo === 'F') nf++;
            if (nf < 2) {
              okRsr = false;
              add('erro', nome + ': ' + nf + ' repouso(s) semanal(is) na semana de ' + fmtDia(sem * 7) + ' a ' + fmtDia(sem * 7 + 6) + '. São 2 RSR por semana, sem contar feriados (EC 141/2026).');
            }
          }
          // 3) feriado trabalhado precisa de saída
          l.celulas.forEach(function (s, i) {
            var d = escala.dias[i];
            if (s.codigo !== 'FT') return;
            if (!s.pag) {
              okFT = false;
              add('erro', nome + ' trabalha no feriado de ' + fmtDia(d.n) + ' (' + s.feriado + '). Escolha: folga compensatória ou pagamento em dobro.', { colab: c.id, n: d.n });
            } else if (s.pag === 'compensa') {
              var achou = null;
              for (var x = semanaIdx(d.n) * 7; x <= d.n + 60; x++) {
                if (x === d.n) continue;
                var sx = situacao(cfg, c, x, feriados);
                if (sx.codigo === 'FC' && sx.ref === d.n) { achou = x; break; }
              }
              if (achou === null) { okFT = false; add('erro', nome + ': falta marcar o dia da folga compensatória do feriado de ' + fmtDia(d.n) + '.', { colab: c.id, n: d.n }); }
              else if (semanaIdx(achou) !== semanaIdx(d.n)) add('aviso', nome + ': a folga compensatória do feriado de ' + fmtDia(d.n) + ' ficou em outra semana (' + fmtDia(achou) + '). Confira se a convenção coletiva permite.');
            }
          });
          // 5) no máximo 6 dias seguidos, olhando o fim do mês anterior e o início do seguinte
          var seq = 0, maior = 0, fimMaior = 0;
          for (var n = n0 - 7; n <= n1 + 7; n++) {
            seq = situacao(cfg, c, n, feriados).trabalha ? seq + 1 : 0;
            if (seq > maior && n >= n0 && n - seq + 1 <= n1) { maior = seq; fimMaior = n; }
          }
          if (maior > 6) { okSeq = false; add('erro', nome + ': ' + maior + ' dias seguidos de trabalho (até ' + fmtDia(fimMaior) + '). É preciso ao menos 1 repouso a cada 6 dias seguidos (Portaria MTE 2.041/2026).'); }
          // 5) domingos
          var domingos = [];
          var primeiroDom = n0 + mod(6 - diaSemana(n0), 7);
          var ult = c.ultimoDomingo ? isoParaNum(c.ultimoDomingo) : null;
          if (ult !== null && (ult >= n0 || diaSemana(ult) !== 6)) ult = null;
          var ini = ult !== null ? ult : primeiroDom - 56;
          var folgasDom = ult !== null ? [ult] : [], ultimoVisto = ini;
          for (var dn = ini + (ult !== null ? 7 : 0); dn <= n1 + 6; dn += 7) {
            var trab = situacao(cfg, c, dn, feriados).trabalha;
            if (!trab) folgasDom.push(dn);
            if (dn >= primeiroDom && dn <= n1) domingos.push({ n: dn, folga: !trab });
            ultimoVisto = dn;
          }
          // maior intervalo (em semanas) entre domingos de folga que toque o mês
          var maiorGap = 0;
          if (!folgasDom.length) maiorGap = (ultimoVisto - ini) / 7 + 1;
          for (var q = 1; q < folgasDom.length; q++) {
            if (folgasDom[q] >= n0) maiorGap = Math.max(maiorGap, (folgasDom[q] - folgasDom[q - 1]) / 7);
          }
          if (folgasDom.length) {
            var ultF = folgasDom[folgasDom.length - 1];
            if (ultimoVisto > ultF) maiorGap = Math.max(maiorGap, (ultimoVisto - ultF) / 7 + (ultimoVisto >= n1 ? 0 : 1));
          }
          if (c.sexo === 'F') {
            if (maiorGap > 2) { okDomF = false; add('erro', nome + ': intervalo de ' + maiorGap + ' semanas entre domingos de folga. Para mulheres, o domingo de folga deve ocorrer a cada 15 dias (CLT art. 386).'); }
          } else if (maiorGap > 4) {
            okDomM = false; add('aviso', nome + ': intervalo de ' + maiorGap + ' semanas entre domingos de folga. O domingo de repouso deve ocorrer, preferencialmente, ao menos 1 vez a cada 4 semanas (Portaria MTE 2.041/2026).');
          }
          if (!c.ultimoDomingo && domingos.length && !domingos[0].folga) add('info', nome + ': informe o último domingo de folga do mês anterior para conferir o intervalo entre domingos com precisão.');
          l.domingosLista = domingos.filter(function (x) { return x.folga; }).map(function (x) { return deNum(x.n).d; });
        });
        check('2 repousos semanais (RSR) por semana, sem contar feriados', okRsr, 'EC 141/2026; Portaria MTE 2.041/2026');
        check('Feriados trabalhados com folga compensatória ou pagamento em dobro', okFT, 'Lei 605/1949, art. 9º; Súmula 146 TST');
        check('No máximo 6 dias seguidos de trabalho (inclusive meses vizinhos)', okSeq, 'Portaria MTE 2.041/2026');
        if (temMulher) check('Mulheres: domingo de folga a cada 15 dias', okDomF, 'CLT art. 386');
        if (temHomem) check('Homens: domingo de folga ao menos 1 vez a cada 4 semanas (preferencial)', okDomM, 'Portaria MTE 2.041/2026');
      } else {
        var lim12 = limFim < 42;
        if (lim12) add('aviso', 'A 12x36 tem média de 42h semanais, acima do limite de 40h em vigor. A média acima do limite deve ser compensada ou paga como hora extra, conforme convenção ou acordo coletivo (Decreto 13.173/2026).');
        check('12x36: média de 42h semanais ' + (lim12 ? 'acima' : 'dentro') + ' do limite de ' + limFim + 'h', !lim12, 'CLT art. 59-A; EC 141/2026');
        add('info', 'Após a EC 141/2026, recomenda-se que a 12x36 esteja prevista em convenção ou acordo coletivo da categoria.');
        ['D', 'N'].forEach(function (t) {
          var temTurno = escala.linhas.some(function (l) { return (l.colaborador.turno === 'N' ? 'N' : 'D') === t; });
          if (!temTurno) return;
          var vazios = escala.dias.filter(function (d, i) { return escala.cobertura[i][t] === 0; }).map(function (d) { return d.dia; });
          if (vazios.length) add('erro', 'Plantão ' + (t === 'D' ? 'diurno' : 'noturno') + ' sem cobertura nos dias: ' + vazios.join(', ') + '. Coloque alguém na turma oposta (A/B).');
        });
        check('Intervalo de 1h e 36h de descanso entre plantões', true, 'CLT arts. 59-A e 71');
      }
      // 4) cobertura mínima do posto
      if (escala.linhas.length) {
        var zero = escala.dias.filter(function (d, i) { return escala.cobertura[i].total === 0; });
        var abaixo = escala.dias.filter(function (d, i) { return escala.cobertura[i].total > 0 && escala.cobertura[i].total < minDia; });
        if (zero.length) add('erro', 'Posto sem ninguém trabalhando nos dias ' + zero.map(function (d) { return d.dia + (d.feriado ? ' (feriado: escolha quem trabalha)' : ''); }).join(', ') + '. Todo dia precisa de ao menos 1 colaborador: coloque as folgas em rodízio e use "Distribuir folgas", ajuste os dias na grade ou inclua mais gente.');
        if (abaixo.length) add('erro', 'Dias com menos de ' + minDia + ' colaborador(es) no posto: ' + abaixo.map(function (d) { return d.dia + ' (' + escala.cobertura[d.dia - 1].total + ')'; }).join(', ') + '. Use "Distribuir folgas" ou ajuste os dias.');
        check('Nenhum dia sem colaborador no posto' + (minDia > 1 ? ' e mínimo de ' + minDia + ' por dia' : ''), !zero.length && !abaixo.length, 'Cobertura do posto');
      }
      return { avisos: avisos, checks: checks };
    });
  }
  /** Compatível com a versão anterior: só a lista de avisos. */
  function validar(cfg, escala) { return conferir(cfg, escala).avisos; }

  function isoParaNum(s) {
    var p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    return p ? diaNum(+p[1], +p[2] - 1, +p[3]) : null;
  }

  /**
   * Escolhe os grupos de rodízio que deixam o posto mais coberto, sem quebrar as regras.
   * Só mexe em quem está no rodízio automático. Devolve um mapa id -> grupo.
   */
  function distribuirFolgas(cfg) {
    var alvo = (cfg.colaboradores || []).filter(function (c) { return c.modoFolga !== 'fixa'; });
    if (cfg.tipo !== '5x2' || !alvo.length) return {};
    var minDia = Math.max(1, parseInt(cfg.minPorDia, 10) || 1);
    var base = cfg.colaboradores.map(function (c) { return Object.assign({}, c); });
    var copia = Object.assign({}, cfg, { colaboradores: base });
    var idx = alvo.map(function (c) { return cfg.colaboradores.indexOf(c); });
    function nota() {
      var e = gerarEscala(copia);
      var erros = conferir(copia, e).avisos.filter(function (x) { return x.nivel === 'erro' && !x.acao; }).length;
      var cob = e.cobertura.map(function (x) { return x.total; });
      var falta = cob.reduce(function (s, x) { return s + Math.max(0, minDia - x); }, 0);
      var minimo = Math.min.apply(null, cob);
      var media = cob.reduce(function (s, x) { return s + x; }, 0) / cob.length;
      var varianca = cob.reduce(function (s, x) { return s + (x - media) * (x - media); }, 0);
      var domingos = e.linhas.reduce(function (s, l) { return s + l.domingosFolga; }, 0);
      return erros * 1e6 + falta * 1e4 - minimo * 100 + varianca - domingos * 0.01;
    }
    var total = idx.reduce(function (p, i) { return p * qtdGrupos(base[i].sexo); }, 1);
    var melhor = nota(), melhorG = idx.map(function (i) { return base[i].grupo || 0; });
    if (total <= 5000) {
      var g = idx.map(function () { return 0; });
      for (var t = 0; t < total; t++) {
        var r = t;
        idx.forEach(function (i, j) { var q = qtdGrupos(base[i].sexo); g[j] = r % q; r = Math.floor(r / q); base[i].grupo = g[j]; });
        var s = nota();
        if (s < melhor) { melhor = s; melhorG = g.slice(); }
      }
    } else {
      idx.forEach(function (i, j) { base[i].grupo = melhorG[j]; });
      for (var volta = 0; volta < 3; volta++) {
        idx.forEach(function (i, j) {
          for (var q = 0; q < qtdGrupos(base[i].sexo); q++) {
            base[i].grupo = q;
            var s2 = nota();
            if (s2 < melhor) { melhor = s2; melhorG[j] = q; }
          }
          base[i].grupo = melhorG[j];
        });
      }
    }
    var out = {};
    idx.forEach(function (i, j) { out[cfg.colaboradores[i].id] = melhorG[j]; });
    return out;
  }


  /**
   * Garante ao menos 1 colaborador no posto em todos os dias do mês (5x2).
   * Remove os ajustes automáticos anteriores e cria novos (marcados auto: true), nesta ordem:
   * 1) feriado sem ninguém: alguém que folgaria no feriado trabalha com pagamento em dobro;
   * 2) folga compensatória que esvazia o dia: o feriado correspondente passa a ser pago em dobro;
   * 3) RSR que esvazia o dia: o RSR troca com outro dia da mesma semana em que haja 2 ou mais no posto.
   * Sempre mantendo 2 RSR na semana e no máximo 6 dias seguidos. Devolve o novo mapa de ajustes.
   */
  function semAuto(ajustes) {
    var out = {};
    Object.keys(ajustes || {}).forEach(function (id) {
      var m = {}; Object.keys(ajustes[id]).forEach(function (n) { if (!ajustes[id][n].auto) m[n] = ajustes[id][n]; });
      if (Object.keys(m).length) out[id] = m;
    });
    return out;
  }
  function garantirCobertura(cfg) {
    var aj = semAuto(cfg.ajustes);
    if (cfg.tipo !== '5x2' || !(cfg.colaboradores || []).length) return aj;
    var copia = Object.assign({}, cfg, { ajustes: aj });
    var a = cfg.ano, m = cfg.mes, n0 = diaNum(a, m, 1), n1 = diaNum(a, m, diasNoMes(a, m));
    var feriados = todosFeriados(a, cfg.feriadosLocais);
    var cs = cfg.colaboradores;
    function sit(c, n) { return situacao(copia, c, n, feriados); }
    function cob(n) { return cs.reduce(function (t, c) { return t + (sit(c, n).trabalha ? 1 : 0); }, 0); }
    function mapa(c) { return aj[c.id] || (aj[c.id] = {}); }
    function seqOk(c) {
      var seq = 0;
      for (var n = n0 - 7; n <= n1 + 7; n++) { seq = sit(c, n).trabalha ? seq + 1 : 0; if (seq > 6) return false; }
      return true;
    }
    function rsrSemana(c, n) { var b = semanaIdx(n) * 7, k = 0; for (var i = 0; i < 7; i++) if (sit(c, b + i).codigo === 'F') k++; return k; }
    // maior sequência de domingos trabalhados que toca o mês
    var dom0 = n0 + mod(6 - diaSemana(n0), 7);
    function domRun(c) {
      var run = 0, maior = 0;
      for (var dn = dom0 - 28; dn <= n1 + 7; dn += 7) { run = sit(c, dn).trabalha ? run + 1 : 0; if (dn >= n0) maior = Math.max(maior, run); }
      return maior;
    }
    function tentar(c, mudancas) {
      var mp = mapa(c), antes = {};
      cacheSemana.mapa = {};
      var limDom = Math.max(domRun(c), c.sexo === 'F' ? 1 : 3);
      Object.keys(mudancas).forEach(function (n) { antes[n] = mp[n]; mp[n] = mudancas[n]; });
      cacheSemana.mapa = {};
      if (seqOk(c) && domRun(c) <= limDom) return true;
      Object.keys(antes).forEach(function (n) { if (antes[n]) mp[n] = antes[n]; else delete mp[n]; });
      return false;
    }
    /** Dias da semana de n em que c trabalha num dia comum e o posto tem folga de gente. */
    function candidatos(c, n) {
      var b = semanaIdx(n) * 7, out = [];
      for (var i = 0; i < 7; i++) {
        var x = b + i, s = sit(c, x);
        if (x !== n && s.codigo === 'T' && !s.feriado && !(mapa(c)[x] && !mapa(c)[x].auto) && cob(x) >= 2) out.push(x);
      }
      return out.sort(function (p, q) { return Math.abs(p - n) - Math.abs(q - n); });
    }
    return comCache(copia, feriados, function () {
      for (var volta = 0; volta < 80; volta++) {
        cacheSemana.mapa = {};
        var zero = -1;
        for (var n = n0; n <= n1 && zero < 0; n++) if (cob(n) === 0) zero = n;
        if (zero < 0) break;
        var feito = false;
        // 1) feriado: alguém trabalha com pagamento em dobro (e mantém 2 RSR na semana)
        cs.forEach(function (c) {
          if (feito) return;
          var s = sit(c, zero), mp = mapa(c);
          if (s.codigo !== 'FR' || (mp[zero] && !mp[zero].auto)) return;
          var mud = {}; mud[zero] = { codigo: 'FT', pag: 'dobro', auto: true };
          var antes = mp[zero]; mp[zero] = mud[zero]; cacheSemana.mapa = {};
          var falta = 2 - rsrSemana(c, zero);
          if (antes) mp[zero] = antes; else delete mp[zero];
          cacheSemana.mapa = {};
          if (falta > 0) {
            var cand = candidatos(c, zero).slice(0, falta);
            if (cand.length < falta) return;
            cand.forEach(function (x) { mud[x] = { codigo: 'F', auto: true }; });
          }
          feito = tentar(c, mud); cacheSemana.mapa = {};
        });
        // 2) folga compensatória: o feriado vira pagamento em dobro
        cs.forEach(function (c) {
          if (feito) return;
          var s = sit(c, zero), mp = mapa(c);
          if (s.codigo !== 'FC' || (mp[zero] && !mp[zero].auto) || s.ref == null) return;
          var mud = {}; mud[s.ref] = { codigo: 'FT', pag: 'dobro', auto: true }; mud[zero] = { codigo: 'T', auto: true };
          feito = tentar(c, mud); cacheSemana.mapa = {};
        });
        // 3) RSR: troca com outro dia da mesma semana (num domingo, primeiro quem trabalhou menos domingos seguidos)
        var ordem = cs.slice();
        if (diaSemana(zero) === 6) ordem.sort(function (p, q) { return (p.sexo === 'F') - (q.sexo === 'F') || domRun(p) - domRun(q); });
        ordem.forEach(function (c) {
          if (feito) return;
          var s = sit(c, zero), mp = mapa(c);
          if (s.codigo !== 'F' || (mp[zero] && !mp[zero].auto)) return;
          candidatos(c, zero).some(function (x) {
            var mud = {}; mud[zero] = { codigo: 'T', auto: true }; mud[x] = { codigo: 'F', auto: true };
            feito = tentar(c, mud); cacheSemana.mapa = {};
            return feito;
          });
        });
        if (!feito) break;
      }
      Object.keys(aj).forEach(function (id) { if (!Object.keys(aj[id]).length) delete aj[id]; });
      return aj;
    });
  }

  /** Divisor do salário-hora em vigor (Decreto 13.173/2026, art. 5º). */
  function divisor(n) { return n >= INICIO_40H ? 200 : n >= INICIO_42H ? 210 : 220; }
  function notaDivisor(a, m) {
    var n0 = diaNum(a, m, 1), n1 = diaNum(a, m, diasNoMes(a, m));
    if (n0 < INICIO_42H && n1 >= INICIO_42H) return 'Até 15/12/2026 vale o regime de 44h (divisor 220); a partir de 16/12, o de 42h (divisor 210).';
    if (n0 < INICIO_40H && n1 >= INICIO_40H) return 'Até 15/12/2027 vale o regime de 42h (divisor 210); a partir de 16/12, o de 40h (divisor 200).';
    var dv = divisor(n0);
    return 'Regime de ' + (dv === 220 ? 44 : dv === 210 ? 42 : 40) + 'h semanais (divisor ' + dv + ', Decreto 13.173/2026, art. 5º, salvo divisor mais favorável).';
  }

  /** "aline  MEDEIROS da silva" -> "Aline Medeiros da Silva" */
  function nomeProprio(s) {
    var minus = { da: 1, de: 1, di: 1, do: 1, du: 1, das: 1, dos: 1, e: 1 };
    return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase().split(' ').map(function (p, i) {
      if (i > 0 && minus[p]) return p;
      return p.split('-').map(function (q) { return q.charAt(0).toUpperCase() + q.slice(1); }).join('-');
    }).join(' ');
  }

  global.Regras = {
    DIAS_SEMANA: DIAS_SEMANA, DIAS_CURTOS: DIAS_CURTOS, DIAS_ABREV: DIAS_ABREV, MESES: MESES,
    CICLOS_M: CICLOS_M, CICLOS_F: CICLOS_F, qtdGrupos: qtdGrupos,
    diaNum: diaNum, deNum: deNum, diaSemana: diaSemana, semanaIdx: semanaIdx, diasNoMes: diasNoMes, isoParaNum: isoParaNum,
    feriadosNacionais: feriadosNacionais, feriadosDoAno: feriadosDoAno, feriadosPadraoLocal: feriadosPadraoLocal, pascoa: pascoa,
    minutosNoturnos: minutosNoturnos, hhmmParaMin: hhmmParaMin, minParaHHMM: minParaHHMM, fmtHoras: fmtHoras, fmtDia: fmtDia,
    limiteSemanal: limiteSemanal, divisor: divisor, notaDivisor: notaDivisor, nomeProprio: nomeProprio,
    folgasSemana5x2: folgasSemana5x2, situacao: situacao, gerarEscala: gerarEscala, conferir: conferir, validar: validar,
    distribuirFolgas: distribuirFolgas, garantirCobertura: garantirCobertura, semAuto: semAuto, jornada5x2: jornada5x2, INICIO_42H: INICIO_42H, INICIO_40H: INICIO_40H
  };
})(typeof window !== 'undefined' ? window : globalThis);
