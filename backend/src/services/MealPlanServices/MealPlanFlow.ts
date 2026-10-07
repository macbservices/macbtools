/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import Message from "../../models/Message";
import Prompt from "../../models/Prompt";
import { CONSENT_QUESTION, Context, sendPdf, sendText } from "../CurriculumServices/CurriculumFlow";
import {
  getOrder,
  markDelivered,
  readFinalPdf,
  saveOrder,
  setOrderTxid
} from "../CurriculumServices/CurriculumOrderStore";
import { createCurriculumCharge, isEfiConfigured, mealPlanReference } from "../CurriculumServices/EfiPix";
import GenerateMealPlanData from "./GenerateMealPlanData";
import RenderMealPlanPdf from "./RenderMealPlanPdf";

// Comando que o atendente digita na conversa para montar o cardápio da semana
// e cobrar. Não é enviado ao cliente. A entrega manual usa o mesmo #pago do currículo.
export const MEALPLAN_COMMAND = "#cardapio";

const FILE_NAME = "Cardapio-da-semana.pdf";
const TRANSCRIPT_LIMIT = 40;

export const mealPlanPrice = (): string => process.env.MEALPLAN_PRICE || "2";

// Texto de cobrança pela chave fixa, usado sem a Efí ou se ela falhar.
export const mealPlanPaymentMessage = (): string => {
  const key = process.env.CURRICULUM_PIX_KEY;
  if (!key) {
    return "Seu cardápio da semana está pronto! Um atendente já vai te passar os dados para o pagamento.";
  }
  const owner = process.env.CURRICULUM_PIX_NAME ? ` (${process.env.CURRICULUM_PIX_NAME})` : "";
  return (
    `Seu cardápio da semana com a lista de compras está pronto! O valor é R$ ${mealPlanPrice()} no Pix:\n` +
    `Chave: ${key}${owner}\n\n` +
    `Assim que o pagamento for confirmado, você recebe o PDF aqui.`
  );
};

// Texto que antecede o código "copia e cola", enviado sozinho na mensagem
// seguinte para o cliente copiar com um toque.
export const mealPlanEfiMessage = (): string =>
  `Seu cardápio da semana com a lista de compras está pronto! O valor é R$ ${mealPlanPrice()}. ` +
  `Copie o código Pix da próxima mensagem e cole no aplicativo do seu banco, na opção "Pix copia e cola".\n\n` +
  `Assim que o pagamento for confirmado, o PDF chega aqui sozinho.`;

// Monta o cardápio a partir da conversa, guarda o PDF e envia a cobrança.
// Não há prévia: o cliente recebe o arquivo depois de pagar.
export const startMealPlanOrder = async (
  context: Context,
  prompt: Pick<Prompt, "apiKey" | "apiUrl" | "aiModel">
): Promise<void> => {
  const { ticket, contact } = context;

  const recent = await Message.findAll({
    where: { ticketId: ticket.id },
    order: [["createdAt", "DESC"]],
    limit: TRANSCRIPT_LIMIT
  });
  const transcript = recent
    .reverse()
    .filter(m => m.mediaType === "chat" && m.body)
    .map(m => `${m.fromMe ? "Atendente" : "Cliente"}: ${m.body}`)
    .join("\n");

  const data = await GenerateMealPlanData({ prompt, transcript });
  const pdf = await RenderMealPlanPdf(data);

  saveOrder(
    {
      ticketId: ticket.id,
      companyId: ticket.companyId,
      contactNumber: contact.number,
      fileName: FILE_NAME,
      status: "aguardando_pagamento",
      createdAt: new Date().toISOString(),
      product: "cardapio"
    },
    null,
    pdf
  );

  if (isEfiConfigured()) {
    try {
      const charge = await createCurriculumCharge(
        ticket.companyId,
        ticket.id,
        mealPlanPrice(),
        mealPlanReference(ticket.companyId, ticket.id)
      );
      setOrderTxid(ticket.companyId, ticket.id, charge.txid, "cardapio");
      await sendText(context, mealPlanEfiMessage());
      await sendText(context, charge.copiaECola);
      return;
    } catch (error) {
      console.log(`Erro ao criar a cobrança Pix do cardápio do ticket ${ticket.id} na Efí: ${error}`);
    }
  }
  await sendText(context, mealPlanPaymentMessage());
};

// Envia o PDF do cardápio deste ticket. Devolve false se não há pedido
// aguardando pagamento (nada é enviado ao cliente nesse caso).
export const deliverMealPlan = async (context: Context): Promise<boolean> => {
  const { ticket } = context;
  const order = getOrder(ticket.companyId, ticket.id, "cardapio");
  if (!order || order.status !== "aguardando_pagamento") return false;

  await sendPdf(
    context,
    readFinalPdf(ticket.companyId, ticket.id, "cardapio"),
    order.fileName,
    "Seu cardápio da semana"
  );
  markDelivered({ ...order, product: "cardapio" });
  await sendText(
    context,
    "Pagamento confirmado, obrigado! Esse é o seu cardápio da semana com a lista de compras. Dica: leve a lista no celular e marque os itens no mercado. Bom apetite!\n\n" +
      CONSENT_QUESTION
  );
  return true;
};
