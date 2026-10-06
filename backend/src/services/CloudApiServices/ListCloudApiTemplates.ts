/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import axios from "axios";
import Whatsapp from "../../models/Whatsapp";
import AppError from "../../errors/AppError";

const CLOUD_API_VERSION = "v20.0";

// Busca os modelos (templates) cadastrados na Meta pra essa conta do
// WhatsApp Business - inclui aprovados, pendentes e rejeitados, o
// controller/frontend filtram só os aprovados na hora de exibir.
const ListCloudApiTemplates = async (whatsapp: Whatsapp): Promise<any[]> => {
  if (!whatsapp.cloudApiToken || !whatsapp.cloudApiWabaId) {
    throw new AppError(
      "ERR_CLOUDAPI_NOT_CONFIGURED: token ou WABA ID não configurados para esta conexão"
    );
  }

  const url = `https://graph.facebook.com/${CLOUD_API_VERSION}/${whatsapp.cloudApiWabaId}/message_templates?fields=name,status,language,category,components,rejected_reason&limit=100`;

  try {
    const { data } = await axios.get(url, {
      headers: {
        Authorization: `Bearer ${whatsapp.cloudApiToken}`
      }
    });

    return data.data || [];
  } catch (err: any) {
    const metaError = err?.response?.data?.error?.message || err.message;
    throw new AppError(`ERR_CLOUDAPI_LIST_TEMPLATES_FAILED: ${metaError}`);
  }
};

export default ListCloudApiTemplates;
