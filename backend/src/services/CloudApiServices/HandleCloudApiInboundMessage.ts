/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import Message from "../../models/Message";
import Whatsapp from "../../models/Whatsapp";
import CreateOrUpdateContactService from "../ContactServices/CreateOrUpdateContactService";
import FindOrCreateTicketService from "../TicketServices/FindOrCreateTicketService";
import CreateMessageService from "../MessageServices/CreateMessageService";
import { getIO } from "../../libs/socket";
import HandleCloudApiAi from "./HandleCloudApiAi";
import HandleMarketingConsent from "./HandleMarketingConsent";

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
// A resposta automática da IA deste canal fica em HandleCloudApiAi (o
// handleOpenAi do wbotMessageListener é acoplado aos tipos do Baileys).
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

  // Mesma regra do canal Baileys: mensagem nova em conversa encerrada reabre o
  // ticket. Sem isso ele continua em "Resolvidos" e ninguém vê a conversa,
  // nem depois que a IA a transfere para uma fila.
  if (ticket.status === "closed") {
    await ticket.update({ status: "pending" });
  }

  // A Meta reenvia o mesmo evento quando o webhook demora: sem esta checagem
  // a IA responderia duas vezes à mesma mensagem.
  const alreadyProcessed = await Message.findByPk(waMessageId);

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

  if (alreadyProcessed) return;

  // Sem await: a chamada à IA leva alguns segundos e o webhook precisa
  // devolver 200 para a Meta antes disso.
  // Antes da IA: o "sim" à pergunta de novidades é registrado e respondido
  // pelo próprio CRM, e o "sair" tira a pessoa da lista de campanhas.
  HandleMarketingConsent({ whatsapp, ticket, contact, body })
    .catch(err => {
      console.log("Erro ao registrar autorização de novidades:", err);
      return false;
    })
    .then(handled => (handled ? undefined : HandleCloudApiAi({ whatsapp, ticket, contact, body })))
    .catch(err => console.log("Erro na resposta da IA (Cloud API):", err));
};

export default HandleCloudApiInboundMessage;
