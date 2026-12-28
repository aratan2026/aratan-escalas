-- ============================================================
-- ARATAN · Leitura diária obrigatória de POPs · projeto Supabase "Aratan Pops"
-- Rode no Supabase: SQL Editor > New query > cole tudo > Run.
-- Pode rodar de novo sem perder dados. Precisa do supabase-ponto.sql já rodado
-- (usa o mesmo login do colaborador).
-- Um POP por dia, escolhido pelo servidor, sem repetir até ler todos; depois começa outro ciclo.
-- O ciente é gravado com a hora do servidor e não pode ser alterado nem apagado pelo app.
-- ============================================================
create extension if not exists pgcrypto with schema extensions;

-- ---------- Tabelas ----------
-- Cada texto liberado pela diretoria vira uma versão. O ciente aponta para a versão exata que foi lida.
create table if not exists public.leitura_versoes (
  id bigint generated always as identity primary key,
  code text not null,
  versao int not null,
  titulo text not null,
  conteudo jsonb not null,
  hash text not null,                          -- impressão digital (SHA-256) do texto
  ordem int not null default 0,
  vigente boolean not null default true,
  liberado_em timestamptz not null default now(),
  liberado_por text not null default '',
  unique (code, versao),
  unique (code, hash)
);
create unique index if not exists leitura_uma_vigente on public.leitura_versoes(code) where vigente;

-- POP que o colaborador está devendo agora (um por pessoa). Não leu hoje? Amanhã continua o mesmo.
create table if not exists public.leitura_pendentes (
  colaborador_id uuid primary key references public.ponto_colaboradores(id) on delete cascade,
  versao_id bigint not null references public.leitura_versoes(id),
  ciclo int not null,
  aberto_em timestamptz not null default now()
);

create table if not exists public.leitura_cientes (
  id bigint generated always as identity primary key,
  colaborador_id uuid not null references public.ponto_colaboradores(id),
  nome text not null,                          -- como estava no cadastro no momento do ciente
  usuario text not null,
  condominio text not null,
  versao_id bigint not null references public.leitura_versoes(id),
  code text not null,
  ciclo int not null,
  dia date not null,
  aberto_em timestamptz not null,
  ciente_em timestamptz not null,
  aparelho text not null default '',
  declaracao text not null,
  codigo text not null,                        -- código de verificação do comprovante
  unique (colaborador_id, dia),
  unique (colaborador_id, ciclo, code)
);
create index if not exists leitura_cientes_dia_idx on public.leitura_cientes(dia);

-- ---------- Segurança: ninguém acessa as tabelas direto ----------
alter table public.leitura_versoes   enable row level security;
alter table public.leitura_pendentes enable row level security;
alter table public.leitura_cientes   enable row level security;
revoke all on public.leitura_versoes, public.leitura_pendentes, public.leitura_cientes from public, anon, authenticated;

-- ---------- Provas não mudam ----------
create or replace function public.leitura_travar() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_table_name = 'leitura_versoes' and tg_op = 'UPDATE' then
    if (new.code, new.versao, new.titulo, new.conteudo, new.hash, new.liberado_em, new.liberado_por) is not distinct from
       (old.code, old.versao, old.titulo, old.conteudo, old.hash, old.liberado_em, old.liberado_por) then return new; end if;
  end if;
  raise exception 'Registro de leitura não pode ser alterado nem apagado.';
end $$;
create or replace trigger leitura_cientes_travar before update or delete on public.leitura_cientes for each row execute function public.leitura_travar();
create or replace trigger leitura_cientes_truncar before truncate on public.leitura_cientes for each statement execute function public.leitura_travar();
create or replace trigger leitura_versoes_travar before update or delete on public.leitura_versoes for each row execute function public.leitura_travar();

-- ---------- Funções internas ----------
create or replace function public.leitura_hoje() returns date
language sql stable set search_path = public as $$ select (now() at time zone 'America/Sao_Paulo')::date; $$;

