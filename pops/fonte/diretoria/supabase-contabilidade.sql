-- ============================================================
-- ARATAN · Contabilidade (controle gerencial) · projeto Supabase "Aratan Pops"
-- Precisa do supabase-pops.sql já rodado (is_admin e condominios). Pode rodar de novo sem perder dados.
-- Só a diretoria escreve; quem lê é a diretoria e o sócio com acesso (fim do arquivo). Valores, nomes de sócios e comprovantes ficam só no banco: NUNCA coloque aqui, o repositório é público.
-- ============================================================
create table if not exists public.fin_socios (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique check (btrim(nome) <> ''),
  observacao text not null default '',
  criado_em timestamptz not null default now()
);
alter table public.fin_socios add column if not exists investidor boolean not null default true;   -- falso = diretor: não aparece nas telas nem no relatório

create table if not exists public.fin_lancamentos (
  id uuid primary key default gen_random_uuid(),
  data date not null,                                             -- dia do pagamento, ou o vencimento quando previsto
  natureza text not null check (natureza in ('receita', 'aporte', 'despesa', 'investimento', 'retirada')),
  descricao text not null check (btrim(descricao) <> ''),
  categoria text not null default '',
  projeto text not null default '',                               -- liga o aporte ao que foi pago com ele ("onde investiu")
  valor numeric(12,2) not null check (valor > 0),                 -- sempre positivo: a natureza diz se entra ou sai
  socio_id uuid references public.fin_socios(id) on delete restrict,
  condominio_id uuid references public.condominios(id) on delete set null,
  em_bens boolean not null default false,                         -- aporte em bens não passa pelo caixa
  pago boolean not null default true,                             -- false = previsto (a pagar ou a receber)
  comprovante text not null default '',                           -- link https ou caminho no bucket documentos (financeiro/...)
  observacao text not null default '',
  criado_em timestamptz not null default now(),
  constraint fin_socio_certo check ((natureza in ('aporte', 'retirada')) = (socio_id is not null)),
  constraint fin_bens_so_aporte check (not em_bens or natureza = 'aporte'),
  constraint fin_comprovante_certo check (comprovante = '' or comprovante ~ '^(https://|financeiro/)')
);
create index if not exists fin_lancamentos_data on public.fin_lancamentos (data);
create index if not exists fin_lancamentos_socio on public.fin_lancamentos (socio_id);
create index if not exists fin_lancamentos_condominio on public.fin_lancamentos (condominio_id);

-- Toda alteração e exclusão fica guardada, com quem fez. Ninguém edita o histórico pelo app.
create table if not exists public.fin_historico (
  id bigint generated always as identity primary key,
  tabela text not null, acao text not null, antes jsonb not null, depois jsonb,
  por uuid, em timestamptz not null default now()
);
create or replace function public.fin_guardar_historico() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and to_jsonb(old) = to_jsonb(new) then return null; end if;
  insert into public.fin_historico (tabela, acao, antes, depois, por)
  values (tg_table_name, case tg_op when 'DELETE' then 'excluiu' else 'alterou' end, to_jsonb(old), case when tg_op = 'UPDATE' then to_jsonb(new) end, auth.uid());
  return null;
end $$;
revoke all on function public.fin_guardar_historico() from public, anon, authenticated;
create or replace trigger fin_hist after update or delete on public.fin_lancamentos for each row execute function public.fin_guardar_historico();
create or replace trigger fin_hist after update or delete on public.fin_socios for each row execute function public.fin_guardar_historico();

alter table public.fin_socios enable row level security;
alter table public.fin_lancamentos enable row level security;
alter table public.fin_historico enable row level security;
do $$ begin
  create policy admin_tudo on public.fin_socios for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy admin_tudo on public.fin_lancamentos for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy admin_le on public.fin_historico for select to authenticated using ((select public.is_admin()));
exception when duplicate_object then null; end $$;
revoke all on public.fin_socios, public.fin_lancamentos, public.fin_historico from public, anon, authenticated;
grant select, insert, update, delete on public.fin_socios, public.fin_lancamentos to authenticated;
grant select on public.fin_historico to authenticated;

