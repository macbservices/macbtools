// A identidade visual do MacbTools. É o único lugar onde o nome do produto
// aparece — igual ao `config/marca.js` do crm-base-premium (ver
// docs/decisoes.md, item 6): a carcaça traz a tomada, o produto pluga o
// aparelho aqui, e só aqui.

export const MARCA = {
  nome: 'MacbTools',

  // Versão discreta ao lado do nome — hoje `6.0.0` (frontend/package.json e
  // backend/package.json atuais). Atualizar junto de cada release do módulo.
  versao: '6.0.0',

  inicio: '#/',
};

// O VOCABULÁRIO DO ESCOPO ("onde" cada pessoa da equipe atua) NÃO é usado
// pelo MacbTools para isolar empresas-cliente entre si — ver docs/decisoes.md,
// item 1: cada empresa-cliente MacbTools ganha seu próprio projeto Firebase,
// então a isolação entre clientes é por projeto, não pelo escopo interno do
// chassis. `usa: false` aqui é intencional, não um esquecimento.
//
// O modelo `Company`/`Plan` atual (multiempresa DENTRO de uma instalação —
// ex.: um cliente MacbTools que revende para sub-clientes dele) é preservado
// como um conceito próprio do produto, fora do mecanismo de escopo do
// chassis — ver módulo `macbtools-empresas` (Fase 0/1).
export const ESCOPO = {
  usa: false,
  colecao: '',
  rotulo: 'Onde essa pessoa atua',
  todos: 'Todos os projetos',
  nenhum: 'Nenhum projeto por enquanto',
  semCadastro: 'Nenhum projeto cadastrado ainda.',
  erroSemEscolha: 'Escolha onde essa pessoa atua.',
  cuidaDeTodos: 'Atua em todos os projetos',
  cuidaDeNenhum: 'Ainda não atua em nenhum projeto',
  itemExcluido: 'projeto excluído',
  botaoTrocar: 'Trocar projetos',
};

// O que cada papel permite dentro do MacbTools, escrito para quem vai clicar
// em "confirmar" ao promover/rebaixar alguém. Mapeamento para o modelo atual
// documentado em docs/decisoes.md, item 1: admin ~ User.profile "admin",
// membro ~ User.profile "user", gestor é novo (sem equivalente hoje).
export const TEXTO_PAPEIS = {
  admin:
    'Vai poder TUDO: atender, gerenciar filas e conexões de WhatsApp, ver ' +
    'financeiro, configurar a IA atendente e também mexer em Equipe — ' +
    'inclusive promover e remover outros usuários. É o acesso mais alto ' +
    'que existe aqui.',
  gestor:
    'Vai poder supervisionar filas, campanhas e conexões de WhatsApp do dia ' +
    'a dia — atribuir e transferir atendimentos, criar campanhas e ' +
    'respostas rápidas. NÃO vê Financeiro nem Equipe — nem pela barra, nem ' +
    'digitando o endereço.',
  membro:
    'Vai atender clientes pelo WhatsApp nas filas em que estiver — mas não ' +
    'vê configuração de conexões, campanhas, financeiro nem equipe.',
};
