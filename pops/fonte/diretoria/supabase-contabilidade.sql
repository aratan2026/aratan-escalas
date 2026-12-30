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
alter table public.fin_lancamentos add column if not exists reserva boolean not null default false;   -- numa conta a pagar: os aportes já pagos do mesmo projeto só contam no saldo depois que ela for paga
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

-- ---------- Acesso do sócio (só vê; a única ação é enviar o comprovante da própria parte, mais abaixo) ----------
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

-- ---------- Contas de todo mês ----------
-- Cada conta vira, no começo do mês, um gasto previsto e a parte de cada sócio, também prevista (aparece como "Pendente").
-- Sem valor, a conta fica guardada e não lança nada. "gerada_ate" evita repetir: excluir um lançamento do mês não o traz de volta.
create table if not exists public.fin_recorrentes (
  id uuid primary key default gen_random_uuid(),
  descricao text not null check (btrim(descricao) <> ''),
  natureza text not null default 'despesa' check (natureza in ('despesa', 'investimento')),
  categoria text not null default '',
  valor numeric(12,2) check (valor >= 0.01),
  dia int not null default 5 check (dia between 1 and 31),                -- mês mais curto: vale o último dia
  comeca date not null,                                                  -- primeiro mês
  socios uuid[] not null default '{}',                                   -- quem divide em partes iguais; vazio = paga o caixa
  ativa boolean not null default true,
  gerada_ate date,
  criado_em timestamptz not null default now()
);
alter table public.fin_recorrentes enable row level security;
revoke all on public.fin_recorrentes from public, anon, authenticated;
grant select, insert, delete on public.fin_recorrentes to authenticated;
grant update (descricao, natureza, categoria, valor, dia, comeca, socios, ativa) on public.fin_recorrentes to authenticated;
do $$ begin
  create policy admin_tudo on public.fin_recorrentes for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy socio_le on public.fin_recorrentes for select to authenticated using ((select public.fin_leitor()));
exception when duplicate_object then null; end $$;

-- Lança o que falta até o mês atual. O painel chama ao abrir (diretoria ou sócio); quem chama não escolhe nada.
-- A parte de dentro não confere quem chama: só fin_gerar_recorrentes e fin_lembretes_fila usam.
create or replace function public.fin_gerar_recorrentes_interno() returns int
language plpgsql security definer set search_path = '' as $$
declare r public.fin_recorrentes; m date; v_dia date; v_mes text; v_hoje date := date_trunc('month', now() at time zone 'America/Sao_Paulo')::date; n int := 0; q int; i int; v_cent bigint; s uuid[];
begin
  for r in select * from public.fin_recorrentes where coalesce(gerada_ate, '-infinity') < v_hoje and date_trunc('month', comeca)::date <= v_hoje and (valor is not null or not ativa) for update loop
    m := greatest(date_trunc('month', r.comeca)::date, (r.gerada_ate + interval '1 month')::date);
    if r.ativa then
      s := array(select x.id from public.fin_socios x where x.id = any (r.socios) order by x.nome, x.id); q := cardinality(s); v_cent := round(r.valor * 100);
      while m <= v_hoje loop
        v_dia := least(m + r.dia - 1, (m + interval '1 month - 1 day')::date);
        v_mes := (array['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'])[extract(month from m)::int] || '/' || extract(year from m)::int;
        insert into public.fin_lancamentos (data, natureza, descricao, categoria, projeto, valor, pago, observacao) values (v_dia, r.natureza, r.descricao || ', ' || v_mes, r.categoria, r.descricao, r.valor, false, 'Conta de todo mês.');
        for i in 1..q loop   -- os centavos que sobram da divisão ficam com os primeiros
          if v_cent / q + (case when i <= v_cent % q then 1 else 0 end) > 0 then
            insert into public.fin_lancamentos (data, natureza, descricao, projeto, valor, socio_id, pago, observacao)
            values (v_dia, 'aporte', 'Parte de ' || v_mes || ': ' || r.descricao, r.descricao, (v_cent / q + case when i <= v_cent % q then 1 else 0 end) / 100.0, s[i], false, 'Conta de todo mês.');
          end if;
        end loop;
        n := n + 1; m := (m + interval '1 month')::date;
      end loop;
    end if;
    update public.fin_recorrentes set gerada_ate = v_hoje where id = r.id;   -- desligada: os meses parados não voltam depois
  end loop;
  return n;
