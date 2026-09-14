/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import axios from "axios";
import * as Yup from "yup";
import Whatsapp from "../../models/Whatsapp";
import CloudApiTemplate from "../../models/CloudApiTemplate";
import AppError from "../../errors/AppError";
import UploadCloudApiExampleMedia from "./UploadCloudApiExampleMedia";

const CLOUD_API_VERSION = "v20.0";

interface Request {
  whatsapp: Whatsapp;
  companyId: number;
  name: string;
  category: string;
  language: string;
  bodyText: string;
  headerImagePath?: string; // caminho local do arquivo já salvo (upload multer)
  headerImageMimeType?: string;
  headerImagePublicUrl?: string; // URL pública já hospedada em /public
}

const NAME_REGEX = /^[a-z0-9_]+$/;

const CreateCloudApiTemplateService = async ({
  whatsapp,
  companyId,
  name,
  category,
  language,
  bodyText,
  headerImagePath,
  headerImageMimeType,
  headerImagePublicUrl
}: Request): Promise<CloudApiTemplate> => {
  const schema = Yup.object().shape({
    name: Yup.string()
      .matches(
        NAME_REGEX,
        "ERR_TEMPLATE_INVALID_NAME: use só letras minúsculas, números e underline"
      )
      .required("ERR_TEMPLATE_NAME_REQUIRED"),
    category: Yup.string()
      .oneOf(["MARKETING", "UTILITY", "AUTHENTICATION"], "ERR_TEMPLATE_INVALID_CATEGORY")
      .required("ERR_TEMPLATE_CATEGORY_REQUIRED"),
    bodyText: Yup.string().min(1).required("ERR_TEMPLATE_BODY_REQUIRED")
  });

  try {
    await schema.validate({ name, category, bodyText });
  } catch (err: any) {
    throw new AppError(err.message);
  }

  if (!whatsapp.cloudApiToken || !whatsapp.cloudApiWabaId) {
    throw new AppError(
      "ERR_CLOUDAPI_NOT_CONFIGURED: token ou WABA ID não configurados para esta conexão"
    );
  }

  const components: any[] = [];

  if (headerImagePath) {
    const headerHandle = await UploadCloudApiExampleMedia(
      whatsapp,
      headerImagePath,
      headerImageMimeType || "image/jpeg"
    );
    components.push({
      type: "HEADER",
      format: "IMAGE",
      example: { header_handle: [headerHandle] }
    });
  }

  components.push({ type: "BODY", text: bodyText });

  let metaTemplateId: string;
  try {
    const { data } = await axios.post(
      `https://graph.facebook.com/${CLOUD_API_VERSION}/${whatsapp.cloudApiWabaId}/message_templates`,
      { name, language, category, components },
      { headers: { Authorization: `Bearer ${whatsapp.cloudApiToken}` } }
    );
    metaTemplateId = data.id;
  } catch (err: any) {
    const metaError = err?.response?.data?.error?.message || err.message;
    throw new AppError(`ERR_CLOUDAPI_CREATE_TEMPLATE_FAILED: ${metaError}`);
  }

  // Guarda localmente pra reaproveitar automaticamente o link da imagem em
  // toda campanha futura que usar esse modelo - é isso que evita o erro
  // #132012 (componente de imagem faltando) sem precisar anexar de novo.
  const record = await CloudApiTemplate.create({
    companyId,
    whatsappId: whatsapp.id,
    name,
    language,
    category,
    bodyText,
    headerImageUrl: headerImagePublicUrl || null
  });

  return Object.assign(record, { metaTemplateId, metaStatus: "PENDING" });
};

export default CreateCloudApiTemplateService;
