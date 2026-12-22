-- ============================================================
-- ARATAN · Assistente de POPs (link do GitHub) · projeto Supabase "Aratan Pops"
-- Banco próprio do app de POPs (não depende do Registro).
-- Rode no Supabase: SQL Editor > New query > cole tudo > Run. Pode rodar de novo sem perder dados.
-- ============================================================
create extension if not exists pgcrypto with schema extensions;

-- ---------- Condomínios (cadastrados pela diretoria no painel) ----------
create table if not exists public.condominios (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  endereco text,
  ativo boolean not null default true,
  latitude double precision,
  longitude double precision,
  raio_m int not null default 300 check (raio_m between 50 and 3000),
  criado_em timestamptz not null default now()
);

-- ---------- Diretoria: só quem está nesta tabela entra no painel ----------
-- Ninguém se cadastra sozinho: o usuário é criado em Authentication e incluído aqui por SQL.
create table if not exists public.admins (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null default '',
  criado_em timestamptz not null default now()
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where id = auth.uid());
$$;

-- ---------- Documentos e artigos ----------
create table if not exists public.documentos (
  id uuid primary key default gen_random_uuid(),
  condominio_id uuid references public.condominios(id) on delete cascade,
  tipo text not null check (tipo in ('convencao','regimento','regulamento')),
  nome_arquivo text not null,
  caminho text not null,
  paginas int,
  total_trechos int not null default 0,
  enviado_em timestamptz not null default now(),
  unique (condominio_id, tipo),
  check ((tipo = 'regulamento') = (condominio_id is null))
);
create unique index if not exists documentos_um_regulamento on public.documentos(tipo) where condominio_id is null;

create table if not exists public.trechos (
  id bigint generated always as identity primary key,
  documento_id uuid not null references public.documentos(id) on delete cascade,
  condominio_id uuid references public.condominios(id) on delete cascade,
  tipo text not null,
  ordem int not null,
  referencia text not null default '',
  secao text not null default '',
  texto text not null
);
create index if not exists trechos_condominio_idx on public.trechos(condominio_id);

-- ---------- Segurança (RLS): só a diretoria lê e grava as tabelas ----------
alter table public.condominios enable row level security;
alter table public.admins      enable row level security;
alter table public.documentos  enable row level security;
alter table public.trechos     enable row level security;

do $$
declare t text;
begin
  foreach t in array array['condominios','documentos','trechos','admins'] loop
    execute format('drop policy if exists admin_tudo on public.%I', t);
    execute format('create policy admin_tudo on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;
drop policy if exists admin_ve_si on public.admins;
create policy admin_ve_si on public.admins for select to authenticated using (id = auth.uid());

revoke all on public.condominios, public.admins, public.documentos, public.trechos from anon;
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.condominios, public.documentos, public.trechos to authenticated;
grant select on public.admins to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function public.is_admin() to authenticated;

-- ---------- Arquivos (PDF original), bucket privado "documentos" ----------
insert into storage.buckets (id, name, public) values ('documentos', 'documentos', false)
on conflict (id) do nothing;
drop policy if exists documentos_admin on storage.objects;
create policy documentos_admin on storage.objects for all to authenticated
  using (bucket_id = 'documentos' and public.is_admin())
  with check (bucket_id = 'documentos' and public.is_admin());

-- ============================================================
-- Código da equipe e consultas da equipe (link do GitHub)
-- A equipe consulta as convenções com um CÓDIGO DA EQUIPE definido pela diretoria.
-- Ninguém lê as tabelas direto: só por estas funções, que conferem o código.
-- ============================================================

create table if not exists public.pops_config (
  id int primary key default 1 check (id = 1),
  codigo_hash text,
  atualizado_em timestamptz not null default now()
);
alter table public.pops_config enable row level security;  -- sem políticas: só as funções abaixo acessam
revoke all on public.pops_config from anon, authenticated;

create or replace function public.pops_definir_codigo(p_codigo text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.is_admin() then raise exception 'Somente a diretoria pode definir o código.'; end if;
  if length(trim(coalesce(p_codigo, ''))) < 6 then raise exception 'O código precisa ter pelo menos 6 caracteres.'; end if;
  insert into public.pops_config (id, codigo_hash, atualizado_em)
  values (1, crypt(upper(trim(p_codigo)), gen_salt('bf', 8)), now())
  on conflict (id) do update set codigo_hash = excluded.codigo_hash, atualizado_em = now();
end $$;

create or replace function public.pops_codigo_definido() returns timestamptz
language sql stable security definer set search_path = public as $$
  select atualizado_em from public.pops_config where id = 1 and codigo_hash is not null and public.is_admin();
$$;

create or replace function public.pops_codigo_ok(p_codigo text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from public.pops_config
                 where id = 1 and codigo_hash is not null
                   and codigo_hash = crypt(upper(trim(coalesce(p_codigo, ''))), codigo_hash));
$$;

-- Lista os condomínios ativos com a localização (para o app reconhecer pelo GPS).
create or replace function public.pops_condominios(p_codigo text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.pops_codigo_ok(p_codigo) then raise exception 'Código da equipe inválido.' using errcode = '28000'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'latitude', c.latitude, 'longitude', c.longitude,
             'raio_m', c.raio_m, 'docs', (select coalesce(jsonb_agg(d.tipo), '[]'::jsonb) from public.documentos d where d.condominio_id = c.id))
             order by c.nome)
    from public.condominios c where c.ativo), '[]'::jsonb);
end $$;

-- Artigos da convenção e do regimento do condomínio + Regulamento Interno da ARATAN.
create or replace function public.pops_trechos(p_codigo text, p_condominio uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.pops_codigo_ok(p_codigo) then raise exception 'Código da equipe inválido.' using errcode = '28000'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('tipo', t.tipo, 'referencia', t.referencia, 'secao', t.secao, 'texto', t.texto) order by t.tipo, t.ordem)
    from public.trechos t
    where (p_condominio is not null and t.condominio_id = p_condominio) or t.condominio_id is null), '[]'::jsonb);
end $$;

revoke all on function public.pops_codigo_ok(text) from public, anon, authenticated;
revoke all on function public.pops_definir_codigo(text) from public, anon;
grant execute on function public.pops_definir_codigo(text) to authenticated;
grant execute on function public.pops_codigo_definido() to authenticated;
grant execute on function public.pops_condominios(text) to authenticated;
grant execute on function public.pops_trechos(text, uuid) to authenticated;
-- O código da equipe só vale enquanto o login do colaborador (supabase-pops-login.sql) não foi ativado.
do $$ begin
  if to_regprocedure('public.pops_minhas_regras(text)') is null then
    grant execute on function public.pops_condominios(text) to anon;
    grant execute on function public.pops_trechos(text, uuid) to anon;
  else
    revoke execute on function public.pops_condominios(text) from public, anon;
    revoke execute on function public.pops_trechos(text, uuid) from public, anon;
  end if;
end $$;
