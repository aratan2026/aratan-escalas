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
