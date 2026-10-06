/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import Contact from "../../models/Contact";
import Ticket from "../../models/Ticket";
import Whatsapp from "../../models/Whatsapp";
import { deliverCurriculum } from "./CurriculumFlow";
import { parseCurriculumReference } from "./EfiPix";

interface ChargeDetail {
  status: string;
  solicitacaoPagador?: string;
  valor?: { original?: string };
}

// Trata a confirmação de um Pix de currículo. `detail` é a cobrança consultada
// na API da Efí (nunca o corpo do webhook, que qualquer um poderia forjar).
// Devolve true quando a cobrança era de currículo, mesmo que nada seja entregue.
const HandleCurriculumPayment = async (detail: ChargeDetail): Promise<boolean> => {
  const reference = parseCurriculumReference(detail?.solicitacaoPagador);
  if (!reference) return false;
  if (detail.status !== "CONCLUIDA") return true;

  const expected = Number(process.env.CURRICULUM_PRICE || "25");
  if (Number(detail.valor?.original) < expected) {
    console.log(
      `Pix de currículo abaixo do valor (ticket ${reference.ticketId}): recebido ${detail.valor?.original}, esperado ${expected}`
    );
    return true;
  }

  const ticket = await Ticket.findOne({
    where: { id: reference.ticketId, companyId: reference.companyId },
    include: [{ model: Contact, as: "contact" }]
  });
  const whatsapp = ticket ? await Whatsapp.findByPk(ticket.whatsappId) : null;
  if (!ticket || !whatsapp) {
    console.log(`Pix de currículo sem ticket correspondente: ${detail.solicitacaoPagador}`);
    return true;
  }

  // deliverCurriculum só entrega pedido que está aguardando pagamento, então
  // um aviso repetido da Efí não reenvia o arquivo.
  await deliverCurriculum({ whatsapp, ticket, contact: ticket.contact });
  return true;
};

export default HandleCurriculumPayment;
