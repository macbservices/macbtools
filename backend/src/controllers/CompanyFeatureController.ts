/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import { Request, Response } from "express";
import ListCompanyFeaturesService from "../services/CompanyFeatureService/ListCompanyFeaturesService";
import UpdateCompanyFeatureService from "../services/CompanyFeatureService/UpdateCompanyFeatureService";

export const index = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.params;

  const features = await ListCompanyFeaturesService(+companyId);

  return res.status(200).json(features);
};

export const update = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.params;
  const { featureKey, enabled } = req.body;

  const record = await UpdateCompanyFeatureService({
    companyId: +companyId,
    featureKey,
    enabled: !!enabled
  });

  return res.status(200).json(record);
};
