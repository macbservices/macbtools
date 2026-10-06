/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

export interface MealPlanDay {
  dia: string;
  almoco: string;
  jantar: string;
}

export interface MealPlanSection {
  secao: string;
  itens: string[];
}

export interface MealPlanData {
  // Ex.: "4 pessoas". Texto, porque vem da conversa.
  pessoas: string;
  // Ex.: "R$ 250". Vazio se o cliente não informou.
  orcamento?: string;
  restricoes?: string;
  dias: MealPlanDay[];
  compras: MealPlanSection[];
  dicas?: string[];
}

const FIELDS = ["pessoas", "orcamento", "restricoes", "dias", "compras", "dicas"];
const isText = (value: unknown): boolean => typeof value === "string" && Boolean(value.trim());

// Problemas que deixariam o PDF incompleto. Lista vazia = pode gerar.
export const validateMealPlan = (data: any): string[] => {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return ["a resposta não é um objeto"];
  }
  const errors: string[] = Object.keys(data)
    .filter(key => !FIELDS.includes(key))
    .map(key => `campo desconhecido: ${key}`);

  if (!isText(data.pessoas)) errors.push("campo obrigatório ausente: pessoas (texto)");

  if (!Array.isArray(data.dias) || data.dias.length !== 7) {
    errors.push("dias deve ser uma lista com exatamente 7 itens");
  } else {
    data.dias.forEach((day: any, index: number) => {
      if (!day || !isText(day.dia) || !isText(day.almoco) || !isText(day.jantar)) {
        errors.push(`dias[${index + 1}] precisa de dia, almoco e jantar em texto`);
      }
    });
  }

  if (!Array.isArray(data.compras) || !data.compras.length) {
    errors.push("compras deve ser uma lista de seções");
  } else {
    data.compras.forEach((section: any, index: number) => {
      const ok =
        section &&
        isText(section.secao) &&
        Array.isArray(section.itens) &&
        section.itens.length > 0 &&
        section.itens.every(isText);
      if (!ok) errors.push(`compras[${index + 1}] precisa de secao (texto) e itens (lista de textos)`);
    });
  }

  if (data.dicas !== undefined && data.dicas !== null && !(Array.isArray(data.dicas) && data.dicas.every(isText))) {
    errors.push("dicas deve ser uma lista de textos");
  }
  return errors;
};
