const fs=require('fs');
const html=fs.readFileSync(require('path').join(__dirname,'..','index.html'),'utf8');
let js=html.split('<script>').find(s=>s.includes('function analisar(')).split('</script>')[0];
// stub DOM
const stub=()=>new Proxy(function(){},{get:(t,k)=>k==='style'?{}:stub(),set:()=>true,apply:()=>stub()});
global.document={querySelector:stub,querySelectorAll:()=>[],addEventListener:()=>{}};
global.window={};global.localStorage={getItem:()=>null};
const m={exports:{}};new Function('module',js)(m);
const {analisar}=m.exports;
const casos=[
"Ok, bloco 4, terceiro andar, encontrei uma rachadura próximo da coluna, perto do elevador",
"Bloco 2, térreo: trinca na viga aumentando, com estalos, perto da escada",
"Vazamento de água no teto da garagem, subsolo 1, perto da vaga 32",
"Morador do apto 302 reclamou que a limpeza da garagem não foi feita",
"Cheiro de gás forte no hall do bloco B",
"Síndico pediu as imagens da câmera da portaria de ontem",
"Vou sair de férias e preciso passar minhas pendências",
"O porteiro da empresa terceirizada estava dormindo no posto",
"Cortei a mão abrindo o quadro de energia",
"Perdi o celular da empresa com a lista de moradores",
"Lâmpada queimada no corredor do 5º andar torre A",
"Um colaborador relatou assédio do supervisor",
"Preciso entrar no apartamento 1204 para ver a infiltração que desce para o 1104",
"Preciso fazer o relatório mensal para o síndico",
"Chegou um novo supervisor hoje",
"o elevador",
"Pessoa presa no elevador do bloco 3",
];
for(const c of casos){const r=analisar(c);console.log('\n> '+c+'\n  PRINCIPAL:',r.principal,'| compl:',(r.compl||[]).join(','),'| alertas:',r.alertas.map(a=>a[0]).join(','),'| local:',JSON.stringify(r.local));
 console.log('  top:',r.ord.slice(0,3).map(([c,v])=>c.slice(8)+':'+v.score+'['+v.hits.join('/')+']').join('  '));}
