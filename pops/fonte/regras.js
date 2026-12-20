// Mapa de palavras-chave -> POP. Termos em minúsculas, sem acento.
// Cada termo casa por "começo de palavra" (ex.: "rachad" casa rachadura, rachado).
// peso: 3 = indica fortemente o POP; 2 = indica; 1 = pista fraca.
const REGRAS = {
  "POP-ARA-001": [
    [3, ["pop desatualizad", "pop errad", "pop antig", "versao do pop", "versao antiga", "documento desatualizad", "procedimento desatualizad", "revisar o pop", "revisao do pop", "criar um pop", "novo pop", "instrucao de trabalho"]],
    [2, ["checklist desatualizad", "formulario desatualizad", "procedimento errad", "procedimento inadequad", "procedimento nao funciona", "documento obsolet"]],
    [1, ["pop", "formulario", "documento"]],
  ],
  "POP-ARA-002": [
    [3, ["vistoria", "vistoriar", "inspecao", "inspecionar", "ronda", "planejar vistoria", "cronograma de vistoria"]],
    [2, ["checklist de campo", "visita tecnica", "verificacao de campo", "acesso negado a area"]],
    [1, ["encontrei", "constatei", "identifiquei", "observei", "verifiquei", "notei"]],
  ],
  "POP-ARA-003": [
    [3, ["nao conformidade", "acao corretiva", "rachad", "trinca", "fissura", "infiltra", "vazament", "goteira", "mofo", "bolor", "umidade", "desplaca", "reboco", "ferrugem", "corrosao", "armadura exposta", "ferragem exposta", "quebrad", "danificad", "estragad", "com defeito", "defeituos"]],
    [2, ["defeito", "falha", "problema", "lampada queimada", "queimad", "descascad", "pintura", "piso solto", "piso quebrado", "ceramica", "azulejo", "entupid", "entupimento", "esgoto", "mau cheiro", "portao", "interfone", "bomba", "elevador parado", "elevador com", "sujeira", "sujo", "lixo acumulado", "irregularidade na instalac", "corrimao", "guarda corpo", "telha", "calha", "impermeabiliza", "afundad", "desnivel", "buraco"]],
    [1, ["coluna", "pilar", "viga", "laje", "parede", "teto", "muro", "fachada", "garagem", "escada", "hall", "corredor", "piscina", "playground", "salao", "elevador"]],
  ],
  "POP-ARA-004": [
    [3, ["terceirizad", "empresa de limpeza", "empresa de portaria", "empresa de jardinagem", "empresa de manutencao", "empresa de seguranca", "preposto", "prestador de servico", "prestadora"]],
    [2, ["faxineir", "auxiliar de limpeza", "porteiro", "porteira", "vigia", "vigilante", "jardineiro", "zelador", "limpeza mal feita", "limpeza nao foi feita", "nao foi feita", "nao foi limp", "nao limparam", "nao limpou", "posto descoberto", "posto vazio", "falta de funcionario", "funcionario da empresa", "funcionaria da empresa"]],
    [1, ["limpeza", "portaria", "jardinagem", "jardim", "uniforme"]],
  ],
  "POP-ARA-005": [
    [3, ["morador reclam", "moradora reclam", "reclamacao de morador", "reclamacao do morador", "solicitacao de morador", "pedido de morador", "pedido do morador", "condomino reclam", "condomina reclam", "morador pediu", "moradora pediu", "morador solicit", "morador quer"]],
    [2, ["reclamacao", "reclamou", "reclamando", "solicitacao", "solicitou", "condomino", "condomina", "morador", "moradora", "inquilino", "barulho", "vizinho"]],
    [1, ["pediu", "pedido", "apto", "apartamento"]],
  ],
  "POP-ARA-006": [
    [3, ["emergencia", "incendio", "fogo", "fumaca", "cheiro de gas", "vazamento de gas", "desabamento", "desabou", "desabando", "colapso", "risco de queda", "risco de desab", "choque eletrico", "curto circuito", "faisca", "alagamento", "alagad", "inundacao", "inundad", "ferido", "ferida", "desmaio", "desmaiou", "inconsciente", "parada cardiaca", "samu", "bombeiro", "policia", "assalto", "invasao", "invadiu", "preso no elevador", "presa no elevador", "pessoas presas", "explosao", "risco grave", "risco iminente"]],
    [2, ["risco", "perigo", "perigos", "urgente", "grave", "gravissim", "estalo", "estalando", "cedendo", "inclinad", "fio exposto", "fios expostos", "fiacao exposta", "caiu", "queda", "desprendendo", "soltando", "isolar", "evacuar"]],
    [1, ["ocorrencia", "acionar", "estrutural", "aumentando", "abrindo"]],
  ],
  "POP-ARA-007": [
    [3, ["entrar no apartamento", "entrar na unidade", "acesso a unidade", "acesso ao apartamento", "unidade privativa", "area tecnica", "casa de maquinas", "sala de maquinas", "barrilete", "subestacao", "sala de bombas", "casa de bombas", "cabine primaria"]],
    [2, ["acesso", "chave", "telhado", "cobertura", "caixa d agua", "caixa dagua", "reservatorio", "shaft", "morador nao deixou entrar", "recusou o acesso", "recusou a entrada"]],
    [1, ["entrar", "ingresso", "cracha"]],
  ],
  "POP-ARA-008": [
    [3, ["camera", "cameras", "cftv", "videomonitoramento", "imagens", "imagem da camera", "gravacao", "gravacoes", "filmagem", "filmou", "video da"]],
    [2, ["ver as imagens", "pediu as imagens", "pediu imagem", "monitoramento", "dvr"]],
  ],
  "POP-ARA-009": [
    [3, ["vazamento de dados", "dados pessoais", "lgpd", "hacker", "hackead", "invadiram a conta", "conta invadida", "senha vazada", "phishing", "golpe", "email falso", "e mail falso", "virus", "ransomware", "planilha enviada errad", "enviei para a pessoa errada", "enviado para a pessoa errada", "grupo errado"]],
    [2, ["senha", "dados de morador", "dados dos moradores", "lista de moradores", "whatsapp clonado", "celular perdido", "perdi o celular", "notebook perdido", "documento extraviado", "extravi"]],
  ],
  "POP-ARA-010": [
    [3, ["acidente de trabalho", "me machuquei", "se machucou", "machucou", "machucad", "cat ", "comunicacao de acidente", "acidente com o veiculo", "acidente de transito", "bati o carro", "batida no carro", "carro da empresa", "veiculo da empresa", "veiculo corporativo", "furtaram", "furto", "roubaram", "roubo"]],
    [2, ["acidente", "cortei", "me cortei", "cortou", "corte na mao", "torceu", "torci", "escorregou", "escorreguei", "caiu da escada", "levei um choque", "tomou choque", "quase acidente", "equipamento danificado", "celular da empresa quebr", "radio quebr"]],
  ],
  "POP-ARA-011": [
    [3, ["entrega de equipamento", "devolucao de equipamento", "termo de responsabilidade", "celular corporativo", "celular da empresa", "radio da empresa", "notebook da empresa", "epi", "epis", "entregar o uniforme", "devolver o uniforme"]],
    [2, ["devolver", "devolucao", "entregar equipamento", "ferramenta", "ferramentas", "notebook", "radio", "uniforme", "cracha"]],
  ],
  "POP-ARA-012": [
    [3, ["passagem de servico", "passagem de turno", "troca de turno", "substituicao", "substituto", "substituir o supervisor", "cobrir as ferias", "cobertura de ferias", "vou sair de ferias", "entrar de ferias"]],
    [2, ["ferias", "afastamento", "afastado", "atestado", "licenca", "folga", "ausencia", "pendencias", "carteira de empreendimentos", "cobrir"]],
  ],
  "POP-ARA-013": [
    [3, ["relatorio gerencial", "relatorio mensal", "relatorio ao sindico", "relatorio para o sindico", "relatorio do mes", "relatorio ao cliente", "relatorio para o cliente"]],
    [2, ["relatorio", "indicadores", "prestacao de contas"]],
  ],
  "POP-ARA-014": [
    [3, ["novo colaborador", "nova colaboradora", "novo profissional", "novo supervisor", "nova supervisora", "integracao", "onboarding", "acolhimento", "primeiro dia", "recem contratad"]],
    [2, ["admissao", "admitido", "contratado", "contratamos", "treinamento inicial", "novato", "novata"]],
  ],
  "POP-ARA-015": [
    [3, ["denuncia", "denunciar", "assedio", "assediou", "discriminacao", "fraude", "desvio de", "propina", "medida disciplinar", "advertencia", "suspensao", "justa causa", "falta grave", "conduta inadequada do colaborador", "conduta inadequada do supervisor"]],
    [2, ["conduta", "comportamento inadequado", "desrespeito", "agressao verbal", "ofendeu", "xingou", "embriagad", "alcoolizad", "atrasos", "faltou ao trabalho", "irregularidade"]],
  ],
};

