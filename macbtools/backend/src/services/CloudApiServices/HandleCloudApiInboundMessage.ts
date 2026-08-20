/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import Whatsapp from "../../models/Whatsapp";
import CreateOrUpdateContactService from "../ContactServices/CreateOrUpdateContactService";
import FindOrCreateTicketService from "../TicketServices/FindOrCreateTicketService";
import CreateMessageService from "../MessageServices/CreateMessageService";
import { getIO } from "../../libs/socket";

interface CloudApiInboundMessage {
  whatsapp: Whatsapp;
  from: string; // número do remetente (formato internacional, sem "+")
  senderName?: string;
  waMessageId: string;
  body: string;
  timestamp: number;
}

// Recebe uma mensagem já normalizada vinda do webhook da Cloud API e a integra
// ao mesmo fluxo de Contatos/Tickets/Mensagens usado pelo canal Baileys, para
// que apareça no painel e nas filas exatamente como uma conversa de WhatsApp
// comum.
//
// NOTA: a resposta automática da IA (handleOpenAi) hoje vive dentro do
// wbotMessageListener.ts, fortemente acoplada aos tipos do Baileys. A conexão
// desse gatilho para o canal Cloud API é o próximo passo, a ser feito quando
// houver um token real da Meta para testar de ponta a ponta.
const HandleCloudApiInboundMessage = async ({
  whatsapp,
  from,
  senderName,
  waMessageId,
  body,
  timestamp
}: CloudApiInboundMessage): Promise<void> => {
  const contact = await CreateOrUpdateContactService({
    name: senderName || from,
    number: from,
    isGroup: false,
    companyId: whatsapp.companyId
  });

  const ticket = await FindOrCreateTicketService(
    contact,
    whatsapp.id,
    0,
    whatsapp.companyId
  );

  const message = await CreateMessageService({
    messageData: {
      id: waMessageId,
      ticketId: ticket.id,
      contactId: contact.id,
      body,
      fromMe: false,
      read: false,
      mediaType: "chat"
    },
    companyId: whatsapp.companyId
  });

  const io = getIO();
  io.to(`company-${whatsapp.companyId}-${ticket.status}`)
    .to(`company-${whatsapp.companyId}-notification`)
    .to(ticket.id.toString())
    .emit(`company-${whatsapp.companyId}-appMessage`, {
      action: "create",
      message,
      ticket,
      contact
    });

  // TODO: acionar aqui a mesma lógica de IA/base de conhecimento usada pelo
  // Baileys (SearchKnowledgeBaseService + prompt do sistema), assim que a
  // integração ponta-a-ponta com a Cloud API estiver testada com token real.
};

export default HandleCloudApiInboundMessage;
