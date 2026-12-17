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
