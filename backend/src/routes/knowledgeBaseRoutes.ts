/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import { Router } from "express";
import * as KnowledgeBaseController from "../controllers/KnowledgeBaseController";
import isAuth from "../middleware/isAuth";

const knowledgeBaseRoutes = Router();

knowledgeBaseRoutes.get("/knowledge-base", isAuth, KnowledgeBaseController.index);

knowledgeBaseRoutes.post("/knowledge-base", isAuth, KnowledgeBaseController.store);

knowledgeBaseRoutes.get("/knowledge-base/:itemId", isAuth, KnowledgeBaseController.show);

knowledgeBaseRoutes.put("/knowledge-base/:itemId", isAuth, KnowledgeBaseController.update);

knowledgeBaseRoutes.delete("/knowledge-base/:itemId", isAuth, KnowledgeBaseController.remove);

export default knowledgeBaseRoutes;
