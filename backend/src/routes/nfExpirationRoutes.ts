/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import express from "express";
import isAuth from "../middleware/isAuth";

import * as NfExpirationItemController from "../controllers/NfExpirationItemController";

const nfExpirationRoutes = express.Router();

nfExpirationRoutes.get("/nf-expiration-items", isAuth, NfExpirationItemController.index);
nfExpirationRoutes.get("/nf-expiration-items/:id", isAuth, NfExpirationItemController.show);
nfExpirationRoutes.post("/nf-expiration-items", isAuth, NfExpirationItemController.store);
nfExpirationRoutes.put("/nf-expiration-items/:id", isAuth, NfExpirationItemController.update);
nfExpirationRoutes.delete("/nf-expiration-items/:id", isAuth, NfExpirationItemController.remove);

export default nfExpirationRoutes;
