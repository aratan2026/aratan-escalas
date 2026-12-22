-- ============================================================
-- ARATAN · Ponto com localização · projeto Supabase "Aratan Pops"
-- Rode no Supabase: SQL Editor > New query > cole tudo > Run.
-- Pode rodar de novo sem perder dados. Precisa do supabase-pops.sql já rodado.
-- O colaborador nunca lê nem grava as tabelas direto: só pelas funções abaixo, que
-- conferem a senha, o posto, a distância e usam a hora do servidor (não a do celular).
-- ============================================================
create extension if not exists pgcrypto with schema extensions;

-- ---------- Versões antigas das funções (as tabelas e os registros ficam como estão) ----------
drop function if exists public.ponto_registrar(text, text, double precision, double precision, double precision, text, text, jsonb);
drop function if exists public.ponto_registrar(text, text, double precision, double precision, double precision, text, jsonb);
drop function if exists public.ponto_salvar_colaborador(uuid, text, text, text, uuid, boolean);
drop function if exists public.ponto_salvar_colaborador(uuid, text, text, text, uuid, boolean, jsonb);
drop function if exists public.ponto_foto(bigint);
drop table if exists public.ponto_fotos;

-- ---------- Tabelas ----------
create table if not exists public.ponto_colaboradores (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  usuario text not null,
  usuario_chave text not null unique,          -- usuário sem acento, espaço ou maiúscula
  senha_hash text not null,
  condominio_id uuid not null references public.condominios(id),
  ativo boolean not null default true,
  falhas int not null default 0,
  bloqueado_ate timestamptz,
  criado_em timestamptz not null default now()
);

create table if not exists public.ponto_sessoes (
  token_hash text primary key,
  colaborador_id uuid not null references public.ponto_colaboradores(id) on delete cascade,
  expira_em timestamptz not null
);

create table if not exists public.ponto_registros (
  id bigint generated always as identity primary key,
  jornada bigint not null,                     -- id da primeira marcação da mesma jornada
  colaborador_id uuid not null references public.ponto_colaboradores(id),
  condominio_id uuid not null references public.condominios(id),
  tipo text not null check (tipo in ('entrada','almoco_saida','almoco_volta','saida')),
  momento timestamptz not null default now(),
  latitude double precision not null,
  longitude double precision not null,
  precisao_m int not null,
  distancia_m int not null,
  aparelho text not null default '',
  alertas text[] not null default '{}'
);
create index if not exists ponto_registros_colab_idx on public.ponto_registros(colaborador_id, id desc);
create index if not exists ponto_registros_momento_idx on public.ponto_registros(momento);

-- Tentativas barradas: guarda só a distância, não o lugar onde a pessoa estava.
create table if not exists public.ponto_recusas (
  id bigint generated always as identity primary key,
  colaborador_id uuid not null references public.ponto_colaboradores(id) on delete cascade,
  condominio_id uuid not null references public.condominios(id),
  tipo text not null,
  momento timestamptz not null default now(),
  motivo text not null,
  distancia_m int,
  precisao_m int
);
create index if not exists ponto_recusas_momento_idx on public.ponto_recusas(momento);

-- ---------- Jornada prevista, avisos e ciente ----------
alter table public.ponto_colaboradores add column if not exists j_entrada time, add column if not exists j_almoco_saida time,
  add column if not exists j_almoco_volta time, add column if not exists j_saida time,
  add column if not exists excluido_em timestamptz,
  -- Cargo só identifica a pessoa: não muda acesso nem regra do ponto.
  add column if not exists cargo text not null default 'colaborador' check (cargo in ('colaborador','supervisor','gerente'));

-- Retrato do momento do registro: se a jornada mudar depois, o que foi gravado não muda. "momento" é sempre a hora real.
alter table public.ponto_registros add column if not exists previsto time, add column if not exists desvio_min int, add column if not exists situacao text,
  add column if not exists cargo text;   -- vazio nos registros feitos antes de existir o cargo

create table if not exists public.ponto_regras (
  id int primary key default 1 check (id = 1),
  tolerancia_min int not null default 5 check (tolerancia_min between 0 and 60),
  textos jsonb not null,
  atualizado_em timestamptz not null default now()
);
insert into public.ponto_regras (textos) values (jsonb_build_object(
  'inicio_antecipado', 'Você está registrando {marcacao} às {hora}, {diferenca} antes do horário previsto ({previsto}). Este horário antecipado não foi autorizado pela empresa. O tempo será apurado, com pagamento conforme a lei, e a antecipação sem autorização pode gerar medidas corretivas aplicadas pela empresa.',
  'inicio_atrasado', 'Você está registrando {marcacao} às {hora}, {diferenca} depois do horário previsto ({previsto}). O atraso fica registrado, será apurado e pode gerar medidas corretivas aplicadas pela empresa.',
  'fim_antecipado', 'Você está registrando {marcacao} às {hora}, {diferenca} antes do horário previsto ({previsto}). Sair antes do horário sem autorização fica registrado, será apurado e pode gerar medidas corretivas aplicadas pela empresa.',
  'fim_atrasado', 'Você está registrando {marcacao} às {hora}, {diferenca} depois do horário previsto ({previsto}). Ficar além do horário não foi autorizado pela empresa. O tempo será apurado, com pagamento conforme a lei, e pode gerar medidas corretivas aplicadas pela empresa.'
)) on conflict (id) do nothing;