-- Tempo mínimo na tela antes do ciente: entre 45 segundos e 2 minutos e meio, conforme o tamanho do POP.
create or replace function public.leitura_minimo(p jsonb) returns int
language sql immutable set search_path = public as $$ select greatest(45, least(150, length(p::text) / 40)); $$;

create or replace function public.leitura_codigo(r public.leitura_cientes) returns text
language sql stable set search_path = public, extensions as $$
  select upper(encode(digest(concat_ws('|', r.colaborador_id, r.nome, r.usuario, r.condominio, r.code, (select hash from public.leitura_versoes where id = r.versao_id),
    r.ciclo, to_char(r.dia, 'YYYY-MM-DD'), extract(epoch from r.aberto_em), extract(epoch from r.ciente_em), r.aparelho, r.declaracao), 'sha256'), 'hex'));
$$;

-- Ciclo atual da pessoa: só avança quando ela leu todos os POPs em vigor.
create or replace function public.leitura_ciclo(p_colab uuid) returns int
language sql stable security definer set search_path = public as $$
  with m as (select max(ciclo) c from public.leitura_cientes where colaborador_id = p_colab)
  select case when c is null then 1
    when exists (select 1 from public.leitura_versoes v where v.vigente and not exists (select 1 from public.leitura_cientes x where x.colaborador_id = p_colab and x.ciclo = m.c and x.code = v.code)) then c
    else c + 1 end from m;
$$;

