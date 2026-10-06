/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import { WAMessage } from "@whiskeysockets/baileys";
import WALegacySocket from "@whiskeysockets/baileys"
import * as Sentry from "@sentry/node";
import AppError from "../../errors/AppError";
import GetTicketWbot from "../../helpers/GetTicketWbot";
import Message from "../../models/Message";
import Ticket from "../../models/Ticket";
import Whatsapp from "../../models/Whatsapp";
import SendCloudApiTextMessage from "../CloudApiServices/SendCloudApiTextMessage";
import CreateMessageService from "../MessageServices/CreateMessageService";
import Prompt from "../../models/Prompt";
import {
  DELIVERY_COMMAND,
  GENERATE_COMMAND,
  deliverCurriculum,
  operatorCommand,
  startCurriculumOrder
} from "../CurriculumServices/CurriculumFlow";
import { MEALPLAN_COMMAND, deliverMealPlan, startMealPlanOrder } from "../MealPlanServices/MealPlanFlow";

import formatBody from "../../helpers/Mustache";

interface Request {
  body: string;
  ticket: Ticket;
  quotedMsg?: Message;
}

const SendWhatsAppMessage = async ({
  body,
  ticket,
  quotedMsg
}: Request): Promise<WAMessage | any> => {
  // Conexões configuradas com a API oficial (Cloud API) usam um caminho de
  // envio totalmente diferente do Baileys — sem sessão, direto via HTTPS.
  const whatsapp = await Whatsapp.findByPk(ticket.whatsappId);

  if (whatsapp?.connectionType === "cloudapi") {
    // Comandos internos do atendente para o serviço de currículos. O texto do
    // comando nunca vai para o cliente. O painel pode prefixar a mensagem com a
    // assinatura do atendente, por isso vale a última linha.
    const command = operatorCommand(body);
    if (command === GENERATE_COMMAND) {
      // Monta o currículo com as respostas da conversa e envia a prévia.
      const prompt = whatsapp.promptId ? await Prompt.findByPk(whatsapp.promptId) : null;
      if (!prompt) {
        throw new AppError("ERR_CURRICULUM_NO_PROMPT");
      }
      await startCurriculumOrder({ whatsapp, ticket, contact: ticket.contact }, prompt);
      return { messages: [{ id: `cloudapi-${Date.now()}` }] };
    }
    if (command === MEALPLAN_COMMAND) {
      // Monta o cardápio da semana com as respostas da conversa e envia a cobrança.
      const prompt = whatsapp.promptId ? await Prompt.findByPk(whatsapp.promptId) : null;
      if (!prompt) {
        throw new AppError("ERR_CURRICULUM_NO_PROMPT");
      }
      await startMealPlanOrder({ whatsapp, ticket, contact: ticket.contact }, prompt);
      return { messages: [{ id: `cloudapi-${Date.now()}` }] };
    }
    if (command === DELIVERY_COMMAND) {
      // Libera o PDF final depois de o atendente conferir o pagamento. Vale para
      // o pedido que estiver pendente no ticket, de currículo ou de cardápio.
      const context = { whatsapp, ticket, contact: ticket.contact };
      const delivered = (await deliverCurriculum(context)) || (await deliverMealPlan(context));
      if (!delivered) {
        throw new AppError("ERR_CURRICULUM_NO_PENDING_ORDER");
      }
      return { messages: [{ id: `cloudapi-${Date.now()}` }] };
    }

    const formattedBody = formatBody(body, ticket.contact);
    const sentMessage = await SendCloudApiTextMessage({
      whatsapp,
      to: ticket.contact.number,
      body: formattedBody
    });

    // Diferente do Baileys (que "vê" sozinho as mensagens que ele mesmo
    // envia), a Cloud API não avisa nada disso automaticamente — sem isso,
    // a mensagem sai pro WhatsApp mas nunca aparece salva no painel.
    const waMessageId =
      sentMessage?.messages?.[0]?.id || `cloudapi-${Date.now()}`;

    const message = await CreateMessageService({
      messageData: {
        id: waMessageId,
        ticketId: ticket.id,
        contactId: ticket.contactId,
        body: formattedBody,
        fromMe: true,
        read: true,
        mediaType: "chat"
      },
      companyId: ticket.companyId
    });

    await ticket.update({ lastMessage: formattedBody });

    return sentMessage;
  }

  let options = {};
  const wbot = await GetTicketWbot(ticket);
  const number = `${ticket.contact.number}@${
    ticket.isGroup ? "g.us" : "s.whatsapp.net"
  }`;
  if (quotedMsg) {
      const chatMessages = await Message.findOne({
        where: {
          id: quotedMsg.id
        }
      });

      if (chatMessages) {
        const msgFound = JSON.parse(chatMessages.dataJson);

        options = {
          quoted: {
            key: msgFound.key,
            message: {
              extendedTextMessage: msgFound.message.extendedTextMessage
            }
          }
        };
      }
    
  }

  try {
    const sentMessage = await wbot.sendMessage(number,{
        text: formatBody(body, ticket.contact)
      },
      {
        ...options
      }
    );
    await ticket.update({ lastMessage: formatBody(body, ticket.contact) });
    return sentMessage;
  } catch (err) {
    Sentry.captureException(err);
    console.log(err);
    throw new AppError("ERR_SENDING_WAPP_MSG");
  }
};

export default SendWhatsAppMessage;
