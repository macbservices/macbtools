/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import TicketNote from "../../models/TicketNote";

const FindAllTicketNotesService = async (): Promise<TicketNote[]> => {
  const ticketNote = await TicketNote.findAll();
  return ticketNote;
};

export default FindAllTicketNotesService;