-- Cada aviso mostrado, com o texto exato. O ciente preenche registro_id, ciente_em e motivo.
create table if not exists public.ponto_avisos (
  id bigint generated always as identity primary key,
  colaborador_id uuid not null references public.ponto_colaboradores(id),
  tipo text not null,
  situacao text not null check (situacao in ('antecipado','atrasado')),
  previsto time not null,
  tolerancia_min int not null,
  texto text not null,
  mostrado_em timestamptz not null default now(),
  registro_id bigint unique references public.ponto_registros(id),
  ciente_em timestamptz,
  motivo text not null default ''
);
create index if not exists ponto_avisos_colab_idx on public.ponto_avisos(colaborador_id, id desc);

-- Depois do ciente, o aviso não muda mais.
create or replace function public.ponto_avisos_travar() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' and old.registro_id is null and (new.colaborador_id, new.tipo, new.situacao, new.previsto, new.tolerancia_min, new.texto, new.mostrado_em)
    is not distinct from (old.colaborador_id, old.tipo, old.situacao, old.previsto, old.tolerancia_min, old.texto, old.mostrado_em) then return new; end if;
  raise exception 'Aviso de ponto não pode ser alterado nem apagado.';
end $$;
create or replace trigger ponto_avisos_travar before update or delete on public.ponto_avisos for each row execute function public.ponto_avisos_travar();

-- ---------- Segurança: ninguém acessa as tabelas direto (sem políticas e sem permissões) ----------
alter table public.ponto_colaboradores enable row level security;
alter table public.ponto_sessoes       enable row level security;
alter table public.ponto_registros     enable row level security;
alter table public.ponto_recusas       enable row level security;
alter table public.ponto_regras        enable row level security;
alter table public.ponto_avisos        enable row level security;
revoke all on public.ponto_colaboradores, public.ponto_sessoes, public.ponto_registros, public.ponto_recusas, public.ponto_regras, public.ponto_avisos from public, anon, authenticated;

