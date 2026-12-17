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
for (let i = 0; i < 14; i++) colabs.push({ nome: 'P' + i, sexo: i % 2 ? 'F' : 'M', modoFolga: 'revezamento', grupo: i % 7 });

for (let ano = 2026; ano <= 2028; ano++) for (let mes = 0; mes < 12; mes++) {
  const cfg = { tipo: '5x2', ano, mes, semanal: R.limiteSemanal(ano, mes, R.diasNoMes(ano, mes)) >= 42 ? 42 : 40, entrada5x2: '07:00', intervalo5x2: 60, colaboradores: colabs };
  const e = R.gerarEscala(cfg);
  const erros = R.validar(cfg, e).filter(a => a.nivel === 'erro');
  assert.deepStrictEqual(erros, [], `${mes + 1}/${ano}: ` + JSON.stringify(erros));
  // 2 folgas por semana calendário
  e.linhas.forEach(l => {
    for (let s = R.semanaIdx(e.dias[0].n); s <= R.semanaIdx(e.dias[e.dias.length - 1].n); s++) {
      let folgas = 0;
      for (let d = 0; d < 7; d++) if (!R.situacao(cfg, l.colaborador, s * 7 + d, {}).trabalha) folgas++;
      assert.strictEqual(folgas, 2);
    }
  });
}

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
console.log('OK: todos os testes passaram');
