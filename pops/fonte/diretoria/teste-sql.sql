\set ON_ERROR_STOP 0
reset role;
set role anon;
\echo '--- G1 esperado ERRO (sem código definido):'
select public.pops_condominios('QUALQUER');
\echo '--- G2 esperado ERRO (anon não define código):'
select public.pops_definir_codigo('ABC12345');
reset role; set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
\echo '--- G3 esperado ERRO (supervisor não define código):'
select public.pops_definir_codigo('ABC12345');
set request.jwt.claim.sub = :'admin';
\echo '--- G4 esperado ERRO (código curto):'
select public.pops_definir_codigo('abc');
select public.pops_definir_codigo('aratan 2027');
select 'G5 código definido visível p/ diretoria' t, public.pops_codigo_definido() is not null ok;
reset role; set role anon;
select 'G6 anon não lê config' t, true ok;
\echo '--- G6 esperado ERRO (permissão em pops_config):'
select * from public.pops_config;
\echo '--- G7 esperado ERRO (código errado):'
select public.pops_condominios('errado');
select 'G8 código certo (maiúsc/espaços) lista condomínios ativos' t, jsonb_array_length(public.pops_condominios('  ARATAN 2027 '))=2 ok;
reset role;
insert into public.documentos (id,condominio_id,tipo,nome_arquivo,caminho) values ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','convencao','c.pdf','x'),('30000000-0000-0000-0000-000000000002',null,'regulamento','r.pdf','aratan/regulamento.pdf');
insert into public.trechos (documento_id,condominio_id,tipo,ordem,referencia,texto) values ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','convencao',1,'Art. 1','Texto'),('30000000-0000-0000-0000-000000000002',null,'regulamento',1,'Art. 1','Texto');
set role anon;
select 'G9 docs do condomínio' t, public.pops_condominios('aratan 2027')->0->'docs' ok;
select 'G10 trechos condo + regulamento' t, jsonb_array_length(public.pops_trechos('aratan 2027','10000000-0000-0000-0000-000000000001'))=2 ok;
select 'G11 outro condo só regulamento' t, jsonb_array_length(public.pops_trechos('aratan 2027','10000000-0000-0000-0000-000000000002'))=1 ok;
\echo '--- G12 esperado ERRO (anon chama pops_codigo_ok):'
select public.pops_codigo_ok('aratan 2027');
\echo '--- G13 esperado ERRO (anon lê trechos direto):'
select count(*) from public.trechos;
