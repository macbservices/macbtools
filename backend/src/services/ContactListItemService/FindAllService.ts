/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import ContactListItem from "../../models/ContactListItem";

const FindAllService = async (): Promise<ContactListItem[]> => {
  const records: ContactListItem[] = await ContactListItem.findAll({
    order: [["name", "ASC"]]
  });
  return records;
};

export default FindAllService;
