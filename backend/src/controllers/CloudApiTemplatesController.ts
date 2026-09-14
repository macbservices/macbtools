/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import { Request, Response } from "express";
import ShowWhatsAppService from "../services/WhatsappService/ShowWhatsAppService";
import ListCloudApiTemplates from "../services/CloudApiServices/ListCloudApiTemplates";
import CreateCloudApiTemplateService from "../services/CloudApiServices/CreateCloudApiTemplateService";
import CloudApiTemplate from "../models/CloudApiTemplate";
import AppError from "../errors/AppError";
import hasCompanyFeature from "../helpers/hasCompanyFeature";

export const index = async (req: Request, res: Response): Promise<Response> => {
  const { whatsappId } = req.params;
  const { companyId } = req.user;

  const whatsapp = await ShowWhatsAppService(whatsappId, companyId);
  const templates = await ListCloudApiTemplates(whatsapp);

  // Enriquece com o que sabemos localmente (imagem de cabeçalho já salva
  // pra reuso automático em campanhas) pra o painel poder avisar o usuário.
  const localTemplates = await CloudApiTemplate.findAll({
    where: { whatsappId: whatsapp.id }
  });
  const localByKey = new Map(
    localTemplates.map(t => [`${t.name}|${t.language}`, t])
  );

  const enriched = templates.map((t: any) => ({
    ...t,
    headerImageUrl: localByKey.get(`${t.name}|${t.language}`)?.headerImageUrl || null
  }));

  return res.status(200).json(enriched);
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const { whatsappId } = req.params;
  const { companyId } = req.user;

  const enabled = await hasCompanyFeature(companyId, "metaTemplateCreator");
  if (!enabled) {
    throw new AppError("ERR_FEATURE_NOT_ENABLED", 403);
  }

  const whatsapp = await ShowWhatsAppService(whatsappId, companyId);
  const { name, category, language, bodyText } = req.body;
  const file = req.file as Express.Multer.File | undefined;

  const headerImagePublicUrl = file
    ? `${process.env.BACKEND_URL}/public/${file.filename}`
    : undefined;

  const record = await CreateCloudApiTemplateService({
    whatsapp,
    companyId,
    name,
    category,
    language: language || "pt_BR",
    bodyText,
    headerImagePath: file?.path,
    headerImageMimeType: file?.mimetype,
    headerImagePublicUrl
  });

  return res.status(200).json(record);
};
