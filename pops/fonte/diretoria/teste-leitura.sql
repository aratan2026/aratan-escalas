-- Testes da leitura diária (rode com: sh teste-ponto.sh --so-criar && psql ... -f supabase-leitura.sql -f teste-leitura.sql)
\pset format unaligned
\pset tuples_only on
insert into auth.users values ('00000000-0000-0000-0000-00000000000a','dir@x'),('00000000-0000-0000-0000-0000000000b1','outro@x');
insert into public.admins (id,nome) values ('00000000-0000-0000-0000-00000000000a','Dir');
insert into public.condominios (id,nome,latitude,longitude,raio_m) values ('10000000-0000-0000-0000-000000000001','Jardins',-7.1195,-34.845,200);
create temp table v (k text primary key, x text); grant all on v to anon, authenticated;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into v select 'rob', public.ponto_salvar_colaborador(null,'Roberto','roberto','abc123','10000000-0000-0000-0000-000000000001',true);
insert into v select 'ana', public.ponto_salvar_colaborador(null,'Ana','ana','abc123','10000000-0000-0000-0000-000000000001',true);
insert into v select 'pops', jsonb_agg(jsonb_build_object('code','P'||g,'title','Titulo '||g,'t','a'))::text from generate_series(1,5) g;
reset role; set role anon;
insert into v select 't', public.ponto_entrar('roberto','abc123')->>'token'; insert into v select 'ta', public.ponto_entrar('ana','abc123')->>'token';
select 'A1 antes de liberar: nada pendente', not (s->>'pendente')::bool and not (s->>'ativo')::bool from v, public.leitura_situacao(x) s where k='t';
select 'A2 abrir antes de liberar', public.leitura_abrir(x)->>'erro'='vazio' from v where k='t';
\echo '--- esperado ERRO x5: anônimo não lê tabela, não consulta, não libera, não chama interna'
select * from public.leitura_cientes; select public.leitura_consultar(current_date,current_date); select public.leitura_liberar('[]'); select public.leitura_comprovante(1); select public.leitura_ciclo(null);
reset role; set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
\echo '--- esperado ERRO x3: usuário comum não consulta nem libera'
select public.leitura_consultar(current_date,current_date); select public.leitura_liberar((select x::jsonb from v where k='pops')); select public.leitura_comprovante(1);
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select 'L1 estado: 5 novos', jsonb_array_length(public.leitura_estado(x::jsonb)->'novos')=5 from v where k='pops';
select 'L2 liberou 5', public.leitura_liberar(x::jsonb)=5 from v where k='pops';
select 'L3 liberar de novo não cria versão', public.leitura_liberar(x::jsonb)=5 and public.leitura_estado(x::jsonb)->'alterados'='[]' from v where k='pops';
reset role; select 'L4 cinco versões', count(*)=5 and bool_and(versao=1) from public.leitura_versoes; set role anon;
select 'C1 abre o primeiro', a->'conteudo'->>'code'='P1' and (a->>'posicao')='1' from v, public.leitura_abrir(x) a where k='t';
select 'C2 ciente cedo é recusado', public.leitura_ciente(x,1,'ap')->>'erro'='cedo' from v where k='t';
select 'C3 sessão falsa', public.leitura_ciente('zz',1,'ap')->>'erro'='sessao' and public.leitura_abrir('zz')->>'erro'='sessao';
reset role;
-- Simula dias: um passo = abrir, esperar, dar ciente, e o tempo anda um dia.
create function pg_temp.passo(p_t text) returns text language plpgsql as $$
declare a jsonb; c jsonb;
begin
  a := public.leitura_abrir(p_t); if (a->>'feito')::bool then return 'feito'; end if;
  update public.leitura_pendentes set aberto_em = now() - interval '5 minutes';
  c := public.leitura_ciente(p_t, (a->>'versao_id')::bigint, 'ap1');
  if not (c->>'ok')::bool then return c::text; end if;
  return (a->>'ciclo') || ':' || (a->'conteudo'->>'code');
