/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import { Op } from "sequelize";
import NfExpirationItem from "../../models/NfExpirationItem";
import Contact from "../../models/Contact";

interface Request {
  companyId: number;
  searchParam?: string;
  pageNumber?: string | number;
}

interface Response {
  records: NfExpirationItem[];
  count: number;
  hasMore: boolean;
}

const ListNfExpirationItemsService = async ({
  companyId,
  searchParam,
  pageNumber = "1"
}: Request): Promise<Response> => {
  const limit = 20;
  const offset = limit * (+pageNumber - 1);

  const contactWhere = searchParam
    ? { name: { [Op.iLike]: `%${searchParam}%` } }
    : undefined;

  const { count, rows: records } = await NfExpirationItem.findAndCountAll({
    where: { companyId },
    limit,
    offset,
    order: [["expirationDate", "ASC"]],
    include: [
      {
        model: Contact,
        required: Boolean(contactWhere),
        where: contactWhere
      }
    ]
  });

  const hasMore = count > offset + records.length;

  return { records, count, hasMore };
};

export default ListNfExpirationItemsService;
