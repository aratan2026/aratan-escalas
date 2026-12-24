-- Testes da provinha (rode com: sh teste-ponto.sh --so-criar && psql ... -f supabase-leitura.sql -f supabase-provinha.sql -f teste-provinha.sql)
\pset format unaligned
\pset tuples_only on
insert into auth.users values ('00000000-0000-0000-0000-00000000000a','dir@x');
insert into public.admins (id,nome) values ('00000000-0000-0000-0000-00000000000a','Dir');
insert into public.condominios (id,nome,latitude,longitude,raio_m) values ('10000000-0000-0000-0000-000000000001','Jardins',-7,-34,200),('10000000-0000-0000-0000-000000000002','Lagoa',-7,-34,200);
create temp table t (n int, tk text, id uuid); grant all on t to anon, authenticated;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select count(public.ponto_salvar_colaborador(null,'Pessoa '||g,'pes'||g,'abc123',('10000000-0000-0000-0000-00000000000'||case when g<=4 then 1 else 2 end)::uuid,true)) from generate_series(1,5) g;
select public.leitura_liberar((select jsonb_agg(jsonb_build_object('code','P'||g,'title','Titulo '||g)) from generate_series(1,15) g));
reset role;
insert into public.prova_perguntas (code,pergunta,certa,erradas,texto_hash) select 'P'||p,'Q'||q,'certa',array['x','y','z'],(select hash from leitura_versoes where code='P'||p) from generate_series(1,15) p, generate_series(1,10) q;
insert into t select g, public.ponto_entrar('pes'||g,'abc123')->>'token', (select id from ponto_colaboradores where usuario='pes'||g) from generate_series(1,5) g;
create function pg_temp.dorme() returns void language plpgsql as $$ begin
  set local session_replication_role = replica; update leitura_cientes set dia = dia - 1000; update leitura_cientes set dia = dia + 999, ciente_em = ciente_em - interval '1 day';
  update prova_provas set aberta_em = aberta_em - interval '1 day'; update leitura_pendentes set aberto_em = aberto_em - interval '1 day'; set local session_replication_role = origin; end $$;
