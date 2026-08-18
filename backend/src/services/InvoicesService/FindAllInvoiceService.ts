/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import Invoices from "../../models/Invoices";

interface Request {
  companyId: number;
}

const FindAllPlanService = async (companyId: number): Promise<Invoices[]> => {
  const invoice = await Invoices.findAll({
    where: {
      companyId
    }, 
    order: [["id", "ASC"]]
  });
  return invoice;
};

export default FindAllPlanService;
