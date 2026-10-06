/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import AppError from "../../errors/AppError";
import Campaign from "../../models/Campaign";
import CampaignShipping from "../../models/CampaignShipping";
import Contact from "../../models/Contact";
import ContactList from "../../models/ContactList";
import ContactListItem from "../../models/ContactListItem";

// Teto padrão de destinatários por campanha de região: o limite diário
// inicial de conversas iniciadas pela empresa na API oficial da Meta.
export const DEFAULT_REGION_LIMIT = 250;

// DDDs do Brasil e o estado de cada um, para a tela mostrar "62 — GO".
export const DDD_STATE: Record<string, string> = {
  "11": "SP", "12": "SP", "13": "SP", "14": "SP", "15": "SP", "16": "SP", "17": "SP", "18": "SP", "19": "SP",
  "21": "RJ", "22": "RJ", "24": "RJ", "27": "ES", "28": "ES",
  "31": "MG", "32": "MG", "33": "MG", "34": "MG", "35": "MG", "37": "MG", "38": "MG",
  "41": "PR", "42": "PR", "43": "PR", "44": "PR", "45": "PR", "46": "PR",
  "47": "SC", "48": "SC", "49": "SC", "51": "RS", "53": "RS", "54": "RS", "55": "RS",
  "61": "DF", "62": "GO", "64": "GO", "63": "TO", "65": "MT", "66": "MT", "67": "MS", "68": "AC", "69": "RO",
  "71": "BA", "73": "BA", "74": "BA", "75": "BA", "77": "BA", "79": "SE",
  "81": "PE", "87": "PE", "82": "AL", "83": "PB", "84": "RN", "85": "CE", "88": "CE", "86": "PI", "89": "PI",
  "91": "PA", "93": "PA", "94": "PA", "92": "AM", "97": "AM", "95": "RR", "96": "AP", "98": "MA", "99": "MA"
};

const digits = (value: string): string => (value || "").replace(/\D/g, "");

// DDD de um número brasileiro gravado com o código do país (55 + DDD + número),
// que é como o CRM guarda. Sem o 55 não dá para distinguir de número de outro
// país, então devolve null.
export const dddOf = (number: string): string | null => {
  const value = digits(number);
  if (!value.startsWith("55") || (value.length !== 12 && value.length !== 13)) return null;
  const ddd = value.slice(2, 4);
  return DDD_STATE[ddd] ? ddd : null;
};

// Mesma pessoa pode estar gravada com e sem o nono dígito: compara pelo DDD
// mais os oito últimos dígitos.
const personKey = (number: string): string => {
  const value = digits(number);
  return `${dddOf(value)}-${value.slice(-8)}`;
};

interface Filter {
  companyId: number;
  ddds: string[];
  // Não repetir quem já recebeu alguma campanha desta empresa.
  skipAlreadySent?: boolean;
}

export interface RegionContact {
  name: string;
  number: string;
  ddd: string;
}

// Contatos que a empresa JÁ TEM (agenda do CRM e listas de contatos) cujo
// número é de um dos DDDs pedidos. Não cria nem busca número novo.
export const listRegionContacts = async ({
  companyId,
  ddds,
  skipAlreadySent
}: Filter): Promise<RegionContact[]> => {
  const wanted = new Set((ddds || []).map(ddd => String(ddd)).filter(ddd => DDD_STATE[ddd]));
  if (!wanted.size) return [];

  const [contacts, listItems] = await Promise.all([
    Contact.findAll({ where: { companyId, isGroup: false }, attributes: ["name", "number"] }),
    ContactListItem.findAll({ where: { companyId }, attributes: ["name", "number"] })
  ]);

  const sent = new Set<string>();
  if (skipAlreadySent) {
    const shippings = await CampaignShipping.findAll({
      attributes: ["number", "deliveredAt"],
      include: [{ model: Campaign, as: "campaign", attributes: ["id"], where: { companyId }, required: true }]
    });
    shippings.filter(shipping => shipping.deliveredAt).forEach(shipping => sent.add(personKey(shipping.number)));
  }

  const seen = new Set<string>();
  const result: RegionContact[] = [];
  [...contacts, ...listItems].forEach(item => {
    const ddd = dddOf(item.number);
    if (!ddd || !wanted.has(ddd)) return;
    const key = personKey(item.number);
    if (seen.has(key) || sent.has(key)) return;
    seen.add(key);
    result.push({ name: item.name || item.number, number: digits(item.number), ddd });
  });
  return result;
};

interface CreateRequest extends Filter {
  campaignName: string;
  limit?: number;
}

export const regionLimit = (limit: unknown): number => {
  const value = Math.floor(Number(limit));
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_REGION_LIMIT;
};

// Monta a lista de contatos da campanha a partir da região, respeitando o teto.
// A campanha segue depois o fluxo normal de qualquer lista.
export const createRegionContactList = async ({
  companyId,
  ddds,
  skipAlreadySent,
  campaignName,
  limit
}: CreateRequest): Promise<number> => {
  const contacts = (await listRegionContacts({ companyId, ddds, skipAlreadySent })).slice(0, regionLimit(limit));
  if (!contacts.length) {
    throw new AppError("ERR_CAMPAIGN_REGION_EMPTY: nenhum contato seu tem número dos DDDs escolhidos");
  }

  const used = Array.from(new Set(contacts.map(contact => contact.ddd))).sort().join(", ");
  const today = new Date().toISOString().slice(0, 10);
  const contactList = await ContactList.create({
    name: `${campaignName} | Região DDD ${used} - ${today}`,
    companyId
  });
  await ContactListItem.bulkCreate(
    contacts.map(contact => ({
      name: contact.name,
      number: contact.number,
      email: "",
      contactListId: contactList.id,
      companyId,
      isWhatsappValid: true
    }))
  );
  return contactList.id;
};
