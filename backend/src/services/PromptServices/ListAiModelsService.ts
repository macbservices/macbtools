/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import axios from "axios";
import AppError from "../../errors/AppError";

interface Request {
  apiUrl: string;
  apiKey: string;
}

// Lista os modelos que a chave informada pode usar, pelo endpoint /models
// que a OpenAI e as APIs compatíveis (Groq, Gemini, etc.) expõem.
const ListAiModelsService = async ({ apiUrl, apiKey }: Request): Promise<string[]> => {
  const base = (apiUrl || "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(base)) {
    throw new AppError("ERR_AI_MODELS_INVALID_URL", 400);
  }
  if (!apiKey || !apiKey.trim()) {
    throw new AppError("ERR_AI_MODELS_NO_API_KEY", 400);
  }

  let items: any[];
  try {
    const { data } = await axios.get(`${base}/models`, {
      headers: { Authorization: `Bearer ${apiKey.trim()}` },
      timeout: 15000
    });
    items = Array.isArray(data?.data) ? data.data : [];
  } catch (err: any) {
    const status = err?.response?.status;
    throw new AppError(
      status === 401 || status === 403
        ? "ERR_AI_MODELS_UNAUTHORIZED"
        : "ERR_AI_MODELS_LIST_FAILED",
      400
    );
  }

  // O Gemini devolve os ids como "models/<nome>"; a API de chat espera só o nome.
  const ids = items
    .map(item => String(item?.id || "").replace(/^models\//, ""))
    .filter(Boolean);
  return Array.from(new Set(ids)).sort((a, b) => a.localeCompare(b));
};

export default ListAiModelsService;