create function pg_temp.ler(k int) returns text language plpgsql as $$ declare a jsonb; c jsonb; tkk text := (select tk from t where n=k); begin
  a := leitura_abrir(tkk); update leitura_pendentes set aberto_em = greatest(now() - interval '5 minutes', date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo') where colaborador_id=(select id from t where n=k);
  set local session_replication_role = replica; update leitura_versoes set conteudo = conteudo where false; set local session_replication_role = origin;
  c := leitura_ciente(tkk,(a->>'versao_id')::bigint,'ap'); if not (c->>'ok')::bool then return c::text; end if; return a->'conteudo'->>'code'; end $$;
create function pg_temp.fazer(k int, certas int) returns jsonb language plpgsql as $$ declare a jsonb; tkk text := (select tk from t where n=k); r jsonb; begin
  a := prova_abrir(tkk); select jsonb_agg(case when i <= certas then (e->>'certa')::int else ((e->>'certa')::int+1)%4 end order by i) into r from prova_provas p, jsonb_array_elements(p.questoes) with ordinality x(e,i) where p.id=(a->>'prova')::bigint;
  return prova_corrigir(tkk,(a->>'prova')::bigint,r); end $$;
-- Tempo mínimo zerado: perto da meia-noite o truque de "abrir antes" não cabe no dia.
create or replace function public.leitura_minimo(p jsonb) returns int language sql immutable as $$ select 0 $$;

select 'A1 sem ciente não há provinha', prova_abrir(tk)->>'erro'='nada' and prova_situacao(tk)->'pendente'='null' from t where n=1;
select 'R1 quatro colegas, quatro POPs: ', string_agg(c,' '), count(distinct c)=4 from (select pg_temp.ler(g) c from generate_series(1,4) g) z;
select 'R2 outro condomínio é independente', pg_temp.ler(5)='P1';
select 'B1 provinha pendente', prova_situacao(tk)->'pendente'->>'code'='P1' from t where n=1;
set role anon;
select 'B2 abre 5 perguntas com 4 opções, sem gabarito', jsonb_array_length(a->'questoes')=5 and jsonb_array_length(a->'questoes'->0->'opcoes')=4 and (a->'questoes'->0) - 'pergunta' - 'opcoes' = '{}' from t, prova_abrir(tk) a where n=1;
\echo '--- esperado ERRO x6: anônimo não lê gabarito nem chama interna'
select * from prova_perguntas; select * from prova_provas; select prova_placar(); select prova_painel(current_date,current_date); select prova_ciente(null); select prova_salvar_pergunta(null,'P1','a','b','[]','',true);
reset role;
select 'B3 reabrir traz as mesmas', prova_abrir(tk)=prova_abrir(tk) from t where n=1;
select 'B4 incompleta é recusada', prova_corrigir(tk,1,'[0,1]')->>'erro'='falta' and prova_corrigir(tk,1,'[0,1,2,3,null]')->>'erro'='falta' and prova_corrigir(tk,1,'[0,1,2,3,9]')->>'erro'='falta' and prova_corrigir(tk,1,null)->>'erro'='falta' from t where n=1;
select 'B5 prova de outro', prova_corrigir(tk,1,'[0,0,0,0,0]')->>'erro'='nada' from t where n=2;
select 'C1 4 certas = 40 pontos', r->'resultado'->>'pontos'='40' and r->>'pontos'='40' and r->'resultado'->'questoes'->0->>'marcada' is not null from pg_temp.fazer(1,4) r;
select 'C2 segunda correção não muda a nota', prova_corrigir(tk,1,'[0,0,0,0,0]')->'resultado'->>'pontos'='40' from t where n=1;
select 'C3 feita não abre de novo', prova_abrir(tk)->>'erro'='nada' and prova_situacao(tk)->'hoje'->>'acertos'='4' from t where n=1;
\echo '--- esperado ERRO x2: nota não muda'
update prova_provas set pontos=999 where corrigida_em is not null; delete from prova_provas;
select 'C4', pg_temp.fazer(2,5)->>'pontos'='50', pg_temp.fazer(5,4)->>'pontos'='40';
select 'K1 ranking geral: ', string_agg(e->>'nome'||'='||(e->>'pontos')||'#'||(e->>'geral'),' ') from t, jsonb_array_elements(prova_ranking(tk)->'lista') e where n=5;
select pg_temp.dorme();
select 'D1 prazo de 12h acabou', prova_situacao(tk)->'pendente'='null' and prova_abrir(tk)->>'erro'='nada' from t where n=3;
-- Rodízio completo: 4 colegas, 14 dias restantes do ciclo, sem repetir POP no mesmo dia nem no ciclo
create temp table log (d int, k int, c text);
do $$ begin for d in 2..15 loop for k in 1..4 loop insert into log values (d,k,pg_temp.ler(k)); if k<3 then perform pg_temp.fazer(k,5); end if; end loop; perform pg_temp.dorme(); end loop; end $$;
select 'R3 ninguém igual no dia: ', not exists (select 1 from log group by d,c having count(*)>1), 'ninguém repete no ciclo: ', not exists (select 1 from log group by k,c having count(*)>1);
select 'T1 rankings por período batem com a conta direta: ', bool_and((r->'rankings'->k.n->0->>'pontos')::int is not distinct from (select max(z.p) from (select sum(p.pontos) p from prova_provas p join leitura_cientes l on l.id=p.ciente_id where p.corrigida_em is not null and l.dia>=k.d group by p.colaborador_id) z)::int)
  from t, prova_ranking(tk) r, (values ('hoje',leitura_hoje()),('semana',date_trunc('week',leitura_hoje())::date),('mes',date_trunc('month',leitura_hoje())::date),('geral','-infinity'::date)) k(n,d) where t.n=1;
select 'T2 hoje vazio depois de virar o dia', prova_ranking(tk)->'rankings'->'hoje'='[]' from t where n=1;
select 'R4 cumulativo', prova_situacao(tk)->>'pontos' = (40+14*50)::text from t where n=1;
-- Ordem variada e faltas: conta as repetições no mesmo dia
create temp table log2 (d int, k int, c text);
do $$ declare k int; begin for d in 1..30 loop for k in select g from generate_series(1,4) g order by random() loop if random()<0.75 then insert into log2 values (d,k,pg_temp.ler(k)); end if; end loop; perform pg_temp.dorme(); end loop; end $$;
select 'R5 com faltas e ordem ao acaso, repetições em 30 dias: ', count(*) from (select 1 from log2 group by d,c having count(*)>1) z;
-- Mesmo POP forçado: perguntas diferentes
select pg_temp.dorme();
set session_replication_role=replica; insert into leitura_cientes (colaborador_id,nome,usuario,condominio,versao_id,code,ciclo,dia,aberto_em,ciente_em,declaracao,codigo) select id,'x','x','x',7,'P7',90,leitura_hoje(),now(),now(),'','' from t where n<=2; set session_replication_role=origin;
select prova_abrir(tk)->>'ok' from t where n<=2;
select 'S1 mesmo POP, nenhuma pergunta igual', count(distinct e->>'id')=10 from prova_provas p, jsonb_array_elements(p.questoes) e where corrigida_em is null;
set role authenticated;
select 'P1 painel', jsonb_array_length(p->'perguntas')=150, jsonb_array_length(p->'ranking')=5, p->'perguntas'->0->>'mudou'='false' from prova_painel(current_date-400,current_date) p;
select 'P2 cria e edita', prova_salvar_pergunta(prova_salvar_pergunta(null,'P1','Nova?','a','["b","c","d"]','',true),'P1','Nova 2?','a','["b","c","e"]','',false)>150;
\echo '--- esperado ERRO x3: repetida, iguais, vazia'
select prova_salvar_pergunta(null,'P1','Q1','a','["b","c","d"]','',true); select prova_salvar_pergunta(null,'P1','W','a','["a","c","d"]','',true); select prova_salvar_pergunta(null,'P1','W','a','["","c","d"]','',true);
select 'X1 excluir colaborador com prova arquiva e tira do ranking', ponto_excluir_colaborador((select id from t where n=1))='arquivado';
select 'X2', jsonb_array_length(prova_painel(current_date,current_date)->'ranking')=4;
