/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import Announcement from "../../models/Announcement";

const FindAllService = async (): Promise<Announcement[]> => {
  const records: Announcement[] = await Announcement.findAll({
    order: [["createdAt", "DESC"]]
  });
  return records;
};

export default FindAllService;