// Sinais de possível problema estrutural: o regulamento ainda não tem POP específico.
const ESTRUTURAL = ["rachad", "trinca", "fissura", "desplaca", "armadura exposta", "ferragem exposta", "recalque", "afundad", "laje cedendo", "viga", "pilar", "coluna", "estrutural", "inclinad"];
// Sinais de agravamento que exigem tratar como ocorrência urgente.
const AGRAVANTES = ["aumentando", "abrindo", "estalo", "estalando", "cedendo", "desprendendo", "caindo", "caiu", "soltando", "inclinad", "risco", "perigo", "grande", "larga", "profunda", "armadura exposta", "ferragem exposta", "desplaca", "infiltracao forte"];

// ---- Risco de vida (protocolo fixo de emergência; mesmo conteúdo do app com login)
const CATEGORIAS = {
  obito: { nome: 'Possível óbito', termos: ['obito', 'veio a obito', 'morreu', 'morreram', 'morto', 'morta', 'mortos', 'falecid', 'faleceu', 'sem vida', 'cadaver', 'corpo no', 'corpo na', 'encontrado morto', 'encontrada morta', 'sem sinais vitais'] },
  violencia: { nome: 'Agressão ou violência', termos: ['briga', 'brigaram', 'brigando', 'agressao', 'agrediu', 'agredid', 'espancad', 'espancou', 'esfaque', 'facada', 'faca', 'tiro', 'tiros', 'disparo', 'baleado', 'baleada', 'arma de fogo', 'revolver', 'pistola', 'armado', 'armada', 'homicid', 'assassin', 'matou', 'ameacou de morte', 'ameaca de morte', 'vai matar', 'quer matar', 'luta corporal', 'sangue', 'sangrando', 'ensanguentad'] },
  domestica: { nome: 'Violência doméstica', termos: ['briga de casal', 'violencia domestica', 'marido bateu', 'bateu na esposa', 'bateu na mulher', 'agrediu a esposa', 'agrediu a mulher', 'agrediu a companheira', 'ex marido', 'ex companheiro', 'feminicid', 'maria da penha', 'gritos de socorro', 'pedindo socorro', 'pediu socorro'] },
  autoexterminio: { nome: 'Risco de suicídio', termos: ['suicid', 'se matar', 'tirar a propria vida', 'tentou se matar', 'ameacando pular', 'ameacou pular', 'vai pular', 'enforcad', 'overdose'] },
  sexual: { nome: 'Violência sexual', termos: ['estupro', 'estuprad', 'abuso sexual', 'abusou sexualmente', 'assedio sexual', 'importunacao sexual'] },
  vulneravel: { nome: 'Criança ou idoso em risco', termos: ['crianca sozinha', 'crianca trancada', 'crianca caiu', 'crianca machucada', 'bebe sozinho', 'idoso caido', 'idosa caida', 'idoso sozinho', 'maus tratos', 'crianca agredida', 'crianca apanhando'] },
  saude: { nome: 'Emergência médica grave', termos: ['desacordad', 'inconsciente', 'nao respira', 'parou de respirar', 'parada cardiaca', 'infarto', 'convulsao', 'convulsionando', 'desmaiou e nao', 'afogad', 'afogamento', 'engasgad', 'ferido grave', 'ferida grave', 'ferimento grave', 'muito sangue', 'hemorragia', 'queimadura grave', 'choque eletrico', 'eletrocutad', 'caiu do', 'caiu da', 'queda de altura', 'atropelad', 'atropelamento'] },
  sinistro: { nome: 'Incêndio, explosão ou desabamento', termos: ['incendio', 'fogo no', 'fogo na', 'pegando fogo', 'explosao', 'explodiu', 'vazamento de gas', 'cheiro forte de gas', 'desabamento', 'desabou', 'desabando', 'colapso', 'pessoas presas', 'pessoa presa nos escombros', 'soterrad'] },
  crime: { nome: 'Crime em andamento', termos: ['assalto', 'assaltante', 'roubo em andamento', 'invasao', 'invasor', 'invadiu', 'sequestro', 'sequestrad', 'refem', 'refens', 'arrombamento em andamento'] },
};

