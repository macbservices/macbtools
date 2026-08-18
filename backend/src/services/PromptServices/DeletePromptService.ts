/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import ShowPromptService from "./ShowPromptService";

const DeletePromptService = async (promptId: number | string, companyId: number | string): Promise<void> => {
  const prompt = await ShowPromptService({ promptId, companyId });

  await prompt.destroy();
};

export default DeletePromptService;