-- ---------- Funções internas ----------
create or replace function public.ponto_chave(p text) returns text
language sql immutable set search_path = public as $$
  select regexp_replace(translate(lower(coalesce(p, '')), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'), '[^a-z0-9]', '', 'g');
$$;

create or replace function public.ponto_distancia(la1 double precision, lo1 double precision, la2 double precision, lo2 double precision) returns double precision
language sql immutable set search_path = public as $$
  select 2 * 6371000 * asin(least(1, sqrt(power(sin(radians(la2 - la1) / 2), 2) + cos(radians(la1)) * cos(radians(la2)) * power(sin(radians(lo2 - lo1) / 2), 2))));
$$;

create or replace function public.ponto_sessao(p_token text) returns uuid
language sql stable security definer set search_path = public, extensions as $$
  select c.id from public.ponto_sessoes s join public.ponto_colaboradores c on c.id = s.colaborador_id
  where s.token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex') and s.expira_em > now() and c.ativo;
$$;

-- Confere posto e localização. Devolve {ok, distancia, ...} ou {ok:false, erro, mensagem}; anota as recusas.
create or replace function public.ponto_conferir_local(p_colab uuid, p_tipo text, p_lat double precision, p_lng double precision, p_precisao double precision) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c record; d double precision; v_motivo text; v_msg text;
begin
  select co.id, co.nome, co.latitude, co.longitude, co.raio_m, co.ativo into c
  from public.ponto_colaboradores p join public.condominios co on co.id = p.condominio_id where p.id = p_colab;
  if not c.ativo or c.latitude is null or c.longitude is null then
    return jsonb_build_object('ok', false, 'erro', 'posto', 'mensagem', 'O condomínio ' || c.nome || ' ainda está sem localização cadastrada. Avise a diretoria.');
  end if;
  if p_lat is null or p_lng is null or p_precisao is null or not (p_lat between -90 and 90) or not (p_lng between -180 and 180) or not (p_precisao between 0 and 1000000) then
    return jsonb_build_object('ok', false, 'erro', 'gps', 'mensagem', 'Não recebi a localização do celular. Ligue a localização e tente de novo.');
  end if;
  d := public.ponto_distancia(p_lat, p_lng, c.latitude, c.longitude);
  if d > c.raio_m + p_precisao or (p_precisao <= 150 and d > c.raio_m) then
    v_motivo := 'fora';
    v_msg := 'Você está fora da área do ' || c.nome || ' (a cerca de ' || case when d >= 1000 then replace(round((d / 1000)::numeric, 1)::text, '.', ',') || ' km' else round(d)::text || ' m' end || '). O ponto só pode ser registrado no posto.';
  elsif p_precisao > 150 then
    v_motivo := 'impreciso';
    v_msg := 'A localização do celular está imprecisa (margem de ' || round(p_precisao)::text || ' m). Ligue a "localização precisa", vá para um lugar aberto do condomínio e tente de novo.';
  end if;
  -- Salto impossível: há pouco o celular estava longe e agora "apareceu" no posto (mais de 160 km/h em linha reta).
  if v_motivo is null and exists (select 1 from public.ponto_recusas x where x.colaborador_id = p_colab and x.motivo = 'fora' and x.precisao_m <= 150 and x.distancia_m > 1000
      and x.momento > now() - interval '3 hours' and (x.distancia_m - c.raio_m) / greatest(extract(epoch from now() - x.momento), 1) > 45) then
    v_motivo := 'salto';
    v_msg := 'A localização deste celular não está confiável agora. Desligue qualquer aplicativo que altere a localização, aguarde alguns minutos e tente de novo. A diretoria foi avisada desta tentativa.';
  end if;
  if v_motivo is not null then
    if not exists (select 1 from public.ponto_recusas where colaborador_id = p_colab and motivo = v_motivo and momento > now() - interval '1 minute') then
      insert into public.ponto_recusas (colaborador_id, condominio_id, tipo, motivo, distancia_m, precisao_m) values (p_colab, c.id, p_tipo, v_motivo, round(d), round(p_precisao));
    end if;
    return jsonb_build_object('ok', false, 'erro', v_motivo, 'mensagem', v_msg);
  end if;
  return jsonb_build_object('ok', true, 'distancia', round(d), 'condominio_id', c.id, 'condominio', c.nome);
end $$;

-- ---------- Colaborador ----------
create or replace function public.ponto_entrar(p_usuario text, p_senha text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare c public.ponto_colaboradores; v_token text; v_ok boolean;
begin
  select * into c from public.ponto_colaboradores where usuario_chave = public.ponto_chave(p_usuario) for update;
  if c.id is null then
    perform crypt(coalesce(p_senha, ''), gen_salt('bf', 8));   -- mesmo tempo de resposta de um usuário que existe
    return jsonb_build_object('ok', false, 'mensagem', 'Usuário ou senha incorretos.');
  end if;
  if c.bloqueado_ate > now() then
    return jsonb_build_object('ok', false, 'mensagem', 'Muitas tentativas erradas. Aguarde 10 minutos ou peça uma nova senha à diretoria.');
  end if;
  v_ok := c.senha_hash = crypt(coalesce(p_senha, ''), c.senha_hash);
  if not v_ok then
    update public.ponto_colaboradores set falhas = case when falhas >= 7 then 0 else falhas + 1 end,
      bloqueado_ate = case when falhas >= 7 then now() + interval '10 minutes' end where id = c.id;
    return jsonb_build_object('ok', false, 'mensagem', 'Usuário ou senha incorretos.');
  end if;
  if not c.ativo then return jsonb_build_object('ok', false, 'mensagem', 'Seu acesso está desativado. Fale com a diretoria.'); end if;
  update public.ponto_colaboradores set falhas = 0, bloqueado_ate = null where id = c.id;
  delete from public.ponto_sessoes where expira_em < now();
  v_token := encode(gen_random_bytes(32), 'hex');
  insert into public.ponto_sessoes values (encode(digest(v_token, 'sha256'), 'hex'), c.id, now() + interval '16 hours');
  return jsonb_build_object('ok', true, 'token', v_token);
end $$;

create or replace function public.ponto_sair(p_token text) returns void
language sql security definer set search_path = public, extensions as $$
  delete from public.ponto_sessoes where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex');
$$;

create or replace function public.ponto_jornada_json(c public.ponto_colaboradores) returns jsonb
language sql immutable set search_path = public as $$
  select case when c.j_entrada is not null then jsonb_build_object('entrada', to_char(c.j_entrada, 'HH24:MI'), 'almoco_saida', to_char(c.j_almoco_saida, 'HH24:MI'), 'almoco_volta', to_char(c.j_almoco_volta, 'HH24:MI'), 'saida', to_char(c.j_saida, 'HH24:MI')) end;
$$;

-- Jornada em aberto: a última, se começou há menos de 20 horas e ainda não teve saída (atende turno da noite).
create or replace function public.ponto_jornada_aberta(p_colab uuid) returns bigint
language sql stable security definer set search_path = public as $$
  select j.jornada from (select r.jornada, min(r.momento) ini, bool_or(r.tipo = 'saida') fim
    from public.ponto_registros r
    where r.jornada = (select u.jornada from public.ponto_registros u where u.colaborador_id = p_colab order by u.id desc limit 1)
    group by r.jornada) j
  where not j.fim and j.ini > now() - interval '20 hours';
$$;

create or replace function public.ponto_situacao(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_id uuid := public.ponto_sessao(p_token); v_j bigint; v_ult text;
begin
  if v_id is null then return jsonb_build_object('ok', false, 'erro', 'sessao'); end if;
  v_j := public.ponto_jornada_aberta(v_id);
  select tipo into v_ult from public.ponto_registros where jornada = v_j order by id desc limit 1;
  return jsonb_build_object('ok', true,
    'nome', (select nome from public.ponto_colaboradores where id = v_id), 'agora', now(), 'tolerancia', (select tolerancia_min from public.ponto_regras where id = 1),
    'jornada', (select public.ponto_jornada_json(c) from public.ponto_colaboradores c where c.id = v_id),
    'condominio', (select co.nome from public.ponto_colaboradores p join public.condominios co on co.id = p.condominio_id where p.id = v_id),
    'proximo', case v_ult when 'entrada' then 'almoco_saida' when 'almoco_saida' then 'almoco_volta' when 'almoco_volta' then 'saida' else 'entrada' end,
    'registros', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'jornada', r.jornada, 'tipo', r.tipo, 'momento', r.momento) order by r.id)
      from public.ponto_registros r where r.colaborador_id = v_id and r.momento > now() - interval '15 days'), '[]'::jsonb));
