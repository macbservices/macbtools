/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import { ShowBaileysChatService } from "./ShowBaileysChatService";

export const DeleteBaileysChatServices = async (
  whatsappId: number,
  jid: string,
): Promise<void> => {
  const showBaileysChatService = await ShowBaileysChatService(
    whatsappId,
    jid,
  );

  showBaileysChatService.destroy();
};
