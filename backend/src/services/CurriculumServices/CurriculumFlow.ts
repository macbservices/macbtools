/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import Contact from "../../models/Contact";
import Message from "../../models/Message";
import Prompt from "../../models/Prompt";
import Ticket from "../../models/Ticket";
import Whatsapp from "../../models/Whatsapp";
import SendCloudApiDocument from "../CloudApiServices/SendCloudApiDocument";
import SendCloudApiTextMessage from "../CloudApiServices/SendCloudApiTextMessage";
import CreateMessageService from "../MessageServices/CreateMessageService";
import { getOrder, markDelivered, readFinalPdf, saveOrder, setOrderTxid } from "./CurriculumOrderStore";
import { createCurriculumCharge, isEfiConfigured } from "./EfiPix";
import GenerateCurriculumData from "./GenerateCurriculumData";
import RenderCurriculumPdf from "./RenderCurriculumPdf";

// Comandos que o atendente digita na conversa. Não são enviados ao cliente.
// #curriculo monta o currículo e envia a prévia; #pago libera o PDF final
// depois de conferido o pagamento.
export const GENERATE_COMMAND = "#curriculo";
export const DELIVERY_COMMAND = "#pago";

// O painel pode prefixar a mensagem com a assinatura do atendente em outra
// linha ("*Nome:*\n#pago"), por isso o comando é a última linha.
export const operatorCommand = (body: string): string =>
  (body || "").trim().split("\n").pop().trim().toLowerCase();

const TRANSCRIPT_LIMIT = 80;

// Pergunta de autorização para campanhas, enviada junto com a entrega. Fica
// aqui (e não em HandleMarketingConsent) para os dois fluxos de entrega usarem
// sem importação circular; o texto precisa conter "Responda SIM".
export const CONSENT_QUESTION = "Posso te avisar por aqui quando tiver novidade ou promoção? Responda SIM.";

export interface Context {
  whatsapp: Whatsapp;
  ticket: Ticket;
  contact: Contact;
}

const price = (): string => process.env.CURRICULUM_PRICE || "25";

// Texto de cobrança. Sem chave Pix configurada, o atendente humano assume.
export const paymentMessage = (): string => {
  const key = process.env.CURRICULUM_PIX_KEY;
  if (!key) {
    return "Essa é a prévia do seu currículo. Se quiser algum ajuste, é só me dizer. Um atendente já vai te passar os dados para o pagamento.";
  }
  const owner = process.env.CURRICULUM_PIX_NAME ? ` (${process.env.CURRICULUM_PIX_NAME})` : "";
  return (
    `Essa é a prévia do seu currículo. Se quiser algum ajuste, é só me dizer.\n\n` +
    `Estando tudo certo, o valor é R$ ${price()} no Pix:\n` +
    `Chave: ${key}${owner}\n\n` +
    `Assim que o pagamento for confirmado, você recebe aqui o PDF final, sem a marca de prévia.`
  );
};

// Texto que antecede o código "copia e cola", enviado sozinho na mensagem
// seguinte para o cliente copiar com um toque.
export const efiPaymentMessage = (): string =>
  `Essa é a prévia do seu currículo. Se quiser algum ajuste, é só me dizer.\n\n` +
  `Estando tudo certo, o valor é R$ ${price()}. Copie o código Pix da próxima mensagem e cole no ` +
  `aplicativo do seu banco, na opção "Pix copia e cola". Ele vale por 24 horas.\n\n` +
  `Assim que o pagamento for confirmado, você recebe aqui o PDF final, sem a marca de prévia.`;

const fileNameFor = (name: string): string => {
  const slug = (name || "curriculo")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .substring(0, 60);
  return `Curriculo-${slug || "cliente"}.pdf`;
};

// A Cloud API não devolve o que nós enviamos: grava para aparecer no painel.
const store = async (ticket: Ticket, contact: Contact, sent: any, body: string): Promise<void> => {
  await CreateMessageService({
    messageData: {
      id: sent?.messages?.[0]?.id || `cloudapi-${Date.now()}-${Math.round(Math.random() * 1e6)}`,
      ticketId: ticket.id,
      contactId: contact.id,
      body,
      fromMe: true,
      read: true,
      mediaType: "chat"
    },
    companyId: ticket.companyId
  });
  await ticket.update({ lastMessage: body });
};

export const sendText = async ({ whatsapp, ticket, contact }: Context, body: string): Promise<void> => {
  const sent = await SendCloudApiTextMessage({ whatsapp, to: contact.number, body });
  await store(ticket, contact, sent, body);
};

export const sendPdf = async (
  { whatsapp, ticket, contact }: Context,
  file: Buffer,
  fileName: string,
  caption: string
): Promise<void> => {
  const sent = await SendCloudApiDocument({ whatsapp, to: contact.number, file, fileName, caption });
  await store(ticket, contact, sent, `📎 ${fileName} — ${caption}`);
};

// Monta o currículo a partir da conversa, guarda as duas versões e envia a
// prévia (com marca d'água) e as instruções de pagamento.
export const startCurriculumOrder = async (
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

  const data = await GenerateCurriculumData({ prompt, transcript });
  const [preview, final] = await Promise.all([
    RenderCurriculumPdf(data, { watermark: "PRÉVIA" }),
    RenderCurriculumPdf(data)
  ]);
  const fileName = fileNameFor(data.nome);

  saveOrder(
    {
      ticketId: ticket.id,
      companyId: ticket.companyId,
      contactNumber: contact.number,
      fileName,
      status: "aguardando_pagamento",
      createdAt: new Date().toISOString()
    },
    preview,
    final
  );

  await sendPdf(context, preview, `Previa-${fileName}`, "Prévia do seu currículo");

  // Com a Efí configurada, a cobrança é um Pix "copia e cola" próprio deste
  // pedido, que o webhook reconhece. Se a Efí falhar, cai na chave fixa.
  if (isEfiConfigured()) {
    try {
      const charge = await createCurriculumCharge(ticket.companyId, ticket.id, price());
      setOrderTxid(ticket.companyId, ticket.id, charge.txid);
      await sendText(context, efiPaymentMessage());
      await sendText(context, charge.copiaECola);
      return;
    } catch (error) {
      console.log(`Erro ao criar a cobrança Pix do ticket ${ticket.id} na Efí: ${error}`);
    }
  }
  await sendText(context, paymentMessage());
};

// Envia o PDF final do pedido deste ticket. Devolve false se não há pedido
// aguardando pagamento (nada é enviado ao cliente nesse caso).
export const deliverCurriculum = async (context: Context): Promise<boolean> => {
  const { ticket } = context;
  const order = getOrder(ticket.companyId, ticket.id);
  if (!order || order.status !== "aguardando_pagamento") return false;

  await sendPdf(context, readFinalPdf(ticket.companyId, ticket.id), order.fileName, "Seu currículo final");
  markDelivered(order);
  await sendText(
    context,
    "Pagamento confirmado, obrigado! Esse é o seu currículo final em PDF. Dica: envie sempre o PDF, nunca foto, e ajuste a primeira frase do resumo para cada vaga. Boa sorte!\n\n" +
      CONSENT_QUESTION
  );
  return true;
};
