-- ============================================================
-- ARATAN · Provinha do POP do dia e ranking · projeto Supabase "Aratan Pops"
-- Precisa do supabase-ponto.sql e do supabase-leitura.sql já rodados. Pode rodar de novo sem perder dados.
-- Depois do ciente, o servidor sorteia 5 perguntas do POP que a pessoa leu, corrige e soma os pontos.
-- O gabarito fica só no banco: as perguntas NÃO entram neste repositório, que é público.
-- ============================================================

-- ---------- Tabelas ----------
create table if not exists public.prova_perguntas (
  id bigint generated always as identity primary key,
  code text not null,
  pergunta text not null,
  certa text not null,
  erradas text[] not null check (cardinality(erradas) = 3),
  explicacao text not null default '',
  ativa boolean not null default true,
  texto_hash text,                             -- texto do POP para o qual a pergunta foi conferida
  unique (code, pergunta)
);

-- Uma provinha por ciente. Guarda as perguntas como foram mostradas, para o resultado não mudar se a pergunta for editada.
create table if not exists public.prova_provas (
  id bigint generated always as identity primary key,
  ciente_id bigint not null unique references public.leitura_cientes(id),
  colaborador_id uuid not null references public.ponto_colaboradores(id),
  condominio_id uuid not null references public.condominios(id),
  code text not null,
  questoes jsonb not null,                     -- [{id, pergunta, opcoes, certa, explicacao}]
  respostas jsonb,
  acertos int,
  total int not null,
  pontos int not null default 0,
  aberta_em timestamptz not null default now(),
  corrigida_em timestamptz
);
create index if not exists prova_provas_colab_idx on public.prova_provas(colaborador_id);

alter table public.prova_perguntas enable row level security;
alter table public.prova_provas    enable row level security;
revoke all on public.prova_perguntas, public.prova_provas from public, anon, authenticated;

-- ---------- Nota não muda ----------
create or replace function public.prova_travar() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' and old.corrigida_em is null then return new; end if;
  raise exception 'Provinha corrigida não pode ser alterada nem apagada.';
end $$;
create or replace trigger prova_provas_travar before update or delete on public.prova_provas for each row execute function public.prova_travar();

-- ---------- Funções internas ----------
-- Provinha à espera: a do último ciente, por 12 horas (cobre o turno da noite). Devolve o ciente, ou nada.
create or replace function public.prova_ciente(p_colab uuid) returns public.leitura_cientes
language sql stable security definer set search_path = public as $$
  select u.* from (select * from public.leitura_cientes where colaborador_id = p_colab order by id desc limit 1) u
  where u.ciente_em > now() - interval '12 hours'
    and not exists (select 1 from public.prova_provas p where p.ciente_id = u.id and p.corrigida_em is not null)
    and (exists (select 1 from public.prova_provas p where p.ciente_id = u.id) or (select count(*) from public.prova_perguntas q where q.code = u.code and q.ativa) >= 5);
$$;

-- Pontos somados a partir de um dia (nulo = desde o começo), só de quem está ativo. Vale o dia do POP lido: no máximo uma provinha por dia,
-- mesmo no turno da noite. Empate nos pontos: vale o melhor aproveitamento.
create or replace function public.prova_placar_desde(p_de date) returns table (id uuid, nome text, condominio_id uuid, condominio text, pontos bigint, provas bigint, aproveitamento int, geral bigint, local bigint)
language sql stable security definer set search_path = public as $$
  with s as (select c.id, c.nome, c.condominio_id, co.nome condominio, coalesce(sum(p.pontos), 0) pontos, count(p.id) provas,
      coalesce(round(100.0 * sum(p.acertos) / nullif(sum(p.total), 0)), 0)::int ap
    from public.ponto_colaboradores c join public.condominios co on co.id = c.condominio_id
    left join (public.prova_provas p join public.leitura_cientes l on l.id = p.ciente_id) on p.colaborador_id = c.id and p.corrigida_em is not null and (p_de is null or l.dia >= p_de)
    where c.ativo group by c.id, c.nome, c.condominio_id, co.nome)
  select s.id, s.nome, s.condominio_id, s.condominio, s.pontos, s.provas, s.ap,
    rank() over (order by s.pontos desc, s.ap desc), rank() over (partition by s.condominio_id order by s.pontos desc, s.ap desc) from s;