end $$;
revoke all on function public.fin_gerar_recorrentes_interno() from public, anon, authenticated;
create or replace function public.fin_gerar_recorrentes() returns int
language plpgsql security definer set search_path = '' as $$
begin
  if not (coalesce(public.is_admin(), false) or coalesce(public.fin_leitor(), false)) then raise exception 'Sem acesso.' using errcode = '42501'; end if;
  return public.fin_gerar_recorrentes_interno();
end $$;
revoke all on function public.fin_gerar_recorrentes() from public, anon;
grant execute on function public.fin_gerar_recorrentes() to authenticated;

-- ---------- Comprovante enviado pelo sócio ----------
-- O sócio manda o comprovante da própria parte pendente e ela vira "Pago" na hora. É a única coisa que ele altera, e só por fin_enviar_comprovante.
-- A diretoria é avisada, abre o arquivo e pode desfazer. Este registro fica mesmo se o lançamento for excluído, para o arquivo não se perder.
create table if not exists public.fin_comprovantes (
  id uuid primary key default gen_random_uuid(),
  lancamento_id uuid references public.fin_lancamentos(id) on delete set null,
  socio_id uuid references public.fin_socios(id) on delete set null,
  socio_nome text not null,
  descricao text not null,
  valor numeric(12,2) not null,
  vencimento date not null,                                               -- data que o lançamento tinha antes, para desfazer
  antes text not null default '',                                        -- comprovante que o lançamento tinha antes
  caminho text not null unique,                                          -- arquivo no bucket documentos
  valor_lido boolean not null default false,                             -- o aparelho do sócio achou o valor escrito no comprovante (não prova que o dinheiro caiu)
  enviado_em timestamptz not null default now(),
  visto_em timestamptz,
  desfeito_em timestamptz,
  drive_id text, drive_em timestamptz, drive_marcado boolean not null default false   -- cópia no Google Drive; marcado = nome trocado depois de desfeito
);
create index if not exists fin_comprovantes_lanc on public.fin_comprovantes (lancamento_id);
create index if not exists fin_comprovantes_socio on public.fin_comprovantes (socio_id);
alter table public.fin_comprovantes enable row level security;
revoke all on public.fin_comprovantes from public, anon, authenticated;
grant select on public.fin_comprovantes to authenticated;
do $$ begin
  create policy admin_le on public.fin_comprovantes for select to authenticated using ((select public.is_admin()));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy socio_le_seu on public.fin_comprovantes for select to authenticated using (socio_id = (select a.socio_id from public.fin_acessos a where a.user_id = (select auth.uid())));
exception when duplicate_object then null; end $$;
-- O sócio só grava arquivo novo na pasta dele: não troca nem apaga nada.
do $$ begin
  create policy socio_envia_comprovante on storage.objects for insert to authenticated with check (bucket_id = 'documentos' and (select public.fin_leitor())
    and name ~ ('^financeiro/socio/' || (select auth.uid())::text || '/[0-9a-f-]{36}\.(pdf|jpg|png|webp|heic)$'));
exception when duplicate_object then null; end $$;

