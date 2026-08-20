/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import AppError from "../../errors/AppError";
import BaileysChats from "../../models/BaileysChats";

export const ShowBaileysChatService = async (
  whatsappId: number,
  jid: string,
): Promise<BaileysChats> => {
  const baileysChat = await BaileysChats.findOne({
    where: {
      whatsappId,
      jid,
    }
  });

  if (baileysChat) {
    return baileysChat;
  }

};