-- ---------- Colaborador ----------
create or replace function public.leitura_situacao(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_id uuid := public.ponto_sessao(p_token); v_c int; v_total int; v_lidos int; v_hoje jsonb;
begin
  if v_id is null then return jsonb_build_object('ok', false, 'erro', 'sessao'); end if;
  select count(*) into v_total from public.leitura_versoes where vigente;
  select jsonb_build_object('id', x.id, 'code', x.code, 'titulo', v.titulo, 'ciente_em', x.ciente_em, 'ciclo', x.ciclo, 'codigo', x.codigo) into v_hoje
    from public.leitura_cientes x join public.leitura_versoes v on v.id = x.versao_id where x.colaborador_id = v_id and x.dia = public.leitura_hoje();
  v_c := coalesce((v_hoje->>'ciclo')::int, public.leitura_ciclo(v_id));
  select count(*) into v_lidos from public.leitura_cientes x where x.colaborador_id = v_id and x.ciclo = v_c and exists (select 1 from public.leitura_versoes v where v.vigente and v.code = x.code);
  return jsonb_build_object('ok', true, 'nome', (select nome from public.ponto_colaboradores where id = v_id),
    'ativo', v_total > 0, 'pendente', v_total > 0 and v_hoje is null, 'hoje', v_hoje, 'ciclo', v_c, 'lidos', v_lidos, 'total', v_total,
    'historico', coalesce((select jsonb_agg(h.j order by h.id desc) from (select x.id, jsonb_build_object('code', x.code, 'titulo', v.titulo, 'ciente_em', x.ciente_em, 'ciclo', x.ciclo) j
      from public.leitura_cientes x join public.leitura_versoes v on v.id = x.versao_id where x.colaborador_id = v_id order by x.id desc limit 60) h), '[]'::jsonb));
end $$;

-- POPs que os colegas do mesmo condomínio já leram ou abriram hoje. Serve para cada um ter um POP diferente no dia.
create or replace function public.leitura_dos_colegas(p_colab uuid) returns text[]
language sql stable security definer set search_path = public as $$
  with c as (select o.id from public.ponto_colaboradores o join public.ponto_colaboradores e on e.id = p_colab and o.condominio_id = e.condominio_id where o.id <> p_colab and o.ativo)
  select coalesce(array_agg(z.code), '{}') from (
    select x.code from public.leitura_cientes x where x.dia = public.leitura_hoje() and x.colaborador_id in (select id from c)
    union select v.code from public.leitura_pendentes p join public.leitura_versoes v on v.id = p.versao_id
      where (p.aberto_em at time zone 'America/Sao_Paulo')::date = public.leitura_hoje() and p.colaborador_id in (select id from c)) z;
$$;

-- Abre o POP do dia, entre os que faltam no ciclo da pessoa. Ordem de escolha: um que nenhum colega do condomínio tenha hoje;
-- depois os nunca lidos ou com texto novo; depois o seguinte ao último que ela leu, em roda. Se só sobrar um repetido, repete
-- (a provinha então sorteia perguntas diferentes).
create or replace function public.leitura_abrir(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := public.ponto_sessao(p_token); v_ciclo int; v public.leitura_versoes; v_code text; v_ord int; v_tot int; v_hoje boolean; v_col text[]; v_ult int; v_max int;
begin
  if v_id is null then return jsonb_build_object('ok', false, 'erro', 'sessao'); end if;
  perform pg_advisory_xact_lock(hashtext('leitura:' || condominio_id::text)) from public.ponto_colaboradores where id = v_id;   -- colegas abrindo juntos não pegam o mesmo POP
  perform 1 from public.ponto_colaboradores where id = v_id for update;
  if exists (select 1 from public.leitura_cientes where colaborador_id = v_id and dia = public.leitura_hoje()) then return jsonb_build_object('ok', true, 'feito', true); end if;
  v_ciclo := public.leitura_ciclo(v_id); v_col := public.leitura_dos_colegas(v_id);
  -- Continua o mesmo POP que ficou pendente (no texto em vigor hoje), a não ser que um colega já esteja com ele hoje.
  select a.code, (p.aberto_em at time zone 'America/Sao_Paulo')::date = public.leitura_hoje() into v_code, v_hoje
    from public.leitura_pendentes p join public.leitura_versoes a on a.id = p.versao_id where p.colaborador_id = v_id;
  select n.* into v from public.leitura_versoes n where n.vigente and n.code = v_code and (v_hoje or n.code <> all (v_col))
    and not exists (select 1 from public.leitura_cientes x where x.colaborador_id = v_id and x.ciclo = v_ciclo and x.code = n.code);
  if v.id is null then
    select max(ordem) into v_max from public.leitura_versoes where vigente;
    select n.ordem into v_ult from public.leitura_cientes x join public.leitura_versoes n on n.code = x.code and n.vigente where x.colaborador_id = v_id order by x.id desc limit 1;
    select n.* into v from public.leitura_versoes n
      left join lateral (select x.versao_id from public.leitura_cientes x where x.colaborador_id = v_id and x.code = n.code order by x.id desc limit 1) u on true
      where n.vigente and not exists (select 1 from public.leitura_cientes x where x.colaborador_id = v_id and x.ciclo = v_ciclo and x.code = n.code)
      order by (n.code = any (v_col)), (u.versao_id is null or u.versao_id <> n.id) desc,
        mod(n.ordem - coalesce(v_ult, 0) - 1 + 2 * (v_max + 1), v_max + 1), n.code limit 1;
  end if;
  if v.id is null then return jsonb_build_object('ok', false, 'erro', 'vazio', 'mensagem', 'A diretoria ainda não liberou os POPs para leitura.'); end if;
  insert into public.leitura_pendentes (colaborador_id, versao_id, ciclo, aberto_em) values (v_id, v.id, v_ciclo, now())
    on conflict (colaborador_id) do update set versao_id = excluded.versao_id, ciclo = excluded.ciclo, aberto_em = excluded.aberto_em;
  select count(*) into v_tot from public.leitura_versoes where vigente;
  select count(*) + 1 into v_ord from public.leitura_cientes x where x.colaborador_id = v_id and x.ciclo = v_ciclo and exists (select 1 from public.leitura_versoes n where n.vigente and n.code = x.code);
  return jsonb_build_object('ok', true, 'versao_id', v.id, 'versao', v.versao, 'liberado_em', v.liberado_em, 'conteudo', v.conteudo,
    'ciclo', v_ciclo, 'posicao', v_ord, 'total', v_tot, 'minimo', public.leitura_minimo(v.conteudo));
end $$;

create or replace function public.leitura_ciente(p_token text, p_versao bigint, p_aparelho text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := public.ponto_sessao(p_token); r public.leitura_cientes; p public.leitura_pendentes; v public.leitura_versoes; v_falta int;
begin
  if v_id is null then return jsonb_build_object('ok', false, 'erro', 'sessao'); end if;
  perform 1 from public.ponto_colaboradores where id = v_id for update;   -- dois toques seguidos não duplicam
  if exists (select 1 from public.leitura_cientes where colaborador_id = v_id and dia = public.leitura_hoje()) then return jsonb_build_object('ok', true, 'repetido', true); end if;
  select * into p from public.leitura_pendentes where colaborador_id = v_id;
  select * into v from public.leitura_versoes where id = p.versao_id and vigente;
  if v.id is null or v.id is distinct from p_versao then return jsonb_build_object('ok', false, 'erro', 'mudou', 'mensagem', 'O texto deste POP foi atualizado. Leia a versão nova.'); end if;
  v_falta := ceil(public.leitura_minimo(v.conteudo) - extract(epoch from now() - p.aberto_em));
  if v_falta > 0 then return jsonb_build_object('ok', false, 'erro', 'cedo', 'faltam', v_falta, 'mensagem', 'Leia o POP com calma até o fim antes de dar o ciente.'); end if;
  select c.id, c.nome, c.usuario, co.nome into r.colaborador_id, r.nome, r.usuario, r.condominio from public.ponto_colaboradores c join public.condominios co on co.id = c.condominio_id where c.id = v_id;
  r.versao_id := v.id; r.code := v.code; r.ciclo := p.ciclo; r.dia := public.leitura_hoje(); r.aberto_em := p.aberto_em; r.ciente_em := now(); r.aparelho := left(coalesce(p_aparelho, ''), 60);
  r.declaracao := 'Declaro que li o ' || v.code || ' (' || v.titulo || '), versão ' || v.versao || ', que fui orientado sobre este procedimento e que devo segui-lo no meu trabalho. Se tiver dúvida, vou procurar a Gerência e Supervisão.';
  r.codigo := public.leitura_codigo(r);
  insert into public.leitura_cientes (colaborador_id, nome, usuario, condominio, versao_id, code, ciclo, dia, aberto_em, ciente_em, aparelho, declaracao, codigo)
  values (r.colaborador_id, r.nome, r.usuario, r.condominio, r.versao_id, r.code, r.ciclo, r.dia, r.aberto_em, r.ciente_em, r.aparelho, r.declaracao, r.codigo) returning id into r.id;
  delete from public.leitura_pendentes where colaborador_id = v_id;
  return jsonb_build_object('ok', true, 'id', r.id, 'ciente_em', r.ciente_em, 'codigo', r.codigo);
end $$;

-- ---------- Leitura sem internet ----------
-- Os próximos POPs da pessoa, para ficarem guardados no celular. Só consulta: não abre leitura nem reserva POP. O que já está aberto vem primeiro.
create or replace function public.leitura_guardar(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_id uuid := public.ponto_sessao(p_token); v_ciclo int; v_col text[]; v_ult int; v_max int; v_tot int; v_lidos int; v_pend text;
begin
  if v_id is null then return jsonb_build_object('ok', false, 'erro', 'sessao'); end if;
  v_ciclo := public.leitura_ciclo(v_id); v_col := public.leitura_dos_colegas(v_id);
  select count(*), max(ordem) into v_tot, v_max from public.leitura_versoes where vigente;
  select count(*) into v_lidos from public.leitura_cientes x where x.colaborador_id = v_id and x.ciclo = v_ciclo and exists (select 1 from public.leitura_versoes n where n.vigente and n.code = x.code);
  select a.code into v_pend from public.leitura_pendentes p join public.leitura_versoes a on a.id = p.versao_id where p.colaborador_id = v_id;
  select n.ordem into v_ult from public.leitura_cientes x join public.leitura_versoes n on n.code = x.code and n.vigente where x.colaborador_id = v_id order by x.id desc limit 1;
  return jsonb_build_object('ok', true, 'itens', coalesce((select jsonb_agg(jsonb_build_object('ok', true, 'versao_id', q.id, 'versao', q.versao, 'liberado_em', q.liberado_em, 'conteudo', q.conteudo,
      'ciclo', v_ciclo, 'posicao', v_lidos + q.pos, 'total', v_tot, 'minimo', public.leitura_minimo(q.conteudo)) order by q.pos) from (
    select n.*, row_number() over (order by (n.code is not distinct from v_pend) desc, (n.code = any (v_col)), (u.versao_id is null or u.versao_id <> n.id) desc,
        mod(n.ordem - coalesce(v_ult, 0) - 1 + 2 * (v_max + 1), v_max + 1), n.code) pos
      from public.leitura_versoes n left join lateral (select x.versao_id from public.leitura_cientes x where x.colaborador_id = v_id and x.code = n.code order by x.id desc limit 1) u on true
      where n.vigente and not exists (select 1 from public.leitura_cientes x where x.colaborador_id = v_id and x.ciclo = v_ciclo and x.code = n.code) order by pos limit 5) q), '[]'::jsonb));
end $$;

-- Ciente dado sem internet, enviado depois. Vale a hora do celular, corrigida pela diferença do relógio dele para o servidor no envio; a declaração diz que foi assim.
-- p_dados: versao, aberto, ciente, aparelho. Repetir o envio não duplica.
create or replace function public.leitura_ciente_offline(p_token text, p_dados jsonb, p_agora timestamptz) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := public.ponto_sessao(p_token); r public.leitura_cientes; v public.leitura_versoes; v_ab timestamptz; v_ci timestamptz;
begin
  if v_id is null then return jsonb_build_object('ok', false, 'erro', 'sessao'); end if;
  begin
    v_ab := (p_dados->>'aberto')::timestamptz + (now() - p_agora); v_ci := least(now(), (p_dados->>'ciente')::timestamptz + (now() - p_agora));
    select * into v from public.leitura_versoes where id = (p_dados->>'versao')::bigint;
  exception when others then v_ci := null;
  end;
  if v.id is null or v_ab is null or v_ci is null or p_dados->>'ciente' is null or p_agora is null or v_ci < now() - interval '30 days' or v_ci < v.liberado_em or extract(epoch from v_ci - v_ab) < public.leitura_minimo(v.conteudo) - 3 then
    return jsonb_build_object('ok', false, 'erro', 'dados'); end if;
  perform 1 from public.ponto_colaboradores where id = v_id for update;
  r.dia := (v_ci at time zone 'America/Sao_Paulo')::date; r.ciclo := public.leitura_ciclo(v_id);
  if exists (select 1 from public.leitura_cientes where colaborador_id = v_id and (dia = r.dia or (ciclo = r.ciclo and code = v.code))) then return jsonb_build_object('ok', true, 'repetido', true); end if;
  select c.id, c.nome, c.usuario, co.nome into r.colaborador_id, r.nome, r.usuario, r.condominio from public.ponto_colaboradores c join public.condominios co on co.id = c.condominio_id where c.id = v_id;
  r.versao_id := v.id; r.code := v.code; r.aberto_em := v_ab; r.ciente_em := v_ci; r.aparelho := left(coalesce(p_dados->>'aparelho', ''), 60);
  r.declaracao := 'Declaro que li o ' || v.code || ' (' || v.titulo || '), versão ' || v.versao || ', que fui orientado sobre este procedimento e que devo segui-lo no meu trabalho. Se tiver dúvida, vou procurar a Gerência e Supervisão. (Ciente dado sem internet, com a hora do celular; recebido pelo sistema em '
    || to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY "às" HH24:MI') || '.)';
  r.codigo := public.leitura_codigo(r);
  insert into public.leitura_cientes (colaborador_id, nome, usuario, condominio, versao_id, code, ciclo, dia, aberto_em, ciente_em, aparelho, declaracao, codigo)
  values (r.colaborador_id, r.nome, r.usuario, r.condominio, r.versao_id, r.code, r.ciclo, r.dia, r.aberto_em, r.ciente_em, r.aparelho, r.declaracao, r.codigo) returning id into r.id;
  delete from public.leitura_pendentes p using public.leitura_versoes a where p.colaborador_id = v_id and a.id = p.versao_id and a.code = v.code;
  return jsonb_build_object('ok', true, 'id', r.id);
end $$;
revoke all on function public.leitura_guardar(text), public.leitura_ciente_offline(text, jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.leitura_guardar(text), public.leitura_ciente_offline(text, jsonb, timestamptz) to anon, authenticated;

-- ---------- Diretoria ----------
-- Compara os POPs do app com os que estão em leitura.
create or replace function public.leitura_estado(p_pops jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.ponto_exigir_diretoria();
  return (with a as (select e->>'code' code, e from jsonb_array_elements(p_pops) e), v as (select * from public.leitura_versoes where vigente)
    select jsonb_build_object('vigentes', (select count(*) from v), 'liberado_em', (select max(liberado_em) from v),
      'novos', coalesce((select jsonb_agg(a.code order by a.code) from a where not exists (select 1 from v where v.code = a.code)), '[]'::jsonb),
      'alterados', coalesce((select jsonb_agg(a.code order by a.code) from a join v on v.code = a.code where v.conteudo <> a.e), '[]'::jsonb),
      'retirados', coalesce((select jsonb_agg(v.code order by v.code) from v where not exists (select 1 from a where a.code = v.code)), '[]'::jsonb)));
end $$;

-- Libera os POPs do app para leitura, na ordem recebida. Texto que mudou vira versão nova; a antiga fica guardada.
create or replace function public.leitura_liberar(p_pops jsonb) returns int
language plpgsql security definer set search_path = public, extensions as $$
declare e jsonb; i int := 0; h text; v_quem text;
begin
  perform public.ponto_exigir_diretoria();
  if jsonb_typeof(p_pops) is distinct from 'array' or jsonb_array_length(p_pops) = 0 then raise exception 'Nenhum POP recebido.'; end if;
  lock table public.leitura_versoes in share row exclusive mode;
  select email into v_quem from auth.users where id = auth.uid();
  update public.leitura_versoes set vigente = false where vigente;
  for e in select x from jsonb_array_elements(p_pops) with ordinality t(x, n) order by n loop
    if coalesce(e->>'code', '') = '' or coalesce(e->>'title', '') = '' then raise exception 'POP sem código ou título.'; end if;
    i := i + 1; h := encode(digest(e::text, 'sha256'), 'hex');
    insert into public.leitura_versoes (code, versao, titulo, conteudo, hash, ordem, liberado_por)
    values (e->>'code', (select coalesce(max(versao), 0) + 1 from public.leitura_versoes where code = e->>'code'), e->>'title', e, h, i, coalesce(v_quem, ''))
    on conflict (code, hash) do update set vigente = true, ordem = excluded.ordem;
  end loop;
  return i;
end $$;

-- Situação de hoje, cientes do período e dias em que a pessoa trabalhou (bateu entrada) e não leu.
create or replace function public.leitura_consultar(p_de date, p_ate date, p_colaborador uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_ini timestamptz; v_tot int;
begin
  perform public.ponto_exigir_diretoria();
  select min(liberado_em) into v_ini from public.leitura_versoes; select count(*) into v_tot from public.leitura_versoes where vigente;
  return jsonb_build_object('total', v_tot,
    'hoje', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'condominio', co.nome, 'ciente_em', x.ciente_em, 'code', x.code, 'ciclo', k.n,
        'lidos', (select count(*) from public.leitura_cientes y where y.colaborador_id = c.id and y.ciclo = k.n and exists (select 1 from public.leitura_versoes v where v.vigente and v.code = y.code)),
        'trabalha', exists (select 1 from public.ponto_registros r where r.colaborador_id = c.id and r.tipo = 'entrada' and (r.momento at time zone 'America/Sao_Paulo')::date = public.leitura_hoje())) order by (x.id is not null), c.nome)
      from public.ponto_colaboradores c join public.condominios co on co.id = c.condominio_id
      left join public.leitura_cientes x on x.colaborador_id = c.id and x.dia = public.leitura_hoje()
      cross join lateral (select coalesce(x.ciclo, public.leitura_ciclo(c.id)) n) k where c.ativo), '[]'::jsonb),
    'cientes', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'nome', x.nome, 'condominio', x.condominio, 'code', x.code, 'titulo', v.titulo, 'versao', v.versao, 'ciclo', x.ciclo, 'dia', x.dia, 'ciente_em', x.ciente_em, 'codigo', x.codigo) order by x.id desc)
      from public.leitura_cientes x join public.leitura_versoes v on v.id = x.versao_id where x.dia between p_de and p_ate and (p_colaborador is null or x.colaborador_id = p_colaborador)), '[]'::jsonb),
    -- Turno da noite: vale o ciente dado até 16 horas depois da entrada.
    'faltas', coalesce((select jsonb_agg(jsonb_build_object('nome', f.nome, 'condominio', f.cond, 'dia', f.dia) order by f.dia desc, f.nome) from (
      select distinct c.id, c.nome, co.nome cond, (r.momento at time zone 'America/Sao_Paulo')::date dia
      from public.ponto_registros r join public.ponto_colaboradores c on c.id = r.colaborador_id join public.condominios co on co.id = r.condominio_id
      where r.tipo = 'entrada' and r.momento >= v_ini and r.momento < now() - interval '16 hours' and (r.momento at time zone 'America/Sao_Paulo')::date between p_de and p_ate
        and (p_colaborador is null or c.id = p_colaborador)
        and not exists (select 1 from public.leitura_cientes x where x.colaborador_id = c.id and (x.dia = (r.momento at time zone 'America/Sao_Paulo')::date or x.ciente_em between r.momento and r.momento + interval '16 hours'))) f), '[]'::jsonb));
