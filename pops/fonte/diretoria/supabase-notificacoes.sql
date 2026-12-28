-- Notificações no celular da diretoria a cada ponto (Web Push). Rode depois do supabase-ponto.sql. Pode rodar de novo.
-- Caminho: ponto gravado -> gatilho -> pg_net -> função "avisar-diretoria" -> Google/Apple/Mozilla -> celular.
-- As chaves são geradas no servidor e ficam só no banco: nunca copie para este repositório, que é público.
create extension if not exists pg_net;

create table if not exists public.push_config (
  id int primary key default 1 check (id = 1),
  segredo text not null default encode(extensions.gen_random_bytes(32), 'hex'),  -- só o banco e a função conhecem
  vapid_publica text, vapid_privada text,
  url text not null default 'https://trnifuwkcrftwugjoprn.supabase.co/functions/v1/avisar-diretoria'
);
insert into public.push_config (id) values (1) on conflict (id) do nothing;

create table if not exists public.push_aparelhos (
  endpoint text primary key check (endpoint ~ '^https://' and length(endpoint) < 1000),
  admin_id uuid not null references public.admins (id) on delete cascade,
  p256dh text not null, auth text not null,
  aparelho text not null default '', ativo boolean not null default true,
  criado_em timestamptz not null default now(), ultimo_status int, ultimo_envio timestamptz
);
create index if not exists push_aparelhos_admin on public.push_aparelhos (admin_id);

-- Uma linha por ponto avisado: evita aviso repetido e serve para conferir o que saiu.
create table if not exists public.push_envios (
  registro_id bigint primary key references public.ponto_registros (id) on delete cascade,
  em timestamptz not null default now(), entregues int, falhas int
);

alter table public.push_config enable row level security;
alter table public.push_aparelhos enable row level security;
alter table public.push_envios enable row level security;
revoke all on public.push_config, public.push_aparelhos, public.push_envios from public, anon, authenticated;
grant select, update on public.push_config, public.push_aparelhos to service_role;
grant select, insert, update on public.push_envios to service_role;

-- Texto do aviso. Título: "Bruna Lima chegou ao condomínio". Corpo: "Residencial Jardins · 07:02 · 12 min de atraso".
create or replace function public.push_texto(p_registro bigint) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('titulo',
      split_part(n.nome, ' ', 1) || case when position(' ' in n.nome) > 0 then ' ' || regexp_replace(n.nome, '^.* ', '') else '' end
        || case r.tipo when 'entrada' then ' chegou ao condomínio' when 'almoco_saida' then ' foi almoçar' when 'almoco_volta' then ' voltou do almoço' else ' encerrou o serviço' end,
    'corpo', concat_ws(' · ', co.nome,
      case when (r.momento at time zone 'America/Sao_Paulo')::date <> (now() at time zone 'America/Sao_Paulo')::date then to_char(r.momento at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI') else to_char(r.momento at time zone 'America/Sao_Paulo', 'HH24:MI') end,
      case r.situacao when 'atrasado' then abs(r.desvio_min) || ' min depois do horário' when 'antecipado' then abs(r.desvio_min) || ' min antes do horário' end,
      case when r.offline then 'registrado sem internet' end,
      case when 'fora_da_area' = any (r.alertas) then 'fora da área do condomínio: confira' when r.alertas && array['relogio'] then 'hora do celular alterada: confira' end))
  from public.ponto_registros r join public.condominios co on co.id = r.condominio_id
    join (select id, regexp_replace(trim(nome), '\s+', ' ', 'g') nome from public.ponto_colaboradores) n on n.id = r.colaborador_id
  where r.id = p_registro
$$;

-- O envio nunca pode atrapalhar o ponto: qualquer erro aqui é ignorado e o registro fica gravado.
create or replace function public.push_ao_registrar() returns trigger
language plpgsql security definer set search_path = public as $$
declare c record;
begin
  begin
    -- Com a trava "só POPs" (supabase-so-pops.sql), ponto antigo que chega de um celular é guardado sem avisar ninguém.
    if to_regclass('public.app_config') is not null then if (select so_pops from public.app_config where id = 1) then return null; end if; end if;
    if exists (select 1 from public.push_aparelhos where ativo) then
      select url, segredo into c from public.push_config where id = 1;
      perform net.http_post(url := c.url, body := public.push_texto(new.id) || jsonb_build_object('registro', new.id),
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-aratan-segredo', c.segredo), timeout_milliseconds := 20000);
    end if;
  exception when others then raise warning 'Notificação não enviada: %', sqlerrm;
  end;
  return null;
end $$;
create or replace trigger push_ao_registrar after insert on public.ponto_registros for each row execute function public.push_ao_registrar();

create or replace function public.push_chave() returns text
language plpgsql stable security definer set search_path = public as $$
begin perform public.ponto_exigir_diretoria(); return (select vapid_publica from public.push_config where id = 1); end $$;

create or replace function public.push_ativar(p_endpoint text, p_p256dh text, p_auth text, p_aparelho text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.ponto_exigir_diretoria();
  if coalesce(p_endpoint, '') = '' or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then raise exception 'Inscrição inválida.'; end if;
  insert into public.push_aparelhos (endpoint, admin_id, p256dh, auth, aparelho) values (p_endpoint, auth.uid(), p_p256dh, p_auth, left(coalesce(p_aparelho, ''), 60))
  on conflict (endpoint) do update set admin_id = excluded.admin_id, p256dh = excluded.p256dh, auth = excluded.auth, aparelho = excluded.aparelho, ativo = true;
end $$;

create or replace function public.push_desativar(p_endpoint text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.ponto_exigir_diretoria();
  update public.push_aparelhos set ativo = false where endpoint = p_endpoint and admin_id = auth.uid();
end $$;

-- Aviso de teste, só para o aparelho de quem pediu.
create or replace function public.push_testar(p_endpoint text) returns void
language plpgsql security definer set search_path = public as $$
declare c record;
begin
  perform public.ponto_exigir_diretoria();
  if not exists (select 1 from public.push_aparelhos where endpoint = p_endpoint and admin_id = auth.uid() and ativo) then raise exception 'As notificações não estão ativas neste aparelho.'; end if;
  select url, segredo into c from public.push_config where id = 1;
  perform net.http_post(url := c.url, body := jsonb_build_object('teste', p_endpoint, 'titulo', 'Notificações ativas', 'corpo', 'É assim que você vai receber cada ponto da equipe.'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-aratan-segredo', c.segredo), timeout_milliseconds := 20000);
end $$;

revoke all on function public.push_texto(bigint), public.push_ao_registrar(), public.push_chave(), public.push_ativar(text, text, text, text), public.push_desativar(text), public.push_testar(text) from public, anon, authenticated;
grant execute on function public.push_chave(), public.push_ativar(text, text, text, text), public.push_desativar(text), public.push_testar(text) to authenticated;
