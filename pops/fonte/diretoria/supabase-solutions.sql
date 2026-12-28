-- ============================================================
-- ARATAN · Aratan Solutions (diagnóstico do condomínio e relatório ao síndico) · projeto Supabase "Aratan Pops"
-- Precisa do supabase-pops.sql já rodado. Pode rodar de novo sem perder dados. Só a diretoria lê e escreve.
-- As perguntas e os dados dos condomínios ficam só no banco: NUNCA coloque aqui, o repositório é público.
-- ============================================================
create table if not exists public.sol_perguntas (
  id uuid primary key default gen_random_uuid(),
  area text not null check (btrim(area) <> ''),
  pergunta text not null check (btrim(pergunta) <> ''),
  ajuda text not null default '',           -- o que observar na visita
  recomendacao text not null default '',    -- texto sugerido no relatório quando a resposta é "Não tem" ou "Em parte"
  ordem int not null default 1000,
  ativa boolean not null default true,      -- falso = guardada, não entra nas visitas novas
  criado_em timestamptz not null default now()
);
create table if not exists public.sol_visitas (
  id uuid primary key default gen_random_uuid(),
  condominio text not null check (btrim(condominio) <> ''),   -- texto livre: o cliente pode não estar no cadastro
  endereco text not null default '',
  sindico text not null default '',
  contato text not null default '',
  responsavel text not null default '',     -- quem da ARATAN fez a visita
  data_visita date not null default current_date,
  resumo text not null default '',
  conclusao text not null default '',
  -- cópia das perguntas com as respostas: mudar a lista padrão não altera um relatório já feito
  respostas jsonb not null default '[]' check (jsonb_typeof(respostas) = 'array'),
  concluida_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
do $$ declare t text; begin
  foreach t in array array['sol_perguntas', 'sol_visitas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    begin
      execute format('create policy admin_tudo on public.%I for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))', t);
    exception when duplicate_object then null; end;
  end loop;
end $$;
-- 27/12/2026: o relatório do síndico mostra o risco; a recomendação (como resolver) fica só com a diretoria, menos no que é urgente ou de segurança.
alter table public.sol_perguntas add column if not exists risco text not null default '';
alter table public.sol_perguntas add column if not exists seguranca boolean not null default false;
-- Textos do relatório: título curto do ponto e a próxima etapa, sem o passo a passo.
alter table public.sol_perguntas add column if not exists titulo text not null default '';
alter table public.sol_perguntas add column if not exists proxima text not null default '';
-- Quem assina o relatório. Os nomes ficam só no banco. imagem = caminho da assinatura escaneada no bucket documentos; vazia, o nome sai em letra cursiva.
create table if not exists public.sol_responsaveis (
  id int generated always as identity primary key,
  nome text not null unique check (btrim(nome) <> ''),
  imagem text not null default ''
);
alter table public.sol_responsaveis enable row level security;
revoke all on public.sol_responsaveis from public, anon, authenticated;
grant select, insert, update, delete on public.sol_responsaveis to authenticated;
do $$ begin
  create policy admin_tudo on public.sol_responsaveis for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
exception when duplicate_object then null; end $$;
-- Letra cursiva de cada assinatura.
alter table public.sol_responsaveis add column if not exists letra text not null default 'Alex Brush' check (letra in ('Alex Brush', 'Sacramento'));
-- Respostas da pergunta: padrao (Tem / Não tem), impressao (Boa / Regular / Ruim) ou portaria (Orgânica / Terceirizada, só informação).
alter table public.sol_perguntas add column if not exists tipo text not null default 'padrao' check (tipo in ('padrao', 'impressao', 'portaria'));
-- Fotos de melhorias a fazer no condomínio: lista de { foto, texto }. A foto fica no bucket documentos, em solutions/<visita>/.
alter table public.sol_visitas add column if not exists melhorias jsonb not null default '[]';
