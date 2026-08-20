/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import AppError from "../../errors/AppError";
import Message from "../../models/Message";

interface Request {
  id: string;
}

const GetMessageService = async ({ id }: Request): Promise<Message> => {
  const messageExists = await Message.findOne({
    where: { id }
  });

  if (!messageExists) {
    throw new AppError("MESSAGE_NOT_FIND");
  }

  return messageExists;
};

export default GetMessageService;
