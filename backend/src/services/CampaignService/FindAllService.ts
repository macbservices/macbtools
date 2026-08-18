/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import Campaign from "../../models/Campaign";

const FindAllService = async (): Promise<Campaign[]> => {
  const records: Campaign[] = await Campaign.findAll({
    order: [["name", "ASC"]]
  });
  return records;
};

export default FindAllService;
