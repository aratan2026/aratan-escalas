// Frase do dia, abaixo do "Olá, fulano". Uma por dia (horário de Brasília), diferente para cada colaborador, sem repetir até passar por todas.
// Com autor: só frases com a fonte conferida (obra ou discurso ao lado). As demais foram escritas para a ARATAN.
const FRASES = [
  // Motivação
  "Todo dia é uma nova chance de fazer bem feito.",
  "Comece com calma, siga com firmeza e termine com orgulho.",
  "Você já venceu muitos dias difíceis. Hoje você também consegue.",
  "Um passo de cada vez também leva longe.",
  "A sua atitude pode mudar o dia de alguém.",
  "Confie no que você sabe e peça ajuda no que ainda não sabe. Isso também é força.",
  "Coragem não é fazer tudo sem medo. É fazer o que é certo com cuidado.",
  "O que você faz com vontade ganha outro valor.",
  "Não espere o dia perfeito. Faça o melhor com o dia que você tem.",
  "Grandes conquistas são feitas de pequenos cuidados repetidos.",
  "Respire fundo. Você dá conta, uma tarefa de cada vez.",
  "Se ontem não foi bom, hoje é uma página em branco.",
  "Disciplina é continuar mesmo quando a empolgação descansa.",
  "Acredite no seu esforço: ele aparece, mesmo quando ninguém comenta na hora.",
  "O bom humor deixa o trabalho mais leve para você e para quem está por perto.",
  "Quem faz com carinho deixa a sua marca.",
  "Os desafios de hoje são a experiência de amanhã.",
  "Você é capaz de mais do que imagina.",
  "Persistir é dar mais uma chance ao que importa para você.",
  "Uma boa atitude abre portas que a pressa não abre.",
  "Faça hoje algo de que você vai se orgulhar quando chegar em casa.",
  "Cada dia bem vivido é uma vitória que ninguém tira de você.",
  "Foque no que está nas suas mãos. É ali que a mudança começa.",
  "Nem todo dia será fácil, mas todo dia pode ensinar alguma coisa.",
  "A constância vence a pressa.",
  "Cuide dos seus pensamentos: eles trabalham junto com você.",
  "Dificuldade não é sinal para desistir. Às vezes é só sinal para fazer de outro jeito.",
  "Um sorriso sincero também é uma forma de trabalhar bem.",
  "Você não precisa ser perfeito. Precisa estar presente e fazer com cuidado.",
  "O sucesso de hoje pode ser simples: fazer o certo, do jeito certo.",
  "Quem tem um propósito encontra força até nos dias mais longos.",
  "Comemore também as pequenas vitórias. Elas sustentam as grandes.",
  "Sua energia chega antes das suas palavras. Traga a melhor que puder.",
  "Recomeçar não é voltar ao zero. É continuar com mais experiência.",
  "Descansar bem também faz parte de trabalhar bem.",
  "Esperança é acreditar no amanhã e cuidar do hoje.",
  "Valorize o seu caminho. Só você sabe o que já superou para chegar até aqui.",
  "Transforme a preocupação em um próximo passo.",
  "Um problema dividido com a equipe fica menor.",
  "A melhor hora para fazer a diferença é agora.",
  // Você é importante para a ARATAN
  "Você é importante para a ARATAN. O seu trabalho faz a diferença todos os dias.",
  "Quando você cuida do seu posto, muitas famílias vivem com mais tranquilidade.",
  "A ARATAN é feita de pessoas, e você é uma delas. Que bom contar com você.",
  "O seu profissionalismo é o que os moradores lembram quando pensam na ARATAN.",
  "Por trás de um condomínio bem cuidado, há alguém como você.",
  "O seu trabalho nem sempre recebe aplauso, mas sempre faz falta quando não está lá.",
  "Cada bom atendimento seu fortalece o nome da ARATAN e o seu.",
  "Você não ocupa só um posto. Você representa a confiança que depositam em nós.",
  "A excelência da ARATAN começa em cada pessoa da equipe. Começa em você.",
  "Alguém está mais tranquilo hoje porque você está no seu posto.",
  "Não existe função pequena quando o trabalho é cuidar de pessoas.",
  "A sua dedicação é vista e tem valor para nós.",
  "O que você faz com respeito volta em confiança.",
  "A ARATAN agradece pelo cuidado que você coloca em cada detalhe.",
  "Seu jeito de receber as pessoas pode ser a melhor parte do dia delas.",
  "Você faz parte do que nos orgulha.",
  "Nenhuma tecnologia substitui a sua atenção e o seu cuidado.",
  "A sua presença traz segurança. A sua postura traz confiança.",
  "Conte com a equipe, porque a equipe conta com você.",
  "A sua experiência tem valor. Compartilhe o que você sabe.",
  "Um condomínio funciona bem porque pessoas como você fazem bem a sua parte.",
  "Sua opinião importa. Se vir algo que pode melhorar, fale com a Gerência.",
  "Quando você faz bem o seu trabalho, todo mundo à sua volta trabalha melhor.",
  "O nosso compromisso é cuidar bem. Obrigado por fazer isso acontecer.",
  "A sua segurança vem primeiro. Cuide de você enquanto cuida dos outros.",
  // Profissionalismo
  "Profissionalismo é fazer certo mesmo quando ninguém está olhando.",
  "Pontualidade é uma forma silenciosa de respeito.",
  "Educação e firmeza podem andar juntas. É assim que um bom profissional se destaca.",
  "Ouvir com atenção resolve metade do problema.",
  "Um uniforme bem cuidado e um bom cumprimento já dizem muito sobre você.",
  "Quem anota bem hoje evita dúvida amanhã.",
  "Seguir o procedimento é proteger você, a equipe e os moradores.",
  "Diante de um conflito, a sua calma é a sua melhor ferramenta.",
  "Trate cada pessoa como você gostaria que tratassem alguém da sua família.",
  "Detalhe não é exagero. Detalhe é cuidado.",
  "Na dúvida, pergunte. Bons profissionais não adivinham.",
  "Discrição também é competência. O que você vê no trabalho pede respeito.",
  "Cumprir o combinado constrói uma reputação que fala por você.",
  "Um erro contado cedo é mais fácil de resolver.",
  "Seriedade no trabalho e gentileza no trato: essa combinação nunca falha.",
  "Quem respeita o seu horário e o dos colegas faz a equipe toda andar bem.",
  "Antes de reagir, respire. Antes de responder, escute.",
  "Fazer bem feito da primeira vez é cuidar do seu próprio tempo.",
  "A confiança leva tempo para nascer. Ela cresce em cada atitude correta.",
  "O seu nome é a sua marca. Assine cada dia com capricho.",
  // Crescimento profissional e pessoal
  "Aprenda uma coisa nova hoje. Em um ano, você vai se surpreender.",
  "Crescer é ser um pouco melhor do que você foi ontem.",
  "Conhecimento é uma bagagem que não pesa e ninguém tira de você.",
  "Quem aceita uma correção com humildade cresce mais rápido.",
  "Todo bom profissional já foi iniciante. Continue.",
  "Sonhe com o futuro e prepare-se para ele um pouco por dia.",
  "Investir em você é uma obra que nunca fica velha.",
  "Pergunte, observe, pratique. É assim que se aprende de verdade.",
  "Ensinar um colega é uma das melhores formas de aprender.",
  "Crescimento de verdade aparece no trabalho e também em casa.",
  "Leia um pouco todos os dias. Pequenas leituras abrem grandes caminhos.",
  "O elogio anima, mas a crítica bem ouvida também constrói.",
  "Tenha metas do seu tamanho e vá aumentando com o tempo.",
  "O que você treina hoje vira segurança amanhã.",
  "Compare-se com quem você era, não com os outros.",
  "Mudar de ideia depois de aprender é sinal de maturidade.",
  "Oportunidade gosta de encontrar gente preparada.",
  "Cuidar da saúde, do sono e da família também é crescer.",
  "Você não precisa saber tudo. Precisa continuar com vontade de aprender.",
  "Cada responsabilidade bem cumprida prepara você para a próxima.",
  "Conhecer os seus limites é o começo para superá-los com segurança.",
  "Seja paciente com o seu processo. Raízes fortes crescem em silêncio.",
  "Quem cuida bem do pouco está pronto para cuidar de mais.",
  "O seu futuro também é feito das escolhas simples de hoje.",
  "Aprender com a experiência dos outros encurta o caminho.",
  // Autoria conferida
  ["Todos nós sabemos alguma coisa. Todos nós ignoramos alguma coisa. Por isso, aprendemos sempre.", "Paulo Freire"],                  // A importância do ato de ler
  ["Ninguém ignora tudo, ninguém sabe tudo.", "Paulo Freire"],                                                                          // A importância do ato de ler
  ["Criar o que não existe ainda deve ser a pretensão de todo sujeito que está vivo.", "Paulo Freire"],                                 // Folha de S. Paulo, 8/1/1997
  ["De longe, o melhor prêmio que a vida oferece é a chance de trabalhar com empenho em algo que vale a pena.", "Theodore Roosevelt"], // Discurso em Syracuse, 7/9/1903
  ["Nada de grande jamais foi conquistado sem entusiasmo.", "Ralph Waldo Emerson"],                                                     // Circles
  ["A recompensa de uma coisa bem feita é tê-la feito.", "Ralph Waldo Emerson"],                                                        // New England Reformers
  ["Tudo vale a pena se a alma não é pequena.", "Fernando Pessoa"],                                                                     // Mensagem, Mar Português
  ["Põe quanto és no mínimo que fazes.", "Fernando Pessoa (Ricardo Reis)"],                                                             // Odes de Ricardo Reis, 14/2/1933
  ["Mestre não é quem sempre ensina, mas quem de repente aprende.", "Guimarães Rosa"],                                                  // Grande sertão: veredas
  ["Vivendo se aprende; mas o que se aprende, mais, é só a fazer outras maiores perguntas.", "Guimarães Rosa"],                         // Grande sertão: veredas
  ["Não é porque as coisas são difíceis que não ousamos; é porque não ousamos que elas são difíceis.", "Sêneca"],                       // Cartas a Lucílio, 104
  ["Quem ensina também aprende.", "Sêneca"],                                                                                            // Cartas a Lucílio, 7
  ["Quando não se sabe a que porto se vai, nenhum vento é favorável.", "Sêneca"],                                                       // Cartas a Lucílio, 71
  ["Aprendi que a coragem não é a ausência do medo, mas o triunfo sobre ele.", "Nelson Mandela"],                                       // Longo caminho para a liberdade
  ["Depois de subir uma grande montanha, descobrimos que há muitas outras para subir.", "Nelson Mandela"],                              // Longo caminho para a liberdade
  ["O otimismo é a fé que leva à realização; nada pode ser feito sem esperança.", "Helen Keller"],                                      // Optimism, 1903
  ["Embora o mundo esteja cheio de sofrimento, está cheio também da sua superação.", "Helen Keller"],                                   // Optimism, 1903
  ["A vida não é fácil para nenhum de nós. Precisamos ter perseverança e, acima de tudo, confiança em nós mesmos.", "Marie Curie"],     // Carta ao irmão, 18/3/1894
  ["Todo trabalho que eleva a humanidade tem dignidade e importância.", "Martin Luther King Jr."],                                      // Strength to Love, 1963
  ["Todos podem ser grandes, porque todos podem servir.", "Martin Luther King Jr."],                                                    // The Drum Major Instinct, 4/2/1968
  ["A hora é sempre certa para fazer o que é certo.", "Martin Luther King Jr."],                                                        // The Papers of M. L. King Jr., v. VII
  ["O sucesso se mede menos pela posição alcançada na vida do que pelos obstáculos superados.", "Booker T. Washington"],                // Up from Slavery, cap. 2
  ["As pessoas mais felizes são as que mais fazem pelos outros.", "Booker T. Washington"],                                              // Up from Slavery, cap. 4
  ["O que precisamos aprender para fazer, aprendemos fazendo.", "Aristóteles"],                                                         // Ética a Nicômaco, II
  ["O obstáculo no caminho se torna o caminho.", "Marco Aurélio"],                                                                      // Meditações, V.20
  ["As pessoas existem umas para as outras.", "Marco Aurélio"],                                                                         // Meditações, VIII.59
  ["Caminhante, não há caminho: o caminho se faz ao andar.", "Antonio Machado"],                                                        // Provérbios e cantares, XXIX
];
// O salto alterna os temas de um dia para o outro. A distância separa os colaboradores: no mesmo dia cada um recebe uma frase,
// e a que um lê hoje só chega ao próximo semanas depois. Nenhum dos dois pode ter divisor comum com o total de frases (o teste confere).
const FRASES_SALTO = 47, FRASES_DISTANCIA = 52, FRASES_INICIO = 60;
// Número da pessoa: vem do banco e nunca se repete. Em banco sem a coluna "numero", sai do nome (raramente dois nomes podem coincidir).
const fraseNumero = s => s.numero || [...s.nome].reduce((h, c) => (h * 31 + c.codePointAt(0)) % 1000003, 7);
function fraseDoDia(quando, numero){
  const dia = Math.round(Date.parse(new Date(quando).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }) + "T00:00:00Z") / 864e5);
  const f = FRASES[((dia + (numero || 0) * FRASES_DISTANCIA) * FRASES_SALTO + FRASES_INICIO) % FRASES.length];
  return Array.isArray(f) ? { texto: f[0], autor: f[1] } : { texto: f, autor: "" };
}
