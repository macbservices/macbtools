/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import ShowKnowledgeBaseItemService from "./ShowKnowledgeBaseItemService";

const DeleteKnowledgeBaseItemService = async (
  itemId: number | string,
  companyId: number | string
): Promise<void> => {
  const item = await ShowKnowledgeBaseItemService({ itemId, companyId });

  await item.destroy();
};

export default DeleteKnowledgeBaseItemService;
