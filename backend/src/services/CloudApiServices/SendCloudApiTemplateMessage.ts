/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import axios from "axios";
import Whatsapp from "../../models/Whatsapp";
import AppError from "../../errors/AppError";

const CLOUD_API_VERSION = "v20.0";

interface SendTemplateRequest {
  whatsapp: Whatsapp;
  to: string; // número do destinatário, formato internacional sem "+", ex: 5511999999999
  templateName: string;
  languageCode: string; // ex: "pt_BR"
  headerImageUrl?: string; // obrigatório se o modelo foi aprovado com HEADER tipo IMAGE
}

// Envia uma mensagem de modelo (template) aprovado pela Meta, via Cloud
// API. Diferente da mensagem de texto livre (SendCloudApiTextMessage), essa
// é a ÚNICA forma de iniciar uma conversa com alguém que nunca falou com a
// empresa antes - a Meta exige que o primeiro contato use um template
// pré-aprovado, sem exceção.
// Documentação: https://developers.facebook.com/docs/whatsapp/cloud-api/reference/messages
const SendCloudApiTemplateMessage = async ({
  whatsapp,
  to,
  templateName,
  languageCode,
  headerImageUrl
}: SendTemplateRequest): Promise<any> => {
  if (!whatsapp.cloudApiToken || !whatsapp.cloudApiPhoneNumberId) {
    throw new AppError(
      "ERR_CLOUDAPI_NOT_CONFIGURED: token ou Phone Number ID não configurados para esta conexão"
    );
  }

  if (!templateName) {
    throw new AppError(
      "ERR_CLOUDAPI_TEMPLATE_NOT_SET: nome do modelo (template) não foi informado"
    );
  }

  const url = `https://graph.facebook.com/${CLOUD_API_VERSION}/${whatsapp.cloudApiPhoneNumberId}/messages`;

  // Modelos aprovados com HEADER do tipo imagem exigem que a imagem seja
  // enviada em TODO disparo (o "example" cadastrado na Meta vale só pra
  // aprovação, não é reaproveitado automaticamente) - por isso o
  // "components" só entra quando temos uma URL pública de imagem.
  const components = headerImageUrl
    ? [
        {
          type: "header",
          parameters: [{ type: "image", image: { link: headerImageUrl } }]
        }
      ]
    : undefined;

  try {
    const { data } = await axios.post(
      url,
      {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to,
        type: "template",
        template: {
          name: templateName,
          language: { code: languageCode || "pt_BR" },
          ...(components ? { components } : {})
        }
      },
      {
        headers: {
          Authorization: `Bearer ${whatsapp.cloudApiToken}`,
          "Content-Type": "application/json"
        }
      }
    );

    return data;
  } catch (err: any) {
    const metaError = err?.response?.data?.error?.message || err.message;
    console.log(
      `ERR_CLOUDAPI_TEMPLATE_SEND_FAILED - corpo enviado: ${JSON.stringify({
        to,
        templateName,
        languageCode,
        headerImageUrl
      })}`
    );
    throw new AppError(`ERR_CLOUDAPI_TEMPLATE_SEND_FAILED: ${metaError}`);
  }
};

export default SendCloudApiTemplateMessage;
