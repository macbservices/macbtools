/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import gracefulShutdown from "http-graceful-shutdown";
import { validateLicense, enforceOnlineLicense } from "./config/license";

const licensePayload = validateLicense(); // interrompe o processo aqui mesmo se a licença for inválida
enforceOnlineLicense(licensePayload); // checagem online opcional + revogação remota periódica

import app from "./app";
import { initIO } from "./libs/socket";
import { logger } from "./utils/logger";
import { StartAllWhatsAppsSessions } from "./services/WbotServices/StartAllWhatsAppsSessions";
import Company from "./models/Company";
import { startQueueProcess } from "./queues";
import { TransferTicketQueue } from "./wbotTransferTicketQueue";
import cron from "node-cron";
import CheckNfExpirationsService from "./services/NfExpirationServices/CheckNfExpirationsService";
import CheckCurriculumPayments from "./services/CurriculumServices/CheckCurriculumPayments";

// Só localhost: o nginx (proxy_pass 127.0.0.1:4000) é o único ponto de
// entrada de verdade - escutar em 0.0.0.0 deixava a API alcançável direto
// por qualquer dispositivo na rede local, pulando o nginx.
const server = app.listen(Number(process.env.PORT), "127.0.0.1", async () => {
  const companies = await Company.findAll();
  const allPromises: any[] = [];
  companies.map(async c => {
    const promise = StartAllWhatsAppsSessions(c.id);
    allPromises.push(promise);
  });

  Promise.all(allPromises).then(() => {
    startQueueProcess();
  });
  logger.info(`Server started on port: ${process.env.PORT}`);
});

cron.schedule("* * * * *", async () => {

  try {
    // console.log("Running a job at 01:00 at America/Sao_Paulo timezone")
    logger.info(`Serviço de transferencia de tickets iniciado`);

    await TransferTicketQueue();
  }
  catch (error) {
    logger.error(error);
  }

});

// Pix dos pedidos de currículo: consulta a Efí a cada minuto e entrega os pagos.
cron.schedule("* * * * *", async () => {
  try {
    await CheckCurriculumPayments();
  } catch (error) {
    logger.error(error);
  }
});

cron.schedule("0 8 * * *", async () => {
  try {
    logger.info(`Verificando vencimentos de notas fiscais`);
    await CheckNfExpirationsService();
  } catch (error) {
    logger.error(error);
  }
});

initIO(server);
gracefulShutdown(server);