end $$;

-- Compara a hora de agora (Brasília) com a jornada. Funciona com turno que passa da meia-noite. Nulo = sem jornada cadastrada.
create or replace function public.ponto_desvio(p_colab uuid, p_tipo text) returns jsonb
language sql stable security definer set search_path = public as $$
  with a as (select case p_tipo when 'entrada' then c.j_entrada when 'almoco_saida' then c.j_almoco_saida when 'almoco_volta' then c.j_almoco_volta when 'saida' then c.j_saida end previsto,
      (now() at time zone 'America/Sao_Paulo')::time agora from public.ponto_colaboradores c where c.id = p_colab),
    b as (select previsto, mod((extract(hour from agora)::int * 60 + extract(minute from agora)::int) - (extract(hour from previsto)::int * 60 + extract(minute from previsto)::int) + 2160, 1440) - 720 d from a where previsto is not null)
  select jsonb_build_object('previsto', to_char(previsto, 'HH24:MI'), 'minutos', d, 'tolerancia', g.tolerancia_min,
    'situacao', case when abs(d) <= g.tolerancia_min then null when d < 0 then 'antecipado' else 'atrasado' end) from b, public.ponto_regras g where g.id = 1;
$$;

-- Grava e devolve o aviso a mostrar, ou nulo se estiver no horário.
create or replace function public.ponto_avisar(p_colab uuid, p_tipo text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb := public.ponto_desvio(p_colab, p_tipo); v_sit text := v->>'situacao'; v_min int := abs((v->>'minutos')::int); v_txt text; v_id bigint;
begin
  if v_sit is null then return null; end if;
  select textos->>((case when p_tipo in ('entrada','almoco_volta') then 'inicio_' else 'fim_' end) || v_sit) into v_txt from public.ponto_regras where id = 1;
  v_txt := replace(replace(replace(replace(v_txt, '{marcacao}', case p_tipo when 'entrada' then 'a entrada' when 'almoco_saida' then 'a saída para o almoço' when 'almoco_volta' then 'a volta do almoço' else 'a saída' end),
    '{hora}', to_char(now() at time zone 'America/Sao_Paulo', 'HH24:MI')), '{previsto}', v->>'previsto'),
    '{diferenca}', case when v_min >= 60 then (v_min / 60) || 'h' || lpad((v_min % 60)::text, 2, '0') when v_min = 1 then '1 minuto' else v_min || ' minutos' end);
  select id into v_id from public.ponto_avisos where colaborador_id = p_colab and tipo = p_tipo and texto = v_txt and registro_id is null and mostrado_em > now() - interval '5 minutes' order by id desc limit 1;
  if v_id is null then
    insert into public.ponto_avisos (colaborador_id, tipo, situacao, previsto, tolerancia_min, texto) values (p_colab, p_tipo, v_sit, (v->>'previsto')::time, (v->>'tolerancia')::int, v_txt) returning id into v_id;
  end if;
  return jsonb_build_object('id', v_id, 'situacao', v_sit, 'minutos', v_min, 'previsto', v->>'previsto', 'texto', v_txt);
end $$;

-- Antes de confirmar: confere se está no posto e se está no horário.
create or replace function public.ponto_checar(p_token text, p_tipo text, p_lat double precision, p_lng double precision, p_precisao double precision) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := public.ponto_sessao(p_token); v_loc jsonb;
begin
  if v_id is null then return jsonb_build_object('ok', false, 'erro', 'sessao'); end if;
  if coalesce(p_tipo, '') not in ('entrada','almoco_saida','almoco_volta','saida') then raise exception 'Marcação inválida.'; end if;
  v_loc := public.ponto_conferir_local(v_id, p_tipo, p_lat, p_lng, p_precisao);
  if (v_loc->>'ok')::boolean then v_loc := v_loc || jsonb_build_object('aviso', public.ponto_avisar(v_id, p_tipo)); end if;
  return v_loc;
end $$;

-- Sinais de localização simulada. Não provam fraude: servem para a diretoria conferir.
create or replace function public.ponto_sinais_gps(p_colab uuid, p_lat double precision, p_lng double precision, p_precisao double precision, p_leituras jsonb) returns text[]
language plpgsql stable security definer set search_path = public as $$
declare a text[] := '{}'; n int; dif int; com_alt int;
begin
  if exists (select 1 from public.ponto_registros where colaborador_id = p_colab and latitude = p_lat and longitude = p_lng and momento < now() - interval '6 hours') then a := a || 'gps_repetido'::text; end if;
  if p_precisao < 2 or (round(p_lat::numeric, 4) = p_lat::numeric and round(p_lng::numeric, 4) = p_lng::numeric) then a := a || 'gps_artificial'::text; end if;
  if jsonb_typeof(p_leituras) = 'array' and jsonb_array_length(p_leituras) between 1 and 60 then
    select count(*), count(distinct (e->0, e->1, e->2)), count(*) filter (where jsonb_typeof(e->3) = 'number') into n, dif, com_alt from jsonb_array_elements(p_leituras) e;
    if n >= 4 and dif = 1 and com_alt = 0 then a := a || 'gps_parado'::text; end if;
  end if;
  if exists (select 1 from public.ponto_recusas x where x.colaborador_id = p_colab and (x.motivo = 'salto' or (x.motivo = 'fora' and x.precisao_m <= 150 and x.distancia_m > 2000)) and x.momento > now() - interval '30 minutes') then a := a || 'estava_longe'::text; end if;
  return a;
end $$;

-- p_ciente = {"aviso": id do aviso mostrado, "motivo": texto opcional}. Fora do horário, só registra com o ciente; a hora gravada é sempre a real.
create or replace function public.ponto_registrar(p_token text, p_tipo text, p_lat double precision, p_lng double precision, p_precisao double precision, p_aparelho text, p_leituras jsonb default null, p_ciente jsonb default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := public.ponto_sessao(p_token); v_loc jsonb; v_ant record; v_jornada bigint; v_reg bigint; v_al text[] := '{}'; v_ap text := left(coalesce(p_aparelho, ''), 60); v_dv jsonb; v_aviso bigint;
begin
  if v_id is null then return jsonb_build_object('ok', false, 'erro', 'sessao'); end if;
  if coalesce(p_tipo, '') not in ('entrada','almoco_saida','almoco_volta','saida') then raise exception 'Marcação inválida.'; end if;
  perform 1 from public.ponto_colaboradores where id = v_id for update;   -- dois toques seguidos não duplicam
  select id, tipo, momento, aparelho into v_ant from public.ponto_registros where colaborador_id = v_id order by id desc limit 1;
  if v_ant.tipo = p_tipo and v_ant.momento > now() - interval '5 minutes' then
    return jsonb_build_object('ok', true, 'repetido', true, 'id', v_ant.id, 'tipo', v_ant.tipo, 'momento', v_ant.momento);
  end if;
  v_loc := public.ponto_conferir_local(v_id, p_tipo, p_lat, p_lng, p_precisao);
  if not (v_loc->>'ok')::boolean then return v_loc; end if;
  v_dv := public.ponto_desvio(v_id, p_tipo);
  if v_dv->>'situacao' is not null then
    select a.id into v_aviso from public.ponto_avisos a where a.id = (p_ciente->>'aviso')::bigint and a.colaborador_id = v_id and a.tipo = p_tipo and a.situacao = v_dv->>'situacao'
      and a.registro_id is null and a.mostrado_em > now() - interval '15 minutes';
    if v_aviso is null then
      return jsonb_build_object('ok', false, 'erro', 'ciente', 'condominio', v_loc->>'condominio', 'aviso', public.ponto_avisar(v_id, p_tipo), 'mensagem', 'Você está fora do horário previsto. Recarregue a página para ler o aviso e dar o ciente.');
    end if;
  end if;
  v_al := public.ponto_sinais_gps(v_id, p_lat, p_lng, p_precisao, p_leituras);
  if v_ant.aparelho <> v_ap then v_al := v_al || 'aparelho_diferente'::text; end if;
  if p_tipo <> 'entrada' then v_jornada := public.ponto_jornada_aberta(v_id); end if;
  insert into public.ponto_registros (jornada, colaborador_id, condominio_id, tipo, latitude, longitude, precisao_m, distancia_m, aparelho, alertas, previsto, desvio_min, situacao, cargo)
  values (coalesce(v_jornada, 0), v_id, (v_loc->>'condominio_id')::uuid, p_tipo, p_lat, p_lng, round(p_precisao), (v_loc->>'distancia')::int, v_ap, v_al, (v_dv->>'previsto')::time, (v_dv->>'minutos')::int, v_dv->>'situacao', (select cargo from public.ponto_colaboradores where id = v_id))
  returning id into v_reg;
  if v_jornada is null then update public.ponto_registros set jornada = id where id = v_reg; end if;
  if v_aviso is not null then update public.ponto_avisos set registro_id = v_reg, ciente_em = now(), motivo = left(trim(coalesce(p_ciente->>'motivo', '')), 300) where id = v_aviso; end if;
  return jsonb_build_object('ok', true, 'id', v_reg, 'tipo', p_tipo, 'momento', now(), 'condominio', v_loc->>'condominio');
end $$;

-- ---------- Diretoria ----------
create or replace function public.ponto_exigir_diretoria() returns void
language plpgsql stable security definer set search_path = public as $$
begin if not coalesce(public.is_admin(), false) then raise exception 'Acesso só da diretoria.' using errcode = '42501'; end if; end $$;

create or replace function public.ponto_listar_colaboradores() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.ponto_exigir_diretoria();
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'usuario', usuario, 'condominio_id', condominio_id, 'ativo', ativo, 'cargo', cargo, 'jornada', public.ponto_jornada_json(c), 'excluido_em', excluido_em) order by excluido_em is not null, ativo desc, nome) from public.ponto_colaboradores c), '[]'::jsonb);
end $$;

