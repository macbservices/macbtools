/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import { initWASocket } from "../../libs/wbot";
import Whatsapp from "../../models/Whatsapp";
import { wbotMessageListener } from "./wbotMessageListener";
import { getIO } from "../../libs/socket";
import wbotMonitor from "./wbotMonitor";
import { logger } from "../../utils/logger";
import * as Sentry from "@sentry/node";

export const StartWhatsAppSession = async (
  whatsapp: Whatsapp,
  companyId: number
): Promise<void> => {
  // Conexões da API oficial (Cloud API) não têm sessão pra negociar — não
  // existe QR Code nem socket persistente, é só chamada HTTP direta pra
  // Meta. Já marca como conectada assim que configurada, em vei de tentar
  // (e travar pra sempre) inicializar um socket do Baileys.
  if (whatsapp.connectionType === "cloudapi") {
    await whatsapp.update({ status: "CONNECTED" });

    const io = getIO();
    io.to(`company-${whatsapp.companyId}-mainchannel`).emit("whatsappSession", {
      action: "update",
      session: whatsapp
    });

    return;
  }

  await whatsapp.update({ status: "OPENING" });

  const io = getIO();
  io.to(`company-${whatsapp.companyId}-mainchannel`).emit("whatsappSession", {
    action: "update",
    session: whatsapp
  });

  try {
    const wbot = await initWASocket(whatsapp);
    wbotMessageListener(wbot, companyId);
    wbotMonitor(wbot, whatsapp, companyId);
  } catch (err) {
    Sentry.captureException(err);
    logger.error(err);
  }
};
