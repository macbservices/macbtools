/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import Contact from "../../models/Contact";
import Ticket from "../../models/Ticket";
import Whatsapp from "../../models/Whatsapp";
import { deliverCurriculum } from "./CurriculumFlow";
import { deliverMealPlan, mealPlanPrice } from "../MealPlanServices/MealPlanFlow";
import { parseOrderReference } from "./EfiPix";

interface ChargeDetail {
  status: string;
  solicitacaoPagador?: string;
  valor?: { original?: string };
}

// Trata a confirmação de um Pix de venda feita na conversa (currículo ou cardápio). `detail` é a cobrança consultada
// na API da Efí (nunca o corpo do webhook, que qualquer um poderia forjar).
// Devolve true quando a cobrança era de uma dessas vendas, mesmo que nada seja entregue.
const HandleCurriculumPayment = async (detail: ChargeDetail): Promise<boolean> => {
  const reference = parseOrderReference(detail?.solicitacaoPagador);
  if (!reference) return false;
  if (detail.status !== "CONCLUIDA") return true;

  const expected =
    reference.product === "cardapio" ? Number(mealPlanPrice()) : Number(process.env.CURRICULUM_PRICE || "25");
  if (Number(detail.valor?.original) < expected) {
    console.log(
      `Pix de ${reference.product} abaixo do valor (ticket ${reference.ticketId}): recebido ${detail.valor?.original}, esperado ${expected}`
    );
    return true;
  }

  const ticket = await Ticket.findOne({
    where: { id: reference.ticketId, companyId: reference.companyId },
    include: [{ model: Contact, as: "contact" }]
  });
  const whatsapp = ticket ? await Whatsapp.findByPk(ticket.whatsappId) : null;
  if (!ticket || !whatsapp) {
    console.log(`Pix de ${reference.product} sem ticket correspondente: ${detail.solicitacaoPagador}`);
    return true;
  }

  // A entrega só acontece para pedido que está aguardando pagamento, então
  // um aviso repetido da Efí não reenvia o arquivo.
  const context = { whatsapp, ticket, contact: ticket.contact };
  if (reference.product === "cardapio") {
    await deliverMealPlan(context);
  } else {
    await deliverCurriculum(context);
  }
  return true;
};

export default HandleCurriculumPayment;
