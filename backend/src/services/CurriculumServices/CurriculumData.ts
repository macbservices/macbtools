/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

export interface CurriculumEntry {
  cargo?: string;
  empresa?: string;
  curso?: string;
  instituicao?: string;
  periodo?: string;
  itens?: string[];
}

export interface CurriculumData {
  nome: string;
  titulo?: string;
  contato: { cidade?: string; telefone?: string; email?: string; linkedin?: string };
  resumo: string;
  experiencias?: CurriculumEntry[];
  formacao?: CurriculumEntry[];
  cursos?: string[];
  habilidades?: string[];
  idiomas?: string[];
}

const FIELDS = ["nome", "titulo", "contato", "resumo", "experiencias", "formacao", "cursos", "habilidades", "idiomas"];
const EXPERIENCE_KEYS = ["cargo", "empresa", "periodo", "itens"];
const EDUCATION_KEYS = ["curso", "instituicao", "periodo"];

// A IA às vezes devolve o JSON dentro de um bloco de código ou com texto em volta.
export const extractJson = (text: string): unknown => {
  const raw = text || "";
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end <= start) {
    throw new Error("resposta sem objeto JSON");
  }
  return JSON.parse(raw.slice(start, end + 1));
};

// Problemas que deixariam o PDF incompleto. Lista vazia = pode gerar.
export const validateCurriculum = (data: any): string[] => {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return ["a resposta não é um objeto"];
  }
  const errors: string[] = Object.keys(data)
    .filter(key => !FIELDS.includes(key))
    .map(key => `campo desconhecido: ${key}`);

  ["nome", "resumo"].forEach(key => {
    if (typeof data[key] !== "string" || !data[key].trim()) {
      errors.push(`campo obrigatório ausente: ${key}`);
    }
  });
  if (!data.contato || typeof data.contato !== "object" || Array.isArray(data.contato)) {
    errors.push("contato deve ser um objeto com cidade, telefone, email, linkedin");
  }

  const checkEntries = (field: string, allowed: string[]) => {
    const list = data[field];
    if (list === undefined || list === null) return;
    if (!Array.isArray(list)) {
      errors.push(`${field} deve ser uma lista`);
      return;
    }
    list.forEach((entry, index) => {
      const extra =
        entry && typeof entry === "object"
          ? Object.keys(entry).filter(key => !allowed.includes(key))
          : ["(não é objeto)"];
      if (extra.length) {
        errors.push(`${field}[${index + 1}] tem chaves fora do formato: ${extra.join(", ")}`);
      }
    });
  };
  checkEntries("experiencias", EXPERIENCE_KEYS);
  checkEntries("formacao", EDUCATION_KEYS);

  ["cursos", "habilidades", "idiomas"].forEach(field => {
    const list = data[field];
    if (list !== undefined && list !== null && !(Array.isArray(list) && list.every(x => typeof x === "string"))) {
      errors.push(`${field} deve ser uma lista de textos`);
    }
  });
  return errors;
};