-- Cria (p_id nulo) ou altera. Senha vazia na alteração mantém a atual. Cargo nulo mantém (ou 'colaborador', se for novo). Jornada: nulo mantém, {} apaga, {entrada, almoco_saida, almoco_volta, saida} define.
create or replace function public.ponto_salvar_colaborador(p_id uuid, p_nome text, p_usuario text, p_senha text, p_condominio uuid, p_ativo boolean, p_jornada jsonb default null, p_cargo text default null) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid; v_chave text := public.ponto_chave(p_usuario); v_senha text := coalesce(p_senha, ''); e time; a time; b time; f time;
begin
  perform public.ponto_exigir_diretoria();
  if length(trim(coalesce(p_nome, ''))) < 2 then raise exception 'Informe o nome do colaborador.'; end if;
  if length(v_chave) < 3 then raise exception 'O usuário precisa ter pelo menos 3 letras ou números.'; end if;
  if exists (select 1 from public.ponto_colaboradores where usuario_chave = v_chave and id is distinct from p_id) then raise exception 'Já existe um colaborador com esse usuário. Use, por exemplo, nome e sobrenome.'; end if;
  if (p_id is null or v_senha <> '') and length(v_senha) < 6 then raise exception 'A senha precisa ter pelo menos 6 caracteres.'; end if;
  if not exists (select 1 from public.condominios where id = p_condominio) then raise exception 'Escolha o condomínio do colaborador.'; end if;
  if exists (select 1 from public.ponto_colaboradores where id = p_id and excluido_em is not null) then raise exception 'Este colaborador foi excluído. Cadastre de novo.'; end if;
  if p_cargo is not null and p_cargo not in ('colaborador','supervisor','gerente') then raise exception 'Escolha o cargo: Colaborador, Supervisor ou Gerente.'; end if;
  if p_jornada is not null then
    e := nullif(p_jornada->>'entrada', '')::time; a := nullif(p_jornada->>'almoco_saida', '')::time; b := nullif(p_jornada->>'almoco_volta', '')::time; f := nullif(p_jornada->>'saida', '')::time;
    if (e is null) <> (f is null) or (e is null and (a is not null or b is not null)) then raise exception 'Na jornada, informe a entrada e a saída.'; end if;
    if (a is null) <> (b is null) then raise exception 'Informe a saída e a volta do almoço, ou deixe as duas vazias.'; end if;
    -- "time - time" vira intervalo; somar um dia e tirar o resto atende turno que passa da meia-noite
    if e = f or (a is not null and not (mod(extract(epoch from a - e)::int + 86400, 86400) > 0 and mod(extract(epoch from b - e)::int + 86400, 86400) > mod(extract(epoch from a - e)::int + 86400, 86400)
      and mod(extract(epoch from f - e)::int + 86400, 86400) > mod(extract(epoch from b - e)::int + 86400, 86400))) then raise exception 'Confira a jornada: a ordem deve ser entrada, saída para o almoço, volta e saída.'; end if;
  end if;
  if p_id is null then
    insert into public.ponto_colaboradores (nome, usuario, usuario_chave, senha_hash, condominio_id)
    values (trim(p_nome), trim(p_usuario), v_chave, crypt(v_senha, gen_salt('bf', 8)), p_condominio) returning id into v_id;
  else
    update public.ponto_colaboradores set nome = trim(p_nome), usuario = trim(p_usuario), usuario_chave = v_chave, condominio_id = p_condominio, ativo = coalesce(p_ativo, true),
      senha_hash = case when v_senha <> '' then crypt(v_senha, gen_salt('bf', 8)) else senha_hash end,
      falhas = case when v_senha <> '' then 0 else falhas end, bloqueado_ate = case when v_senha <> '' then null else bloqueado_ate end
    where id = p_id returning id into v_id;
    if v_id is null then raise exception 'Colaborador não encontrado.'; end if;
    if v_senha <> '' or not coalesce(p_ativo, true) then delete from public.ponto_sessoes where colaborador_id = v_id; end if;
  end if;
  if p_cargo is not null then update public.ponto_colaboradores set cargo = p_cargo where id = v_id; end if;
  if p_jornada is not null then update public.ponto_colaboradores set j_entrada = e, j_almoco_saida = a, j_almoco_volta = b, j_saida = f where id = v_id; end if;
  return v_id;
