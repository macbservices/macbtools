/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import axios from "axios";
import Whatsapp from "../../models/Whatsapp";
import AppError from "../../errors/AppError";

const CLOUD_API_VERSION = "v20.0";

interface SendTextRequest {
  whatsapp: Whatsapp;
  to: string; // número do destinatário, formato internacional sem "+", ex: 5511999999999
  body: string;
}

// Envia uma mensagem de texto pela API oficial da Meta (Cloud API).
// Documentação: https://developers.facebook.com/docs/whatsapp/cloud-api/reference/messages
const SendCloudApiTextMessage = async ({
  whatsapp,
  to,
  body
}: SendTextRequest): Promise<any> => {
  if (!whatsapp.cloudApiToken || !whatsapp.cloudApiPhoneNumberId) {
    throw new AppError(
      "ERR_CLOUDAPI_NOT_CONFIGURED: token ou Phone Number ID não configurados para esta conexão"
    );
  }

  const url = `https://graph.facebook.com/${CLOUD_API_VERSION}/${whatsapp.cloudApiPhoneNumberId}/messages`;

  try {
    const { data } = await axios.post(
      url,
      {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to,
        type: "text",
        text: { preview_url: false, body }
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
      `ERR_CLOUDAPI_SEND_FAILED - corpo enviado: ${JSON.stringify({ to, body })}`
    );
    throw new AppError(`ERR_CLOUDAPI_SEND_FAILED: ${metaError}`);
  }
};

export default SendCloudApiTextMessage;
