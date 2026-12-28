# Gerador de Escalas ARATAN

Gerador de escalas **5x2** e **12x36** da **ARATAN Gerenciamento e Supervisão**, feito para o celular.

Preencha a empregadora (razão social e CNPJ), o tomador, o mês e o tipo de escala, cadastre os colaboradores (nome completo, matrícula, homens e mulheres) e toque em **Gerar PDF**. O documento sai em nome da empregadora; a ARATAN aparece como fiscalização e supervisão do contrato. O PDF traz o quadro do mês, o resumo por colaborador, a conferência automática, a base legal e uma ficha individual com termo de ciência.

Enquanto houver pendência (dados da empregadora, convenção, matrícula ou alguma regra descumprida), o PDF sai marcado como **RASCUNHO**.

## Regras aplicadas (dezembro de 2026)
- **EC 141/2026**: 5x2 com 2 repousos semanais remunerados (RSR), um preferencialmente no domingo; 42h semanais desde 16/12/2026 e 40h desde 16/12/2027.
- **Portaria MTE 2.041/2026**: RSR de 24h; ao menos 1 repouso a cada 6 dias seguidos (conferido também com o fim do mês anterior e o início do seguinte); domingo de folga para homens preferencialmente ao menos 1 vez a cada 4 semanas.
- **Decreto 13.173/2026, art. 5º**: divisor 210 (42h) e 200 (40h).
- **Jornada de 8h24**: até 15/12/2026 exige acordo de compensação (CLT art. 59; Súmula 85 TST), senão os minutos acima de 8h viram hora extra; desde 16/12/2026, cautelar do STF (ADIs 8.041/8.042).
- **Feriado não é RSR**. Feriado trabalhado (FT) precisa de folga compensatória (padrão: na mesma semana) ou pagamento em dobro (Lei 605/1949, art. 9º; Súmula 146 TST).
- **CLT art. 386** (mulher: domingo de folga a cada 15 dias), **59-A**, **66**, **71**, **73**; **Súmula 60, II, TST**.
- Cobertura mínima do posto por dia (padrão 1) e botão **Distribuir folgas**.
- Feriados nacionais automáticos; estaduais e municipais por município/UF (lista de João Pessoa/PB incluída e editável).

