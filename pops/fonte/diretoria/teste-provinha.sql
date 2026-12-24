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
create function pg_temp.fazer(k int, certas int) returns jsonb language plpgsql as $$ declare a jsonb; tkk text := (select tk from t where n=k); c int; begin
  a := prova_abrir(tkk); a := prova_comecar(tkk,(a->>'prova')::bigint,(a->>'rodada')::int);
  while a->>'fase' = 'pergunta' loop
    select (questoes->atual->>'certa')::int into c from prova_provas where id=(a->>'prova')::bigint;
    a := prova_responder(tkk,(a->>'prova')::bigint,(a->>'rodada')::int,(a->>'n')::int, case when (a->>'n')::int < certas then c else (c+1)%4 end, (a->>'n')::int+1);
  end loop; return a; end $$;
-- Tempo mínimo zerado: perto da meia-noite o truque de "abrir antes" não cabe no dia.
create or replace function public.leitura_minimo(p jsonb) returns int language sql immutable as $$ select 0 $$;

select 'A1 sem ciente não há provinha', prova_abrir(tk)->>'erro'='nada' and prova_situacao(tk)->'pendente'='null' from t where n=1;
select 'R1 quatro colegas, quatro POPs: ', string_agg(c,' '), count(distinct c)=4 from (select pg_temp.ler(g) c from generate_series(1,4) g) z;
select 'R2 outro condomínio é independente', pg_temp.ler(5)='P1';
select 'B1 provinha pendente', prova_situacao(tk)->'pendente'->>'code'='P1' from t where n=1;
set role anon;
select 'B2 abrir mostra só o aviso, sem perguntas', a->>'fase'='aviso' and a->>'total'='5' and not a ? 'questoes' and not a ? 'pergunta' from t, prova_abrir(tk) a where n=1;
select 'B2b começar traz uma pergunta, sem gabarito', a->>'fase'='pergunta' and a->>'n'='0' and jsonb_array_length(a->'opcoes')=4 and a->'marcada'='null' and not a ? 'certa' and not a ? 'explicacao' from t, prova_comecar(tk,1,1) a where n=1;
\echo '--- esperado ERRO x7: anônimo não lê gabarito nem chama interna'
select * from prova_perguntas; select * from prova_provas; select prova_placar(); select prova_painel(current_date,current_date); select prova_ciente(null); select prova_sortear(null,null,'P1','{}'); select prova_salvar_pergunta(null,'P1','a','b','[]','',true);
reset role;
select 'B5 prova de outro', prova_responder(tk,1,1,0,0,1)->>'erro'='nada' and prova_saiu(tk,1,1)->>'erro'='nada' and prova_comecar(tk,1,1)->>'erro'='prazo' from t where n=2;
create temp table g as select questoes q, code from prova_provas where id=1;
select 'B6 toque repetido não pula pergunta', prova_responder(tk,1,1,0,0,1)->>'n'='1' and prova_responder(tk,1,1,0,0,1)->>'n'='1' from t where n=1;
select 'B6b não pula pergunta sem resposta', prova_responder(tk,1,1,1,null,4)->>'n'='1' and prova_responder(tk,1,1,1,null,5)->>'n'='1' and prova_responder(tk,1,1,9,9,9)->>'n'='1' from t where n=1;
select 'B6c volta e mostra a marcada', a->>'n'='0' and a->>'marcada'='0' and not a ? 'certa' from t, prova_responder(tk,1,1,1,null,0) a where n=1;
select 'B6d muda a resposta e segue', prova_responder(tk,1,1,0,3,1)->>'n'='1' from t where n=1;
select 'B6e', respostas='[3,null,null,null,null]' and cardinality(vistas)=2 from prova_provas where id=1;
select 'B7 1ª saída troca as perguntas', s->>'fase'='aviso' and s->>'saidas'='1' and s->>'rodada'='2' and s->>'code'='P1' from t, prova_saiu(tk,1,1) s where n=1;
select 'B8 aviso repetido da mesma saída não conta', prova_saiu(tk,1,1)->>'rodada'='2' and prova_abrir(tk)->>'rodada'='2' and prova_responder(tk,1,1,1,0,2)->>'fase'='aviso' from t where n=1;
select 'B9 as vistas não voltam', not exists (select 1 from prova_provas p, jsonb_array_elements(p.questoes) e where p.id=1 and (e->>'id')::bigint = any (p.vistas)) and cardinality(vistas)=2 from prova_provas where id=1;
select 'B10 fechar e abrir no meio = 2ª saída: troca o POP', prova_comecar(tk,1,2)->>'n'='0' and (select a->>'fase'='ler' and a->>'code' not in ('P1','P2','P3','P4') and a->'conteudo'->>'code'=a->>'code' and a->>'saidas'='0' from prova_abrir(tk) a) from t where n=1;
select 'B11 não começa sem ler', prova_comecar(tk,1,3)->>'fase'='ler' and prova_situacao(tk)->'pendente'->>'ler'='true' from t where n=1;
create or replace function public.leitura_minimo(p jsonb) returns int language sql immutable as $$ select 60 $$;
select 'B12 ciente cedo recusado', prova_leu(tk,1,3)->>'erro'='cedo' from t where n=1;
create or replace function public.leitura_minimo(p jsonb) returns int language sql immutable as $$ select 0 $$;
select 'B13 leu, libera a provinha do POP novo', s->>'fase'='aviso' and s->>'trocado'='true' from t, prova_leu(tk,1,3) s where n=1;
select 'B14 perguntas são do POP novo', bool_and(q.code=p.code) and count(*)=5 from prova_provas p, jsonb_array_elements(p.questoes) e join prova_perguntas q on q.id=(e->>'id')::bigint where p.id=1;
select 'B15 sem limite de tempo', prova_comecar(tk,1,3)->>'n'='0' from t where n=1;
update prova_provas set comecou_em = now() - interval '2 hours' where id=1;
select 'B16', prova_responder(tk,1,3,0,2,1)->>'n'='1' from t where n=1;
select 'B17', respostas='[2,null,null,null,null]' from prova_provas where id=1;
select 'B18 mais duas saídas trocam de novo o POP, sem repetir', prova_saiu(tk,1,3)->>'fase'='aviso' and prova_comecar(tk,1,4)->>'n'='0' and prova_saiu(tk,1,4)->>'fase'='ler' and prova_leu(tk,1,5)->>'fase'='aviso' from t where n=1;
select 'B19', count(*)=4 and count(novo_code)=2 and count(distinct novo_code)=2 and count(lido_em)=2 from prova_saidas;
select 'C1 4 certas = 40 pontos', r->'resultado'->>'pontos'='40' and r->>'pontos'='40' and r->'resultado'->'questoes'->0->>'marcada' is not null from pg_temp.fazer(1,4) r;
select 'C2 responder ou sair depois não muda a nota', prova_responder(tk,1,5,4,0,5)->'resultado'->>'pontos'='40' and prova_saiu(tk,1,5)->>'fase'='fim' and prova_corrigir(tk,1,'[0,0,0,0,0]')->>'erro'='versao' from t where n=1;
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
select 'P1b painel mostra as saídas', max(jsonb_array_length(e->'saidas'))=4 from jsonb_array_elements(prova_painel(current_date-400,current_date)->'provas') e where jsonb_typeof(e->'saidas')='array';
select 'P2 cria e edita', prova_salvar_pergunta(prova_salvar_pergunta(null,'P1','Nova?','a','["b","c","d"]','',true),'P1','Nova 2?','a','["b","c","e"]','',false)>150;
\echo '--- esperado ERRO x3: repetida, iguais, vazia'
select prova_salvar_pergunta(null,'P1','Q1','a','["b","c","d"]','',true); select prova_salvar_pergunta(null,'P1','W','a','["a","c","d"]','',true); select prova_salvar_pergunta(null,'P1','W','a','["","c","d"]','',true);
select 'X1 excluir colaborador com prova arquiva e tira do ranking', ponto_excluir_colaborador((select id from t where n=1))='arquivado';
select 'X2', jsonb_array_length(prova_painel(current_date,current_date)->'ranking')=4;
