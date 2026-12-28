-- Testes do ponto (Postgres local com auth/storage simulados; ver teste-ponto.sh)
\set ON_ERROR_STOP 0
\pset format unaligned
\pset tuples_only on
insert into auth.users values ('00000000-0000-0000-0000-00000000000a','dir@x'),('00000000-0000-0000-0000-0000000000b1','outro@x');
insert into public.admins (id,nome) values ('00000000-0000-0000-0000-00000000000a','Dir');
insert into public.condominios (id,nome,latitude,longitude,raio_m) values ('10000000-0000-0000-0000-000000000001','Jardins',-7.1195,-34.845,200),('10000000-0000-0000-0000-000000000002','Sem GPS',null,null,300);
create temp table v (k text primary key, x text); grant all on v to anon, authenticated;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into v select 'rob', public.ponto_salvar_colaborador(null,'Roberto Silva','Roberto Sílva','abc123','10000000-0000-0000-0000-000000000001',true);
insert into v select 'ana', public.ponto_salvar_colaborador(null,'Ana','ana','abc123','10000000-0000-0000-0000-000000000002',true);
\echo '--- esperado ERRO: usuário repetido, senha curta'
select public.ponto_salvar_colaborador(null,'Xis','roberto silva','abc123','10000000-0000-0000-0000-000000000001',true);
select public.ponto_salvar_colaborador(null,'Xis','xis','abc','10000000-0000-0000-0000-000000000001',true);
select 'D1 lista sem senha', jsonb_array_length(l)=2 and l::text not like '%hash%' from public.ponto_listar_colaboradores() l;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
\echo '--- esperado ERRO x2: usuário comum não consulta, não cadastra'
select public.ponto_consultar(current_date,current_date);
select public.ponto_salvar_colaborador(null,'Xis','xis','abc123','10000000-0000-0000-0000-000000000001',true);
reset role; set role anon;
\echo '--- esperado ERRO x4: anônimo não lê tabelas nem funções internas'
select * from public.ponto_colaboradores; select * from public.ponto_registros;
select public.ponto_conferir_local(null,'entrada',0,0,1); select public.ponto_consultar(current_date,current_date);
select 'C1 senha errada', not (public.ponto_entrar('roberto silva','errada')->>'ok')::bool;
select 'C2 usuário inexistente, mesma mensagem', public.ponto_entrar('zzz','errada')->>'mensagem' = 'Usuário ou senha incorretos.';
insert into v select 't', public.ponto_entrar('ROBERTO silva','abc123')->>'token'; insert into v select 'ta', public.ponto_entrar('ana','abc123')->>'token';
select 'C3 entrou, próximo = entrada', public.ponto_situacao(x)->>'proximo'='entrada' from v where k='t';
select 'C4 token falso', public.ponto_situacao('abc')->>'erro'='sessao';
select 'C5 fora da área barra', r->>'erro'='fora', r->>'mensagem' from v, public.ponto_registrar(x,'entrada',-7.1230,-34.845,20,'ap1') r where k='t';
select 'C6 impreciso barra', r->>'erro'='impreciso' from v, public.ponto_checar(x,'entrada',-7.1195,-34.845,900) r where k='t';
select 'C7 sem GPS / NaN barra', public.ponto_checar(x,'entrada',null,null,null)->>'erro'='gps' and public.ponto_checar(x,'entrada','NaN','NaN','NaN')->>'erro'='gps' from v where k='t';
select 'C8 posto sem localização barra', r->>'erro'='posto' from v, public.ponto_checar(x,'entrada',-7.1195,-34.845,10) r where k='ta';
select 'E1 entrada', (r->>'ok')::bool and r->>'repetido' is null from v, public.ponto_registrar(x,'entrada',-7.119612,-34.845123,12.3,'ap1') r where k='t';
select 'E2 toque duplo não duplica', (r->>'repetido')::bool from v, public.ponto_registrar(x,'entrada',-7.119612,-34.845123,12.3,'ap1') r where k='t';
select 'E4 próximo = saída almoço', public.ponto_situacao(x)->>'proximo'='almoco_saida' from v where k='t';
select 'E5 almoço saída', (r->>'ok')::bool from v, public.ponto_registrar(x,'almoco_saida',-7.119633,-34.845101,12.3,'ap2') r where k='t';
select 'E6 almoço volta (GPS parado)', (r->>'ok')::bool from v, public.ponto_registrar(x,'almoco_volta',-7.119644,-34.845101,5,'ap2','[[-7.1,-34.8,5,null],[-7.1,-34.8,5,null],[-7.1,-34.8,5,null],[-7.1,-34.8,5,null]]') r where k='t';
select 'E7 saída', (r->>'ok')::bool from v, public.ponto_registrar(x,'saida',-7.119655,-34.845101,8,'ap2') r where k='t';
select 'E8 próximo = entrada', public.ponto_situacao(x)->>'proximo'='entrada', jsonb_array_length(public.ponto_situacao(x)->'registros')=4 from v where k='t';
reset role; select 'F1 uma jornada só', count(distinct jornada)=1 and count(*)=4 from public.ponto_registros;
select 'F2 alertas', string_agg(alertas::text, ' ' order by id) from public.ponto_registros;
-- turno da noite e salto impossível
update public.ponto_registros set momento = momento - interval '2 days'; delete from public.ponto_recusas;
set role anon;
select 'S1 10 km longe', public.ponto_checar(x,'entrada',-7.21,-34.845,20)->>'erro'='fora' from v where k='t';
select 'S2 segundos depois no posto = salto', public.ponto_checar(x,'entrada',-7.1196,-34.8451,20)->>'erro'='salto' from v where k='t';
reset role; update public.ponto_recusas set momento = momento - interval '20 minutes'; set role anon;
select 'S3 20 min depois passa', (r->>'ok')::bool from v, public.ponto_registrar(x,'entrada',-7.119612,-34.845123,12.3,'ap2') r where k='t';
reset role; select 'S4 marcado p/ conferir', alertas from public.ponto_registros order by id desc limit 1;
update public.ponto_registros set momento = now() - interval '12 hours' where id = (select max(id) from public.ponto_registros);
set role anon; select 'N1 noite: jornada segue aberta', public.ponto_situacao(x)->>'proximo'='almoco_saida' from v where k='t';
reset role; update public.ponto_registros set momento = now() - interval '21 hours' where id = (select max(id) from public.ponto_registros);
set role anon; select 'N2 esqueceu a saída: volta a entrada', public.ponto_situacao(x)->>'proximo'='entrada' from v where k='t';
-- troca da própria senha
insert into v select 't2', public.ponto_entrar('roberto silva','abc123')->>'token';
select 'P1 senha atual errada, curta, igual e token falso', public.ponto_trocar_senha(x,'errada','nova123')->>'mensagem' like '%atual não confere%', public.ponto_trocar_senha(x,'abc123','abc')->>'mensagem' like '%pelo menos 6%', public.ponto_trocar_senha(x,'abc123','abc123')->>'mensagem' like '%diferente%', public.ponto_trocar_senha('abc','abc123','nova123')->>'erro'='sessao', public.ponto_trocar_senha(null,null,null)->>'erro'='sessao' from v where k='t';
select 'P2 troca', (public.ponto_trocar_senha(x,'abc123','nova123')->>'ok')::bool from v where k='t';
select 'P3 este aparelho segue, o outro cai', (select (public.ponto_situacao(x)->>'ok')::bool from v where k='t'), (select public.ponto_situacao(x)->>'erro'='sessao' from v where k='t2');
select 'P4 só a nova entra', (public.ponto_entrar('roberto silva','nova123')->>'ok')::bool, not (public.ponto_entrar('roberto silva','abc123')->>'ok')::bool, (public.ponto_entrar('roberto silva','nova123')->>'ok')::bool;
select count(public.ponto_trocar_senha(x,'x'||g,'outra123')) from v, generate_series(1,8) g where k='t';
select 'P5 bloqueia após 8 erros, mesmo com a senha certa', public.ponto_trocar_senha(x,'nova123','outra123')->>'mensagem' like 'Muitas%' from v where k='t';
reset role; update public.ponto_colaboradores set bloqueado_ate = null; set role anon;
select 'P6 passado o bloqueio, troca de novo', (public.ponto_trocar_senha(x,'nova123','abc123')->>'ok')::bool from v where k='t';
-- bloqueio
select count(public.ponto_entrar('ana','x'||g)) from generate_series(1,8) g;
select 'B1 bloqueia após 8 erros', public.ponto_entrar('ana','abc123')->>'mensagem' like 'Muitas%';
reset role; set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select 'D2 consulta', jsonb_array_length(c->'registros')=5, jsonb_array_length(c->'recusas')>=2 from public.ponto_consultar(current_date-4,current_date+1) c;
select public.ponto_salvar_colaborador((select x::uuid from v where k='rob'),'Roberto Silva','roberto','','10000000-0000-0000-0000-000000000001',false) is not null;
reset role; set role anon;
select 'D4 desativado perde a sessão', public.ponto_situacao(x)->>'erro'='sessao' from v where k='t';
select 'D5 desativado não entra', public.ponto_entrar('roberto','abc123')->>'mensagem' like '%desativado%';
-- ---------- Jornada, avisos e ciente ----------
reset role; set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
create temp table h as select (now() at time zone 'America/Sao_Paulo')::time t; grant all on h to anon, authenticated;
create function pg_temp.j(e int, a int, b int, s int) returns jsonb language sql as $$ select jsonb_build_object('entrada', to_char(t + e * interval '1 minute','HH24:MI'), 'almoco_saida', to_char(t + a * interval '1 minute','HH24:MI'), 'almoco_volta', to_char(t + b * interval '1 minute','HH24:MI'), 'saida', to_char(t + s * interval '1 minute','HH24:MI')) from h $$;
\echo '--- esperado ERRO x3: jornada fora de ordem, só almoço, almoço pela metade'
select public.ponto_salvar_colaborador(null,'Bia','bia','abc123','10000000-0000-0000-0000-000000000001',true,'{"entrada":"07:00","almoco_saida":"14:00","almoco_volta":"12:00","saida":"17:24"}');
select public.ponto_salvar_colaborador(null,'Bia','bia','abc123','10000000-0000-0000-0000-000000000001',true,'{"almoco_saida":"12:00","almoco_volta":"13:00"}');
select public.ponto_salvar_colaborador(null,'Bia','bia','abc123','10000000-0000-0000-0000-000000000001',true,'{"entrada":"07:00","almoco_saida":"12:00","saida":"17:24"}');
select 'J1 turno da noite aceito', public.ponto_salvar_colaborador(null,'Noite','noite','abc123','10000000-0000-0000-0000-000000000001',true,'{"entrada":"19:00","almoco_saida":"23:30","almoco_volta":"00:30","saida":"07:00"}') is not null;
insert into v select 'bia', public.ponto_salvar_colaborador(null,'Bia','bia','abc123','10000000-0000-0000-0000-000000000001',true, pg_temp.j(10,300,360,600));
select 'J2 alterar sem mandar jornada mantém', public.ponto_salvar_colaborador(x::uuid,'Bia','bia','','10000000-0000-0000-0000-000000000001',true) is not null and (select e->'jornada'->>'entrada' from jsonb_array_elements(public.ponto_listar_colaboradores()) e where e->>'nome'='Bia') = (pg_temp.j(10,0,0,0)->>'entrada') from v where k='bia';
reset role; set role anon; insert into v select 'tb', public.ponto_entrar('bia','abc123')->>'token';
insert into v select 'av', r->'aviso'->>'id' from v, public.ponto_checar(x,'entrada',-7.119612,-34.845123,12) r where k='tb';
reset role; select 'J3 aviso de 10 min antes', situacao, texto from public.ponto_avisos order by id desc limit 1; set role anon;
select 'J4 sem ciente não registra e devolve o aviso', r->>'erro'='ciente' and r->'aviso'->>'texto' like '%10 minutos antes%' from v, public.ponto_registrar(x,'entrada',-7.119612,-34.845123,12,'ap') r where k='tb';
select 'J5 ciente de outro tipo não vale', public.ponto_registrar(x,'almoco_saida',-7.119612,-34.845123,12,'ap',null,jsonb_build_object('aviso',(select x from v where k='av')))->>'erro'='ciente' from v where k='tb';
select 'J6 com ciente registra', (r->>'ok')::bool from v, public.ponto_registrar(x,'entrada',-7.119612,-34.845123,12,'ap',null,jsonb_build_object('aviso',(select x from v where k='av'),'motivo','  Ônibus adiantou ')) r where k='tb';
reset role; select 'J7 hora real, previsto e desvio gravados', r.momento > now() - interval '1 minute' and r.desvio_min=-10 and r.situacao='antecipado' and a.motivo='Ônibus adiantou' and a.ciente_em is not null from public.ponto_registros r join public.ponto_avisos a on a.registro_id=r.id order by r.id desc limit 1;
\echo '--- esperado ERRO x2: ciente não muda nem some'
update public.ponto_avisos set texto='x' where registro_id is not null; delete from public.ponto_avisos;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select public.ponto_salvar_colaborador(x::uuid,'Bia','bia','','10000000-0000-0000-0000-000000000001',true, pg_temp.j(-300,-5,20,200)) is not null from v where k='bia';
reset role; set role anon; select 'J8 5 min de atraso = tolerância', (r->>'ok')::bool and r->>'erro' is null from v, public.ponto_registrar(x,'almoco_saida',-7.119633,-34.845101,12,'ap') r where k='tb';
reset role; set role authenticated; select public.ponto_salvar_colaborador(x::uuid,'Bia','bia','','10000000-0000-0000-0000-000000000001',true, pg_temp.j(-300,-100,-75,200)) is not null from v where k='bia';
reset role; set role anon; select 'J9 atraso 1h15 no texto', r->'aviso'->>'situacao', r->'aviso'->>'texto' like '%1h15 depois%' from v, public.ponto_checar(x,'almoco_volta',-7.119633,-34.845101,12) r where k='tb';
reset role; update public.ponto_colaboradores set j_saida = ((now() at time zone 'America/Sao_Paulo') + interval '8 minutes')::time where usuario='noite';
select 'J10 vira a meia-noite', public.ponto_desvio(id,'saida')->>'minutos'='-8' from public.ponto_colaboradores where usuario='noite';
select 'J11 sem jornada, sem aviso', public.ponto_desvio(id,'entrada') is null from public.ponto_colaboradores where usuario_chave='roberto';
set role authenticated; select 'J12 regras', public.ponto_salvar_regras(10, (public.ponto_ler_regras()->'textos') || '{"fim_atrasado":"Texto novo da diretoria {previsto}"}') is not null; select public.ponto_ler_regras()->>'tolerancia', public.ponto_ler_regras()->'textos'->>'fim_atrasado';
select 'J13 consulta traz aviso e motivo', count(*)=1 from jsonb_array_elements(public.ponto_consultar(current_date-1,current_date+1)->'registros') r where r->>'motivo'='Ônibus adiantou' and r->>'aviso' like 'Você está%';
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
\echo '--- esperado ERRO x2: não diretoria nas regras e nos avisos'
select public.ponto_salvar_regras(1,'{}'); select * from public.ponto_avisos;
-- ---------- Recorrência ----------
reset role;
insert into public.ponto_colaboradores (id,nome,usuario,usuario_chave,senha_hash,condominio_id) values ('20000000-0000-0000-0000-000000000009','Rec','rec','rec','x','10000000-0000-0000-0000-000000000001');
create function pg_temp.d(n int, sit text, fim boolean default true) returns void language sql as $$
  with e as (insert into public.ponto_registros (jornada,colaborador_id,condominio_id,tipo,momento,latitude,longitude,precisao_m,distancia_m,previsto,desvio_min,situacao)
    values (-1000+n*-1,'20000000-0000-0000-0000-000000000009','10000000-0000-0000-0000-000000000001','entrada',now()-n*interval '1 day',0,0,1,1,'07:00',0,sit) returning 1)
  insert into public.ponto_registros (jornada,colaborador_id,condominio_id,tipo,momento,latitude,longitude,precisao_m,distancia_m,previsto,desvio_min) select -1000+n*-1,'20000000-0000-0000-0000-000000000009','10000000-0000-0000-0000-000000000001','saida',now()-n*interval '1 day'+interval '1 second',0,0,1,1,'17:00',0 where fim $$;
