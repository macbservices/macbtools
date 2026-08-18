/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import Help from "../../models/Help";

const FindService = async (): Promise<Help[]> => {
  const notes: Help[] = await Help.findAll({
    order: [["title", "ASC"]]
  });

  return notes;
};

export default FindService;