-- ---------- Planilha do Google Drive ----------
-- A planilha busca os lançamentos pela função "contabilidade-planilha" (só leitura), com uma chave que fica na própria planilha.
-- Aqui fica só o resumo (SHA-256) da chave. Para trocar: update public.fin_planilha set chave_hash = encode(sha256('nova chave'::bytea), 'hex');
create table if not exists public.fin_planilha (id int primary key default 1 check (id = 1), chave_hash text not null, lida_em timestamptz);
alter table public.fin_planilha enable row level security;
revoke all on public.fin_planilha from public, anon, authenticated;
create or replace function public.fin_ler_planilha(p_chave text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  update public.fin_planilha set lida_em = now() where id = 1 and chave_hash = encode(sha256(convert_to(coalesce(p_chave, ''), 'UTF8')), 'hex');
  if not found then return null; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('data', l.data, 'natureza', l.natureza, 'descricao', l.descricao, 'categoria', l.categoria, 'projeto', l.projeto,
    'valor', l.valor, 'socio', case when s.investidor is false then 'Diretoria' else s.nome end, 'condominio', c.nome, 'em_bens', l.em_bens, 'pago', l.pago, 'comprovante', l.comprovante, 'observacao', l.observacao) order by l.data, l.criado_em, l.id)
    from public.fin_lancamentos l left join public.fin_socios s on s.id = l.socio_id left join public.condominios c on c.id = l.condominio_id
    where not (l.em_bens and s.investidor is false)), '[]'::jsonb);
end $$;
revoke all on function public.fin_ler_planilha(text) from public, anon, authenticated;
do $$ begin grant execute on function public.fin_ler_planilha(text) to service_role; exception when undefined_object then null; end $$;

-- ---------- Acesso do sócio (só para ver) ----------
-- Cada sócio pode ter um login próprio, que lê a contabilidade e nada mais. Quem cria e desliga é a diretoria, pela função "socio-acesso".
-- Sócio com acesso ligado não pode ser excluído: primeiro desligue o acesso.
create table if not exists public.fin_acessos (
  user_id uuid primary key references auth.users(id) on delete cascade,
  socio_id uuid not null unique references public.fin_socios(id) on delete restrict,
  email text not null,
  criado_em timestamptz not null default now()
);
alter table public.fin_acessos enable row level security;
revoke all on public.fin_acessos from public, anon, authenticated;
grant select on public.fin_acessos to authenticated;
do $$ begin grant select, insert, delete on public.fin_acessos to service_role; grant select on public.fin_socios, public.admins to service_role; exception when undefined_object then null; end $$;

create or replace function public.fin_leitor() returns boolean
language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.fin_acessos where user_id = (select auth.uid())); $$;
-- O sócio vê só o nome dos condomínios, sem endereço nem localização.
create or replace function public.fin_condominios() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when public.fin_leitor() then coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'ativo', ativo) order by nome) from public.condominios), '[]'::jsonb) end;
$$;
revoke all on function public.fin_leitor(), public.fin_condominios() from public, anon;
grant execute on function public.fin_leitor(), public.fin_condominios() to authenticated;
do $$ begin
  create policy admin_le on public.fin_acessos for select to authenticated using ((select public.is_admin()));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy socio_le_seu on public.fin_acessos for select to authenticated using (user_id = (select auth.uid()));   -- só a própria linha: a tela mostra "Seu investimento"
exception when duplicate_object then null; end $$;
do $$ begin
  create policy socio_le on public.fin_socios for select to authenticated using ((select public.fin_leitor()));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy socio_le on public.fin_lancamentos for select to authenticated using ((select public.fin_leitor()));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy socio_le_comprovante on storage.objects for select to authenticated using (bucket_id = 'documentos' and name like 'financeiro/%' and (select public.fin_leitor()));
exception when duplicate_object then null; end $$;

-- ---------- Senha padrão e aviso de acesso do sócio ----------
-- A senha padrão é a do primeiro acesso, escolhida pela diretoria na aba Sócios investidores. Só a diretoria lê.
create table if not exists public.fin_config (id int primary key default 1 check (id = 1), senha_padrao text not null default '');
insert into public.fin_config (id) values (1) on conflict do nothing;
alter table public.fin_config enable row level security;
revoke all on public.fin_config from public, anon, authenticated;
grant select, update on public.fin_config to authenticated;
do $$ begin
  create policy admin_tudo on public.fin_config for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
exception when duplicate_object then null; end $$;
alter table public.fin_acessos add column if not exists trocou_em timestamptz;   -- nulo = ainda usa a senha que a diretoria deu

create table if not exists public.fin_entradas (
  id bigint generated always as identity primary key,
  socio_id uuid not null references public.fin_socios(id) on delete cascade,
  aparelho text not null default '',
  em timestamptz not null default now(),
  vista_em timestamptz                                                    -- quando a diretoria viu o aviso
);
create index if not exists fin_entradas_socio on public.fin_entradas (socio_id, em desc);
alter table public.fin_entradas enable row level security;
revoke all on public.fin_entradas from public, anon, authenticated;
grant select on public.fin_entradas to authenticated;
do $$ begin
  create policy admin_le on public.fin_entradas for select to authenticated using ((select public.is_admin()));