select pg_temp.d(9,'atrasado'), pg_temp.d(8,null), pg_temp.d(7,'atrasado'), pg_temp.d(4,'antecipado'), pg_temp.d(1,'atrasado') \g /dev/null
select 'R1 3 dias seguidos, folga não zera', max(seguidos)=3, string_agg(seguidos::text,',' order by dia)='1,0,1,2,3' from public.ponto_dias('20000000-0000-0000-0000-000000000009');
select pg_temp.d(0,null,false) \g /dev/null
select 'R2 dia em andamento no horário não zera', count(*)=5 from public.ponto_dias('20000000-0000-0000-0000-000000000009');
update public.ponto_registros set situacao='atrasado' where jornada=-1000 and tipo='entrada';
select 'R3 atrasou hoje: 4º dia', max(seguidos)=4 from public.ponto_dias('20000000-0000-0000-0000-000000000009');
-- ---------- Excluir ----------
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
\echo '--- esperado ERRO: não diretoria não exclui'
select public.ponto_excluir_colaborador('20000000-0000-0000-0000-000000000009');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into v select 'novo', public.ponto_salvar_colaborador(null,'Novo','novo','abc123','10000000-0000-0000-0000-000000000001',true);
select 'X1 sem histórico: apaga', public.ponto_excluir_colaborador(x::uuid)='apagado' from v where k='novo';
select 'X2 com histórico: arquiva', public.ponto_excluir_colaborador(x::uuid)='arquivado' from v where k='bia';
select 'X3 perde a sessão e não entra', public.ponto_situacao((select x from v where k='tb'))->>'erro'='sessao', public.ponto_entrar('bia','abc123')->>'ok'='false';
select 'X4 usuário livre de novo', public.ponto_salvar_colaborador(null,'Bia Nova','bia','abc123','10000000-0000-0000-0000-000000000001',true) is not null;
select 'X5 histórico continua', count(*)=2 from jsonb_array_elements(public.ponto_consultar(current_date-1,current_date+1)->'registros') r where r->>'colaborador'='Bia';
\echo '--- esperado ERRO: excluído não pode ser alterado'
select public.ponto_salvar_colaborador(x::uuid,'Bia','bia2','','10000000-0000-0000-0000-000000000001',true) from v where k='bia';
insert into v select 'ger', public.ponto_salvar_colaborador(null,'Gê','gerente1','abc123','10000000-0000-0000-0000-000000000001',true,null,'gerente');
create function pg_temp.cargo(p text) returns text language sql as $$ select e->>'cargo' from jsonb_array_elements(public.ponto_listar_colaboradores()) e where e->>'nome'=p $$;
select 'C1 cargo gravado; sem informar fica colaborador', pg_temp.cargo('Gê')='gerente', pg_temp.cargo('Ana')='colaborador';
select 'C2 alterar sem mandar cargo mantém', public.ponto_salvar_colaborador(x::uuid,'Gê','gerente1','','10000000-0000-0000-0000-000000000001',true) is not null and pg_temp.cargo('Gê')='gerente' from v where k='ger';
\echo '--- C3 deve dar erro de cargo'
select public.ponto_salvar_colaborador(null,'Xis','xis9','abc123','10000000-0000-0000-0000-000000000001',true,null,'diretor');
reset role;
select 'C4 cada colaborador tem um número só seu', count(*)=count(distinct numero) and min(numero)>0 from public.ponto_colaboradores;
-- ponto sem internet
insert into v select 'lia', public.ponto_salvar_colaborador(null,'Lia','lia','abc123','10000000-0000-0000-0000-000000000001',true);
set role anon; insert into v select 'tl', public.ponto_entrar('lia','abc123')->>'token';
create function pg_temp.off(p_tipo text, p_ha interval, p_chave int, p_extra jsonb default '{}', p_erro interval default '0') returns jsonb language sql as $$
  -- p_erro: quanto o relógio do celular está errado
  select public.ponto_registrar_offline((select x from v where k='tl'), jsonb_build_object('chave','00000000-0000-0000-0000-0000000000'||lpad(p_chave::text,2,'0'),'tipo',p_tipo,'em',now()-p_ha+p_erro,'relogio_ms',-extract(epoch from p_erro)*1000,'visto',now()-interval '20 hours','gps_dif_ms',0,'lat',-7.119612-p_chave*0.0000031,'lng',-34.845123,'prec',12,'aparelho','cel','leituras','[]'::jsonb)||p_extra, now()+p_erro) $$;
