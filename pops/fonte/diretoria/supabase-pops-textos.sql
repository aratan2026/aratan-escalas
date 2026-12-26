-- Texto dos POPs só para quem entrou: colaborador (token do ponto) ou diretoria (is_admin).
-- Rode depois de supabase-pops.sql, supabase-ponto.sql e supabase-leitura.sql. Pode rodar de novo.
-- Este arquivo NÃO traz os textos: o repositório é público. Eles entram direto no banco, uma linha por POP
-- (code = código do POP, conteudo = o POP em JSON) e a linha "_orientacoes" (passos de abordagem e de risco de vida).
create table if not exists public.pops_textos (
  code text primary key,
  conteudo jsonb not null,
  atualizado_em timestamptz not null default now()
);
alter table public.pops_textos enable row level security;
revoke all on public.pops_textos from public, anon, authenticated;

create or replace function public.pops_textos_ler(p_token text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public.ponto_sessao(p_token) is null and not public.is_admin() then
    return jsonb_build_object('ok', false, 'erro', 'sessao', 'mensagem', 'Entre com o seu usuário e senha para ver os POPs.');
  end if;
  return jsonb_build_object('ok', true,
    'pops', (select coalesce(jsonb_agg(conteudo order by code), '[]'::jsonb) from public.pops_textos where code not like '\_%'),
    'orientacoes', (select conteudo from public.pops_textos where code = '_orientacoes'));
end $$;
revoke all on function public.pops_textos_ler(text) from public;
grant execute on function public.pops_textos_ler(text) to anon, authenticated;

-- Primeira carga: os textos que a diretoria já liberou para leitura.
insert into public.pops_textos (code, conteudo) select code, conteudo from public.leitura_versoes where vigente on conflict (code) do nothing;
