/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import Baileys from "../../models/Baileys";

const DeleteBaileysService = async (id: string | number): Promise<void> => {
  const baileysData = await Baileys.findOne({
    where: {
      whatsappId: id
    }
  });

  if (baileysData) {
    await baileysData.destroy();
  }
};

export default DeleteBaileysService;
