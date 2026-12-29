-- Trava das funções do colaborador ("só POPs") e registro do estudo dos POPs. Rode depois de supabase-ponto.sql e supabase-pops-textos.sql. Pode rodar de novo.
-- TRAVAR:    update public.app_config set so_pops = true;
-- DESTRAVAR: update public.app_config set so_pops = false;
-- Não precisa publicar o app: ele pergunta ao banco (app_funcoes) sempre que abre.
create table if not exists public.app_config (id int primary key default 1 check (id = 1), so_pops boolean not null default true);
insert into public.app_config (id) values (1) on conflict (id) do nothing;
alter table public.app_config enable row level security;
revoke all on public.app_config from public, anon, authenticated;

create or replace function public.app_funcoes() returns jsonb
language sql stable security definer set search_path = public as $$ select jsonb_build_object('ok', true, 'so_pops', so_pops) from public.app_config where id = 1 $$;
revoke all on function public.app_funcoes() from public;
grant execute on function public.app_funcoes() to anon, authenticated;

-- Conferência antes de cada pedido à API: com a trava ligada, o banco recusa as funções do colaborador, mesmo de um app antigo ainda aberto.
-- A diretoria (is_admin) não é afetada, mesmo usando também o acesso de um colaborador no mesmo aparelho. ponto_registrar_offline fica de fora de propósito: ponto já guardado num celular nunca se perde.
create or replace function public.app_conferir_pedido() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if substring(current_setting('request.path', true) from '/rpc/([a-z_]+)$') in ('ponto_checar', 'ponto_registrar', 'leitura_situacao', 'leitura_abrir', 'leitura_ciente', 'leitura_guardar',
      'prova_situacao', 'prova_abrir', 'prova_comecar', 'prova_responder', 'prova_corrigir', 'prova_leu', 'prova_saiu', 'prova_ranking', 'prof_listar', 'pops_minhas_regras')
    and (select so_pops from public.app_config where id = 1) and not coalesce(public.is_admin(), false) then
    raise sqlstate 'PT403' using message = 'Esta função está travada pela diretoria por enquanto. O estudo dos POPs continua liberado.';
  end if;
end $$;
revoke all on function public.app_conferir_pedido() from public;
grant execute on function public.app_conferir_pedido() to anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then grant execute on function public.app_conferir_pedido() to service_role; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticator') then alter role authenticator set pgrst.db_pre_request = 'public.app_conferir_pedido'; notify pgrst, 'reload config'; end if;
end $$;

-- ---------- Estudo dos POPs: o que cada colaborador leu até o fim ----------
-- Nome e condomínio ficam gravados como eram no dia, e a leitura continua no histórico se o cadastro for apagado.
create table if not exists public.pops_leituras (
  id bigint generated always as identity primary key,
  chave uuid not null unique,   -- criada no celular: mandar duas vezes não duplica
  colaborador_id uuid references public.ponto_colaboradores (id) on delete set null,
  nome text not null, condominio text not null,
  code text not null, titulo text not null,
  lido_em timestamptz not null, segundos int not null, recebido_em timestamptz not null default now()
);
create index if not exists pops_leituras_lido on public.pops_leituras (lido_em desc);
create index if not exists pops_leituras_colab on public.pops_leituras (colaborador_id, code);
alter table public.pops_leituras enable row level security;
revoke all on public.pops_leituras from public, anon, authenticated;

-- p_dados: chave, code, segundos, lido. p_agora: relógio do celular no envio, para corrigir a hora de quem leu sem internet.
create or replace function public.pops_leitura_registrar(p_token text, p_dados jsonb, p_agora timestamptz) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := public.ponto_sessao(p_token); v_c jsonb; v_chave uuid; v_seg int; v_em timestamptz;
begin
  if v_id is null then return jsonb_build_object('ok', false, 'erro', 'sessao'); end if;
  begin
    v_chave := (p_dados->>'chave')::uuid; v_seg := (p_dados->>'segundos')::int; v_em := least(now(), (p_dados->>'lido')::timestamptz + (now() - p_agora));
  exception when others then return jsonb_build_object('ok', false, 'erro', 'dados'); end;
  select conteudo into v_c from public.pops_textos where code = p_dados->>'code' and code not like '\_%';
  -- 36 = 80% dos 45 segundos, o menor tempo de leitura que o app pede.
  if v_c is null or v_chave is null or p_dados->>'lido' is null or v_em is null or v_em < now() - interval '30 days' or coalesce(v_seg, 0) < greatest(36, least(120, length(v_c::text) / 50)) then
    return jsonb_build_object('ok', false, 'erro', 'dados'); end if;
  insert into public.pops_leituras (chave, colaborador_id, nome, condominio, code, titulo, lido_em, segundos)
    select v_chave, c.id, c.nome, coalesce(co.nome, ''), p_dados->>'code', coalesce(v_c->>'title', ''), v_em, least(v_seg, 86400)
      from public.ponto_colaboradores c left join public.condominios co on co.id = c.condominio_id where c.id = v_id
  on conflict (chave) do nothing;
  return jsonb_build_object('ok', true);
