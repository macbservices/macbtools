/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import AppError from "../../errors/AppError";
import KnowledgeBaseItem from "../../models/KnowledgeBaseItem";

interface Data {
  itemId: string | number;
  companyId: string | number;
}

const ShowKnowledgeBaseItemService = async ({
  itemId,
  companyId
}: Data): Promise<KnowledgeBaseItem> => {
  const item = await KnowledgeBaseItem.findOne({
    where: { id: itemId, companyId }
  });

  if (!item) {
    throw new AppError("ERR_NO_KNOWLEDGE_ITEM_FOUND", 404);
  }

  return item;
};

export default ShowKnowledgeBaseItemService;
