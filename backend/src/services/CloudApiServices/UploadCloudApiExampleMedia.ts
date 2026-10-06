/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import axios from "axios";
import fs from "fs";
import Whatsapp from "../../models/Whatsapp";
import AppError from "../../errors/AppError";

const CLOUD_API_VERSION = "v20.0";

// Descobre o App ID da Meta a partir do próprio token da conexão e guarda na
// conexão, para quem não preencheu o campo não ficar impedido de criar modelo
// com imagem. O token sempre pertence a um app, e a Meta informa qual.
const resolveAppId = async (whatsapp: Whatsapp): Promise<string> => {
  if (whatsapp.cloudApiAppId) return whatsapp.cloudApiAppId;
  try {
    const { data } = await axios.get(`https://graph.facebook.com/${CLOUD_API_VERSION}/app`, {
      params: { fields: "id" },
      headers: { Authorization: `Bearer ${whatsapp.cloudApiToken}` }
    });
    if (!data?.id) throw new Error("resposta sem id");
    await whatsapp.update({ cloudApiAppId: String(data.id) });
    return String(data.id);
  } catch (err: any) {
    const metaError = err?.response?.data?.error?.message || err.message;
    throw new AppError(
      `ERR_CLOUDAPI_APPID_NOT_CONFIGURED: não foi possível descobrir o App ID pelo token (${metaError}). Preencha o 'App ID' da Meta na conexão`
    );
  }
};

// Faz o upload de uma imagem de exemplo pra Meta usando a Resumable Upload
// API - é o único jeito de conseguir um "header_handle", exigido pela Meta
// pra aprovar um modelo (template) com imagem no cabeçalho. Diferente da
// API de mídia usada pra ENVIAR mensagens, essa é usada só na CRIAÇÃO do
// modelo (a imagem de exemplo mostrada pro time de revisão da Meta).
// Documentação: https://developers.facebook.com/docs/graph-api/guides/upload
const UploadCloudApiExampleMedia = async (
  whatsapp: Whatsapp,
  filePath: string,
  mimeType: string
): Promise<string> => {
  if (!whatsapp.cloudApiToken) {
    throw new AppError("ERR_CLOUDAPI_NOT_CONFIGURED: token da Meta não configurado para esta conexão");
  }
  const appId = await resolveAppId(whatsapp);

  const fileBuffer = fs.readFileSync(filePath);
  const fileLength = fileBuffer.length;

  try {
    // 1/2 - inicia a sessão de upload
    const { data: session } = await axios.post(
      `https://graph.facebook.com/${CLOUD_API_VERSION}/${appId}/uploads`,
      null,
      {
        params: { file_length: fileLength, file_type: mimeType },
        headers: { Authorization: `Bearer ${whatsapp.cloudApiToken}` }
      }
    );

    const uploadSessionId = session.id; // formato: "upload:xxxxx"

    // 2/2 - envia os bytes do arquivo pra sessão aberta
    const { data: uploaded } = await axios.post(
      `https://graph.facebook.com/${CLOUD_API_VERSION}/${uploadSessionId}`,
      fileBuffer,
      {
        headers: {
          Authorization: `OAuth ${whatsapp.cloudApiToken}`,
          file_offset: "0",
          "Content-Type": "application/octet-stream"
        }
      }
    );

    if (!uploaded.h) {
      throw new AppError(
        "ERR_CLOUDAPI_UPLOAD_NO_HANDLE: a Meta não retornou o identificador da imagem enviada"
      );
    }

    return uploaded.h as string;
  } catch (err: any) {
    if (err instanceof AppError) throw err;
    const metaError = err?.response?.data?.error?.message || err.message;
    throw new AppError(`ERR_CLOUDAPI_UPLOAD_FAILED: ${metaError}`);
  }
};

export default UploadCloudApiExampleMedia;
