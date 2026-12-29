-- ============================================================
-- ARATAN · Provinha do POP do dia e ranking · projeto Supabase "Aratan Pops"
-- Precisa do supabase-ponto.sql e do supabase-leitura.sql já rodados. Pode rodar de novo sem perder dados.
-- Depois do ciente, o servidor sorteia 5 perguntas do POP que a pessoa leu, entrega uma por vez (dá para voltar e mudar), corrige e soma os pontos.
-- Quem sai no meio recebe outras perguntas; na segunda saída, outro POP para ler.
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

-- Uma pergunta por vez, sem limite de tempo, e troca de quem sai da provinha no meio.
alter table public.prova_provas add column if not exists versao_id bigint references public.leitura_versoes(id);  -- só quando o POP foi trocado
alter table public.prova_provas add column if not exists rodada int not null default 1;          -- muda a cada troca: aviso repetido da mesma saída não conta duas vezes
alter table public.prova_provas add column if not exists atual int not null default 0;           -- pergunta em que a pessoa está
alter table public.prova_provas add column if not exists comecou_em timestamptz;                 -- vazio = não está respondendo agora
alter table public.prova_provas add column if not exists saidas_pop int not null default 0;      -- saídas neste POP
alter table public.prova_provas add column if not exists vistas bigint[] not null default '{}';  -- perguntas que já apareceram na tela
alter table public.prova_provas add column if not exists ler boolean not null default false;     -- o POP foi trocado e falta ler
alter table public.prova_provas add column if not exists lendo_em timestamptz;
create table if not exists public.prova_saidas (
  id bigint generated always as identity primary key,
  prova_id bigint not null references public.prova_provas(id),
  em timestamptz not null default now(),
  code text not null,
  pergunta int not null,                       -- em qual pergunta estava (1 a 5)
  novo_code text,                              -- vazio = trocou só as perguntas
  lido_em timestamptz                          -- quando deu ciente no POP novo
);
create index if not exists prova_saidas_prova_idx on public.prova_saidas(prova_id);
alter table public.prova_saidas enable row level security;
revoke all on public.prova_saidas from public, anon, authenticated;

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
    'pendente', case when c.id is null then null else (select jsonb_build_object('code', v.code, 'titulo', v.titulo, 'ate', c.ciente_em + interval '12 hours', 'trocado', p.versao_id is not null, 'ler', coalesce(p.ler, false))
        from public.leitura_versoes v left join public.prova_provas p on p.ciente_id = c.id where v.id = coalesce(p.versao_id, c.versao_id)) end,
    'hoje', case when u.id is null then null else public.prova_resultado(u) end,
    'pontos', m.pontos, 'provas', m.provas, 'geral', m.geral, 'local', m.local);
end $$;

-- Sorteia 5 perguntas: fora as que já apareceram nesta provinha; depois as que nenhum colega do condomínio recebeu hoje; depois as que a pessoa ainda não viu.
create or replace function public.prova_sortear(p_colab uuid, p_condo uuid, p_code text, p_vistas bigint[]) returns jsonb
language sql volatile security definer set search_path = public as $$
  with cand as (select x.*,
      (select count(*) from public.prova_provas o, jsonb_array_elements(o.questoes) e where o.condominio_id = p_condo and o.colaborador_id <> p_colab and o.aberta_em > now() - interval '24 hours' and (e->>'id')::bigint = x.id) colegas,
      (select count(*) from public.prova_provas o, jsonb_array_elements(o.questoes) e where o.colaborador_id = p_colab and (e->>'id')::bigint = x.id) minhas
    from public.prova_perguntas x where x.code = p_code and x.ativa),
  cinco as (select * from cand order by (id = any (p_vistas)), colegas, minhas, random() limit 5),
  emb as (select f.id, f.pergunta, f.certa, f.explicacao, a.ops from cinco f
    cross join lateral (select jsonb_agg(z.o order by z.r) ops from (select t.o, random() r from unnest(f.erradas || f.certa) t(o)) z) a)
  select jsonb_agg(jsonb_build_object('id', id, 'pergunta', pergunta, 'opcoes', ops, 'explicacao', explicacao,
    'certa', (select n - 1 from jsonb_array_elements_text(ops) with ordinality y(o, n) where y.o = emb.certa limit 1)) order by random()) from emb;
$$;

