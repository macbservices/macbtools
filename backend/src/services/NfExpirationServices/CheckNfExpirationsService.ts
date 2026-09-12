/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import { Op } from "sequelize";
import moment from "moment";
import NfExpirationItem from "../../models/NfExpirationItem";
import Contact from "../../models/Contact";
import CompanyFeature from "../../models/CompanyFeature";
import GetDefaultWhatsApp from "../../helpers/GetDefaultWhatsApp";
import { SendMessage } from "../../helpers/SendMessage";
import SendCloudApiTextMessage from "../WbotServices/SendCloudApiTextMessage";
import { logger } from "../../utils/logger";

const REMINDER_WINDOW_DAYS = 15;

// Roda uma vez por dia (ver server.ts). Avisa o cliente, por WhatsApp,
// sobre itens com validade se aproximando - só para empresas que têm a
// funcionalidade "Controle de validade por nota fiscal" habilitada.
const CheckNfExpirationsService = async (): Promise<void> => {
  const companyFeatures = await CompanyFeature.findAll({
    where: { featureKey: "nfExpirationTracker", enabled: true }
  });

  if (!companyFeatures.length) return;

  const companyIds = companyFeatures.map(f => f.companyId);
  const today = moment().format("YYYY-MM-DD");
  const limitDate = moment().add(REMINDER_WINDOW_DAYS, "days").format("YYYY-MM-DD");

  const items = await NfExpirationItem.findAll({
    where: {
      companyId: { [Op.in]: companyIds },
      notifiedAt: null,
      expirationDate: { [Op.gte]: today, [Op.lte]: limitDate }
    },
    include: [{ model: Contact }]
  });

  // eslint-disable-next-line no-restricted-syntax
  for (const item of items) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const whatsapp = await GetDefaultWhatsApp(item.companyId);

      const daysLeft = moment(item.expirationDate).diff(moment().startOf("day"), "days");
      const body =
        `Olá, ${item.contact.name}! Passando para lembrar que "${item.description}"` +
        `${item.invoiceNumber ? ` (NF ${item.invoiceNumber})` : ""} vence em ${daysLeft} dia(s), ` +
        `no dia ${moment(item.expirationDate).format("DD/MM/YYYY")}.`;

      if (whatsapp.connectionType === "cloudapi") {
        // eslint-disable-next-line no-await-in-loop
        await SendCloudApiTextMessage({ whatsapp, to: item.contact.number, body });
      } else {
        // eslint-disable-next-line no-await-in-loop
        await SendMessage(whatsapp, { number: item.contact.number, body });
      }

      // eslint-disable-next-line no-await-in-loop
      await item.update({ notifiedAt: new Date() });
      logger.info(`NfExpirationTracker: lembrete enviado para ${item.contact.name} (item ${item.id})`);
    } catch (err) {
      logger.error(`NfExpirationTracker: falha ao enviar lembrete do item ${item.id}: ${err}`);
    }
  }
};

export default CheckNfExpirationsService;
