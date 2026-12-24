-- Entrada com a biometria do celular (WebAuthn), para colaborador e diretoria. Rode depois do supabase-ponto.sql. Pode rodar de novo.
-- A digital e o rosto nunca saem do aparelho: aqui fica só a chave PÚBLICA que confere a assinatura feita por ele.
-- Só a função "biometria" do Supabase (service_role) usa o que está neste arquivo.
create table if not exists public.bio_credenciais (
  id text primary key check (length(id) between 16 and 1400),       -- identificação dada pelo aparelho
  area text not null check (area in ('ponto','diretoria')),
  colaborador_id uuid references public.ponto_colaboradores (id) on delete cascade,
  admin_id uuid references public.admins (id) on delete cascade,
  chave text not null,                                              -- chave pública, em base64url
  contador bigint not null default 0,
  senha_ref text not null,                                          -- impressão da senha da época: senha nova desliga a biometria
  aparelho text not null default '',
  criada_em timestamptz not null default now(),
  usada_em timestamptz,
  ultimo_desafio bigint not null default 0,                         -- cada desafio só vale uma vez
  revogada_em timestamptz,
  check ((area = 'ponto') = (colaborador_id is not null) and (area = 'diretoria') = (admin_id is not null))
);
create index if not exists bio_credenciais_colab on public.bio_credenciais (colaborador_id);
create index if not exists bio_credenciais_admin on public.bio_credenciais (admin_id);
alter table public.bio_credenciais enable row level security;
revoke all on public.bio_credenciais from public, anon, authenticated;

-- Conta que pode entrar agora (nulo = desativada, excluída ou fora da diretoria).
create or replace function public.bio_conta(p_area text, p_conta uuid) returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  select jsonb_build_object('nome', c.nome, 'usuario', c.usuario, 'ref', encode(digest(c.senha_hash, 'sha256'), 'hex'))
    from public.ponto_colaboradores c where p_area = 'ponto' and c.id = p_conta and c.ativo and c.excluido_em is null
  union all
  select jsonb_build_object('nome', u.email, 'usuario', u.email, 'ref', encode(digest(coalesce(u.encrypted_password, ''), 'sha256'), 'hex'))
    from public.admins a join auth.users u on u.id = a.id where p_area = 'diretoria' and a.id = p_conta;
$$;

create or replace function public.bio_dono(p_token text) returns uuid
language sql stable security definer set search_path = public as $$ select public.ponto_sessao(p_token); $$;

create or replace function public.bio_salvar(p_area text, p_conta uuid, p_id text, p_chave text, p_contador bigint, p_aparelho text) returns boolean
language plpgsql security definer set search_path = public as $$
declare c jsonb := public.bio_conta(p_area, p_conta);
begin
  if c is null then return false; end if;
  insert into public.bio_credenciais (id, area, colaborador_id, admin_id, chave, contador, senha_ref, aparelho)
  values (p_id, p_area, case when p_area = 'ponto' then p_conta end, case when p_area = 'diretoria' then p_conta end, p_chave, p_contador, c->>'ref', left(coalesce(p_aparelho, ''), 60));
  -- No máximo 10 aparelhos por pessoa: os mais antigos saem.
  update public.bio_credenciais set revogada_em = now() where id in (select id from public.bio_credenciais
    where area = p_area and coalesce(colaborador_id, admin_id) = p_conta and revogada_em is null order by coalesce(usada_em, criada_em) desc offset 10);
  return true;
end $$;

create or replace function public.bio_ler(p_id text, p_area text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('chave', b.chave, 'contador', b.contador) from public.bio_credenciais b
  where b.id = p_id and b.area = p_area and b.revogada_em is null
    and b.senha_ref = public.bio_conta(b.area, coalesce(b.colaborador_id, b.admin_id))->>'ref';
$$;

-- Chamada só depois que a assinatura foi conferida. Colaborador recebe um acesso igual ao do login com senha;
-- diretoria recebe o e-mail, e a função pede ao Supabase Auth um acesso normal para ele.
create or replace function public.bio_usar(p_id text, p_area text, p_contador bigint, p_desafio bigint) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare b public.bio_credenciais; v_token text;
begin
  if public.bio_ler(p_id, p_area) is null then return jsonb_build_object('ok', false); end if;
  update public.bio_credenciais set usada_em = now(), contador = p_contador, ultimo_desafio = p_desafio
    where id = p_id and area = p_area and ultimo_desafio < p_desafio returning * into b;
  if b.id is null then return jsonb_build_object('ok', false); end if;
  if p_area = 'diretoria' then return jsonb_build_object('ok', true, 'email', public.bio_conta('diretoria', b.admin_id)->>'usuario'); end if;
  v_token := encode(gen_random_bytes(32), 'hex');
  insert into public.ponto_sessoes values (encode(digest(v_token, 'sha256'), 'hex'), b.colaborador_id, now() + interval '90 days');   -- mesmo prazo de ponto_entrar
  return jsonb_build_object('ok', true, 'token', v_token);
end $$;

create or replace function public.bio_desligar(p_id text, p_area text, p_conta uuid) returns void
language sql security definer set search_path = public as $$
  update public.bio_credenciais set revogada_em = now() where id = p_id and area = p_area and coalesce(colaborador_id, admin_id) = p_conta and revogada_em is null;
$$;

revoke all on function public.bio_conta(text, uuid), public.bio_dono(text), public.bio_salvar(text, uuid, text, text, bigint, text), public.bio_ler(text, text), public.bio_usar(text, text, bigint, bigint), public.bio_desligar(text, text, uuid) from public, anon, authenticated;
grant execute on function public.bio_conta(text, uuid), public.bio_dono(text), public.bio_salvar(text, uuid, text, text, bigint, text), public.bio_ler(text, text), public.bio_usar(text, text, bigint, bigint), public.bio_desligar(text, text, uuid) to service_role;
