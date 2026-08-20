/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import Plan from "../../models/Plan";

const FindAllPlanService = async (): Promise<Plan[]> => {
  const plan = await Plan.findAll({
    order: [["name", "ASC"]]
  });
  return plan;
};

export default FindAllPlanService;