end $$;
create function pg_temp.dorme() returns void language plpgsql as $$ begin
  set local session_replication_role = replica; update public.leitura_cientes set dia = dia - 1000; update public.leitura_cientes set dia = dia + 999, ciente_em = ciente_em - interval '1 day'; set local session_replication_role = origin; end $$;
create function pg_temp.dias(p_t text, n int) returns text language plpgsql as $$ declare s text := ''; begin for i in 1..n loop s := s || pg_temp.passo(p_t) || ' '; perform pg_temp.dorme(); end loop; return s; end $$;
select 'P1 dá ciente hoje', pg_temp.passo(x)='1:P1' from v where k='t';
select 'P2 só um por dia', pg_temp.passo(x)='feito' and public.leitura_ciente(x,2,'ap')->>'repetido'='true' from v where k='t';
select 'P3 situação', not (s->>'pendente')::bool and s->>'lidos'='1' and s->>'total'='5' from v, public.leitura_situacao(x) s where k='t';
set role authenticated;
select 'V1 comprovante íntegro, com o texto', (c->>'integro')::bool and c->'conteudo'->>'t'='a' and c->>'liberado_por'='dir@x' from public.leitura_comprovante(1) c;
reset role;
\echo '--- esperado ERRO x4: ciente e texto não mudam nem com acesso total'
update public.leitura_cientes set nome='X'; delete from public.leitura_cientes; truncate public.leitura_cientes; update public.leitura_versoes set titulo='X';
select pg_temp.dorme();
select 'P4 ciclo 1 sem repetir, depois ciclo 2 na mesma ordem: ', pg_temp.dias(x,6) from v where k='t';
select 'P5 Ana tem o próprio rodízio: ', pg_temp.dias(x,2) from v where k='ta';
select 'V2 alteração por fora é percebida', not (public.leitura_comprovante(1)->>'integro')::bool;
-- P4 muda de texto e P6 é novo: vêm primeiro no que falta do ciclo 2 (faltam P3, P4, P5)
insert into v select 'pops2', jsonb_agg(jsonb_build_object('code','P'||g,'title','Titulo '||g,'t',case when g=4 then 'b' else 'a' end))::text from generate_series(1,6) g;
select 'M0 pendente antes da mudança', public.leitura_abrir(x)->'conteudo'->>'code'='P3' from v where k='t';
select 'M1 estado', public.leitura_estado(x::jsonb) from v where k='pops2';
select 'M2 libera', public.leitura_liberar(x::jsonb)=6 from v where k='pops2';
select 'M3 P3 pendente continua; depois novos e alterados; depois P5; ciclo 3: ', pg_temp.dias(x,6) from v where k='t';
select 'M4 texto antigo guardado', c->'conteudo'->>'t'='a' and c->>'versao'='1' from public.leitura_cientes x, public.leitura_comprovante(x.id) c where x.code='P4' and x.ciclo=1 and x.nome='Roberto';
-- Retirada do POP pendente
select public.leitura_abrir(x)->'conteudo'->>'code' from v where k='ta';
select 'R1 retira P3 e P4', public.leitura_liberar((select jsonb_agg(e) from jsonb_array_elements(x::jsonb) e where e->>'code' not in ('P3','P4')))=4 from v where k='pops2';
select 'R2 Ana segue sem os retirados: ', pg_temp.dias(x,3) from v where k='ta';
-- Trabalhou e não leu
insert into public.ponto_registros (jornada,colaborador_id,condominio_id,tipo,momento,latitude,longitude,precisao_m,distancia_m) select 0,(select x::uuid from v where k='ana'),'10000000-0000-0000-0000-000000000001','entrada',now()-d,0,0,1,1 from unnest(array[interval '1 day','30 days','2 hours']) d;
set session_replication_role = replica; update public.leitura_versoes set liberado_em = now() - interval '40 days'; set session_replication_role = origin;
select 'F1 falta só no dia trabalhado sem ciente: ', c->'faltas', 'Ana trabalha hoje:', (select h->>'trabalha' from jsonb_array_elements(c->'hoje') h where h->>'nome'='Ana') from public.leitura_consultar(current_date-60,current_date) c;
