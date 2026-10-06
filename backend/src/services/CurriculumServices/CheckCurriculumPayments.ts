/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import { getOrder, listPendingChargeOrders, Product } from "./CurriculumOrderStore";
import { getCharge, isEfiConfigured } from "./EfiPix";
import HandleCurriculumPayment from "./HandleCurriculumPayment";

const PRODUCTS: Product[] = ["curriculo", "cardapio"];

// Confere na Efí os pedidos (currículo e cardápio) com Pix pendente e entrega os que
// foram pagos. Roda por agendamento: como é o CRM que pergunta à Efí, pela
// conexão autenticada com certificado, não depende de receber webhook.
// Devolve quantos pedidos foram entregues nesta rodada.
let running = false;

const CheckCurriculumPayments = async (): Promise<number> => {
  // Uma rodada por vez: se a anterior ainda está enviando um PDF, a próxima
  // não pode pegar o mesmo pedido e entregar em dobro.
  if (running || !isEfiConfigured()) return 0;
  running = true;

  let delivered = 0;
  try {
    const pending = PRODUCTS.flatMap(product =>
      listPendingChargeOrders(new Date(), product).map(order => ({ ...order, product }))
    );
    for (const order of pending) {
      try {
        // eslint-disable-next-line no-await-in-loop
        const detail = await getCharge(order.txid);
        if (detail?.status === "CONCLUIDA") {
          // eslint-disable-next-line no-await-in-loop
          await HandleCurriculumPayment(detail);
          if (getOrder(order.companyId, order.ticketId, order.product)?.status === "entregue") delivered += 1;
        }
      } catch (error) {
        console.log(`Erro ao conferir o Pix do ticket ${order.ticketId} na Efí: ${error}`);
      }
    }
  } finally {
    running = false;
  }
  return delivered;
};

export default CheckCurriculumPayments;
