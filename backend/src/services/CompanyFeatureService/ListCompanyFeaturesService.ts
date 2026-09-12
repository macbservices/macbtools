/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import CompanyFeature from "../../models/CompanyFeature";
import { FEATURES_REGISTRY } from "../../config/features";

interface FeatureStatus {
  key: string;
  label: string;
  description: string;
  enabled: boolean;
}

const ListCompanyFeaturesService = async (
  companyId: number
): Promise<FeatureStatus[]> => {
  const saved = await CompanyFeature.findAll({ where: { companyId } });

  const savedMap = new Map(saved.map(s => [s.featureKey, s.enabled]));

  return FEATURES_REGISTRY.map(feature => ({
    ...feature,
    enabled: savedMap.get(feature.key) ?? false
  }));
};

export default ListCompanyFeaturesService;