const TELEFONES = [
  { numero: '190', nome: 'Polícia Militar', quando: 'agressão, arma, briga com ferido, crime em andamento, violência doméstica, óbito' },
  { numero: '192', nome: 'SAMU', quando: 'ferido, pessoa desacordada, sem respirar, tentativa de suicídio, mal súbito' },
  { numero: '193', nome: 'Corpo de Bombeiros', quando: 'incêndio, gás, desabamento, pessoa presa, afogamento, queda de altura' },
  { numero: '180', nome: 'Central de Atendimento à Mulher', quando: 'violência contra a mulher (orientação e denúncia, 24h)' },
  { numero: '100', nome: 'Disque Direitos Humanos', quando: 'violência contra criança, adolescente, idoso ou pessoa com deficiência' },
  { numero: '188', nome: 'CVV', quando: 'apoio emocional a quem pensa em suicídio (24h, gratuito)' },
  { numero: '199', nome: 'Defesa Civil', quando: 'risco estrutural, desabamento' },
];

/** Primeiros passos fixos (não dependem de IA). */
const PRIMEIROS_PASSOS = [
  'Proteja a sua vida primeiro: não entre em briga, não tente desarmar ninguém e não se coloque entre agressor e vítima.',
  'Ligue já para o serviço de emergência adequado (190, 192 ou 193). Diga o endereço completo do condomínio, bloco, andar e unidade.',
  'Afaste moradores e curiosos do local. Se houver risco (fogo, gás, desabamento), evacue a área.',
  'Se houver vítima e for seguro, preste o socorro que souber e siga as orientações do atendente do 192 até o socorro chegar.',
  'Não mexa em nada no local (objetos, armas, corpo, sangue) e não deixe ninguém mexer: o local precisa ser preservado para a perícia.',
  'Comunique a Gerência da ARATAN imediatamente, por telefone, assim que as autoridades forem acionadas.',
  'Preserve as imagens das câmeras (não apague, não compartilhe em grupos): entregue só às autoridades, por pedido formal (POP-ARA-008).',
  'Não divulgue nomes, fotos ou vídeos em redes sociais ou grupos de WhatsApp.',
];
function detectarRiscoDeVida(texto) {
  const n = norm(texto); const categorias = [];
  for (const [id, c] of Object.entries(CATEGORIAS)) { const t = c.termos.filter((x) => has(n, x)); if (t.length) categorias.push({ id, nome: c.nome, termos: t }); }
  const soBriga = categorias.length === 1 && categorias[0].id === 'violencia' && categorias[0].termos.every((t) => ['briga', 'brigaram', 'brigando', 'faca'].includes(t));
  return { grave: categorias.length > 0 && !soBriga, categorias: soBriga ? [] : categorias };
}
const FONES_POR_CATEGORIA = { obito: ['190','192'], violencia: ['190','192'], domestica: ['190','180','192'], autoexterminio: ['192','188','190'], sexual: ['190','180','192'], vulneravel: ['190','100','192'], saude: ['192','193'], sinistro: ['193','192','199'], crime: ['190'] };

