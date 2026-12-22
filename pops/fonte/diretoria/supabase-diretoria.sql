-- ============================================================
-- ARATAN: Assistente de POPs + convenções por condomínio
-- Rode DEPOIS do schema.sql: Supabase > SQL Editor > New query > cole tudo > Run.
-- Pode rodar de novo sem perder dados (é idempotente).
-- ============================================================

-- ---------- Localização do condomínio (para o app saber onde o supervisor está) ----------
alter table public.condominios add column if not exists latitude double precision;
alter table public.condominios add column if not exists longitude double precision;
alter table public.condominios add column if not exists raio_m int not null default 300;

-- ---------- Supervisores e gerentes (login por usuário + PIN) ----------
create table if not exists public.supervisores (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null,
  usuario text not null unique,
  cargo text not null default 'supervisor' check (cargo in ('supervisor','gerente')),
  ativo boolean not null default true,
  tentativas_falhas int not null default 0,
  bloqueado_ate timestamptz,
  criado_em timestamptz not null default now()
);

-- ---------- Documentos: convenção e regimento de cada condomínio + Regulamento Interno da ARATAN ----------
-- tipo 'regulamento' = Regulamento Interno da ARATAN (vale para todos: condominio_id vazio).
create table if not exists public.documentos (
  id uuid primary key default gen_random_uuid(),
  condominio_id uuid references public.condominios(id) on delete cascade,
  tipo text not null check (tipo in ('convencao','regimento','regulamento')),
  nome_arquivo text not null,
  caminho text not null,                 -- arquivo no bucket "documentos"
  paginas int,
  total_trechos int not null default 0,
  enviado_em timestamptz not null default now(),
  unique (condominio_id, tipo),
  check ((tipo = 'regulamento') = (condominio_id is null))
);
create unique index if not exists documentos_um_regulamento on public.documentos(tipo) where condominio_id is null;

-- Artigos já separados na hora do envio: as consultas leem daqui, nunca do PDF.
create table if not exists public.trechos (
  id bigint generated always as identity primary key,
  documento_id uuid not null references public.documentos(id) on delete cascade,
  condominio_id uuid references public.condominios(id) on delete cascade,
  tipo text not null,
  ordem int not null,
  referencia text not null default '',   -- ex.: "Art. 23"
  secao text not null default '',        -- ex.: "CAPÍTULO V – DO USO DAS PARTES COMUNS"
  texto text not null
);
create index if not exists trechos_condominio_idx on public.trechos(condominio_id);

-- ---------- Funções auxiliares ----------
create or replace function public.is_supervisor() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.supervisores where id = auth.uid() and ativo);
$$;

-- ---------- Segurança (RLS) ----------
alter table public.supervisores enable row level security;
alter table public.documentos   enable row level security;
alter table public.trechos      enable row level security;

do $$
declare t text;
begin
  foreach t in array array['supervisores','documentos','trechos'] loop
    execute format('drop policy if exists admin_tudo on public.%I', t);
    execute format('create policy admin_tudo on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;

drop policy if exists sup_ve_si on public.supervisores;
create policy sup_ve_si on public.supervisores for select to authenticated using (id = auth.uid());

drop policy if exists sup_ve_condominios on public.condominios;
create policy sup_ve_condominios on public.condominios for select to authenticated
  using (public.is_supervisor() and ativo);

drop policy if exists sup_ve_documentos on public.documentos;
create policy sup_ve_documentos on public.documentos for select to authenticated using (public.is_supervisor());

drop policy if exists sup_ve_trechos on public.trechos;
create policy sup_ve_trechos on public.trechos for select to authenticated using (public.is_supervisor());

-- ---------- Arquivos (PDF original), bucket privado "documentos" ----------
-- caminho = <condominio_id>/<tipo>.pdf  (regulamento da ARATAN: aratan/regulamento.pdf)
insert into storage.buckets (id, name, public) values ('documentos', 'documentos', false)
on conflict (id) do nothing;

drop policy if exists documentos_admin on storage.objects;
create policy documentos_admin on storage.objects for all to authenticated
  using (bucket_id = 'documentos' and public.is_admin())
  with check (bucket_id = 'documentos' and public.is_admin());

drop policy if exists documentos_sup_ve on storage.objects;
create policy documentos_sup_ve on storage.objects for select to authenticated
  using (bucket_id = 'documentos' and public.is_supervisor());

-- ============================================================
-- Link do GitHub (aratan2026.github.io/aratan-escalas/pops/)
-- A equipe consulta as convenções com um CÓDIGO DA EQUIPE definido pela diretoria.
-- Ninguém lê as tabelas direto: só por estas funções, que conferem o código.
-- ============================================================
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.pops_config (
  id int primary key default 1 check (id = 1),
  codigo_hash text,
  atualizado_em timestamptz not null default now()
);
alter table public.pops_config enable row level security;  -- sem políticas: só as funções abaixo acessam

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
grant execute on function public.pops_condominios(text) to anon, authenticated;
grant execute on function public.pops_trechos(text, uuid) to anon, authenticated;