end $$;

-- O que a própria pessoa já leu, para marcar na lista dela.
create or replace function public.pops_leituras_minhas(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_id uuid := public.ponto_sessao(p_token);
begin
  if v_id is null then return jsonb_build_object('ok', false, 'erro', 'sessao'); end if;
  return jsonb_build_object('ok', true, 'lidos', (select coalesce(jsonb_object_agg(code, em), '{}'::jsonb) from (select code, max(lido_em) em from public.pops_leituras where colaborador_id = v_id group by code) x));
end $$;

-- Diretoria: leituras do período e, por pessoa, quantos POPs já leu e quais faltam.
create or replace function public.pops_leituras_consultar(p_de date, p_ate date, p_colaborador uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.ponto_exigir_diretoria();
  return jsonb_build_object('so_pops', (select so_pops from public.app_config where id = 1),
    'total', (select count(*) from public.pops_textos where code not like '\_%'),
    'pessoas', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'condominio', co.nome,
        'lidos', (select coalesce(jsonb_agg(distinct l.code), '[]'::jsonb) from public.pops_leituras l join public.pops_textos t on t.code = l.code where l.colaborador_id = c.id),
        'ultima', (select max(l.lido_em) from public.pops_leituras l where l.colaborador_id = c.id)) order by c.nome), '[]'::jsonb)
      from public.ponto_colaboradores c left join public.condominios co on co.id = c.condominio_id where c.ativo and (p_colaborador is null or c.id = p_colaborador)),
    'leituras', (select coalesce(jsonb_agg(to_jsonb(l) - 'chave' order by l.lido_em desc), '[]'::jsonb) from public.pops_leituras l
      where (l.lido_em at time zone 'America/Sao_Paulo')::date between p_de and p_ate and (p_colaborador is null or l.colaborador_id = p_colaborador)));
end $$;
revoke all on function public.pops_leitura_registrar(text, jsonb, timestamptz), public.pops_leituras_minhas(text), public.pops_leituras_consultar(date, date, uuid) from public, anon, authenticated;
grant execute on function public.pops_leitura_registrar(text, jsonb, timestamptz), public.pops_leituras_minhas(text) to anon, authenticated;
grant execute on function public.pops_leituras_consultar(date, date, uuid) to authenticated;

-- ---------- Diretoria com acesso total ----------
-- Regras de qualquer condomínio no Assistente de POPs, no mesmo formato de pops_minhas_regras.
create or replace function public.pops_regras_diretoria(p_condominio uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.ponto_exigir_diretoria();
  return jsonb_build_object('ok', true,
    'condominios', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome) order by c.nome), '[]'::jsonb) from public.condominios c where c.ativo),
    'condominio', (select jsonb_build_object('id', c.id, 'nome', c.nome, 'docs', (select coalesce(jsonb_agg(d.tipo), '[]'::jsonb) from public.documentos d where d.condominio_id = c.id)) from public.condominios c where c.id = p_condominio and c.ativo),
    'trechos', (select coalesce(jsonb_agg(jsonb_build_object('tipo', t.tipo, 'referencia', t.referencia, 'secao', t.secao, 'texto', t.texto) order by t.tipo, t.ordem), '[]'::jsonb)
      from public.trechos t where t.condominio_id is null or t.condominio_id = p_condominio));
end $$;
revoke all on function public.pops_regras_diretoria(uuid) from public, anon, authenticated;
grant execute on function public.pops_regras_diretoria(uuid) to authenticated;