// Abordagem de morador alterado (procedimento da diretoria, 20/12/2026)

const TERMOS_ALTERADO = [
  'embriagad', 'bebad', 'bebum', 'alcoolizad', 'cheirando a alcool', 'cheiro de alcool', 'bebendo muito', 'muito bebado',
  'drogad', 'entorpecid', 'sob efeito', 'usando droga', 'usou droga', 'cheirando cola', 'maconha', 'cocaina', 'crack',
  'desnortead', 'desorientad', 'transtornad', 'alterado', 'alterada', 'muito nervoso', 'muito nervosa', 'fora de si',
  'surtando', 'surtou', 'em surto', 'surto', 'agitado', 'agitada', 'agressivo', 'agressiva', 'descontrolad', 'falando coisas sem sentido',
];

/** Termos de colaborador (aí o caso é de conduta interna, POP-ARA-015, não de abordagem a morador). */
const DE_COLABORADOR = ['colaborador', 'colaboradora', 'funcionario da aratan', 'funcionaria da aratan', 'supervisor', 'supervisora', 'nosso funcionario', 'nossa funcionaria'];

function detectarMoradorAlterado(texto) {
  const n = norm(texto);
  const termos = TERMOS_ALTERADO.filter((t) => has(n, t));
  const colaborador = DE_COLABORADOR.some((t) => has(n, t));
  return { alterado: termos.length > 0 && !colaborador, termos };
}

const PASSOS_ALTERADO = [
  'Vá sempre acompanhado de outra pessoa, que serve de testemunha.',
  'Mantenha uma distância segura e não encoste na pessoa.',
  'Fale em voz alta, mas em tom respeitoso, para que a pessoa preste atenção em você.',
  'Passe as orientações da forma mais simples possível: frases curtas, uma coisa de cada vez.',
  'Não entre na unidade nem em nenhum lugar onde a pessoa esteja, mesmo que ela abra a porta e convide você a entrar. Fale sempre de onde você consegue manter a sua segurança.',
  'Com ou sem testemunha, posicione-se onde as câmeras consigam captar as imagens, para servirem de prova.',
  'Se houver ameaça, agressão, arma ou risco para a própria pessoa ou para outros, afaste-se e ligue 190 (ou 192 se ela parecer passar mal).',
  'Registre o atendimento e comunique a Gerência.',
];