select 'O1 grava as 4 com a hora em que foram feitas', (pg_temp.off('entrada','9 hours',1)->>'ok')::bool, (pg_temp.off('almoco_saida','5 hours',2)->>'ok')::bool, (pg_temp.off('almoco_volta','4 hours',3,'{}','37 minutes')->>'ok')::bool, (pg_temp.off('saida','10 minutes',4)->>'ok')::bool;
select 'O2 mandar de novo não duplica', (pg_temp.off('entrada','9 hours',1)->>'repetido')::bool, (pg_temp.off('saida','8 minutes',5)->>'repetido')::bool;
select 'O3 token falso e dados inválidos', public.ponto_registrar_offline('x','{}',now())->>'erro'='sessao', pg_temp.off('xis','1 hour',6)->>'erro'='dados', pg_temp.off('entrada','1 hour',7,'{"lat":"abc"}')->>'erro'='dados', pg_temp.off('entrada','1 hour',7,'{"lat":999}')->>'erro'='dados';
reset role;
select 'O4 uma jornada, hora certa mesmo com relógio errado, sem alerta', count(*)=4, count(distinct jornada)=1, bool_and(offline and recebido_em is not null), bool_and(alertas='{}'), bool_or(tipo='almoco_volta' and abs(extract(epoch from now()-interval '4 hours'-momento))<2) from public.ponto_registros r where colaborador_id=(select x::uuid from v where k='lia');
update public.ponto_colaboradores set (j_entrada,j_saida)=(((now()-interval '30 minutes') at time zone 'America/Sao_Paulo')::time, ((now()+interval '9 hours') at time zone 'America/Sao_Paulo')::time) where nome='Lia';
update public.ponto_registros set momento=momento-interval '2 days' where colaborador_id=(select x::uuid from v where k='lia');
set role anon;
select 'O5 atrasado, fora da área e relógio mexido: grava e marca', (pg_temp.off('entrada','2 minutes',8,'{"lat":-7.2,"relogio_ms":-3600000,"ciente":{"texto":"Aviso lido no celular","motivo":"chuva"}}')->>'ok')::bool;
reset role;
select 'O6 alertas, desvio e aviso com o texto lido', alertas @> '{fora_da_area,relogio}', r.situacao='atrasado', desvio_min between 27 and 29, a.texto='Aviso lido no celular' and a.motivo='chuva' and a.ciente_em=r.momento from public.ponto_registros r join public.ponto_avisos a on a.registro_id=r.id where r.chave_offline::text like '%08';
set role authenticated; select 'O7 diretoria vê a marca', bool_and((e->>'offline')::bool and e->>'recebido_em' is not null) from jsonb_array_elements(public.ponto_consultar(current_date-4,current_date+1,(select x::uuid from v where k='lia'))->'registros') e; reset role;
set role anon; select 'O8 situação traz posto e textos', public.ponto_situacao(x)->'posto'->>'raio'='200', public.ponto_situacao(x)->'textos' ? 'fim_atrasado', public.ponto_situacao(x)->>'proximo'='almoco_saida' from v where k='tl'; reset role;
-- hora do celular mudada
insert into v select 'ivo', public.ponto_salvar_colaborador(null,'Ivo','ivo','abc123','10000000-0000-0000-0000-000000000001',true);
set role anon; insert into v select 'ti', public.ponto_entrar('ivo','abc123')->>'token';
create function pg_temp.rel(p_ha interval, p_chave int, p_extra jsonb) returns jsonb language sql as $$
  select public.ponto_registrar_offline((select x from v where k='ti'), jsonb_build_object('chave','00000000-0000-0000-0000-0000000001'||lpad(p_chave::text,2,'0'),'tipo','entrada','em',now()-p_ha,'relogio_ms',0,'visto',now()-interval '20 hours','gps_dif_ms',0,'lat',-7.119612-p_chave*0.0000041,'lng',-34.845123,'prec',12,'aparelho','cel','leituras','[]'::jsonb)||p_extra, now()) $$;
