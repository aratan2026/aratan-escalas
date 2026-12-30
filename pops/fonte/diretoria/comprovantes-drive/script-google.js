// ARATAN: copia para o Drive os comprovantes que os sócios enviam no aplicativo e manda por e-mail os lembretes de pagamento.
// Roda na conta Google da empresa (script.google.com). Instalar uma vez: colar tudo, escolher "instalar" e clicar em Executar.
// CHAVE e PASTA são preenchidas só na cópia entregue à diretoria. NUNCA coloque os valores de verdade aqui: o repositório é público.
const CHAVE = 'COLOQUE_A_CHAVE';
const PASTA = 'COLOQUE_O_CODIGO_DA_PASTA';
const ENDERECO = 'https://trnifuwkcrftwugjoprn.supabase.co/functions/v1/comprovantes-drive';

function instalar() {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));   // rodar de novo não duplica
  ScriptApp.newTrigger('copiar').timeBased().everyMinutes(10).create();
  const n = copiar();
  console.log('PRONTO! Pasta: ' + DriveApp.getFolderById(PASTA).getName() + '. Comprovantes copiados agora: ' + n + '. Comprovantes e lembretes: daqui em diante é automático, a cada 10 minutos.');
}

function copiar() {
  const trava = LockService.getScriptLock(); if (!trava.tryLock(1000)) return 0;
  let n = 0;
  try {
    const r = pedir({ email: true });
    (r.lembretes || []).forEach((m) => {
      try { MailApp.sendEmail({ to: m.para, subject: m.assunto, body: m.texto, htmlBody: m.html, name: 'ARATAN Gerenciamento e Supervisão', inlineImages: imagens(m) }); pedir({ lembrete: m.id }); } catch (e) { console.error('Lembrete: ' + e); }
    });
    r.itens.forEach((i) => {
      try {   // um arquivo com problema fica para a próxima vez e não segura os outros
        let arq;
        if (i.drive_id) arq = DriveApp.getFileById(i.drive_id).setName(i.nome);
        else {
          let pasta = DriveApp.getFolderById(PASTA);
          i.pasta.forEach((nome) => { const f = pasta.getFoldersByName(nome); pasta = f.hasNext() ? f.next() : pasta.createFolder(nome); });
          const ja = pasta.getFilesByName(i.nome);
          arq = ja.hasNext() ? ja.next() : pasta.createFile(UrlFetchApp.fetch(i.url).getBlob().setName(i.nome));
        }
        pedir({ feito: { id: i.id, drive_id: arq.getId(), devolvido: i.devolvido } }); n++;
      } catch (e) { console.error(i.nome + ': ' + e); }
    });
  } finally { trava.releaseLock(); }
  return n;
}

function imagens(m) {
  const r = { logo: UrlFetchApp.fetch(m.logo).getBlob().setName('aratan.png') };
  if (m.qr) r.qr = Utilities.newBlob(Utilities.base64Decode(m.qr), 'image/gif', 'pix.gif');
  return r;
}

function pedir(d) {
  return JSON.parse(UrlFetchApp.fetch(ENDERECO, { method: 'post', contentType: 'application/json', payload: JSON.stringify(Object.assign({ chave: CHAVE }, d)) }).getContentText());
}
