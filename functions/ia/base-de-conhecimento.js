// Busca na base de conhecimento — reescrita de `SearchKnowledgeBaseService`
// (mencionado em `wbotMessageListener.ts`). Por palavras-chave, sem custo,
// sem depender de serviço externo — mesma escolha documentada em
// `INSTALL.md`, item 6 ("funciona muito bem pra dezenas/centenas de itens;
// migrar pra embeddings só se a base crescer pra milhares").
//
// PURA de propósito: é a lógica que decide que informação a IA recebe antes
// de responder — errar aqui é a IA "esquecer" que a loja fecha aos domingos
// mesmo com isso cadastrado na base.

const PALAVRAS_IGNORADAS = new Set([
  'a', 'o', 'as', 'os', 'de', 'da', 'do', 'das', 'dos', 'e', 'ou', 'que',
  'para', 'pra', 'com', 'em', 'um', 'uma', 'é', 'no', 'na', 'nos', 'nas',
]);

function tokenizar(texto) {
  return String(texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // remove acento — "horário"/"horario" precisam casar
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(t => t.length > 1 && !PALAVRAS_IGNORADAS.has(t));
}

// Devolve os itens ordenados por relevância (quantas palavras da pergunta
// aparecem no título+conteúdo do item), só os que bateram pelo menos uma
// palavra. `limite` corta em quantos itens vão pro prompt da IA — grande
// demais estoura o orçamento de tokens, pequeno demais perde contexto.
export function buscarNaBaseDeConhecimento(itens, pergunta, limite = 3) {
  const palavrasDaPergunta = tokenizar(pergunta);
  if (!palavrasDaPergunta.length) return [];

  const pontuados = itens
    .filter(item => item.ativo !== false)
    .map(item => {
      const palavrasDoItem = new Set(tokenizar(`${item.titulo} ${item.conteudo}`));
      const pontos = palavrasDaPergunta.filter(p => palavrasDoItem.has(p)).length;
      return { item, pontos };
    })
    .filter(({ pontos }) => pontos > 0)
    .sort((a, b) => b.pontos - a.pontos);

  return pontuados.slice(0, limite).map(({ item }) => item);
}

// Monta o texto que entra no prompt de sistema — separado pra ser testável
// sem depender do formato exato da chamada à API.
export function montarContextoDaBase(itensRelevantes) {
  if (!itensRelevantes.length) return '';
  const blocos = itensRelevantes.map(i => `- ${i.titulo}: ${i.conteudo}`).join('\n');
  return `Informações do negócio que você pode usar para responder:\n${blocos}`;
}
