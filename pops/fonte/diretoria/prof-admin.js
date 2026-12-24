// Aba Profissionais no acesso da diretoria: cadastro, edição e exclusão da lista que supervisor e gerente consultam.
// prof*: funções de ../prof.js, que já estão na página.
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export async function abaProfissionais(el, sb, aviso = '', busca = '') {
  const { data, error } = await sb.from('prof_profissionais').select('*').order('nome').limit(5000);
  if (error) { const falta = /PGRST205|42P01/.test(error.code); el.innerHTML = `<div class="alert red"><b>${falta ? 'Falta ativar a lista no banco' : 'Erro ao carregar'}</b>${falta ? 'Rode o arquivo supabase-profissionais.sql no Supabase (SQL Editor) uma vez e recarregue esta página.' : esc(error.message)}</div>`; return; }
  const usados = [...new Set(data.flatMap((p) => p.servicos))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const form = (p) => `<form class="dir-form fForm" data-id="${p ? p.id : ''}">
    <label>Nome do profissional ou da empresa<input name="nome" required value="${esc(p?.nome)}"></label>
    <label>Telefone com DDD<input name="fone" type="tel" required placeholder="Ex.: 83 99999-0000" value="${p ? esc(profFoneTxt(p.telefone)) : ''}"></label>
    <label>Segundo telefone (opcional)<input name="fone2" type="tel" value="${p?.telefone2 ? esc(profFoneTxt(p.telefone2)) : ''}"></label>
    <label>Serviços que faz, separados por vírgula<input name="serv" required list="fServ" placeholder="Ex.: Encanador, Desentupimento" value="${esc(p?.servicos.join(', '))}"></label>
    <label>Observação (opcional; supervisor e gerente veem)<input name="obs" maxlength="200" placeholder="Ex.: atende aos sábados" value="${esc(p?.observacao)}"></label>
    <label class="cAtivo"><input type="checkbox" name="zap" ${p?.whatsapp === false ? '' : 'checked'}> O primeiro telefone tem WhatsApp</label>
    ${p ? `<label class="cAtivo"><input type="checkbox" name="ativo" ${p.ativo ? 'checked' : ''}> Aparece para supervisor e gerente</label>` : ''}
    <button class="primary" type="submit">${p ? 'Salvar alterações' : 'Cadastrar profissional'}</button>${p ? `<button class="ghost fExc" type="button">${ic('lixo')}Excluir profissional</button>` : ''}<div class="fMsg" role="status"></div></form>`;
  el.innerHTML = `${aviso}<section class="card"><details${data.length ? '' : ' open'}><summary>${ic('mais')}Cadastrar profissional</summary><div style="margin-top:12px">${form(null)}</div></details></section>
    <section class="card"><div class="kicker">Profissionais (${data.length})</div><div class="conv-f"><input class="fQ" type="search" placeholder="Pesquisar por serviço ou nome" aria-label="Pesquisar" value="${esc(busca)}"></div><p class="muted fN" role="status"></p><div class="fL"></div></section>
    <datalist id="fServ">${usados.map((s) => `<option value="${esc(s)}">`).join('')}</datalist>`;
  const q = el.querySelector('.fQ'), ul = el.querySelector('.fL');
  const pintar = () => {
    const l = profBuscar(data, q.value, '');
    el.querySelector('.fN').textContent = l.length ? `${l.length} na lista. Toque em Editar para mudar ou excluir.` : 'Ninguém encontrado.';
    ul.innerHTML = l.map((p) => `<details class="cItem cPes" data-p="${p.id}"><summary><span class="cEd" aria-hidden="true"></span><b>${esc(p.nome)}</b>${p.ativo ? '' : ' <span class="tag gold">Fora da lista</span>'}<div class="muted">${esc(p.servicos.join(', '))} · ${profFoneTxt(p.telefone)}${p.whatsapp ? '' : ' (sem WhatsApp)'}</div></summary></details>`).join('');
    // O formulário só é montado quando a pessoa abre: a lista pode ter centenas de nomes.
    ul.querySelectorAll('details').forEach((d) => { d.ontoggle = () => { if (d.open && !d.querySelector('form')) { d.insertAdjacentHTML('beforeend', form(data.find((p) => p.id === d.dataset.p))); ligar(d.querySelector('form')); } }; });
  };
  const ligar = (f) => {
    const msg = f.querySelector('.fMsg'), p = data.find((x) => x.id === f.dataset.id), erro = (t) => { msg.innerHTML = `<div class="conv-erro">${esc(t)}</div>`; };
    f.onsubmit = async (e) => {
      e.preventDefault(); const c = f.elements, telefone = profFone(c.fone.value), servicos = [...new Set(c.serv.value.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean))];
      if (!telefone) return erro('Confira o telefone: escreva o DDD e o número completo.');
      const telefone2 = c.fone2.value.trim() ? profFone(c.fone2.value) : null;
      if (c.fone2.value.trim() && !telefone2) return erro('Confira o segundo telefone: escreva o DDD e o número completo.');
      if (!servicos.length) return erro('Escreva pelo menos um serviço.');
      const v = { nome: c.nome.value.trim(), telefone, telefone2, servicos, observacao: c.obs.value.trim(), whatsapp: c.zap.checked, ativo: p ? c.ativo.checked : true };
      if (!v.nome) return erro('Escreva o nome.');
      const b = f.querySelector('.primary'); b.disabled = true;
      const { error: er } = p ? await sb.from('prof_profissionais').update(v).eq('id', p.id) : await sb.from('prof_profissionais').insert(v);
      b.disabled = false;
      if (er) return erro(er.code === '23505' ? 'Este nome com este telefone já está cadastrado.' : er.message);
      PROF.lista = null; abaProfissionais(el, sb, `<div class="alert green"><b>${p ? 'Alterado' : 'Cadastrado'}</b>${esc(v.nome)}: ${esc(servicos.join(', '))}, ${profFoneTxt(telefone)}.</div>`, q.value);
    };
    if (p) f.querySelector('.fExc').onclick = () => {
      msg.innerHTML = `<div class="alert red" role="alert" style="margin-top:0"><b>Excluir ${esc(p.nome)}?</b>O contato é apagado e não dá para desfazer. Para só esconder, desmarque "Aparece para supervisor e gerente".<div class="row"><button class="primary fSim" type="button">Sim, excluir</button><button class="ghost fNao" type="button">Cancelar</button></div></div>`;
      msg.querySelector('.fNao').onclick = () => { msg.innerHTML = ''; };
      msg.querySelector('.fSim').onclick = async (ev) => { ev.target.disabled = true; const { error: er } = await sb.from('prof_profissionais').delete().eq('id', p.id); if (er) return erro(er.message); PROF.lista = null; abaProfissionais(el, sb, `<div class="alert green"><b>${esc(p.nome)} foi excluído</b></div>`, q.value); };
    };
  };
  q.oninput = pintar; ligar(el.querySelector('.fForm')); pintar();
}
