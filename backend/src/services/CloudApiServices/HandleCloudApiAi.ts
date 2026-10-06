/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import { ChatCompletionRequestMessage, Configuration, OpenAIApi } from "openai";
import Contact from "../../models/Contact";
import Message from "../../models/Message";
import Prompt from "../../models/Prompt";
import Ticket from "../../models/Ticket";
import Whatsapp from "../../models/Whatsapp";
import SearchKnowledgeBaseService from "../KnowledgeBaseServices/SearchKnowledgeBaseService";
import CreateMessageService from "../MessageServices/CreateMessageService";
import UpdateTicketService from "../TicketServices/UpdateTicketService";
import SendCloudApiTextMessage from "./SendCloudApiTextMessage";

export const TRANSFER_ACTION = "Ação: Transferir para o setor de atendimento";

const FALLBACK_REPLY =
  "Desculpe, tive um problema para processar sua mensagem agora. Já vou te encaminhar para um atendente.";

interface Request {
  whatsapp: Whatsapp;
  ticket: Ticket;
  contact: Contact;
  body: string;
}

interface HistoryMessage {
  body: string;
  fromMe: boolean;
  mediaType: string;
}

// Mesma regra do canal Baileys ("openai na conexao"): a IA só atende enquanto
// o ticket não tem fila nem atendente humano.
export const shouldAnswer = (
  whatsapp: Pick<Whatsapp, "promptId">,
  ticket: Pick<Ticket, "queueId" | "userId">,
  body: string
): boolean =>
  Boolean(body && body.trim()) &&
  !ticket.queueId &&
  !ticket.userId &&
  whatsapp.promptId !== null &&
  whatsapp.promptId !== undefined;

// Separa o texto que vai para o cliente da ação de transferência pedida pela IA.
export const splitTransferAction = (
  response: string | undefined
): { text: string; transfer: boolean } => {
  const raw = response || "";
  return {
    text: raw.split(TRANSFER_ACTION).join("").trim(),
    transfer: raw.includes(TRANSFER_ACTION)
  };
};

// `history` vem em ordem cronológica e já inclui a mensagem que acabou de chegar.
export const buildChatMessages = (
  systemPrompt: string,
  history: HistoryMessage[]
): ChatCompletionRequestMessage[] => [
  { role: "system", content: systemPrompt },
  ...history
    .filter(m => m.mediaType === "chat" && m.body)
    .map(
      (m): ChatCompletionRequestMessage => ({
        role: m.fromMe ? "assistant" : "user",
        content: m.body
      })
    )
];

const sanitizeName = (name: string): string => {
  const sanitized = (name || "").split(" ")[0].replace(/[^a-zA-Z0-9À-ÿ]/g, "");
  return sanitized.substring(0, 60) || "Amigo(a)";
};

const sendAndStore = async (
  whatsapp: Whatsapp,
  ticket: Ticket,
  contact: Contact,
  text: string
): Promise<void> => {
  const sent = await SendCloudApiTextMessage({
    whatsapp,
    to: contact.number,
    body: text
  });

  // A Cloud API não devolve as mensagens que nós mesmos enviamos: sem gravar
  // aqui, a resposta sai para o cliente mas não aparece no painel.
  await CreateMessageService({
    messageData: {
      id: sent?.messages?.[0]?.id || `cloudapi-${Date.now()}`,
      ticketId: ticket.id,
      contactId: contact.id,
      body: text,
      fromMe: true,
      read: true,
      mediaType: "chat"
    },
    companyId: ticket.companyId
  });
  await ticket.update({ lastMessage: text });
};

const transferQueue = async (queueId: number, ticket: Ticket): Promise<void> => {
  if (!queueId) return;
  await UpdateTicketService({
    ticketData: { queueId, useIntegration: false, promptId: null },
    ticketId: ticket.id,
    companyId: ticket.companyId
  });
};

// Resposta automática da IA para conexões da API oficial (Cloud API). Equivale
// ao handleOpenAi do wbotMessageListener, sem depender dos tipos do Baileys.
// Só texto: voz e transcrição de áudio ficam restritas ao canal Baileys.
const HandleCloudApiAi = async ({
  whatsapp,
  ticket,
  contact,
  body
}: Request): Promise<void> => {
  if (!shouldAnswer(whatsapp, ticket, body)) return;

  const prompt = await Prompt.findOne({
    where: { id: whatsapp.promptId, companyId: ticket.companyId }
  });
  if (!prompt) return;

  const knowledgeItems = await SearchKnowledgeBaseService({
    promptId: prompt.id,
    companyId: ticket.companyId,
    query: body
  });
  const knowledgeContext = knowledgeItems.length
    ? `\nInformações internas da empresa (use isso para responder com precisão; se a resposta não estiver aqui, diga que vai verificar em vez de inventar):\n${knowledgeItems
        .map(item => `- ${item.title}: ${item.content}`)
        .join("\n")}\n`
    : "";

  // As mais recentes primeiro, para a conversa longa não perder o contexto novo.
  const recent = await Message.findAll({
    where: { ticketId: ticket.id },
    order: [["createdAt", "DESC"]],
    limit: prompt.maxMessages
  });

  const systemPrompt = `Nas respostas utilize o nome ${sanitizeName(
    contact.name
  )} para identificar o cliente.\nSua resposta deve usar no máximo ${
    prompt.maxTokens
  } tokens e cuide para não truncar o final.\nQuando a resposta requer uma transferência para o setor de atendimento, inclua a linha '${TRANSFER_ACTION}'.\n${
    prompt.prompt
  }\n${knowledgeContext}`;

  const openai = new OpenAIApi(
    new Configuration({
      apiKey: prompt.apiKey,
      basePath: prompt.apiUrl || undefined
    })
  );

  let response: string | undefined;
  try {
    const chat = await openai.createChatCompletion(
      {
        model: prompt.aiModel || "gpt-3.5-turbo-1106",
        messages: buildChatMessages(systemPrompt, recent.reverse()),
        max_tokens: prompt.maxTokens,
        temperature: prompt.temperature
      },
      { timeout: 45000 }
    );
    response = chat.data.choices[0].message?.content;
  } catch (error) {
    console.log(
      `Erro ao consultar a IA no canal Cloud API (${prompt.provider || "openai"}): ${error}`
    );
    await sendAndStore(whatsapp, ticket, contact, FALLBACK_REPLY);
    await transferQueue(prompt.queueId, ticket);
    return;
  }

  const { text, transfer } = splitTransferAction(response);
  if (text) {
    await sendAndStore(whatsapp, ticket, contact, text);
  }
  if (transfer) {
    await transferQueue(prompt.queueId, ticket);
  }
};

export default HandleCloudApiAi;
