/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import { Op } from "sequelize";
import Files from "../../models/Files";

interface Request {
  companyId: number;
  searchParam?: string;
  pageNumber?: string | number;
}

interface Response {
  files: Files[];
  count: number;
  hasMore: boolean;
}

const ListService = async ({
  searchParam,
  pageNumber = "1",
  companyId
}: Request): Promise<Response> => {
  let whereCondition = {};
  const limit = 20;
  const offset = limit * (+pageNumber - 1);

  if (searchParam) {
    whereCondition = {
      [Op.or]: [{ name: { [Op.like]: `%${searchParam}%` } }]
    };
  }
  const { count, rows: files } = await Files.findAndCountAll({
    where: {companyId, ...whereCondition},
    limit,
    offset,
    order: [["name", "ASC"]]
  });

  const hasMore = count > offset + files.length;

  return {
    files,
    count,
    hasMore
  };
};

export default ListService;
