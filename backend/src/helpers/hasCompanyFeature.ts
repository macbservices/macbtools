/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import CompanyFeature from "../models/CompanyFeature";

// Usado por qualquer rota/serviço de uma funcionalidade liberável
// individualmente (ex: criador de modelos, controle de validade) pra
// checar se a empresa tem acesso antes de executar.
const hasCompanyFeature = async (
  companyId: number,
  featureKey: string
): Promise<boolean> => {
  const record = await CompanyFeature.findOne({
    where: { companyId, featureKey }
  });

  return record?.enabled ?? false;
};

export default hasCompanyFeature;
