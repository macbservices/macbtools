/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import express from "express";
import multer from "multer";
import isAuth from "../middleware/isAuth";
import uploadConfig from "../config/upload";

import * as WhatsAppController from "../controllers/WhatsAppController";
import * as CloudApiTemplatesController from "../controllers/CloudApiTemplatesController";

const upload = multer(uploadConfig);

const whatsappRoutes = express.Router();

whatsappRoutes.get("/whatsapp/", isAuth, WhatsAppController.index);

whatsappRoutes.post("/whatsapp/", isAuth, WhatsAppController.store);

whatsappRoutes.get("/whatsapp/:whatsappId", isAuth, WhatsAppController.show);

whatsappRoutes.get(
  "/whatsapp/:whatsappId/cloudapi-templates",
  isAuth,
  CloudApiTemplatesController.index
);

whatsappRoutes.post(
  "/whatsapp/:whatsappId/cloudapi-templates",
  isAuth,
  upload.single("file"),
  CloudApiTemplatesController.store
);

whatsappRoutes.put("/whatsapp/:whatsappId", isAuth, WhatsAppController.update);

whatsappRoutes.delete(
  "/whatsapp/:whatsappId",
  isAuth,
  WhatsAppController.remove
);

export default whatsappRoutes;
