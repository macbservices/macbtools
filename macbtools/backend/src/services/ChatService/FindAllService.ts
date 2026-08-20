/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import Chat from "../../models/Chat";

const FindAllService = async (): Promise<Chat[]> => {
  const records: Chat[] = await Chat.findAll({
    order: [["createdAt", "DESC"]]
  });
  return records;
};

export default FindAllService;