end $$;

-- Sem histórico, apaga de vez. Com ponto, aviso, tentativa barrada ou ciente de POP, sai do cadastro e perde o acesso, mas o histórico fica.
-- O nome de usuário fica livre nos dois casos.
create or replace function public.ponto_excluir_colaborador(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
begin
  perform public.ponto_exigir_diretoria();
  perform 1 from public.ponto_colaboradores where id = p_id and excluido_em is null for update;
  if not found then raise exception 'Colaborador não encontrado.'; end if;
  delete from public.ponto_sessoes where colaborador_id = p_id;
  if not exists (select 1 from public.ponto_recusas where colaborador_id = p_id) then
    begin
      delete from public.ponto_colaboradores where id = p_id;
      return 'apagado';
    exception when foreign_key_violation then null;   -- tem histórico (ponto ou leitura de POP): guarda
    end;
  end if;
  update public.ponto_colaboradores set ativo = false, excluido_em = now(), usuario_chave = usuario_chave || '#' || id where id = p_id;
  return 'arquivado';
end $$;

create or replace function public.ponto_ler_regras() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.ponto_exigir_diretoria();
  return (select jsonb_build_object('tolerancia', tolerancia_min, 'textos', textos, 'atualizado_em', atualizado_em, 'cargos', true) from public.ponto_regras where id = 1);
end $$;

create or replace function public.ponto_salvar_regras(p_tolerancia int, p_textos jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare k text; v jsonb := '{}';
begin
  perform public.ponto_exigir_diretoria();
  if p_tolerancia is null or p_tolerancia not between 0 and 60 then raise exception 'A tolerância deve ficar entre 0 e 60 minutos.'; end if;
  foreach k in array array['inicio_antecipado','inicio_atrasado','fim_antecipado','fim_atrasado'] loop
    if length(trim(coalesce(p_textos->>k, ''))) not between 20 and 1500 then raise exception 'Cada texto precisa ter entre 20 e 1.500 letras.'; end if;
    v := v || jsonb_build_object(k, trim(p_textos->>k));
  end loop;
  update public.ponto_regras set tolerancia_min = p_tolerancia, textos = v, atualizado_em = now() where id = 1;
end $$;

-- Um dia por linha: "fora" se alguma marcação passou da tolerância. Folga e dia sem jornada cadastrada não entram, então não zeram a sequência.
-- O dia ainda em andamento só conta quando já houve marcação fora do horário.
create or replace function public.ponto_dias(p_colaborador uuid default null) returns table (colaborador_id uuid, dia date, fora boolean, seguidos bigint)
language sql stable security definer set search_path = public as $$
  with j as (select r.colaborador_id, r.jornada, (min(r.momento) at time zone 'America/Sao_Paulo')::date dia, bool_or(r.situacao is not null) fora,
        bool_or(r.tipo = 'saida') or min(r.momento) < now() - interval '20 hours' fim
      from public.ponto_registros r where p_colaborador is null or r.colaborador_id = p_colaborador group by 1, 2 having bool_or(r.previsto is not null)),
    d as (select j.colaborador_id, j.dia, bool_or(j.fora) fora from j where j.fora or j.fim group by 1, 2),
    g as (select d.*, count(*) filter (where not d.fora) over (partition by d.colaborador_id order by d.dia) grupo from d)
  select g.colaborador_id, g.dia, g.fora, count(*) filter (where g.fora) over (partition by g.colaborador_id, g.grupo order by g.dia) from g;
$$;

-- Registros do período (datas no horário de Brasília). Traz jornadas que começaram no período, completas.
create or replace function public.ponto_consultar(p_de date, p_ate date, p_colaborador uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_de timestamptz := p_de::timestamp at time zone 'America/Sao_Paulo'; v_ate timestamptz := (p_ate + 1)::timestamp at time zone 'America/Sao_Paulo';
begin
  perform public.ponto_exigir_diretoria();
  return jsonb_build_object(
    'dias', coalesce((select jsonb_agg(jsonb_build_object('colaborador_id', d.colaborador_id, 'dia', d.dia, 'fora', d.fora, 'seguidos', d.seguidos)) from public.ponto_dias(p_colaborador) d where d.dia between p_de and p_ate), '[]'::jsonb),
    'recorrencia', coalesce((select jsonb_agg(jsonb_build_object('colaborador_id', x.colaborador_id, 'nome', c.nome, 'cargo', c.cargo, 'seguidos', x.seguidos, 'fora', x.fora, 'dias', x.dias) order by x.seguidos desc, x.fora desc, c.nome)
      from (select d.colaborador_id, (array_agg(d.seguidos order by d.dia desc))[1] seguidos, count(*) filter (where d.fora and d.dia between p_de and p_ate) fora, count(*) filter (where d.dia between p_de and p_ate) dias
        from public.ponto_dias(p_colaborador) d group by 1) x join public.ponto_colaboradores c on c.id = x.colaborador_id where x.dias > 0 and c.excluido_em is null), '[]'::jsonb),
    'registros', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'jornada', r.jornada, 'colaborador_id', r.colaborador_id, 'colaborador', c.nome, 'cargo', r.cargo, 'condominio', co.nome, 'tipo', r.tipo, 'momento', r.momento,
        'latitude', r.latitude, 'longitude', r.longitude, 'precisao', r.precisao_m, 'distancia', r.distancia_m, 'alertas', r.alertas,
        'previsto', to_char(r.previsto, 'HH24:MI'), 'desvio', r.desvio_min, 'situacao', r.situacao, 'aviso', a.texto, 'ciente_em', a.ciente_em, 'motivo', a.motivo) order by r.id)
      from public.ponto_registros r join public.ponto_registros j on j.id = r.jornada join public.ponto_colaboradores c on c.id = r.colaborador_id join public.condominios co on co.id = r.condominio_id
      left join public.ponto_avisos a on a.registro_id = r.id
      where j.momento >= v_de and j.momento < v_ate and (p_colaborador is null or r.colaborador_id = p_colaborador)), '[]'::jsonb),
    'recusas', coalesce((select jsonb_agg(jsonb_build_object('colaborador', c.nome, 'condominio', co.nome, 'tipo', x.tipo, 'momento', x.momento, 'motivo', x.motivo, 'distancia', x.distancia_m, 'precisao', x.precisao_m) order by x.id desc)
      from public.ponto_recusas x join public.ponto_colaboradores c on c.id = x.colaborador_id join public.condominios co on co.id = x.condominio_id
      where x.momento >= v_de and x.momento < v_ate and (p_colaborador is null or x.colaborador_id = p_colaborador)), '[]'::jsonb));
