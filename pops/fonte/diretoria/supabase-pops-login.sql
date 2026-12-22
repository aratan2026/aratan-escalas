-- ============================================================
-- ARATAN · Assistente de POPs: convenção e regimento pelo LOGIN do colaborador (o mesmo do ponto)
-- Aposenta o "código da equipe". Rode no Supabase: SQL Editor > New query > cole tudo > Run.
-- Pode rodar de novo, e em qualquer ordem com os arquivos do ponto e da leitura.
-- ============================================================

-- Devolve a convenção e o regimento do condomínio em que o colaborador está cadastrado,
-- mais o Regulamento Interno da ARATAN. O condomínio vem do cadastro (pela sessão), nunca do celular.
-- Colaborador desativado, excluído ou com sessão vencida não recebe nada.
create or replace function public.pops_minhas_regras(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare v_colab uuid; v_condo uuid; v_nome text; v_condo_nome text;
begin
  if to_regclass('public.ponto_sessoes') is null or to_regclass('public.ponto_colaboradores') is null then
    return jsonb_build_object('ok', false, 'erro', 'sem_ponto', 'mensagem', 'O login dos colaboradores ainda não foi ativado pela diretoria.');
  end if;
  select c.id, c.condominio_id, c.nome into v_colab, v_condo, v_nome
    from public.ponto_sessoes s join public.ponto_colaboradores c on c.id = s.colaborador_id
   where s.token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex') and s.expira_em > now() and c.ativo;
  if v_colab is null then
    return jsonb_build_object('ok', false, 'erro', 'sessao', 'mensagem', 'Seu acesso expirou. Entre de novo.');
  end if;
  select nome into v_condo_nome from public.condominios where id = v_condo;
  return jsonb_build_object(
    'ok', true,
    'colaborador', v_nome,
    'condominio', jsonb_build_object('id', v_condo, 'nome', v_condo_nome,
       'docs', (select coalesce(jsonb_agg(d.tipo), '[]'::jsonb) from public.documentos d where d.condominio_id = v_condo)),
    'trechos', coalesce((
      select jsonb_agg(jsonb_build_object('tipo', t.tipo, 'referencia', t.referencia, 'secao', t.secao, 'texto', t.texto) order by t.tipo, t.ordem)
        from public.trechos t
       where t.condominio_id = v_condo or t.condominio_id is null), '[]'::jsonb));
end $$;

revoke all on function public.pops_minhas_regras(text) from public;
grant execute on function public.pops_minhas_regras(text) to anon, authenticated;

-- O código da equipe deixa de abrir as convenções (as funções antigas ficam só para a diretoria).
do $$
begin
  if to_regprocedure('public.pops_condominios(text)') is not null then
    revoke execute on function public.pops_condominios(text) from public, anon;
  end if;
  if to_regprocedure('public.pops_trechos(text, uuid)') is not null then
    revoke execute on function public.pops_trechos(text, uuid) from public, anon;
  end if;
end $$;
