// Testes das regras: node testes/regras.test.js
require('../regras.js');
const R = globalThis.Regras;
const assert = require('assert');

// Feriados 2026: Páscoa 5/4 -> Sexta-feira Santa 3/4
const f = R.feriadosNacionais(2026);
assert.strictEqual(f[R.diaNum(2026, 3, 3)], 'Sexta-feira Santa');
assert.strictEqual(f[R.diaNum(2026, 10, 20)], 'Dia Nacional de Zumbi e da Consciência Negra');
assert.strictEqual(R.diaSemana(R.diaNum(2026, 11, 17)), 3); // 17/12/2026 é quinta
assert.strictEqual(R.limiteSemanal(2026, 11, 15), 44);
assert.strictEqual(R.limiteSemanal(2026, 11, 16), 42);
assert.strictEqual(R.limiteSemanal(2027, 11, 16), 40);
// Noturno 19h-7h: 22h-5h (7h) + prorrogação 5h-7h (2h) = 9h
assert.strictEqual(R.minutosNoturnos(19 * 60, 720).reais, 540);
assert.strictEqual(R.minutosNoturnos(7 * 60, 720).reais, 0);

const colabs = [];
for (let i = 0; i < 14; i++) colabs.push({ id: 'c' + i, nome: 'P' + i, sexo: i % 2 ? 'F' : 'M', modoFolga: 'revezamento', grupo: i });
const loc = R.feriadosPadraoLocal('João Pessoa', 'PB');
const regrasFer = ['compensa', 'dobro', 'folga'];
for (let ano = 2026; ano <= 2028; ano++) for (let mes = 0; mes < 12; mes++) {
  const cfg = { tipo: '5x2', trabFeriado: regrasFer[(ano + mes) % 3], ano, mes, municipio: 'João Pessoa', uf: 'PB', feriadosLocais: loc, acordoCompensacao: 'sim',
    semanal: R.limiteSemanal(ano, mes, R.diasNoMes(ano, mes)) >= 42 ? 42 : 40, entrada5x2: '07:00', intervalo5x2: 60, colaboradores: colabs, minPorDia: 1 };
  cfg.ajustes = R.garantirCobertura(cfg);
  const e = R.gerarEscala(cfg);
  assert.ok(e.cobertura.every(x => x.total >= 1));
  const erros = R.validar(cfg, e).filter(a => a.nivel === 'erro');
  assert.deepStrictEqual(erros, [], `${mes + 1}/${ano}: ` + JSON.stringify(erros));
  // exatamente 2 RSR por semana (segunda a domingo); feriado nunca conta como RSR
  e.linhas.forEach(l => {
    for (let s = R.semanaIdx(e.dias[0].n); s <= R.semanaIdx(e.dias[e.dias.length - 1].n); s++) {
      let rsr = 0;
      for (let d = 0; d < 7; d++) {
        const x = R.situacao(cfg, l.colaborador, s * 7 + d, e.feriados);
        if (x.codigo === 'F') { rsr++; assert.ok(!x.feriado, 'RSR em feriado'); }
        if (x.feriado) assert.ok(['FR', 'FT'].includes(x.codigo), 'feriado sem FR/FT');
      }
      assert.strictEqual(rsr, 2);
    }
    // totais batem com as células
    assert.strictEqual(l.trabalhados + l.rsr + l.fr + l.fc, e.dias.length);
  });
}

// Ciclos: no máximo 6 dias seguidos e domingos dentro do limite, em sequência contínua
[['M', 16, 4], ['F', 14, 2]].forEach(([sexo, grupos, maxSem]) => {
  for (let g = 0; g < grupos; g++) {
    const c = { sexo, grupo: g };
    let seq = 0, maior = 0, semDom = 0, maiorDom = 0;
    for (let n = 0; n < 7 * 52; n++) {
      const folga = R.folgasSemana5x2(c, R.semanaIdx(n)).includes(R.diaSemana(n));
      seq = folga ? 0 : seq + 1; maior = Math.max(maior, seq);
      if (R.diaSemana(n) === 6) { semDom = folga ? 0 : semDom + 1; maiorDom = Math.max(maiorDom, semDom); }
    }
    assert.ok(maior <= 6, sexo + g + ' seq ' + maior);
    assert.ok(maiorDom < maxSem, sexo + g + ' domingos ' + maiorDom);
  }
});

