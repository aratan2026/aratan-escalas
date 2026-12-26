// Textos dos POPs para os testes. O repositório é público: os textos ficam fora dele.
// Informe o arquivo em POPS_JSON (o mesmo conteúdo da tabela pops_textos) ou guarde em ../pops.json, que o git ignora.
const fs = require('fs'), path = require('path');
const arq = process.env.POPS_JSON || path.join(__dirname, '../pops.json');
if (!fs.existsSync(arq)) { console.error('Falta o arquivo com os textos dos POPs: defina POPS_JSON.'); process.exit(1); }
const POPS = JSON.parse(fs.readFileSync(arq, 'utf8')), ORIENTACOES = { passos_alterado: ['Passo de abordagem de teste.'], primeiros_passos: ['Primeiro passo de teste.'] };
const lit = (o) => `'${JSON.stringify(o).replace(/'/g, "''")}'`;
// Cria a tabela no Postgres de teste e carrega os textos. "sql" é a função do próprio teste.
const carregar = (sql) => { sql(fs.readFileSync(path.join(__dirname, 'supabase-pops-textos.sql'), 'utf8'));
  sql([...POPS.map((p) => [p.code, p]), ['_orientacoes', ORIENTACOES]].map(([c, p]) => `insert into pops_textos (code, conteudo) values ('${c}', ${lit(p)}) on conflict (code) do nothing;`).join('\n')); };
module.exports = { POPS, ORIENTACOES, carregar };
