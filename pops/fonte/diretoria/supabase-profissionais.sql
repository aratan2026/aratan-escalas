-- ============================================================
-- ARATAN · Profissionais validados (prestadores de serviço) · projeto Supabase "Aratan Pops"
-- Precisa do supabase-ponto.sql já rodado. Pode rodar de novo sem perder dados.
-- Supervisor e gerente leem a lista com o login do ponto (prof_listar); só a diretoria cadastra.
-- Os nomes e telefones ficam só no banco: NUNCA coloque aqui, o repositório é público.
-- ============================================================
create table if not exists public.prof_profissionais (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (btrim(nome) <> ''),
  telefone text not null check (telefone ~ '^(0[0-9]{9,10}|[1-9][0-9]{9,10})$'),   -- só números, com DDD, sem o 55
  telefone2 text check (telefone2 ~ '^(0[0-9]{9,10}|[1-9][0-9]{9,10})$'),
  whatsapp boolean not null default true,                                          -- o WhatsApp é sempre o do primeiro telefone
  servicos text[] not null check (cardinality(servicos) > 0),                      -- como a diretoria escreve; o app agrupa por área
  observacao text not null default '',
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  unique (nome, telefone)
);
alter table public.prof_profissionais enable row level security;
do $$ begin
  create policy admin_tudo on public.prof_profissionais for all to authenticated using (public.is_admin()) with check (public.is_admin());
exception when duplicate_object then null; end $$;
revoke all on public.prof_profissionais from public, anon, authenticated;
grant select, insert, update, delete on public.prof_profissionais to authenticated;

create or replace function public.prof_listar(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_id uuid := public.ponto_sessao(p_token);
begin
  if v_id is null and not public.is_admin() then return jsonb_build_object('ok', false, 'erro', 'sessao'); end if;
  if not public.is_admin() and not exists (select 1 from public.ponto_colaboradores where id = v_id and cargo in ('supervisor', 'gerente')) then
    return jsonb_build_object('ok', false, 'erro', 'cargo');
  end if;
  return jsonb_build_object('ok', true, 'lista', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'telefone', p.telefone, 'telefone2', p.telefone2,
    'whatsapp', p.whatsapp, 'servicos', p.servicos, 'observacao', p.observacao) order by lower(p.nome)) from public.prof_profissionais p where p.ativo), '[]'::jsonb));
end $$;
revoke all on function public.prof_listar(text) from public;
grant execute on function public.prof_listar(text) to anon, authenticated;
