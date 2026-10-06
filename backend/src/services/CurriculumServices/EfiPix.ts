/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import Gerencianet from "gn-api-sdk-typescript";
import options from "../../config/Gn";

// Prefixo que identifica, no webhook da Efí, que o Pix pago é de um currículo.
export const CURRICULUM_TAG = "#Curriculo:";

export interface CurriculumCharge {
  txid: string;
  copiaECola: string;
}

export const isEfiConfigured = (): boolean =>
  Boolean(
    process.env.GERENCIANET_CLIENT_ID &&
      process.env.GERENCIANET_CLIENT_SECRET &&
      process.env.GERENCIANET_PIX_CERT &&
      process.env.GERENCIANET_PIX_KEY
  );

export const curriculumReference = (companyId: number, ticketId: number): string =>
  `${CURRICULUM_TAG}${Number(companyId)}-${Number(ticketId)}`;

// Lê a referência gravada na cobrança. Devolve null se o Pix não é de currículo.
export const parseCurriculumReference = (
  reference: string | undefined
): { companyId: number; ticketId: number } | null => {
  const match = /^#Curriculo:(\d+)-(\d+)$/.exec((reference || "").trim());
  return match ? { companyId: Number(match[1]), ticketId: Number(match[2]) } : null;
};

// Consulta uma cobrança na Efí. É a fonte da verdade sobre o pagamento.
export const getCharge = async (txid: string): Promise<any> =>
  Gerencianet(options).pixDetailCharge({ txid });

// Cria uma cobrança Pix imediata na Efí, válida por 24 horas, e devolve o
// código "copia e cola" para enviar ao cliente.
export const createCurriculumCharge = async (
  companyId: number,
  ticketId: number,
  price: string
): Promise<CurriculumCharge> => {
  const gerencianet = Gerencianet(options);
  const charge = await gerencianet.pixCreateImmediateCharge(null, {
    calendario: { expiracao: 86400 },
    valor: { original: Number(price).toFixed(2) },
    chave: process.env.GERENCIANET_PIX_KEY,
    solicitacaoPagador: curriculumReference(companyId, ticketId)
  });
  const qrcode = await gerencianet.pixGenerateQRCode({ id: charge.loc.id });
  return { txid: charge.txid, copiaECola: qrcode.qrcode };
};
