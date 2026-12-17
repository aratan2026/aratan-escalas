# Gerador de Escalas ARATAN

Gerador de escalas **5x2** e **12x36** da **ARATAN Gerenciamento e Supervisão**, feito para o celular.

Preencha o condomínio, o mês e o tipo de escala, cadastre os colaboradores (homens e mulheres) e toque em **Gerar PDF**. O PDF sai com o logo da ARATAN, o quadro do mês, o resumo por colaborador, a conferência legal e uma ficha individual com termo de ciência.

## Regras aplicadas (dezembro de 2026)
- **EC 141/2026** (fim da escala 6x1): 5 dias de trabalho e 2 de repouso semanal remunerado; limite de 42h semanais desde 16/12/2026 e 40h a partir de 16/12/2027.
- **CLT art. 59-A** (12x36), **66** (11h entre jornadas), **71** (intervalo), **73** (adicional noturno e hora reduzida), **386** (domingo de folga a cada 15 dias para mulheres).
- **Súmula 60, II, TST** (prorrogação do trabalho noturno) e **Lei 605/1949, art. 9º** (feriado trabalhado).
- O app não deixa gerar o PDF quando a escala descumpre essas regras. Feriados estaduais e municipais e a convenção coletiva local devem ser conferidos à parte.

## Como funciona
- HTML, CSS e JavaScript puros, sem servidor. O PDF é gerado no próprio aparelho com [jsPDF](https://github.com/parallax/jsPDF) e [jsPDF-AutoTable](https://github.com/simonbengtsson/jsPDF-AutoTable) (licença MIT, em `vendor/`).
- Regras em `regras.js`. Testes: `node testes/regras.test.js`.
- Os dados digitados ficam salvos só no navegador de quem usa.
- Pode ser instalado no celular: menu do navegador > **Adicionar à tela inicial**.