end $$;

-- ---------- Quem pode chamar o quê ----------
revoke all on function public.ponto_chave(text), public.ponto_distancia(double precision, double precision, double precision, double precision), public.ponto_sessao(text),
  public.ponto_conferir_local(uuid, text, double precision, double precision, double precision), public.ponto_jornada_aberta(uuid), public.ponto_exigir_diretoria(),
  public.ponto_sinais_gps(uuid, double precision, double precision, double precision, jsonb),
  public.ponto_avisos_travar(), public.ponto_dias(uuid), public.ponto_desvio(uuid, text), public.ponto_avisar(uuid, text), public.ponto_jornada_json(public.ponto_colaboradores), public.ponto_ler_regras(), public.ponto_salvar_regras(int, jsonb), public.ponto_excluir_colaborador(uuid),
  public.ponto_listar_colaboradores(), public.ponto_salvar_colaborador(uuid, text, text, text, uuid, boolean, jsonb, text), public.ponto_consultar(date, date, uuid)
  from public, anon, authenticated;
grant execute on function public.ponto_listar_colaboradores(), public.ponto_salvar_colaborador(uuid, text, text, text, uuid, boolean, jsonb, text), public.ponto_consultar(date, date, uuid), public.ponto_ler_regras(), public.ponto_salvar_regras(int, jsonb), public.ponto_excluir_colaborador(uuid) to authenticated;
grant execute on function public.ponto_entrar(text, text), public.ponto_sair(text), public.ponto_situacao(text),
  public.ponto_checar(text, text, double precision, double precision, double precision),
  public.ponto_registrar(text, text, double precision, double precision, double precision, text, jsonb, jsonb) to anon, authenticated;

notify pgrst, 'reload schema';
select 'Pronto! O banco do ponto está atualizado.' as resultado;