$$;
create or replace function public.prova_placar() returns table (id uuid, nome text, condominio_id uuid, condominio text, pontos bigint, provas bigint, aproveitamento int, geral bigint, local bigint)
language sql stable security definer set search_path = public as $$ select * from public.prova_placar_desde(null); $$;

-- Os quatro rankings: hoje, semana (começa na segunda), mês e geral. Nos três primeiros só entra quem fez provinha no período.
create or replace function public.prova_rankings(p_eu uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_object_agg(k.nome, coalesce((select jsonb_agg(jsonb_build_object('nome', x.nome, 'condominio', x.condominio, 'pontos', x.pontos, 'provas', x.provas,
      'aproveitamento', x.aproveitamento, 'geral', x.geral, 'eu', x.id is not distinct from p_eu) order by x.geral, x.nome)
      from public.prova_placar_desde(k.de) x where k.de is null or x.provas > 0), '[]'::jsonb))
  from (values ('hoje', public.leitura_hoje()), ('semana', date_trunc('week', public.leitura_hoje())::date), ('mes', date_trunc('month', public.leitura_hoje())::date), ('geral', null)) k(nome, de);
$$;

create or replace function public.prova_resultado(p public.prova_provas) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('prova', p.id, 'code', p.code, 'acertos', p.acertos, 'total', p.total, 'pontos', p.pontos, 'corrigida_em', p.corrigida_em,
    'questoes', (select jsonb_agg(q || jsonb_build_object('marcada', p.respostas -> (n - 1)::int) order by n) from jsonb_array_elements(p.questoes) with ordinality t(q, n)));
$$;

-- ---------- Colaborador ----------
create or replace function public.prova_situacao(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_id uuid := public.ponto_sessao(p_token); c public.leitura_cientes; u public.prova_provas; m record;
begin
  if v_id is null then return jsonb_build_object('ok', false, 'erro', 'sessao'); end if;
  c := public.prova_ciente(v_id);
  select * into m from public.prova_placar() x where x.id = v_id;
  select p.* into u from public.prova_provas p join public.leitura_cientes l on l.id = p.ciente_id where p.colaborador_id = v_id and p.corrigida_em is not null and l.dia = public.leitura_hoje();
  return jsonb_build_object('ok', true,
    'pendente', case when c.id is null then null else jsonb_build_object('code', c.code, 'titulo', (select titulo from public.leitura_versoes where id = c.versao_id), 'ate', c.ciente_em + interval '12 hours') end,
    'hoje', case when u.id is null then null else public.prova_resultado(u) end,
    'pontos', m.pontos, 'provas', m.provas, 'geral', m.geral, 'local', m.local);
end $$;

-- Sorteia 5 perguntas: primeiro as que nenhum colega do condomínio recebeu hoje, depois as que a pessoa ainda não viu.
create or replace function public.prova_abrir(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := public.ponto_sessao(p_token); c public.leitura_cientes; p public.prova_provas; v_condo uuid; q jsonb;
begin
  if v_id is null then return jsonb_build_object('ok', false, 'erro', 'sessao'); end if;
  select condominio_id into v_condo from public.ponto_colaboradores where id = v_id;
  perform pg_advisory_xact_lock(hashtext('prova:' || v_condo::text));
  c := public.prova_ciente(v_id);
  if c.id is null then return jsonb_build_object('ok', false, 'erro', 'nada', 'mensagem', 'Não há provinha para fazer agora. Ela abre depois do ciente no POP do dia e fica disponível por 12 horas.'); end if;
  select * into p from public.prova_provas where ciente_id = c.id;
  if p.id is null then
    with cand as (select x.*,
        (select count(*) from public.prova_provas o, jsonb_array_elements(o.questoes) e where o.condominio_id = v_condo and o.colaborador_id <> v_id and o.aberta_em > now() - interval '24 hours' and (e->>'id')::bigint = x.id) colegas,
        (select count(*) from public.prova_provas o, jsonb_array_elements(o.questoes) e where o.colaborador_id = v_id and (e->>'id')::bigint = x.id) minhas
      from public.prova_perguntas x where x.code = c.code and x.ativa),
    cinco as (select * from cand order by colegas, minhas, random() limit 5),
    emb as (select f.id, f.pergunta, f.certa, f.explicacao, a.ops from cinco f
      cross join lateral (select jsonb_agg(z.o order by z.r) ops from (select t.o, random() r from unnest(f.erradas || f.certa) t(o)) z) a)
    select jsonb_agg(jsonb_build_object('id', id, 'pergunta', pergunta, 'opcoes', ops, 'explicacao', explicacao,
      'certa', (select n - 1 from jsonb_array_elements_text(ops) with ordinality y(o, n) where y.o = emb.certa limit 1)) order by random()) into q from emb;
    insert into public.prova_provas (ciente_id, colaborador_id, condominio_id, code, questoes, total) values (c.id, v_id, v_condo, c.code, q, jsonb_array_length(q)) returning * into p;
  end if;
  -- O gabarito não sai daqui antes da correção.
  return jsonb_build_object('ok', true, 'prova', p.id, 'code', p.code, 'titulo', (select titulo from public.leitura_versoes where id = c.versao_id), 'ate', c.ciente_em + interval '12 hours',
    'questoes', (select jsonb_agg(jsonb_build_object('pergunta', e->'pergunta', 'opcoes', e->'opcoes') order by n) from jsonb_array_elements(p.questoes) with ordinality t(e, n)));
end $$;

-- Corrige uma única vez: 10 pontos por acerto.
create or replace function public.prova_corrigir(p_token text, p_prova bigint, p_respostas jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := public.ponto_sessao(p_token); p public.prova_provas; c public.leitura_cientes; v_n int;
begin
  if v_id is null then return jsonb_build_object('ok', false, 'erro', 'sessao'); end if;
  select * into p from public.prova_provas where id = p_prova and colaborador_id = v_id for update;
  if p.id is null then return jsonb_build_object('ok', false, 'erro', 'nada', 'mensagem', 'Provinha não encontrada.'); end if;
  if p.corrigida_em is null then
    c := public.prova_ciente(v_id);
    if c.id is distinct from p.ciente_id then return jsonb_build_object('ok', false, 'erro', 'prazo', 'mensagem', 'O prazo desta provinha acabou. Amanhã tem outra.'); end if;
    if jsonb_typeof(p_respostas) is distinct from 'array' or jsonb_array_length(p_respostas) <> p.total
      or exists (select 1 from jsonb_array_elements(p_respostas) r where r not in ('0', '1', '2', '3')) then
      return jsonb_build_object('ok', false, 'erro', 'falta', 'mensagem', 'Responda todas as perguntas antes de corrigir.'); end if;
    select count(*) into v_n from jsonb_array_elements(p.questoes) with ordinality t(e, n) where e->'certa' = p_respostas -> (n - 1)::int;
    update public.prova_provas set respostas = p_respostas, acertos = v_n, pontos = v_n * 10, corrigida_em = now() where id = p.id returning * into p;
  end if;
  return jsonb_build_object('ok', true, 'resultado', public.prova_resultado(p), 'pontos', (select x.pontos from public.prova_placar() x where x.id = v_id));
end $$;

create or replace function public.prova_ranking(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_id uuid := public.ponto_sessao(p_token); r jsonb;
begin
  if v_id is null then return jsonb_build_object('ok', false, 'erro', 'sessao'); end if;
  r := public.prova_rankings(v_id);
  return jsonb_build_object('ok', true, 'lista', r->'geral', 'rankings', r);
end $$;

-- ---------- Diretoria ----------
create or replace function public.prova_painel(p_de date, p_ate date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.ponto_exigir_diretoria();
  return jsonb_build_object(
    'ranking', coalesce((select jsonb_agg(to_jsonb(x) order by x.geral, x.nome) from public.prova_placar() x), '[]'::jsonb),
    'rankings', public.prova_rankings(null),
    'provas', coalesce((select jsonb_agg(jsonb_build_object('nome', l.nome, 'condominio', l.condominio, 'code', l.code, 'dia', l.dia, 'corrigida_em', p.corrigida_em, 'acertos', p.acertos, 'total', p.total, 'pontos', p.pontos) order by l.id desc)
      from public.leitura_cientes l left join public.prova_provas p on p.ciente_id = l.id where l.dia between p_de and p_ate), '[]'::jsonb),
    'perguntas', coalesce((select jsonb_agg(to_jsonb(q) - 'texto_hash' || jsonb_build_object('titulo', v.titulo, 'mudou', q.texto_hash is distinct from v.hash, 'vezes', coalesce(e.n, 0), 'acertos', coalesce(e.a, 0)) order by v.ordem, q.id)
      from public.prova_perguntas q join public.leitura_versoes v on v.code = q.code and v.vigente
      left join (select (t.e->>'id')::bigint id, count(*) n, count(*) filter (where t.e->'certa' = p.respostas -> (t.n - 1)::int) a
        from public.prova_provas p, jsonb_array_elements(p.questoes) with ordinality t(e, n) where p.corrigida_em is not null group by 1) e on e.id = q.id), '[]'::jsonb));
end $$;

-- Cria (sem id) ou edita uma pergunta. Salvar também confirma que ela vale para o texto atual do POP.
create or replace function public.prova_salvar_pergunta(p_id bigint, p_code text, p_pergunta text, p_certa text, p_erradas jsonb, p_explicacao text, p_ativa boolean) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_e text[]; v_h text; v_id bigint;
begin
  perform public.ponto_exigir_diretoria();
  select array_agg(btrim(x)) into v_e from jsonb_array_elements_text(p_erradas) x;
  if coalesce(btrim(p_pergunta), '') = '' or coalesce(btrim(p_certa), '') = '' or cardinality(v_e) is distinct from 3 or '' = any (v_e) then raise exception 'Preencha a pergunta, a resposta certa e as três erradas.'; end if;
  if (select count(distinct lower(z)) from unnest(v_e || btrim(p_certa)) z) < 4 then raise exception 'As quatro respostas precisam ser diferentes.'; end if;
  select hash into v_h from public.leitura_versoes where code = p_code and vigente;
  if v_h is null then raise exception 'POP não encontrado.'; end if;
  if p_id is null then
    insert into public.prova_perguntas (code, pergunta, certa, erradas, explicacao, ativa, texto_hash) values (p_code, btrim(p_pergunta), btrim(p_certa), v_e, btrim(coalesce(p_explicacao, '')), coalesce(p_ativa, true), v_h) returning id into v_id;
  else
    update public.prova_perguntas set pergunta = btrim(p_pergunta), certa = btrim(p_certa), erradas = v_e, explicacao = btrim(coalesce(p_explicacao, '')), ativa = coalesce(p_ativa, true), texto_hash = v_h where id = p_id and code = p_code returning id into v_id;
    if v_id is null then raise exception 'Pergunta não encontrada.'; end if;
  end if;
  return v_id;
exception when unique_violation then raise exception 'Já existe esta pergunta neste POP.';
end $$;

-- ---------- Quem pode chamar o quê ----------
revoke all on function public.prova_travar(), public.prova_ciente(uuid), public.prova_placar(), public.prova_placar_desde(date), public.prova_rankings(uuid), public.prova_resultado(public.prova_provas),
  public.prova_situacao(text), public.prova_abrir(text), public.prova_corrigir(text, bigint, jsonb), public.prova_ranking(text),
  public.prova_painel(date, date), public.prova_salvar_pergunta(bigint, text, text, text, jsonb, text, boolean) from public, anon, authenticated;
grant execute on function public.prova_situacao(text), public.prova_abrir(text), public.prova_corrigir(text, bigint, jsonb), public.prova_ranking(text) to anon, authenticated;
grant execute on function public.prova_painel(date, date), public.prova_salvar_pergunta(bigint, text, text, text, jsonb, text, boolean) to authenticated;

notify pgrst, 'reload schema';
select 'Pronto! O banco da provinha e do ranking está criado.' as resultado;
