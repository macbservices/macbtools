/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import CompanyFeature from "../../models/CompanyFeature";
import AppError from "../../errors/AppError";
import { isKnownFeature } from "../../config/features";

interface Request {
  companyId: number;
  featureKey: string;
  enabled: boolean;
}

const UpdateCompanyFeatureService = async ({
  companyId,
  featureKey,
  enabled
}: Request): Promise<CompanyFeature> => {
  if (!isKnownFeature(featureKey)) {
    throw new AppError("ERR_UNKNOWN_FEATURE_KEY");
  }

  const [record] = await CompanyFeature.findOrCreate({
    where: { companyId, featureKey },
    defaults: { companyId, featureKey, enabled }
  });

  await record.update({ enabled });

  return record;
};

export default UpdateCompanyFeatureService;
