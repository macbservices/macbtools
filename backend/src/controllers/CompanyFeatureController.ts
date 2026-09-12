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

// Usado pelo próprio painel do usuário logado (não-superadmin) pra decidir
// o que exibir no menu - diferente de `index`, que é a tela de gestão do
// superadmin e exige permissão sobre qualquer empresa.
export const indexMine = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;

  const features = await ListCompanyFeaturesService(companyId);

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
