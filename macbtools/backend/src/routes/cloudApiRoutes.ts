/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import { Router } from "express";
import * as CloudApiWebhookController from "../controllers/CloudApiWebhookController";

const cloudApiRoutes = Router();

// Rotas públicas (sem isAuth) — é a própria Meta quem chama, não o painel.
cloudApiRoutes.get("/whatsapp-cloud/webhook", CloudApiWebhookController.verify);
cloudApiRoutes.post("/whatsapp-cloud/webhook", CloudApiWebhookController.receive);

export default cloudApiRoutes;
