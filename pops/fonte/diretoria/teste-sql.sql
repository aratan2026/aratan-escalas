\set ON_ERROR_STOP 0
reset role;
insert into auth.users values ('00000000-0000-0000-0000-00000000000a','dir@x'),('00000000-0000-0000-0000-0000000000b1','outro@x');
insert into public.admins (id,nome) values ('00000000-0000-0000-0000-00000000000a','Dir');
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into public.condominios (id,nome,latitude,longitude) values ('10000000-0000-0000-0000-000000000001','Jardins',-7.1,-34.8),('10000000-0000-0000-0000-000000000002','Mar Azul',null,null);
select 'A1 diretoria cadastra condomínios' t, count(*)=2 ok from public.condominios;
update public.condominios set latitude=-7.2, longitude=-34.9 where id='10000000-0000-0000-0000-000000000002';
select 'A2 diretoria salva localização' t, latitude=-7.2 ok from public.condominios where id='10000000-0000-0000-0000-000000000002';
insert into public.documentos (id,condominio_id,tipo,nome_arquivo,caminho) values ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','convencao','c.pdf','x'),('30000000-0000-0000-0000-000000000002',null,'regulamento','r.pdf','aratan/regulamento.pdf');
insert into public.trechos (documento_id,condominio_id,tipo,ordem,referencia,texto) values ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','convencao',1,'Art. 1','Texto'),('30000000-0000-0000-0000-000000000002',null,'regulamento',1,'Art. 1','Texto');
insert into storage.objects (bucket_id,name) values ('documentos','aratan/regulamento.pdf');
select 'A3 diretoria envia documentos/artigos/arquivo' t, (select count(*) from public.trechos)=2 and (select count(*) from storage.objects)=1 ok;
select 'A4 is_admin' t, public.is_admin() ok;
select public.pops_definir_codigo('aratan 2027');
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select 'B1 usuário comum não é diretoria' t, not public.is_admin() ok;
select 'B2 usuário comum não vê nada' t, (select count(*) from public.condominios)+(select count(*) from public.documentos)+(select count(*) from public.trechos)+(select count(*) from public.admins)=0 ok;
\echo '--- B3 esperado ERRO (usuário comum vira diretoria):'
insert into public.admins (id) values ('00000000-0000-0000-0000-0000000000b1');
\echo '--- B4 esperado ERRO (usuário comum cadastra condomínio):'
insert into public.condominios (nome) values ('X');
\echo '--- B5 esperado ERRO (usuário comum envia arquivo):'
insert into storage.objects (bucket_id,name) values ('documentos','x/convencao.pdf');
\echo '--- B6 esperado ERRO (usuário comum troca código):'
select public.pops_definir_codigo('hack123');
reset role; set role anon;
\echo '--- C1 esperado ERRO (anon lê tabela):'
select count(*) from public.condominios;
\echo '--- C2 esperado ERRO (código errado):'
select public.pops_condominios('errado');
select 'C3 código certo lista condomínios' t, jsonb_array_length(public.pops_condominios(' ARATAN 2027'))=2 ok;
select 'C4 trechos condo + regulamento' t, jsonb_array_length(public.pops_trechos('aratan 2027','10000000-0000-0000-0000-000000000001'))=2 ok;
select 'C5 outro condo só regulamento' t, jsonb_array_length(public.pops_trechos('aratan 2027','10000000-0000-0000-0000-000000000002'))=1 ok;
\echo '--- C6 esperado ERRO (anon chama pops_codigo_ok):'
select public.pops_codigo_ok('aratan 2027');
