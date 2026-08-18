/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import { Op } from "sequelize";
import KnowledgeBaseItem from "../../models/KnowledgeBaseItem";

interface Request {
  searchParam?: string;
  pageNumber?: string | number;
  promptId?: string | number;
  companyId: string | number;
}

interface Response {
  items: KnowledgeBaseItem[];
  count: number;
  hasMore: boolean;
}

const ListKnowledgeBaseItemsService = async ({
  searchParam = "",
  pageNumber = "1",
  promptId,
  companyId
}: Request): Promise<Response> => {
  let whereCondition: any = { companyId };
  const limit = 20;
  const offset = limit * (+pageNumber - 1);

  if (promptId) {
    whereCondition.promptId = promptId;
  }

  if (searchParam) {
    whereCondition = {
      ...whereCondition,
      [Op.or]: [
        { title: { [Op.iLike]: `%${searchParam}%` } },
        { content: { [Op.iLike]: `%${searchParam}%` } }
      ]
    };
  }

  const { count, rows: items } = await KnowledgeBaseItem.findAndCountAll({
    where: whereCondition,
    limit,
    offset,
    order: [["title", "ASC"]]
  });

  const hasMore = count > offset + items.length;

  return { items, count, hasMore };
};

export default ListKnowledgeBaseItemsService;
