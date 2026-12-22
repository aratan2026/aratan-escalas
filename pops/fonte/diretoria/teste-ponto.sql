-- Testes do ponto (Postgres local com auth/storage simulados; ver teste-ponto.sh)
\set ON_ERROR_STOP 0
\pset format unaligned
\pset tuples_only on
insert into auth.users values ('00000000-0000-0000-0000-00000000000a','dir@x'),('00000000-0000-0000-0000-0000000000b1','outro@x');
insert into public.admins (id,nome) values ('00000000-0000-0000-0000-00000000000a','Dir');
insert into public.condominios (id,nome,latitude,longitude,raio_m) values ('10000000-0000-0000-0000-000000000001','Jardins',-7.1195,-34.845,200),('10000000-0000-0000-0000-000000000002','Sem GPS',null,null,300);
create temp table f as select encode('\xffd8ff'::bytea || extensions.gen_random_bytes(1024) || extensions.gen_random_bytes(1024),'base64') a, encode('\xffd8ff'::bytea || extensions.gen_random_bytes(1024) || extensions.gen_random_bytes(1024),'base64') b, encode('\xffd8ff'::bytea || extensions.gen_random_bytes(1024) || extensions.gen_random_bytes(1024),'base64') c, encode('\xffd8ff'::bytea || extensions.gen_random_bytes(1024) || extensions.gen_random_bytes(1024),'base64') d, encode('\xffd8ff'::bytea || extensions.gen_random_bytes(1024) || extensions.gen_random_bytes(1024),'base64') e;
create temp table v (k text primary key, x text); grant all on f, v to anon, authenticated;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into v select 'rob', public.ponto_salvar_colaborador(null,'Roberto Silva','Roberto Sílva','abc123','10000000-0000-0000-0000-000000000001',true);
insert into v select 'ana', public.ponto_salvar_colaborador(null,'Ana','ana','abc123','10000000-0000-0000-0000-000000000002',true);
\echo '--- esperado ERRO: usuário repetido, senha curta'
select public.ponto_salvar_colaborador(null,'Xis','roberto silva','abc123','10000000-0000-0000-0000-000000000001',true);
select public.ponto_salvar_colaborador(null,'Xis','xis','abc','10000000-0000-0000-0000-000000000001',true);
select 'D1 lista sem senha', jsonb_array_length(l)=2 and l::text not like '%hash%' from public.ponto_listar_colaboradores() l;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
\echo '--- esperado ERRO x3: usuário comum não consulta, não lê foto, não cadastra'
select public.ponto_consultar(current_date,current_date);
select public.ponto_foto(1);
select public.ponto_salvar_colaborador(null,'Xis','xis','abc123','10000000-0000-0000-0000-000000000001',true);
reset role; set role anon;
\echo '--- esperado ERRO x5: anônimo não lê tabelas nem funções internas'
select * from public.ponto_colaboradores; select * from public.ponto_registros; select * from public.ponto_fotos;
select public.ponto_conferir_local(null,'entrada',0,0,1); select public.ponto_consultar(current_date,current_date);
select 'C1 senha errada', not (public.ponto_entrar('roberto silva','errada')->>'ok')::bool;
select 'C2 usuário inexistente, mesma mensagem', public.ponto_entrar('zzz','errada')->>'mensagem' = 'Usuário ou senha incorretos.';
insert into v select 't', public.ponto_entrar('ROBERTO silva','abc123')->>'token'; insert into v select 'ta', public.ponto_entrar('ana','abc123')->>'token';
select 'C3 entrou, próximo = entrada', public.ponto_situacao(x)->>'proximo'='entrada' from v where k='t';
select 'C4 token falso', public.ponto_situacao('abc')->>'erro'='sessao';
select 'C5 fora da área barra', r->>'erro'='fora', r->>'mensagem' from v, public.ponto_registrar(x,'entrada',-7.1230,-34.845,20,(select a from f),'ap1') r where k='t';
select 'C6 impreciso barra', r->>'erro'='impreciso' from v, public.ponto_checar(x,'entrada',-7.1195,-34.845,900) r where k='t';
select 'C7 sem GPS / NaN barra', public.ponto_checar(x,'entrada',null,null,null)->>'erro'='gps' and public.ponto_checar(x,'entrada','NaN','NaN','NaN')->>'erro'='gps' from v where k='t';
select 'C8 posto sem localização barra', r->>'erro'='posto' from v, public.ponto_checar(x,'entrada',-7.1195,-34.845,10) r where k='ta';
select 'C9 sem foto barra', r->>'erro'='foto' from v, public.ponto_registrar(x,'entrada',-7.1196,-34.8451,12,null,'ap1') r where k='t';
select 'E1 entrada', (r->>'ok')::bool and r->>'repetido' is null from v, public.ponto_registrar(x,'entrada',-7.119612,-34.845123,12.3,(select a from f),'ap1') r where k='t';
select 'E2 toque duplo não duplica', (r->>'repetido')::bool from v, public.ponto_registrar(x,'entrada',-7.119612,-34.845123,12.3,(select b from f),'ap1') r where k='t';
select 'E3 foto repetida barra', r->>'mensagem' like 'Esta foto%' from v, public.ponto_registrar(x,'almoco_saida',-7.119612,-34.845123,12.3,(select a from f),'ap1') r where k='t';
select 'E4 próximo = saída almoço', public.ponto_situacao(x)->>'proximo'='almoco_saida' from v where k='t';
select 'E5 almoço saída', (r->>'ok')::bool from v, public.ponto_registrar(x,'almoco_saida',-7.119633,-34.845101,12.3,(select b from f),'ap2') r where k='t';
select 'E6 almoço volta (GPS parado)', (r->>'ok')::bool from v, public.ponto_registrar(x,'almoco_volta',-7.119644,-34.845101,5,(select c from f),'ap2','[[-7.1,-34.8,5,null],[-7.1,-34.8,5,null],[-7.1,-34.8,5,null],[-7.1,-34.8,5,null]]') r where k='t';
select 'E7 saída', (r->>'ok')::bool from v, public.ponto_registrar(x,'saida',-7.119655,-34.845101,8,(select d from f),'ap2') r where k='t';
select 'E8 próximo = entrada', public.ponto_situacao(x)->>'proximo'='entrada', jsonb_array_length(public.ponto_situacao(x)->'registros')=4 from v where k='t';
reset role; select 'F1 uma jornada só', count(distinct jornada)=1 and count(*)=4 from public.ponto_registros;
select 'F2 alertas', string_agg(alertas::text, ' ' order by id) from public.ponto_registros;
-- turno da noite e salto impossível
update public.ponto_registros set momento = momento - interval '2 days'; delete from public.ponto_recusas;
set role anon;
select 'S1 10 km longe', public.ponto_checar(x,'entrada',-7.21,-34.845,20)->>'erro'='fora' from v where k='t';
select 'S2 segundos depois no posto = salto', public.ponto_checar(x,'entrada',-7.1196,-34.8451,20)->>'erro'='salto' from v where k='t';
reset role; update public.ponto_recusas set momento = momento - interval '20 minutes'; set role anon;
select 'S3 20 min depois passa', (r->>'ok')::bool from v, public.ponto_registrar(x,'entrada',-7.119612,-34.845123,12.3,(select e from f),'ap2') r where k='t';
reset role; select 'S4 marcado p/ conferir', alertas from public.ponto_registros order by id desc limit 1;
update public.ponto_registros set momento = now() - interval '12 hours' where id = (select max(id) from public.ponto_registros);
set role anon; select 'N1 noite: jornada segue aberta', public.ponto_situacao(x)->>'proximo'='almoco_saida' from v where k='t';
reset role; update public.ponto_registros set momento = now() - interval '21 hours' where id = (select max(id) from public.ponto_registros);
set role anon; select 'N2 esqueceu a saída: volta a entrada', public.ponto_situacao(x)->>'proximo'='entrada' from v where k='t';
-- bloqueio
select count(public.ponto_entrar('ana','x'||g)) from generate_series(1,8) g;
select 'B1 bloqueia após 8 erros', public.ponto_entrar('ana','abc123')->>'mensagem' like 'Muitas%';
reset role; set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select 'D2 consulta', jsonb_array_length(c->'registros')=5, jsonb_array_length(c->'recusas')>=2 from public.ponto_consultar(current_date-4,current_date+1) c;
select 'D3 foto volta igual', public.ponto_foto(min((r->>'id')::bigint)) = replace((select a from f),E'\n','') from jsonb_array_elements(public.ponto_consultar(current_date-4,current_date+1)->'registros') r;
select public.ponto_salvar_colaborador((select x::uuid from v where k='rob'),'Roberto Silva','roberto','','10000000-0000-0000-0000-000000000001',false) is not null;
reset role; set role anon;
select 'D4 desativado perde a sessão', public.ponto_situacao(x)->>'erro'='sessao' from v where k='t';
select 'D5 desativado não entra', public.ponto_entrar('roberto','abc123')->>'mensagem' like '%desativado%';