-- O que mostrar antes de começar: o aviso, ou a leitura do POP novo. Nunca leva as perguntas.
create or replace function public.prova_estado(p public.prova_provas) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('ok', true, 'fase', case when p.ler then 'ler' else 'aviso' end, 'prova', p.id, 'rodada', p.rodada, 'code', p.code, 'titulo', v.titulo, 'total', p.total,
      'ate', l.ciente_em + interval '12 hours', 'saidas', p.saidas_pop, 'trocado', p.versao_id is not null)
    || case when p.ler then jsonb_build_object('versao_id', v.id, 'versao', v.versao, 'liberado_em', v.liberado_em, 'conteudo', v.conteudo, 'minimo', public.leitura_minimo(v.conteudo)) else '{}'::jsonb end
  from public.leitura_cientes l join public.leitura_versoes v on v.id = coalesce(p.versao_id, l.versao_id) where l.id = p.ciente_id;
$$;

-- A pergunta da vez, sem o gabarito, com a resposta que a pessoa já tinha marcado.
create or replace function public.prova_pergunta(p public.prova_provas) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('ok', true, 'fase', 'pergunta', 'prova', p.id, 'rodada', p.rodada, 'code', p.code, 'n', p.atual, 'total', p.total,
    'pergunta', p.questoes->p.atual->'pergunta', 'opcoes', p.questoes->p.atual->'opcoes', 'marcada', p.respostas->p.atual);
$$;

-- Saiu no meio: na primeira vez troca as perguntas; na segunda troca o POP, que precisa ser lido antes da provinha nova. No POP novo a conta recomeça.
create or replace function public.prova_trocar(p public.prova_provas) returns public.prova_provas
language plpgsql security definer set search_path = public as $$
declare v public.leitura_versoes;
begin
  if p.saidas_pop >= 1 then
    select n.* into v from public.leitura_versoes n where n.vigente and n.code <> p.code
      and n.code <> (select code from public.leitura_cientes where id = p.ciente_id)
      and not exists (select 1 from public.prova_saidas x where x.prova_id = p.id and n.code in (x.code, x.novo_code))
      and (select count(*) from public.prova_perguntas q where q.code = n.code and q.ativa) >= 5
      order by (n.code = any (public.leitura_dos_colegas(p.colaborador_id))), exists (select 1 from public.leitura_cientes x where x.colaborador_id = p.colaborador_id and x.code = n.code), random() limit 1;
  end if;
  insert into public.prova_saidas (prova_id, code, pergunta, novo_code) values (p.id, p.code, p.atual + 1, v.code);
  update public.prova_provas set rodada = rodada + 1, atual = 0, comecou_em = null, respostas = null,
    code = coalesce(v.code, p.code), versao_id = coalesce(v.id, p.versao_id), ler = v.id is not null, lendo_em = null, saidas_pop = case when v.id is null then p.saidas_pop + 1 else 0 end,
    questoes = public.prova_sortear(p.colaborador_id, p.condominio_id, coalesce(v.code, p.code), p.vistas) where id = p.id returning * into p;
  if p.ler then update public.prova_provas set lendo_em = now() where id = p.id returning * into p; end if;
  return p;
end $$;