// Mulher com folga fixa seg/ter deve ser bloqueada
{
  const cfg = { tipo: '5x2', ano: 2026, mes: 11, semanal: 42, colaboradores: [{ nome: 'Ana', sexo: 'F', modoFolga: 'fixa', folgasFixas: [0, 1] }] };
  const av = R.validar(cfg, R.gerarEscala(cfg));
  assert.ok(av.some(a => a.nivel === 'erro' && /art. 386/.test(a.txt)));
}
// 44h em dez/2026 deve dar erro
{
  const cfg = { tipo: '5x2', ano: 2026, mes: 11, semanal: 44, colaboradores: [] };
  assert.ok(R.validar(cfg, R.gerarEscala(cfg)).some(a => a.nivel === 'erro'));
}
// 12x36: turmas A e B alternam e cobrem todos os dias
{
  const cfg = { tipo: '12x36', ano: 2026, mes: 11, inicioDia: '07:00', inicioNoite: '19:00', intervalo12: 'gozado',
    colaboradores: [{ nome: 'A', turma: 'A', turno: 'D' }, { nome: 'B', turma: 'B', turno: 'D' }, { nome: 'C', turma: 'A', turno: 'N' }, { nome: 'D', turma: 'B', turno: 'N' }] };
  const e = R.gerarEscala(cfg);
  e.cobertura.forEach(c => { assert.strictEqual(c.D, 1); assert.strictEqual(c.N, 1); });
  assert.strictEqual(e.linhas[0].trabalhados + e.linhas[1].trabalhados, 31);
  assert.strictEqual(e.linhas[2].noturnosMin, e.linhas[2].trabalhados * 540);
}
// Feriados de João Pessoa/PB
{
  const loc = R.feriadosPadraoLocal('João Pessoa', 'PB');
  const f = R.feriadosDoAno(2026, loc);
  assert.match(f[R.diaNum(2026, 11, 8)], /Conceição \(municipal\)/);
  assert.match(f[R.diaNum(2026, 5, 24)], /São João/);
  assert.match(f[R.diaNum(2026, 7, 5)], /estadual/);
  assert.deepStrictEqual(R.feriadosPadraoLocal('Recife', 'PE'), []);
}
// Feriado trabalhado: escolha, compensação e RSR
{
  const n8 = R.diaNum(2026, 11, 8), n25 = R.diaNum(2026, 11, 25);
  const c = { id: 'a1', nome: 'Aline', sexo: 'F', modoFolga: 'fixa', folgasFixas: [5, 6] };
  const cfg = { tipo: '5x2', ano: 2026, mes: 11, semanal: 42, trabFeriado: 'escolher', feriadosLocais: loc, colaboradores: [c], ajustes: {} };
  let av = R.validar(cfg, R.gerarEscala(cfg));
  assert.ok(av.some(a => a.nivel === 'erro' && /08\/12/.test(a.txt)));
  assert.ok(av.some(a => a.nivel === 'erro' && /25\/12/.test(a.txt)));
  // padrão 'compensa': folga compensatória na mesma semana, além dos 2 RSR
  cfg.trabFeriado = 'compensa';
  let e = R.gerarEscala(cfg);
  assert.deepStrictEqual(R.validar(cfg, e).filter(a => a.nivel === 'erro' && !/sem ninguém/.test(a.txt)), []);
  assert.strictEqual(e.linhas[0].ftComp, 2);
  assert.strictEqual(e.linhas[0].fc, 2); // 1º/01 (sexta) não tem dia livre depois nem antes no mesmo mês: fica em dobro
  e.linhas[0].celulas.forEach((s, i) => { if (s.codigo === 'FC') assert.strictEqual(R.semanaIdx(e.dias[i].n), R.semanaIdx(s.ref)); });
  // dobro manual + compensação em outra semana gera alerta, não erro
  cfg.trabFeriado = 'escolher';
  cfg.ajustes = { a1: { [n8]: { codigo: 'FT', pag: 'dobro' }, [n25]: { codigo: 'FT', pag: 'compensa' } } };
  av = R.validar(cfg, R.gerarEscala(cfg));
  assert.ok(av.some(a => a.nivel === 'erro' && /compensatória do feriado de 25\/12/.test(a.txt)));
  cfg.ajustes.a1[R.diaNum(2026, 11, 29)] = { codigo: 'FC', ref: n25 };
  e = R.gerarEscala(cfg);
  av = R.validar(cfg, e);
  assert.deepStrictEqual(av.filter(a => a.nivel === 'erro' && !/sem ninguém/.test(a.txt)), []);
  assert.ok(av.some(a => a.nivel === 'aviso' && /outra semana/.test(a.txt)));
  assert.strictEqual(e.linhas[0].ftDobro, 1);
  assert.strictEqual(e.linhas[0].ftComp, 1);
  // tirar um RSR deve ser bloqueado
  cfg.ajustes.a1[R.diaNum(2026, 11, 26)] = { codigo: 'T' };
  av = R.validar(cfg, R.gerarEscala(cfg));
  assert.ok(av.some(a => a.nivel === 'erro' && /1 repouso/.test(a.txt)));
}
// Feriado em dia de RSR vira FR e o RSR muda de dia na mesma semana
{
  const c = { id: 'b', nome: 'B', sexo: 'M', modoFolga: 'fixa', folgasFixas: [4, 5] }; // sex e sáb: 25/12 é sexta
  const cfg = { tipo: '5x2', ano: 2026, mes: 11, semanal: 42, trabFeriado: 'dobro', feriadosLocais: loc, colaboradores: [c] };
  const e = R.gerarEscala(cfg);
  assert.strictEqual(e.linhas[0].celulas[24].codigo, 'FR');
  assert.strictEqual(e.linhas[0].fr, 1);
}
// HE de compensação até 15/12/2026 sem acordo assinado
{
  const c = { id: 'h', nome: 'H', sexo: 'M', modoFolga: 'revezamento', grupo: 0 };
  const cfg = { tipo: '5x2', ano: 2026, mes: 11, semanal: 42, trabFeriado: 'dobro', feriadosLocais: loc, colaboradores: [c], acordoCompensacao: 'nao' };
  const l = R.gerarEscala(cfg).linhas[0];
  assert.ok(l.heDias > 0 && l.heMin === l.heDias * 24);
  cfg.acordoCompensacao = 'sim';
  assert.strictEqual(R.gerarEscala(cfg).linhas[0].heMin, 0);
}
// Cobertura mínima: distribuir folgas deixa todo dia com gente
{
  const cs = [{ id: 'x', nome: 'X', sexo: 'F', grupo: 0 }, { id: 'y', nome: 'Y', sexo: 'M', grupo: 0 }, { id: 'z', nome: 'Z', sexo: 'M', grupo: 0 }];
  const cfg = { tipo: '5x2', ano: 2026, mes: 11, semanal: 42, trabFeriado: 'dobro', feriadosLocais: loc, colaboradores: cs, minPorDia: 1 };
  const g = R.distribuirFolgas(cfg);
  cs.forEach(c => { c.grupo = g[c.id]; });
  const e = R.gerarEscala(cfg);
  assert.ok(e.cobertura.every(x => x.total >= 1));
  assert.ok(!R.conferir(cfg, e).checks.some(k => !k.ok && /Cobertura/.test(k.item)));
}
// Nunca um dia sem ninguém no posto (3 colaboradores, todas as regras de feriado)
for (let ano = 2026; ano <= 2027; ano++) for (let mes = 0; mes < 12; mes++) for (const tf of ['compensa', 'dobro', 'folga']) {
  const cs = [{ id: 'a', nome: 'A', sexo: 'F', grupo: 0 }, { id: 'b', nome: 'B', sexo: 'M', grupo: 0 }, { id: 'c', nome: 'C', sexo: 'M', grupo: 0 }];
  const cfg = { tipo: '5x2', ano, mes, semanal: R.limiteSemanal(ano, mes, 31) >= 42 ? 42 : 40, trabFeriado: tf, feriadosLocais: loc, colaboradores: cs, minPorDia: 1, ajustes: {} };
  const g = R.distribuirFolgas(cfg); cs.forEach(c => { c.grupo = g[c.id]; });
  cfg.ajustes = R.garantirCobertura(cfg);
  const e = R.gerarEscala(cfg);
  assert.ok(e.cobertura.every(x => x.total >= 1), `${mes + 1}/${ano} ${tf}: dia sem ninguém`);
  assert.deepStrictEqual(R.conferir(cfg, e).avisos.filter(a => a.nivel === 'erro').map(a => a.txt), [], `${mes + 1}/${ano} ${tf}`);
}
// Dia vazio é erro (bloqueia a versão final)
{
  const cs = [{ id: 'a', nome: 'A', sexo: 'M', modoFolga: 'fixa', folgasFixas: [5, 6] }, { id: 'b', nome: 'B', sexo: 'M', modoFolga: 'fixa', folgasFixas: [5, 6] }];
  const cfg = { tipo: '5x2', ano: 2027, mes: 1, semanal: 42, trabFeriado: 'dobro', feriadosLocais: loc, colaboradores: cs };
  assert.ok(R.conferir(cfg, R.gerarEscala(cfg)).avisos.some(a => a.nivel === 'erro' && /sem ninguém/.test(a.txt)));
  // em rodízio, distribuir + cobertura automática resolvem
  cs.forEach(c => { c.modoFolga = 'revezamento'; });
  const g = R.distribuirFolgas(cfg); cs.forEach(c => { c.grupo = g[c.id]; });
  cfg.ajustes = R.garantirCobertura(cfg);
  const e = R.gerarEscala(cfg);
  assert.ok(e.cobertura.every(x => x.total >= 1));
  assert.deepStrictEqual(R.conferir(cfg, e).avisos.filter(a => a.nivel === 'erro').map(a => a.txt), []);
}
// Nome próprio e divisor
assert.strictEqual(R.nomeProprio('  aline   MEDEIROS da silva '), 'Aline Medeiros da Silva');
assert.match(R.notaDivisor(2026, 11), /divisor 220.*divisor 210/);
console.log('OK: todos os testes passaram');