## Como funciona
- HTML, CSS e JavaScript puros, sem servidor. O PDF é gerado no próprio aparelho com [jsPDF](https://github.com/parallax/jsPDF) e [jsPDF-AutoTable](https://github.com/simonbengtsson/jsPDF-AutoTable) (licença MIT, em `vendor/`).
- Regras em `regras.js`. Testes: `node testes/regras.test.js`.
- Os dados digitados ficam salvos só no navegador de quem usa. Dá para salvar e abrir um arquivo .json com todos os dados da escala.
- Pode ser instalado no celular: menu do navegador > **Adicionar à tela inicial**.

---

# Assistente de POPs ARATAN (`pops/`)

Página em `pops/`, publicada em paralelo ao gerador de escalas. O supervisor ou gerente descreve a ocorrência em texto (ex.: "Bloco 4, 3º andar, rachadura próximo da coluna, perto do elevador") e a página:
- indica o **POP principal** (POP-ARA-001 a 015, minuta 0.1) com o passo a passo, e os POPs complementares;
- trata como **urgente** (POP-ARA-006) quando o relato traz sinais de emergência ou agravamento;
- reconhece bloco, torre, andar, unidade e referência;
- monta um registro pronto para copiar ou enviar pelo WhatsApp.

## Como funciona
- Sem servidor e sem IA: a identificação é por palavras-chave, em `pops/fonte/regras.js`.
- **O texto dos POPs fica só no banco** (tabela `pops_textos`, `supabase-pops-textos.sql`) e o app só recebe depois do login de colaborador ou da diretoria (`pops_textos_ler`). **Nunca coloque o texto dos POPs aqui: o repositório e a página são públicos.**
- Sem login, a tela inicial é só vitrine: os cartões aparecem com cadeado e não abrem (`pops/fonte/acesso.js`). Quem entrou guarda uma cópia no aparelho, para consultar sem internet; ela é apagada ao sair.
- O app aberto pergunta por `versao.json` (gerado pelo `build.py`) ao voltar para a tela e a cada 10 minutos, e se atualiza sozinho onde nada se perde; no meio de uma tarefa, mostra um botão (`pops/fonte/atualizar.js`). A data da versão fica no fim da tela inicial. Sempre publique `versao.json` junto. Teste: `node teste-atualizar.cjs`.
- Teste de quem vê o quê: `sh teste-ponto.sh --so-criar && POPS_JSON=arquivo-com-os-textos.json node teste-acesso.cjs`. Outros testes que usam os textos também leem `POPS_JSON`.
- Depois de mudar regras ou layout (`pops/fonte/template.html`), gere de novo: `python3 pops/fonte/build.py` (gera `pops/index.html`).
- Testes de relatos: `node pops/fonte/test_app.js`.

## Assistente de voz (sem IA e sem custo; no código: Jarvis)
- Botão **Assistente de voz** no Gerador de Escalas e no Assistente de POPs. O próprio navegador reconhece a fala e lê a resposta.
- Escalas: "escala 12 por 36", "mês de março", "condomínio ...", "adicionar Maria Souza", "distribuir folgas", "o que falta", "gerar PDF", "abrir POPs".
- POPs: descreva a ocorrência e ele indica o POP e lê gravidade, abordagem e passos; "ler todos os passos", "copiar registro", "abrir escalas".
- Núcleo em `jarvis/jarvis.js` (mesmo arquivo do aratan-registro), comandos das escalas em `jarvis-escala.js`, dos POPs em `pops/fonte/jarvis-pops.js` (embutido no `pops/index.html` pelo build).


## Início e ponto do colaborador (`pops/#ponto`)
- `pops/` abre na tela inicial, com **Assistente de POPs** (`#pops`) e **Ponto** (`#ponto`). Diretoria: `#diretoria`.
- Quatro marcações: entrada, saída para o almoço, volta do almoço e saída. Cada uma grava localização e hora do servidor juntas.
- Quem decide é o banco (`pops/fonte/diretoria/supabase-ponto.sql`): login do colaborador, raio do condomínio, saltos impossíveis de localização. As tabelas não têm acesso direto; só a diretoria consulta.
- Um site não detecta com certeza GPS falso; os sinais suspeitos aparecem na aba **Avisos do ponto**.
- Tela do colaborador em `pops/fonte/ponto.js`; abas da diretoria em `pops/fonte/diretoria/ponto-admin.js` (`npm run build`, depois `build.py`).
- Jornada por colaborador, tolerância e textos dos avisos (`ponto_regras`): fora do horário, o servidor só registra com o ciente e guarda o texto mostrado (`ponto_avisos`). A hora gravada é sempre a real. `ponto_dias` calcula a sequência de dias fora do horário.
- Frase do dia abaixo do "Olá, fulano": lista em `pops/fonte/frases.js`, uma por dia, diferente para cada colaborador (`numero`), sem repetir até passar por todas. Frase com autor só entra com a fonte conferida. Teste: `node pops/fonte/testar-frases.js`.
- O colaborador troca a própria senha na tela do ponto (`ponto_trocar_senha`): pede a atual e encerra os outros aparelhos.
- Ao abrir o ponto, `pops/fonte/localizacao.js` confere se a localização funciona, pede a permissão e mostra o caminho quando está bloqueada ou desligada. Teste: `node teste-localizacao.cjs`.
- Hora do celular alterada: com internet vale sempre a hora do servidor. Sem internet, `relogioVer` (fila.js) e `relogioVigiar` (ponto.js) percebem relógio que volta no tempo, e o banco compara com o servidor e com a hora do GPS; o registro sai com o alerta `relogio` e os detalhes na coluna `relogio`. Teste: `node teste-relogio.cjs`.
- Sem internet, o ponto fica no aparelho (`pops/fonte/fila.js`, IndexedDB) e vai sozinho depois por `ponto_registrar_offline`; o service worker tenta mesmo com o app fechado (Android). O colaborador não vê aviso; a diretoria vê "celular sem internet". Precisa ter entrado uma vez com internet. Teste: `node teste-offline.cjs`.
- Provinha e ranking (`#ranking`, `pops/fonte/prova.js`, `supabase-provinha.sql`): depois do ciente, o servidor sorteia 5 perguntas do POP lido, entrega uma por vez (sem limite de tempo, dá para voltar), corrige uma vez (10 pontos por acerto) e soma sem zerar. Colegas do mesmo condomínio recebem POPs diferentes no dia. Quem sai da provinha no meio recebe outras perguntas; na segunda saída, outro POP para ler (tabela `prova_saidas`, visível na diretoria). **As perguntas e o gabarito ficam só no banco: nunca coloque aqui, o repositório é público.** A diretoria edita na aba Provinhas e ranking. Testes: `teste-provinha.sql` e `node teste-provinha.cjs`.
- Notificações da diretoria: cada ponto gravado dispara o gatilho `push_ao_registrar` (`supabase-notificacoes.sql`), que chama a função `avisar-diretoria` do Supabase (`avisar-diretoria/index.ts`) e envia Web Push aos aparelhos ligados na aba **Notificações**. Falha no envio nunca impede o ponto. **As chaves são geradas no servidor e ficam só no banco.** No iPhone, só funciona com o app na Tela de Início (iOS 16.4+). Teste: `node teste-notificacoes.cjs`.
- Cargo (Colaborador, Supervisor ou Gerente) não muda regra do ponto; só supervisor e gerente veem os profissionais validados.
- Profissionais validados (`#profissionais`, `pops/fonte/prof.js`, `supabase-profissionais.sql`): supervisor e gerente pesquisam por serviço, problema ou nome, chamam no WhatsApp, ligam ou enviam o contato. O Assistente de POPs indica até 3 por área quando o relato pede um serviço, com a mensagem já escrita. As áreas e os termos ficam em `PROF_AREAS`. A diretoria cadastra na aba **Profissionais**. **Nomes e telefones ficam só no banco: nunca coloque aqui, o repositório é público.** Teste: `sh teste-ponto.sh --so-criar && node teste-profissionais.cjs`.
- Testes: `sh teste-ponto.sh`; `sh teste-ponto.sh --so-criar && node teste-ponto.cjs`; `node teste-navegador.cjs` (em `pops/fonte/diretoria/`).

## POP do dia: leitura diária obrigatória (`pops/#leitura`)
- Cada colaborador lê um POP por dia, com o mesmo login do ponto, e dá o ciente. O servidor escolhe o POP e não repete até a pessoa ler todos; depois começa outro ciclo.
- Ordem: no primeiro ciclo, segurança primeiro (`ORDEM` em `leitura-admin.js`); depois, texto novo ou alterado e os lidos há mais tempo.
- O lembrete aparece no início e no ponto, mas nunca impede de bater o ponto nem de consultar um POP numa ocorrência.
- O ciente libera depois de rolar até o fim e de um tempo mínimo conferido no servidor. Fica gravado com a versão exata do texto e não pode ser alterado nem apagado pelo app.
- Mudou um POP? Atualize a linha dele em `pops_textos`; a diretoria libera a versão nova na aba **Leitura de POPs**.
- Banco em `pops/fonte/diretoria/supabase-leitura.sql` (depois do `supabase-ponto.sql`); telas em `pops/fonte/leitura.js` e `pops/fonte/diretoria/leitura-admin.js`.
- Testes: `sh teste-ponto.sh --so-criar && node teste-leitura.cjs`; SQL em `teste-leitura.sql`.
- Contabilidade (área **Acesso Sócio Investidor**; `contab-lib.js` faz as contas, `contab-admin.js` as telas, `supabase-contabilidade.sql` o banco): lançamentos, sócios, gráfico de entradas e saídas, relatório em PDF e CSV. Cada lançamento é receita, aporte de sócio, despesa, investimento ou retirada. Lucro ou prejuízo = receitas menos despesas; aporte e investimento não entram nessa conta. O previsto e o aporte em bens não mexem no saldo. Conta a pagar marcada com `reserva` no banco segura os aportes já pagos do mesmo projeto: o sócio fica em dia, e o valor só entra no saldo quando a conta é paga. A função `contabilidade-planilha` do Supabase entrega os lançamentos, só para leitura e com chave, à planilha do Google Drive, que se atualiza sozinha. **Nomes, valores, comprovantes e a chave nunca vêm para cá: o repositório é público.** Teste: `sh teste-ponto.sh --so-criar && node teste-contabilidade.cjs`.
- Diretoria em duas áreas: `#diretoria` mostra a escolha entre **Diretoria Operacional** (`#diretoria-operacional`, `painel.js`) e **Acesso Sócio Investidor** (`#diretoria-contabilidade`, `contab-admin.js`, com menu próprio e um endereço por tela). O login da diretoria abre as duas; o do sócio, só a Contabilidade.
- Acesso do sócio à Contabilidade (só para ver): a diretoria cadastra o sócio, dá o acesso e desliga em Diretoria Operacional > Sócios investidores (`socio-admin.js`). A senha padrão fica só no banco (`fin_config`); quem entra com ela recebe a recomendação de trocar. Cada entrada do sócio fica em `fin_entradas` e avisa a diretoria no alto do painel e por notificação no celular; o sócio nunca recebe notificação. A função `socio-acesso` do Supabase cria o login e a tabela `fin_acessos` diz quem lê; o banco recusa qualquer escrita e todo o restante do painel. Diretor cadastrado como sócio fica fora das telas e do relatório desmarcando "Mostrar como investidor na contabilidade" (`fin_socios.investidor`). O sócio entra pelo Acesso Sócio Investidor com o nome (`login`), conferido na função `socio-acesso`, que limita a 5 tentativas em 15 minutos; o e-mail do login é sorteado e fica só no banco. Teste: `sh teste-ponto.sh --so-criar && node teste-acesso-socio.cjs` (precisa do Deno).
- Entrada com biometria (`pops/fonte/biometria.js`, colaborador e diretoria): depois de entrar com a senha, a pessoa pode ativar a digital ou o rosto do celular (WebAuthn). O aparelho confere a biometria e assina um desafio; a função `biometria` do Supabase (`biometria/index.ts`) confere a assinatura e abre um acesso normal. No banco fica só a chave pública (`supabase-biometria.sql`). Senha nova, colaborador desativado ou diretoria removida desligam a biometria. Aparelho sem biometria continua só com a senha. **A biometria fica presa ao endereço `aratan2026.github.io`: se o app mudar de endereço, troque `ORIGEM` na função e todos ativam de novo.** Teste: `node teste-biometria.cjs` (precisa do Deno).
- Painel da diretoria travado (`pops/fonte/diretoria/trava.js`): depois de 1 hora sem usar o app (`PRAZO`), aberto ou fechado, pede a biometria ou a senha; antes disso, entra direto. É um bloqueio de tela: o acesso continua aberto, as notificações seguem e o que estava sendo preenchido não se perde.
