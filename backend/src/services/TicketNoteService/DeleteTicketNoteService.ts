/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import TicketNote from "../../models/TicketNote";
import AppError from "../../errors/AppError";

const DeleteTicketNoteService = async (id: string): Promise<void> => {
  const ticketnote = await TicketNote.findOne({
    where: { id }
  });

  if (!ticketnote) {
    throw new AppError("ERR_NO_TICKETNOTE_FOUND", 404);
  }

  await ticketnote.destroy();
};

export default DeleteTicketNoteService;
