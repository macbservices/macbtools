/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import ContactListItem from "../../models/ContactListItem";
import AppError from "../../errors/AppError";

const ShowService = async (id: string | number): Promise<ContactListItem> => {
  const record = await ContactListItem.findByPk(id);

  if (!record) {
    throw new AppError("ERR_NO_CONTACTLISTITEM_FOUND", 404);
  }

  return record;
};

export default ShowService;
