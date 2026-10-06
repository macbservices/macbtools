/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import express from "express";
import isAuth from "../middleware/isAuth";

import * as SubscriptionController from "../controllers/SubscriptionController";

const subscriptionRoutes = express.Router();
subscriptionRoutes.post("/subscription", isAuth, SubscriptionController.createSubscription);
// Com login: sem isso, qualquer pessoa na internet poderia redirecionar os
// avisos de pagamento da Efí para outro endereço.
subscriptionRoutes.post("/subscription/create/webhook", isAuth, SubscriptionController.createWebhook);
subscriptionRoutes.post("/subscription/webhook/:type?", SubscriptionController.webhook);

export default subscriptionRoutes;
