/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import KnowledgeBaseItem from "../../models/KnowledgeBaseItem";

interface Request {
  promptId: number | string;
  companyId: number | string;
  query: string;
  limit?: number;
}

// Remove acentos para comparar palavras de forma mais tolerante
// (ex: "horario" casa com "horário").
const normalize = (text: string): string =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ");

const STOP_WORDS = new Set([
  "de", "da", "do", "das", "dos", "com", "para", "por", "em", "um", "uma",
  "que", "eu", "voce", "você", "tem", "sao", "são", "meu", "minha", "qual",
  "quero", "como", "esta", "está", "isso", "essa", "esse", "mais", "muito",
  "the", "and", "for"
]);

const tokenize = (text: string): string[] =>
  normalize(text)
    .split(/\s+/)
    .filter(word => word.length >= 3 && !STOP_WORDS.has(word));

// Busca simples por relevância (sem depender de extensões do Postgres):
// pontua cada item da base de conhecimento pelo número de palavras da
// pergunta do cliente que aparecem no título/conteúdo do item.
// Suficiente para uma base de conhecimento de nicho (dezenas/centenas de
// itens) e não exige nenhum serviço externo pago.
const SearchKnowledgeBaseService = async ({
  promptId,
  companyId,
  query,
  limit = 4
}: Request): Promise<KnowledgeBaseItem[]> => {
  if (!query || !query.trim()) return [];

  const queryTokens = tokenize(query);
  if (queryTokens.length === 0) return [];

  const items = await KnowledgeBaseItem.findAll({
    where: { promptId, companyId, active: true }
  });

  const scored = items
    .map(item => {
      const haystack = normalize(`${item.title} ${item.content}`);
      let score = 0;

      for (const token of queryTokens) {
        if (haystack.includes(token)) score += 1;
      }

      // pequeno bônus se o título bate diretamente com a pergunta
      if (normalize(item.title).length > 0 && haystack.includes(normalize(item.title))) {
        score += 0.5;
      }

      return { item, score };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return scored.map(({ item }) => item);
};

export default SearchKnowledgeBaseService;