select 'R0 grava todos', (pg_temp.rel('10 hours',1,'{"prova":true}')->>'ok')::bool, (pg_temp.rel('8 hours',2,'{"prova":true,"saltos":[{"de":"2026-12-28T10:40:00Z","para":"2026-12-28T10:00:00Z"}]}')->>'ok')::bool,
  (pg_temp.rel('6 hours',3,'{"gps_dif_ms":2400000,"gps_firme":true}')->>'ok')::bool, (pg_temp.rel('4 hours',4,'{"gps_dif_ms":-600000,"gps_firme":false}')->>'ok')::bool, (pg_temp.rel('-40 minutes',5,'{}')->>'ok')::bool, (pg_temp.rel('2 hours',6,'{"saltos":"x","prova":"talvez","gps_firme":7}')->>'ok')::bool;
reset role; create temp view rr as select right(chave_offline::text,1)::int n, alertas @> '{relogio}' mudou, round(extract(epoch from now()-momento)/60) ha, relogio->'corrigida'='true' corr, relogio->'prova'='true' prova, relogio->'saltos' saltos from public.ponto_registros where colaborador_id=(select x::uuid from v where k='ivo');
select 'R1 certo: sem alerta e conferido', not mudou, not corr, prova, ha=600 from rr where n=1;
select 'R2 voltou a hora ao certo antes de enviar: marcado, com a mudança', mudou, not corr, not prova, jsonb_array_length(saltos)=1 from rr where n=2;
select 'R3 GPS firme desmente: grava a hora do GPS', mudou, corr, ha=320 from rr where n=3;
select 'R4 leitura antiga do GPS: marca, mas não troca a hora', mudou, not corr, ha=240 from rr where n=4;
select 'R5 ponto no futuro: marcado e limitado a agora', mudou, ha=0 from rr where n=5;
select 'R6 dados estranhos não derrubam o ponto', not mudou, not prova, saltos='[]' from rr where n=6;
set role authenticated; select 'R7 diretoria recebe os detalhes', count(*)=6, bool_and(e->'relogio' ? 'celular') from jsonb_array_elements(public.ponto_consultar(current_date-4,current_date+1,(select x::uuid from v where k='ivo'))->'registros') e; reset role;