exception when duplicate_object then null; end $$;

-- Notificação no celular da diretoria (supabase-notificacoes.sql). Um erro aqui nunca impede o sócio de entrar.
create or replace function public.fin_avisar_entrada(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare c record; e record;
begin
  if not exists (select 1 from public.push_aparelhos where ativo) then return; end if;
  select url, segredo into c from public.push_config where id = 1;
  select regexp_replace(trim(s.nome), '\s+', ' ', 'g') nome, x.em into e from public.fin_entradas x join public.fin_socios s on s.id = x.socio_id where x.id = p_id;
  perform net.http_post(url := c.url, body := jsonb_build_object('tag', 'socio-' || p_id, 'abrir', 'socios',
      'titulo', split_part(e.nome, ' ', 1) || case when position(' ' in e.nome) > 0 then ' ' || regexp_replace(e.nome, '^.* ', '') else '' end || ' abriu a contabilidade',
      'corpo', 'Acesso Sócio Investidor · ' || to_char(e.em at time zone 'America/Sao_Paulo', 'HH24:MI')),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-aratan-segredo', c.segredo), timeout_milliseconds := 20000);
exception when others then raise warning 'Notificação não enviada: %', sqlerrm;
end $$;
-- Celular que já foi da diretoria e agora entrou como sócio: para de receber os avisos.
create or replace function public.fin_sem_avisos(p_endpoint text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.fin_leitor() is true and not public.is_admin() then update public.push_aparelhos set ativo = false where endpoint = p_endpoint; end if;
end $$;

-- O sócio abriu o painel. Aberturas em menos de 30 minutos contam como uma só.
create or replace function public.fin_entrar(p_aparelho text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.fin_acessos; n bigint;
begin
  select * into a from public.fin_acessos where user_id = auth.uid() for update;
  if not found then return null; end if;
  if not exists (select 1 from public.fin_entradas where socio_id = a.socio_id and em > now() - interval '30 minutes') then
    insert into public.fin_entradas (socio_id, aparelho) values (a.socio_id, left(coalesce(p_aparelho, ''), 40)) returning id into n;
    perform public.fin_avisar_entrada(n);
  end if;
  return jsonb_build_object('senha_padrao', a.trocou_em is null);
end $$;
create or replace function public.fin_trocou() returns void
language sql security definer set search_path = '' as $$ update public.fin_acessos set trocou_em = now() where user_id = (select auth.uid()); $$;
create or replace function public.fin_entradas_vistas() returns void
language sql security definer set search_path = '' as $$ update public.fin_entradas set vista_em = now() where vista_em is null and (select public.is_admin()); $$;
revoke all on function public.fin_avisar_entrada(bigint) from public, anon, authenticated;
revoke all on function public.fin_entrar(text), public.fin_sem_avisos(text), public.fin_trocou(), public.fin_entradas_vistas() from public, anon;
grant execute on function public.fin_entrar(text), public.fin_sem_avisos(text), public.fin_trocou(), public.fin_entradas_vistas() to authenticated;

-- ---------- Entrada do sócio pelo nome ----------
-- login = nome como a diretoria escreveu; login_chave = o mesmo nome sem acento e em minúsculas, para comparar (função "socio-acesso").
alter table public.fin_acessos add column if not exists login text not null default '', add column if not exists login_chave text unique;
-- Tentativas de senha por nome: 5 em 15 minutos. Só a função "socio-acesso" usa.
create table if not exists public.fin_tentativas (login text primary key, n int not null default 1, desde timestamptz not null default now());
alter table public.fin_tentativas enable row level security;
revoke all on public.fin_tentativas from public, anon, authenticated;
create or replace function public.fin_tentar(p_login text) returns boolean
language sql security definer set search_path = '' as $$
  insert into public.fin_tentativas as t (login) values (p_login)
  on conflict (login) do update set n = case when t.desde < now() - interval '15 minutes' then 1 else t.n + 1 end, desde = case when t.desde < now() - interval '15 minutes' then now() else t.desde end
  returning n <= 5;
$$;
revoke all on function public.fin_tentar(text) from public, anon, authenticated;
do $$ begin grant select, delete on public.fin_tentativas to service_role; grant execute on function public.fin_tentar(text) to service_role; exception when undefined_object then null; end $$;
