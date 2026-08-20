/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import ContactList from "../../models/ContactList";

const FindAllService = async (): Promise<ContactList[]> => {
  const records: ContactList[] = await ContactList.findAll({
    order: [["name", "ASC"]]
  });
  return records;
};

export default FindAllService;