create or replace function public.fin_avisar_comprovante(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c record; e public.fin_comprovantes;
begin
  if not exists (select 1 from public.push_aparelhos where ativo) then return; end if;
  select url, segredo into c from public.push_config where id = 1;
  select * into e from public.fin_comprovantes where id = p_id;
  perform net.http_post(url := c.url, body := jsonb_build_object('tag', 'comprovante-' || p_id, 'abrir', 'comprovantes',
      'titulo', split_part(trim(e.socio_nome), ' ', 1) || case when position(' ' in trim(e.socio_nome)) > 0 then ' ' || regexp_replace(trim(e.socio_nome), '^.* ', '') else '' end || ' enviou um comprovante',
      'corpo', e.descricao || case when e.valor_lido then ' · valor encontrado no comprovante' else ' · confira o valor' end),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-aratan-segredo', c.segredo), timeout_milliseconds := 20000);
exception when others then raise warning 'Notificação não enviada: %', sqlerrm;
end $$;

create or replace function public.fin_enviar_comprovante(p_lancamento uuid, p_caminho text, p_valor_lido boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_socio public.fin_socios; l public.fin_lancamentos; n uuid;
begin
  select s.* into v_socio from public.fin_acessos a join public.fin_socios s on s.id = a.socio_id where a.user_id = auth.uid();
  if not found then raise exception 'Sem acesso.' using errcode = '42501'; end if;
  select * into l from public.fin_lancamentos where id = p_lancamento and socio_id = v_socio.id and natureza = 'aporte' and not em_bens for update;
  if not found then raise exception 'Esta parte não é sua.' using errcode = '42501'; end if;
  if l.pago then raise exception 'Esta parte já está paga.' using errcode = 'P0001'; end if;
  if p_caminho is null or p_caminho not like 'financeiro/socio/' || auth.uid() || '/%' or not exists (select 1 from storage.objects where bucket_id = 'documentos' and name = p_caminho) then
    raise exception 'O arquivo não chegou. Envie de novo.' using errcode = 'P0001'; end if;
  insert into public.fin_comprovantes (lancamento_id, socio_id, socio_nome, descricao, valor, vencimento, antes, caminho, valor_lido)
  values (l.id, v_socio.id, v_socio.nome, l.descricao, l.valor, l.data, l.comprovante, p_caminho, coalesce(p_valor_lido, false)) returning id into n;
  update public.fin_lancamentos set pago = true, data = (now() at time zone 'America/Sao_Paulo')::date, comprovante = p_caminho where id = l.id;
  perform public.fin_avisar_comprovante(n);
end $$;

create or replace function public.fin_comprovante_visto(p_id uuid) returns void
language sql security definer set search_path = '' as $$ update public.fin_comprovantes set visto_em = now() where id = p_id and visto_em is null and (select public.is_admin()); $$;
-- Volta a parte para "Pendente", com a data de antes. O arquivo continua guardado.
create or replace function public.fin_comprovante_desfazer(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.fin_comprovantes;
begin
  if public.is_admin() is not true then raise exception 'Sem acesso.' using errcode = '42501'; end if;
  update public.fin_comprovantes set desfeito_em = now(), visto_em = coalesce(visto_em, now()) where id = p_id and desfeito_em is null returning * into c;
  if not found then return; end if;
  update public.fin_lancamentos set pago = false, data = c.vencimento, comprovante = c.antes where id = c.lancamento_id and comprovante = c.caminho;
end $$;
revoke all on function public.fin_avisar_comprovante(uuid) from public, anon, authenticated;
revoke all on function public.fin_enviar_comprovante(uuid, text, boolean), public.fin_comprovante_visto(uuid), public.fin_comprovante_desfazer(uuid) from public, anon;
grant execute on function public.fin_enviar_comprovante(uuid, text, boolean), public.fin_comprovante_visto(uuid), public.fin_comprovante_desfazer(uuid) to authenticated;

-- ---------- Cópia dos comprovantes no Google Drive ----------
-- Um script na conta Google da empresa (comprovantes-drive/script-google.js) busca a fila pela função "comprovantes-drive", com uma chave. Aqui fica só o SHA-256 dela.
-- Enquanto o Drive não confirma, o comprovante continua na fila: nada se perde se o envio falhar.
create table if not exists public.fin_drive (id int primary key default 1 check (id = 1), chave_hash text not null, lida_em timestamptz);
alter table public.fin_drive enable row level security;
revoke all on public.fin_drive from public, anon, authenticated;
create or replace function public.fin_drive_fila(p_chave text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  update public.fin_drive set lida_em = now() where id = 1 and chave_hash = encode(sha256(convert_to(coalesce(p_chave, ''), 'UTF8')), 'hex');
  if not found then return null; end if;
  return coalesce((select jsonb_agg(to_jsonb(x)) from (select id, socio_nome, descricao, valor, caminho, drive_id, (desfeito_em is not null) devolvido, (enviado_em at time zone 'America/Sao_Paulo')::date dia
    from public.fin_comprovantes where drive_id is null or (desfeito_em is not null and not drive_marcado) order by enviado_em limit 20) x), '[]'::jsonb);
end $$;
create or replace function public.fin_drive_feito(p_chave text, p_id uuid, p_drive_id text, p_devolvido boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.fin_drive where id = 1 and chave_hash = encode(sha256(convert_to(coalesce(p_chave, ''), 'UTF8')), 'hex')) then return null; end if;
  update public.fin_comprovantes set drive_id = left(p_drive_id, 100), drive_em = coalesce(drive_em, now()), drive_marcado = coalesce(p_devolvido, false) where id = p_id and btrim(coalesce(p_drive_id, '')) <> '';
  return found;
end $$;
-- Para a diretoria saber se a cópia está ligada: nulo = nunca conectou.
create or replace function public.fin_drive_estado() returns timestamptz
language sql stable security definer set search_path = '' as $$ select lida_em from public.fin_drive where id = 1 and (select public.is_admin()); $$;
revoke all on function public.fin_drive_fila(text), public.fin_drive_feito(text, uuid, text, boolean) from public, anon, authenticated;
revoke all on function public.fin_drive_estado() from public, anon;
grant execute on function public.fin_drive_estado() to authenticated;
do $$ begin grant execute on function public.fin_drive_fila(text), public.fin_drive_feito(text, uuid, text, boolean) to service_role; exception when undefined_object then null; end $$;

-- ---------- Distribuição de lucros ----------
-- Quem recebe, com a porcentagem do lucro e a chave Pix. Só a diretoria lê: o sócio não vê a chave nem a porcentagem de ninguém.
-- Um cadastro de sócio pode ter mais de uma pessoa recebendo. Nomes, porcentagens e chaves ficam só no banco: o repositório é público.
create table if not exists public.fin_recebedores (
  id uuid primary key default gen_random_uuid(),
  socio_id uuid not null references public.fin_socios(id) on delete restrict,
  nome text not null check (btrim(nome) <> ''),
  percentual numeric(6,3) check (percentual between 0 and 100),          -- nulo = ainda não informado
  pix_tipo text not null default '' check (pix_tipo in ('', 'cpf', 'cnpj', 'celular', 'email', 'aleatoria')),
  pix_chave text not null default '' check ((pix_chave = '') = (pix_tipo = '')),
  ordem int not null default 0,
  criado_em timestamptz not null default now()
);
create index if not exists fin_recebedores_socio on public.fin_recebedores (socio_id);
alter table public.fin_recebedores enable row level security;
revoke all on public.fin_recebedores from public, anon, authenticated;
grant select, insert, update on public.fin_recebedores to authenticated;
do $$ begin
  create policy admin_tudo on public.fin_recebedores for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
exception when duplicate_object then null; end $$;
create or replace trigger fin_hist after update or delete on public.fin_recebedores for each row execute function public.fin_guardar_historico();   -- troca de chave Pix fica registrada

-- Pagamento de lucro = retirada com o mês do lucro e quem recebeu.
alter table public.fin_lancamentos add column if not exists lucro_mes date, add column if not exists recebedor_id uuid references public.fin_recebedores(id) on delete restrict;
create index if not exists fin_lancamentos_recebedor on public.fin_lancamentos (recebedor_id);

-- Registra que a diretoria já fez o Pix. A plataforma não transfere dinheiro. p_id vem da tela: repetir o envio não lança duas vezes.
create or replace function public.fin_pagar_lucro(p_id uuid, p_recebedor uuid, p_mes date, p_valor numeric, p_data date, p_comprovante text) returns void
language plpgsql security definer set search_path = '' as $$
declare r record; v_mes text;
begin
  if public.is_admin() is not true then raise exception 'Sem acesso.' using errcode = '42501'; end if;
  select x.*, s.investidor into r from public.fin_recebedores x join public.fin_socios s on s.id = x.socio_id where x.id = p_recebedor;
  if not found then raise exception 'Pessoa não encontrada.' using errcode = 'P0001'; end if;
  if p_data > (now() at time zone 'America/Sao_Paulo')::date then raise exception 'A data do pagamento está no futuro.' using errcode = 'P0001'; end if;
  v_mes := (array['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'])[extract(month from p_mes)::int] || '/' || extract(year from p_mes)::int;
  -- Os sócios leem os lançamentos: quem não é investidor aparece só como diretoria.
  insert into public.fin_lancamentos (id, data, natureza, descricao, categoria, valor, socio_id, pago, comprovante, lucro_mes, recebedor_id)
  values (p_id, p_data, 'retirada', 'Lucro de ' || v_mes || ': ' || case when r.investidor then r.nome else 'diretoria' end, 'Distribuição de lucros', p_valor, r.socio_id, true, coalesce(p_comprovante, ''), date_trunc('month', p_mes)::date, r.id)
  on conflict (id) do nothing;
end $$;
revoke all on function public.fin_pagar_lucro(uuid, uuid, date, numeric, date, text) from public, anon;
grant execute on function public.fin_pagar_lucro(uuid, uuid, date, numeric, date, text) to authenticated;

-- Plano de contas: as categorias de receita, despesa e investimento, que a diretoria pode alterar.
create table if not exists public.fin_categorias (
  id uuid primary key default gen_random_uuid(),
  natureza text not null check (natureza in ('receita', 'despesa', 'investimento')),
  nome text not null check (nome = btrim(nome) and nome <> '' and length(nome) <= 60),
  ativa boolean not null default true,
  criado_em timestamptz not null default now()
);
create unique index if not exists fin_categorias_nome on public.fin_categorias (natureza, lower(nome));
alter table public.fin_categorias enable row level security;
revoke all on public.fin_categorias from public, anon, authenticated;
grant select on public.fin_categorias to authenticated;
grant insert (natureza, nome), update (ativa) on public.fin_categorias to authenticated;   -- o nome muda só pela função, que corrige os lançamentos junto
do $$ begin
  create policy admin_tudo on public.fin_categorias for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy socio_le on public.fin_categorias for select to authenticated using ((select public.fin_leitor()));
exception when duplicate_object then null; end $$;
create or replace trigger fin_hist after update or delete on public.fin_categorias for each row execute function public.fin_guardar_historico();

insert into public.fin_categorias (natureza, nome)
select 'receita', unnest(array['Mensalidade de condomínio', 'Implantação de condomínio', 'Serviço avulso', 'Curso ou treinamento', 'Comissão de parceiro', 'Outras receitas'])
union all select 'despesa', unnest(array['Salários e encargos', 'Pró-labore', 'Impostos e taxas', 'Contador e jurídico', 'Aluguel', 'Energia elétrica', 'Água', 'Telefone', 'Sistemas e internet', 'Combustível', 'Alimentação', 'Material de consumo', 'Marketing', 'Juros e tarifas do banco', 'Outras despesas'])
union all select 'investimento', unnest(array['Uniformes', 'Equipamentos e móveis', 'Sistemas e aplicativos', 'Marca e marketing', 'Abertura da empresa', 'Documentação do veículo', 'Combustível', 'Pedágio', 'Alimentação', 'Treinamento da equipe', 'Outros investimentos'])
on conflict do nothing;
insert into public.fin_categorias (natureza, nome)
select distinct on (natureza, lower(btrim(categoria))) natureza, btrim(categoria) from (select natureza, categoria from public.fin_lancamentos union all select natureza, categoria from public.fin_recorrentes) x
where natureza in ('receita', 'despesa', 'investimento') and btrim(categoria) <> '' and length(btrim(categoria)) <= 60 on conflict do nothing;

-- Categoria escrita à mão entra no plano, e "energia elétrica" vira "Energia elétrica": a mesma conta não se divide em duas.
create or replace function public.fin_categoria_no_plano() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  new.categoria := btrim(new.categoria);
  if new.categoria = '' or length(new.categoria) > 60 or new.natureza not in ('receita', 'despesa', 'investimento') then return new; end if;
  insert into public.fin_categorias (natureza, nome) values (new.natureza, new.categoria) on conflict do nothing;
  select nome into v from public.fin_categorias where natureza = new.natureza and lower(nome) = lower(new.categoria);
  new.categoria := coalesce(v, new.categoria);
  return new;
end $$;
revoke all on function public.fin_categoria_no_plano() from public, anon, authenticated;
create or replace trigger fin_plano before insert or update of natureza, categoria on public.fin_lancamentos for each row execute function public.fin_categoria_no_plano();
create or replace trigger fin_plano before insert or update of natureza, categoria on public.fin_recorrentes for each row execute function public.fin_categoria_no_plano();

create or replace function public.fin_categoria_renomear(p_id uuid, p_nome text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.fin_categorias; v text := btrim(coalesce(p_nome, ''));
begin
  if public.is_admin() is not true then raise exception 'Sem acesso.' using errcode = '42501'; end if;
  if v = '' or length(v) > 60 then raise exception 'Escreva um nome com até 60 letras.' using errcode = 'P0001'; end if;
  select * into r from public.fin_categorias where id = p_id for update;
  if not found then raise exception 'Categoria não encontrada.' using errcode = 'P0001'; end if;
  -- A conta do lucro acha a folha por este nome (ehFolha, em contab-lib.js).
  if r.natureza = 'despesa' and r.nome ~* 'sal[aá]rio|folha' and v !~* 'sal[aá]rio|folha' then raise exception 'Mantenha a palavra "salário" ou "folha": a conta do lucro usa este nome para achar os funcionários.' using errcode = 'P0001'; end if;
  if exists (select 1 from public.fin_categorias where natureza = r.natureza and lower(nome) = lower(v) and id <> r.id) then raise exception 'Já existe uma categoria com este nome.' using errcode = 'P0001'; end if;
  update public.fin_categorias set nome = v where id = r.id;
  update public.fin_lancamentos set categoria = v where natureza = r.natureza and categoria = r.nome;
  update public.fin_recorrentes set categoria = v where natureza = r.natureza and categoria = r.nome;
end $$;
revoke all on function public.fin_categoria_renomear(uuid, text) from public, anon;
grant execute on function public.fin_categoria_renomear(uuid, text) to authenticated;

-- E-mail de contato do sócio. Fica fora de fin_socios porque todos os sócios leem aquela tabela; aqui, cada um lê só o seu. Não é o login: a entrada continua pelo nome.
create table if not exists public.fin_contatos (
  socio_id uuid primary key references public.fin_socios(id) on delete cascade,
  email text not null check (length(email) <= 254 and email = lower(email) and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')
);
alter table public.fin_contatos enable row level security;
revoke all on public.fin_contatos from public, anon, authenticated;
grant select, insert, update, delete on public.fin_contatos to authenticated;
do $$ begin
  create policy admin_tudo on public.fin_contatos for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy socio_le_seu on public.fin_contatos for select to authenticated using (socio_id = (select a.socio_id from public.fin_acessos a where a.user_id = (select auth.uid())));
exception when duplicate_object then null; end $$;

-- ---------- Lembrete de pagamento por e-mail ----------
-- Sai pela conta Google da empresa, no mesmo script que copia os comprovantes (comprovantes-drive). Só vai para quem tem parte pendente e e-mail em fin_contatos.
-- Etapas: 10 e 3 dias antes. Com lembretes_depois, também no dia, no dia seguinte e uma vez por semana, até a parte virar "Pago". Nasce desligado.
alter table public.fin_config add column if not exists lembretes_ligados boolean not null default false, add column if not exists pix_empresa_tipo text not null default '', add column if not exists pix_empresa_chave text not null default '',
  add column if not exists pix_empresa_nome text not null default '', add column if not exists lembretes_depois boolean not null default false;   -- lembretes_depois: também no dia e depois de vencer
do $$ begin
  alter table public.fin_config add constraint fin_config_pix check (pix_empresa_tipo in ('', 'cpf', 'cnpj', 'celular', 'email', 'aleatoria') and (pix_empresa_tipo = '') = (pix_empresa_chave = ''));
exception when duplicate_object then null; end $$;
create table if not exists public.fin_lembretes (
  id uuid primary key default gen_random_uuid(),
  lancamento_id uuid not null references public.fin_lancamentos(id) on delete cascade,
  socio_id uuid not null references public.fin_socios(id) on delete cascade,
  vencimento date not null,          -- mudou o vencimento, os lembretes recomeçam
  etapa text not null,
  email text not null,
  conta text not null,
  valor numeric(12,2) not null,
  reservado_em timestamptz not null default now(),
  tentativas int not null default 1,
  enviado_em timestamptz,
  unique (lancamento_id, vencimento, etapa)
);
create index if not exists fin_lembretes_socio on public.fin_lembretes (socio_id);
alter table public.fin_lembretes enable row level security;
revoke all on public.fin_lembretes from public, anon, authenticated;
grant select on public.fin_lembretes to authenticated;
do $$ begin
  create policy admin_le on public.fin_lembretes for select to authenticated using ((select public.is_admin()));
exception when duplicate_object then null; end $$;

alter table public.fin_drive add column if not exists email_em timestamptz;   -- última vez que o script que manda e-mail conectou
create or replace function public.fin_lembretes_estado() returns timestamptz
language sql stable security definer set search_path = '' as $$ select email_em from public.fin_drive where id = 1 and (select public.is_admin()); $$;
revoke all on function public.fin_lembretes_estado() from public, anon;
grant execute on function public.fin_lembretes_estado() to authenticated;
create or replace function public.fin_lembrete_etapa(p_faltam int, p_depois boolean) returns text
language sql immutable set search_path = '' as $$ select case when p_faltam > 10 then null when p_faltam > 3 then 'D-10' when p_faltam > 0 then 'D-3' when not p_depois then null when p_faltam = 0 then 'dia' else 'venceu-' || (-p_faltam - 1) / 7 end; $$;
-- Separa os lembretes de agora e já marca como reservados: duas chamadas ao mesmo tempo não mandam em dobro. Sem confirmação em 1 hora, tenta de novo, até 3 vezes.
create or replace function public.fin_lembretes_fila(p_chave text, p_agora timestamptz default now()) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.fin_config; v_local timestamp := p_agora at time zone 'America/Sao_Paulo'; v_hoje date := v_local::date; r jsonb;
begin
  update public.fin_drive set email_em = p_agora where id = 1 and chave_hash = encode(sha256(convert_to(coalesce(p_chave, ''), 'UTF8')), 'hex');
  if not found then return null; end if;
  select * into c from public.fin_config where id = 1;
  if not coalesce(c.lembretes_ligados, false) or extract(hour from v_local) not between 8 and 19 then return '[]'::jsonb; end if;
  perform public.fin_gerar_recorrentes_interno();   -- ninguém abriu o painel neste mês: a conta de todo mês entra do mesmo jeito
  with alvo as (
    select l.id, l.socio_id, l.data, l.valor, s.nome, k.email, g.valor total, public.fin_lembrete_etapa(l.data - v_hoje, c.lembretes_depois) etapa,
      case when l.observacao = 'Conta de todo mês.' then coalesce(g.descricao, l.projeto) else coalesce(nullif(l.projeto, ''), l.descricao) end conta
    from public.fin_lancamentos l join public.fin_socios s on s.id = l.socio_id and s.investidor join public.fin_contatos k on k.socio_id = s.id
    left join lateral (select x.valor, x.descricao from public.fin_lancamentos x where x.projeto = l.projeto and l.projeto <> '' and x.data = l.data and x.natureza in ('despesa', 'investimento') order by x.valor desc limit 1) g on true
    where l.natureza = 'aporte' and not l.pago and not l.em_bens and l.data - v_hoje <= 10
  ), novo as (
    insert into public.fin_lembretes as f (lancamento_id, socio_id, vencimento, etapa, email, conta, valor, reservado_em)
    select id, socio_id, data, etapa, email, conta, valor, p_agora from alvo where etapa is not null
    on conflict (lancamento_id, vencimento, etapa) do update set reservado_em = p_agora, tentativas = f.tentativas + 1, email = excluded.email, valor = excluded.valor
      where f.enviado_em is null and f.tentativas < 3 and f.reservado_em < p_agora - interval '1 hour'
    returning f.id, f.lancamento_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'para', a.email, 'nome', a.nome, 'conta', a.conta, 'valor', a.valor, 'total', a.total, 'vence', a.data, 'faltam', a.data - v_hoje, 'pix_tipo', c.pix_empresa_tipo, 'pix_chave', c.pix_empresa_chave, 'pix_nome', c.pix_empresa_nome)), '[]'::jsonb) into r from novo n join alvo a on a.id = n.lancamento_id;
  return r;
end $$;
create or replace function public.fin_lembrete_feito(p_chave text, p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.fin_drive where id = 1 and chave_hash = encode(sha256(convert_to(coalesce(p_chave, ''), 'UTF8')), 'hex')) then return null; end if;
  update public.fin_lembretes set enviado_em = coalesce(enviado_em, now()) where id = p_id; return found;
end $$;
create or replace function public.fin_lembrete_pix(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('pago', l.pago, 'conta', f.conta, 'valor', l.valor, 'vence', l.data, 'pix_chave', c.pix_empresa_chave, 'pix_nome', c.pix_empresa_nome)
  from public.fin_lembretes f join public.fin_lancamentos l on l.id = f.lancamento_id join public.fin_config c on c.id = 1 where f.id = p_id; $$;
revoke all on function public.fin_lembrete_etapa(int, boolean), public.fin_lembrete_pix(uuid), public.fin_lembretes_fila(text, timestamptz), public.fin_lembrete_feito(text, uuid) from public, anon, authenticated;
do $$ begin grant execute on function public.fin_lembrete_pix(uuid), public.fin_lembretes_fila(text, timestamptz), public.fin_lembrete_feito(text, uuid) to service_role; exception when undefined_object then null; end $$;
