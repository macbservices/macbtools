/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import axios from "axios";
import Whatsapp from "../../models/Whatsapp";
import AppError from "../../errors/AppError";

const CLOUD_API_VERSION = "v20.0";

interface SendDocumentRequest {
  whatsapp: Whatsapp;
  to: string; // número do destinatário, formato internacional sem "+"
  file: Buffer;
  fileName: string;
  caption?: string;
  mimeType?: string;
}

// Envia um arquivo pela API oficial da Meta: primeiro sobe a mídia, depois
// manda a mensagem do tipo "document" apontando para ela.
// Documentação: https://developers.facebook.com/docs/whatsapp/cloud-api/reference/media
const SendCloudApiDocument = async ({
  whatsapp,
  to,
  file,
  fileName,
  caption,
  mimeType = "application/pdf"
}: SendDocumentRequest): Promise<any> => {
  if (!whatsapp.cloudApiToken || !whatsapp.cloudApiPhoneNumberId) {
    throw new AppError(
      "ERR_CLOUDAPI_NOT_CONFIGURED: token ou Phone Number ID não configurados para esta conexão"
    );
  }

  const base = `https://graph.facebook.com/${CLOUD_API_VERSION}/${whatsapp.cloudApiPhoneNumberId}`;
  const headers = { Authorization: `Bearer ${whatsapp.cloudApiToken}` };

  try {
    // FormData e Blob são globais no Node 18+.
    const runtime = globalThis as any;
    const form = new runtime.FormData();
    form.append("messaging_product", "whatsapp");
    form.append("type", mimeType);
    form.append("file", new runtime.Blob([file], { type: mimeType }), fileName);

    const upload = await axios.post(`${base}/media`, form, { headers, timeout: 60000 });

    const { data } = await axios.post(
      `${base}/messages`,
      {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to,
        type: "document",
        document: { id: upload.data.id, filename: fileName, ...(caption ? { caption } : {}) }
      },
      { headers: { ...headers, "Content-Type": "application/json" }, timeout: 30000 }
    );
    return data;
  } catch (err: any) {
    const metaError = err?.response?.data?.error?.message || err.message;
    console.log(`ERR_CLOUDAPI_DOCUMENT_FAILED - arquivo ${fileName} para ${to}: ${metaError}`);
    throw new AppError(`ERR_CLOUDAPI_DOCUMENT_FAILED: ${metaError}`);
  }
};

export default SendCloudApiDocument;