end $$;

-- Comprovante de um ciente, com o texto exato que foi lido. "integro" confere se nada mudou desde o ciente.
create or replace function public.leitura_comprovante(p_id bigint) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare r public.leitura_cientes; v public.leitura_versoes;
begin
  perform public.ponto_exigir_diretoria();
  select * into r from public.leitura_cientes where id = p_id;
  if r.id is null then raise exception 'Ciente não encontrado.'; end if;
  select * into v from public.leitura_versoes where id = r.versao_id;
  return to_jsonb(r) || jsonb_build_object('titulo', v.titulo, 'versao', v.versao, 'liberado_em', v.liberado_em, 'liberado_por', v.liberado_por, 'texto_hash', upper(v.hash), 'conteudo', v.conteudo,
    'integro', r.codigo = public.leitura_codigo(r) and v.hash = encode(digest(v.conteudo::text, 'sha256'), 'hex'));
end $$;

-- ---------- Quem pode chamar o quê ----------
revoke all on function public.leitura_travar(), public.leitura_hoje(), public.leitura_minimo(jsonb), public.leitura_codigo(public.leitura_cientes), public.leitura_ciclo(uuid), public.leitura_dos_colegas(uuid),
  public.leitura_situacao(text), public.leitura_abrir(text), public.leitura_ciente(text, bigint, text),
  public.leitura_estado(jsonb), public.leitura_liberar(jsonb), public.leitura_consultar(date, date, uuid), public.leitura_comprovante(bigint) from public, anon, authenticated;
grant execute on function public.leitura_situacao(text), public.leitura_abrir(text), public.leitura_ciente(text, bigint, text) to anon, authenticated;
grant execute on function public.leitura_estado(jsonb), public.leitura_liberar(jsonb), public.leitura_consultar(date, date, uuid), public.leitura_comprovante(bigint) to authenticated;

notify pgrst, 'reload schema';
select 'Pronto! O banco da leitura diária está criado.' as resultado;
