/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import AppError from "../../errors/AppError";
import NfExpirationItem from "../../models/NfExpirationItem";
import Contact from "../../models/Contact";

const ShowNfExpirationItemService = async (
  id: string | number,
  companyId: number
): Promise<NfExpirationItem> => {
  const record = await NfExpirationItem.findOne({
    where: { id, companyId },
    include: [{ model: Contact }]
  });

  if (!record) {
    throw new AppError("ERR_NO_NF_EXPIRATION_ITEM_FOUND", 404);
  }

  return record;
};

export default ShowNfExpirationItemService;
