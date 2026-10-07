/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import Contact from "../../models/Contact";
import Message from "../../models/Message";
import Tag from "../../models/Tag";
import Ticket from "../../models/Ticket";
import TicketTag from "../../models/TicketTag";
import Whatsapp from "../../models/Whatsapp";
import { CONSENT_QUESTION, sendText } from "../CurriculumServices/CurriculumFlow";

// Tag de quem autorizou receber campanhas. A campanha por tag usa essa lista.
export const CONSENT_TAG = "Aceita novidades";

// A pergunta (CONSENT_QUESTION) vai junto com a entrega. O trecho "Responda
// SIM" é o que o CRM procura na última mensagem enviada para saber que o "sim"
// é a resposta a esta pergunta, e não a outra coisa da conversa.
export const CONSENT_MARKER = "Responda SIM";
export { CONSENT_QUESTION };

const CONSENT_THANKS =
  "Combinado! Te aviso por aqui quando tiver novidade. Se quiser parar, é só responder SAIR.";

const YES = ["sim", "s", "ss", "sim pode", "pode", "pode sim", "claro", "quero", "quero sim", "ok", "ok pode"];
const STOP = ["sair", "parar", "pare", "cancelar", "nao quero mais"];

const normalize = (body: string): string =>
  (body || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export const isYes = (body: string): boolean => YES.includes(normalize(body));
export const isStop = (body: string): boolean => STOP.includes(normalize(body));

interface Request {
  whatsapp: Whatsapp;
  ticket: Ticket;
  contact: Contact;
  body: string;
}

// Registra a autorização (ou a retirada dela) para receber campanhas.
// Devolve true quando a mensagem era o "sim" à pergunta de novidades: nesse
// caso o CRM já respondeu e a IA não precisa responder também.
const HandleMarketingConsent = async ({ whatsapp, ticket, contact, body }: Request): Promise<boolean> => {
  if (isStop(body)) {
    // Quem pede para sair deixa de ter a tag em todas as conversas dele.
    const tag = await Tag.findOne({ where: { name: CONSENT_TAG, companyId: ticket.companyId } });
    if (tag) {
      const tickets = await Ticket.findAll({
        where: { contactId: contact.id, companyId: ticket.companyId },
        attributes: ["id"]
      });
      await TicketTag.destroy({ where: { tagId: tag.id, ticketId: tickets.map(item => item.id) } });
    }
    return false;
  }

  if (!isYes(body)) return false;

  // A mensagem recebida já foi gravada; a pergunta é a última que NÓS enviamos.
  const lastSent = await Message.findOne({
    where: { ticketId: ticket.id, fromMe: true },
    order: [["createdAt", "DESC"]]
  });
  if (!lastSent?.body?.includes(CONSENT_MARKER)) return false;

  const [tag] = await Tag.findOrCreate({
    where: { name: CONSENT_TAG, companyId: ticket.companyId },
    defaults: { name: CONSENT_TAG, companyId: ticket.companyId, color: "#2e7d32", kanban: 0 } as any
  });
  await TicketTag.findOrCreate({
    where: { ticketId: ticket.id, tagId: tag.id },
    defaults: { ticketId: ticket.id, tagId: tag.id } as any
  });

  await sendText({ whatsapp, ticket, contact }, CONSENT_THANKS);
  return true;
};

export default HandleMarketingConsent;
