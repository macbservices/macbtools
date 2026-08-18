/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import { Request, Response } from "express";
import Whatsapp from "../models/Whatsapp";
import HandleCloudApiInboundMessage from "../services/CloudApiServices/HandleCloudApiInboundMessage";

// A Meta faz uma requisição GET de verificação (handshake) quando você
// cadastra a URL do webhook no painel dela, enviando hub.mode, hub.verify_token
// e hub.challenge. Precisamos responder com o "challenge" de volta, em texto
// puro, SE o verify_token bater com o que está configurado na conexão.
export const verify = async (req: Request, res: Response): Promise<Response> => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode !== "subscribe") {
    return res.sendStatus(403);
  }

  const whatsapp = await Whatsapp.findOne({
    where: { connectionType: "cloudapi", cloudApiVerifyToken: token as string }
  });

  if (!whatsapp) {
    return res.sendStatus(403);
  }

  return res.status(200).send(challenge);
};

// Recebe os eventos de mensagens/status da Cloud API. Formato documentado em:
// https://developers.facebook.com/docs/whatsapp/cloud-api/webhooks/payload-examples
export const receive = async (req: Request, res: Response): Promise<Response> => {
  try {
    const entry = req.body?.entry?.[0];
    const change = entry?.changes?.[0];
    const value = change?.value;
    const phoneNumberId = value?.metadata?.phone_number_id;

    if (!phoneNumberId) {
      // provavelmente um evento de status (entregue/lido), não de mensagem nova
      return res.sendStatus(200);
    }

    const whatsapp = await Whatsapp.findOne({
      where: { connectionType: "cloudapi", cloudApiPhoneNumberId: phoneNumberId }
    });

    if (!whatsapp) {
      console.log(
        `Webhook Cloud API: nenhuma conexão configurada para phone_number_id ${phoneNumberId}`
      );
      return res.sendStatus(200);
    }

    const messages = value?.messages || [];

    for (const msg of messages) {
      if (msg.type !== "text") {
        // TODO: suportar mídia (imagem/áudio/documento) quando a integração
        // for testada com um token real.
        continue;
      }

      const senderName = value?.contacts?.[0]?.profile?.name;

      // eslint-disable-next-line no-await-in-loop
      await HandleCloudApiInboundMessage({
        whatsapp,
        from: msg.from,
        senderName,
        waMessageId: msg.id,
        body: msg.text?.body || "",
        timestamp: Number(msg.timestamp)
      });
    }

    return res.sendStatus(200);
  } catch (err) {
    console.log("Erro no webhook da Cloud API:", err);
    // Sempre responde 200 pra Meta não ficar reenviando o mesmo evento
    return res.sendStatus(200);
  }
};