-- Abre a provinha. Se ela estava em andamento, é porque a pessoa saiu (fechou, recarregou ou foi para outra tela): conta como saída.
create or replace function public.prova_abrir(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := public.ponto_sessao(p_token); c public.leitura_cientes; p public.prova_provas; v_condo uuid; q jsonb;
begin
  if v_id is null then return jsonb_build_object('ok', false, 'erro', 'sessao'); end if;
  select condominio_id into v_condo from public.ponto_colaboradores where id = v_id;
  perform pg_advisory_xact_lock(hashtext('prova:' || v_condo::text));
  c := public.prova_ciente(v_id);
  if c.id is null then return jsonb_build_object('ok', false, 'erro', 'nada', 'mensagem', 'Não há provinha para fazer agora. Ela abre depois do ciente no POP do dia e fica disponível por 12 horas.'); end if;
  select * into p from public.prova_provas where ciente_id = c.id for update;
  if p.id is null then
    q := public.prova_sortear(v_id, v_condo, c.code, '{}');
    insert into public.prova_provas (ciente_id, colaborador_id, condominio_id, code, questoes, total) values (c.id, v_id, v_condo, c.code, q, jsonb_array_length(q)) returning * into p;
  elsif p.comecou_em is not null then p := public.prova_trocar(p);
  elsif p.ler then update public.prova_provas set lendo_em = now() where id = p.id returning * into p; end if;
  return public.prova_estado(p);
end $$;

-- O aplicativo avisa que a pessoa saiu. Aviso repetido, ou de uma rodada antiga, só devolve a situação atual.
create or replace function public.prova_saiu(p_token text, p_prova bigint, p_rodada int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := public.ponto_sessao(p_token); p public.prova_provas;
begin
  if v_id is null then return jsonb_build_object('ok', false, 'erro', 'sessao'); end if;
  perform pg_advisory_xact_lock(hashtext('prova:' || condominio_id::text)) from public.ponto_colaboradores where id = v_id;
  select * into p from public.prova_provas where id = p_prova and colaborador_id = v_id for update;
  if p.id is null then return jsonb_build_object('ok', false, 'erro', 'nada', 'mensagem', 'Provinha não encontrada.'); end if;
  if p.corrigida_em is not null then return jsonb_build_object('ok', true, 'fase', 'fim', 'resultado', public.prova_resultado(p), 'pontos', (select x.pontos from public.prova_placar() x where x.id = v_id)); end if;
  if p.rodada = p_rodada and p.comecou_em is not null then p := public.prova_trocar(p); end if;
  return public.prova_estado(p);
end $$;

-- Ciente no POP novo, depois da troca. O ciente do dia continua sendo o do primeiro POP; este fica anotado na saída.
create or replace function public.prova_leu(p_token text, p_prova bigint, p_rodada int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := public.ponto_sessao(p_token); p public.prova_provas; v_falta int;
begin
  if v_id is null then return jsonb_build_object('ok', false, 'erro', 'sessao'); end if;
  select * into p from public.prova_provas where id = p_prova and colaborador_id = v_id and corrigida_em is null for update;
  if p.id is null then return jsonb_build_object('ok', false, 'erro', 'nada', 'mensagem', 'Provinha não encontrada.'); end if;
  if p.ler and p.rodada = p_rodada then
    select ceil(public.leitura_minimo(conteudo) - extract(epoch from now() - p.lendo_em)) into v_falta from public.leitura_versoes where id = p.versao_id;
    if v_falta > 0 then return jsonb_build_object('ok', false, 'erro', 'cedo', 'faltam', v_falta, 'mensagem', 'Leia o POP com calma até o fim antes de dar o ciente.'); end if;
    update public.prova_provas set ler = false where id = p.id returning * into p;
    update public.prova_saidas set lido_em = now() where prova_id = p.id and novo_code = p.code and lido_em is null;
  end if;
  return public.prova_estado(p);
end $$;

create or replace function public.prova_comecar(p_token text, p_prova bigint, p_rodada int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := public.ponto_sessao(p_token); p public.prova_provas; c public.leitura_cientes;
begin
  if v_id is null then return jsonb_build_object('ok', false, 'erro', 'sessao'); end if;
  c := public.prova_ciente(v_id);
  select * into p from public.prova_provas where id = p_prova and colaborador_id = v_id and corrigida_em is null for update;
  if p.id is null or c.id is distinct from p.ciente_id then return jsonb_build_object('ok', false, 'erro', 'prazo', 'mensagem', 'O prazo desta provinha acabou. Amanhã tem outra.'); end if;
  if p.ler or p.rodada <> p_rodada then return public.prova_estado(p); end if;
  if p.comecou_em is null then
    update public.prova_provas set comecou_em = now(), atual = 0, respostas = (select jsonb_agg(null::int) from generate_series(1, p.total)),
      vistas = vistas || (questoes->0->>'id')::bigint where id = p.id returning * into p;
  end if;
  return public.prova_pergunta(p);
end $$;

-- Guarda a resposta da pergunta p_n e leva para a p_ir: a próxima ou uma anterior. Nunca pula pergunta sem resposta.
-- Ir para depois da última corrige: 10 pontos por acerto.
create or replace function public.prova_responder(p_token text, p_prova bigint, p_rodada int, p_n int, p_resposta int, p_ir int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := public.ponto_sessao(p_token); p public.prova_provas; v_ir int; v_n int;
begin
  if v_id is null then return jsonb_build_object('ok', false, 'erro', 'sessao'); end if;
  select * into p from public.prova_provas where id = p_prova and colaborador_id = v_id for update;
  if p.id is null then return jsonb_build_object('ok', false, 'erro', 'nada', 'mensagem', 'Provinha não encontrada.'); end if;
  if p.corrigida_em is null then
    if p.rodada <> p_rodada or p.comecou_em is null then return public.prova_estado(p); end if;
    if p_n between 0 and p.total - 1 and p_resposta between 0 and 3 then p.respostas := jsonb_set(p.respostas, array[p_n::text], to_jsonb(p_resposta)); end if;
    select least(greatest(coalesce(p_ir, p.atual), 0), coalesce(min(n)::int - 1, p.total)) into v_ir from jsonb_array_elements(p.respostas) with ordinality t(e, n) where e = 'null'::jsonb;
    if v_ir < p.total then
      update public.prova_provas set respostas = p.respostas, atual = v_ir,
        vistas = case when (questoes->v_ir->>'id')::bigint = any (vistas) then vistas else vistas || (questoes->v_ir->>'id')::bigint end where id = p.id returning * into p;
      return public.prova_pergunta(p);
    end if;
    select count(*) into v_n from jsonb_array_elements(p.questoes) with ordinality t(e, n) where e->'certa' = p.respostas -> (n - 1)::int;
    update public.prova_provas set respostas = p.respostas, acertos = v_n, pontos = v_n * 10, corrigida_em = now() where id = p.id returning * into p;
  end if;
  return jsonb_build_object('ok', true, 'fase', 'fim', 'resultado', public.prova_resultado(p), 'pontos', (select x.pontos from public.prova_placar() x where x.id = v_id));
end $$;

-- Versão antiga (tudo de uma vez): só avisa quem estiver com o aplicativo desatualizado.
create or replace function public.prova_corrigir(p_token text, p_prova bigint, p_respostas jsonb) returns jsonb
language sql stable set search_path = public as $$ select jsonb_build_object('ok', false, 'erro', 'versao', 'mensagem', 'O aplicativo foi atualizado. Feche e abra de novo para fazer a provinha.'); $$;

create or replace function public.prova_ranking(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_id uuid := public.ponto_sessao(p_token); r jsonb;
begin
  if v_id is null and not public.is_admin() then return jsonb_build_object('ok', false, 'erro', 'sessao'); end if;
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
    'provas', coalesce((select jsonb_agg(jsonb_build_object('nome', l.nome, 'condominio', l.condominio, 'code', coalesce(p.code, l.code), 'dia', l.dia, 'corrigida_em', p.corrigida_em, 'acertos', p.acertos, 'total', p.total, 'pontos', p.pontos,
        'saidas', (select jsonb_agg(jsonb_build_object('em', x.em, 'pergunta', x.pergunta, 'code', x.code, 'novo_code', x.novo_code) order by x.id) from public.prova_saidas x where x.prova_id = p.id)) order by l.id desc)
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
  public.prova_sortear(uuid, uuid, text, bigint[]), public.prova_estado(public.prova_provas), public.prova_pergunta(public.prova_provas), public.prova_trocar(public.prova_provas),
  public.prova_situacao(text), public.prova_abrir(text), public.prova_corrigir(text, bigint, jsonb), public.prova_ranking(text),
  public.prova_saiu(text, bigint, int), public.prova_leu(text, bigint, int), public.prova_comecar(text, bigint, int), public.prova_responder(text, bigint, int, int, int, int),
  public.prova_painel(date, date), public.prova_salvar_pergunta(bigint, text, text, text, jsonb, text, boolean) from public, anon, authenticated;
grant execute on function public.prova_situacao(text), public.prova_abrir(text), public.prova_corrigir(text, bigint, jsonb), public.prova_ranking(text),
  public.prova_saiu(text, bigint, int), public.prova_leu(text, bigint, int), public.prova_comecar(text, bigint, int), public.prova_responder(text, bigint, int, int, int, int) to anon, authenticated;
grant execute on function public.prova_painel(date, date), public.prova_salvar_pergunta(bigint, text, text, text, jsonb, text, boolean) to authenticated;

notify pgrst, 'reload schema';
select 'Pronto! O banco da provinha e do ranking está criado.' as resultado;
