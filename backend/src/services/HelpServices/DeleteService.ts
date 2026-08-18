/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import Help from "../../models/Help";
import AppError from "../../errors/AppError";

const DeleteService = async (id: string): Promise<void> => {
  const record = await Help.findOne({
    where: { id }
  });

  if (!record) {
    throw new AppError("ERR_NO_HELP_FOUND", 404);
  }

  await record.destroy();
};

export default DeleteService;
