/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import QuickMessage from "../../models/QuickMessage";

const FindAllService = async (): Promise<QuickMessage[]> => {
  const records: QuickMessage[] = await QuickMessage.findAll({
    order: [["shortcode", "ASC"]]
  });
  return records;
};

export default FindAllService;
