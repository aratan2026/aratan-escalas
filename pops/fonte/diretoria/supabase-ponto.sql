-- ============================================================
-- ARATAN · Ponto com selfie e localização · projeto Supabase "Aratan Pops"
-- Rode no Supabase: SQL Editor > New query > cole tudo > Run.
-- Pode rodar de novo sem perder dados. Precisa do supabase-pops.sql já rodado.
-- O colaborador nunca lê nem grava as tabelas direto: só pelas funções abaixo, que
-- conferem a senha, o posto, a distância e usam a hora do servidor (não a do celular).
-- ============================================================
create extension if not exists pgcrypto with schema extensions;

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

create table if not exists public.ponto_fotos (
  registro_id bigint primary key references public.ponto_registros(id),
  foto bytea not null,
  foto_hash text not null unique               -- impede reenviar a mesma foto
);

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

-- ---------- Segurança: ninguém acessa as tabelas direto (sem políticas e sem permissões) ----------
alter table public.ponto_colaboradores enable row level security;
alter table public.ponto_sessoes       enable row level security;
alter table public.ponto_registros     enable row level security;
alter table public.ponto_fotos         enable row level security;
alter table public.ponto_recusas       enable row level security;
revoke all on public.ponto_colaboradores, public.ponto_sessoes, public.ponto_registros, public.ponto_fotos, public.ponto_recusas from public, anon, authenticated;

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
    'nome', (select nome from public.ponto_colaboradores where id = v_id),
    'condominio', (select co.nome from public.ponto_colaboradores p join public.condominios co on co.id = p.condominio_id where p.id = v_id),
    'proximo', case v_ult when 'entrada' then 'almoco_saida' when 'almoco_saida' then 'almoco_volta' when 'almoco_volta' then 'saida' else 'entrada' end,
    'registros', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'jornada', r.jornada, 'tipo', r.tipo, 'momento', r.momento) order by r.id)
      from public.ponto_registros r where r.colaborador_id = v_id and r.momento > now() - interval '15 days'), '[]'::jsonb));
end $$;

-- Antes da selfie: confere se está no posto.
create or replace function public.ponto_checar(p_token text, p_tipo text, p_lat double precision, p_lng double precision, p_precisao double precision) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := public.ponto_sessao(p_token);
begin
  if v_id is null then return jsonb_build_object('ok', false, 'erro', 'sessao'); end if;
  if coalesce(p_tipo, '') not in ('entrada','almoco_saida','almoco_volta','saida') then raise exception 'Marcação inválida.'; end if;
  return public.ponto_conferir_local(v_id, p_tipo, p_lat, p_lng, p_precisao);
end $$;

-- Selfie + localização + hora do servidor, tudo gravado junto (ou nada).
-- Sinais de localização simulada. Não provam fraude: servem para a diretoria conferir a selfie.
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

create or replace function public.ponto_registrar(p_token text, p_tipo text, p_lat double precision, p_lng double precision, p_precisao double precision, p_foto text, p_aparelho text, p_leituras jsonb default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid := public.ponto_sessao(p_token); v_loc jsonb; v_foto bytea; v_hash text; v_ant record; v_jornada bigint; v_reg bigint; v_al text[] := '{}'; v_ap text := left(coalesce(p_aparelho, ''), 60);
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
  if p_foto is null or length(p_foto) not between 2000 and 280000 then
    return jsonb_build_object('ok', false, 'erro', 'foto', 'mensagem', 'A selfie não chegou direito. Tire outra.');
  end if;
  v_foto := decode(p_foto, 'base64');
  if substring(v_foto from 1 for 3) <> '\xffd8ff'::bytea then
    return jsonb_build_object('ok', false, 'erro', 'foto', 'mensagem', 'A selfie não chegou direito. Tire outra.');
  end if;
  v_hash := encode(digest(v_foto, 'sha256'), 'hex');
  if exists (select 1 from public.ponto_fotos where foto_hash = v_hash) then
    return jsonb_build_object('ok', false, 'erro', 'foto', 'mensagem', 'Esta foto já foi usada. Tire uma selfie nova.');
  end if;
  v_al := public.ponto_sinais_gps(v_id, p_lat, p_lng, p_precisao, p_leituras);
  if v_ant.aparelho <> v_ap then v_al := v_al || 'aparelho_diferente'::text; end if;
  if p_tipo <> 'entrada' then v_jornada := public.ponto_jornada_aberta(v_id); end if;
  insert into public.ponto_registros (jornada, colaborador_id, condominio_id, tipo, latitude, longitude, precisao_m, distancia_m, aparelho, alertas)
  values (coalesce(v_jornada, 0), v_id, (v_loc->>'condominio_id')::uuid, p_tipo, p_lat, p_lng, round(p_precisao), (v_loc->>'distancia')::int, v_ap, v_al)
  returning id into v_reg;
  if v_jornada is null then update public.ponto_registros set jornada = id where id = v_reg; end if;
  insert into public.ponto_fotos values (v_reg, v_foto, v_hash);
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
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'usuario', usuario, 'condominio_id', condominio_id, 'ativo', ativo) order by ativo desc, nome) from public.ponto_colaboradores), '[]'::jsonb);
end $$;

