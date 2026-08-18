/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import ShowService from "./ShowService";

const DeleteService = async (queueOptionId: number | string): Promise<void> => {
  const queueOption = await ShowService(queueOptionId);

  await queueOption.destroy();
};

export default DeleteService;