-- Cria (p_id nulo) ou altera. Senha vazia na alteração mantém a atual.
create or replace function public.ponto_salvar_colaborador(p_id uuid, p_nome text, p_usuario text, p_senha text, p_condominio uuid, p_ativo boolean) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid; v_chave text := public.ponto_chave(p_usuario); v_senha text := coalesce(p_senha, '');
begin
  perform public.ponto_exigir_diretoria();
  if length(trim(coalesce(p_nome, ''))) < 2 then raise exception 'Informe o nome do colaborador.'; end if;
  if length(v_chave) < 3 then raise exception 'O usuário precisa ter pelo menos 3 letras ou números.'; end if;
  if exists (select 1 from public.ponto_colaboradores where usuario_chave = v_chave and id is distinct from p_id) then raise exception 'Já existe um colaborador com esse usuário. Use, por exemplo, nome e sobrenome.'; end if;
  if (p_id is null or v_senha <> '') and length(v_senha) < 6 then raise exception 'A senha precisa ter pelo menos 6 caracteres.'; end if;
  if not exists (select 1 from public.condominios where id = p_condominio) then raise exception 'Escolha o condomínio do colaborador.'; end if;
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
  return v_id;
end $$;

-- Registros do período (datas no horário de Brasília). Traz jornadas que começaram no período, completas.
create or replace function public.ponto_consultar(p_de date, p_ate date, p_colaborador uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_de timestamptz := p_de::timestamp at time zone 'America/Sao_Paulo'; v_ate timestamptz := (p_ate + 1)::timestamp at time zone 'America/Sao_Paulo';
begin
  perform public.ponto_exigir_diretoria();
  return jsonb_build_object(
    'registros', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'jornada', r.jornada, 'colaborador_id', r.colaborador_id, 'colaborador', c.nome, 'condominio', co.nome, 'tipo', r.tipo, 'momento', r.momento,
        'latitude', r.latitude, 'longitude', r.longitude, 'precisao', r.precisao_m, 'distancia', r.distancia_m, 'alertas', r.alertas) order by r.id)
      from public.ponto_registros r join public.ponto_registros j on j.id = r.jornada join public.ponto_colaboradores c on c.id = r.colaborador_id join public.condominios co on co.id = r.condominio_id
      where j.momento >= v_de and j.momento < v_ate and (p_colaborador is null or r.colaborador_id = p_colaborador)), '[]'::jsonb),
    'recusas', coalesce((select jsonb_agg(jsonb_build_object('colaborador', c.nome, 'condominio', co.nome, 'tipo', x.tipo, 'momento', x.momento, 'motivo', x.motivo, 'distancia', x.distancia_m, 'precisao', x.precisao_m) order by x.id desc)
      from public.ponto_recusas x join public.ponto_colaboradores c on c.id = x.colaborador_id join public.condominios co on co.id = x.condominio_id
      where x.momento >= v_de and x.momento < v_ate and (p_colaborador is null or x.colaborador_id = p_colaborador)), '[]'::jsonb));
end $$;

create or replace function public.ponto_foto(p_registro bigint) returns text
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.ponto_exigir_diretoria();
  return (select replace(encode(foto, 'base64'), E'\n', '') from public.ponto_fotos where registro_id = p_registro);
end $$;

-- ---------- Quem pode chamar o quê ----------
revoke all on function public.ponto_chave(text), public.ponto_distancia(double precision, double precision, double precision, double precision), public.ponto_sessao(text),
  public.ponto_conferir_local(uuid, text, double precision, double precision, double precision), public.ponto_jornada_aberta(uuid), public.ponto_exigir_diretoria(),
  public.ponto_sinais_gps(uuid, double precision, double precision, double precision, jsonb),
  public.ponto_listar_colaboradores(), public.ponto_salvar_colaborador(uuid, text, text, text, uuid, boolean), public.ponto_consultar(date, date, uuid), public.ponto_foto(bigint)
  from public, anon, authenticated;
grant execute on function public.ponto_listar_colaboradores(), public.ponto_salvar_colaborador(uuid, text, text, text, uuid, boolean), public.ponto_consultar(date, date, uuid), public.ponto_foto(bigint) to authenticated;
grant execute on function public.ponto_entrar(text, text), public.ponto_sair(text), public.ponto_situacao(text),
  public.ponto_checar(text, text, double precision, double precision, double precision),
  public.ponto_registrar(text, text, double precision, double precision, double precision, text, text, jsonb) to anon, authenticated;

notify pgrst, 'reload schema';
select 'Pronto! O banco do ponto está criado.' as resultado;
