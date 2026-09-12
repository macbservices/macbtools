/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import express from "express";
import isAuth from "../middleware/isAuth";
import isSuper from "../middleware/isSuper";

import * as CompanyController from "../controllers/CompanyController";
import * as CompanyFeatureController from "../controllers/CompanyFeatureController";

const companyRoutes = express.Router();

companyRoutes.get("/companies/list", isAuth, isSuper, CompanyController.list);
companyRoutes.get("/companies", isAuth, isSuper, CompanyController.index);
companyRoutes.get("/companies/:id", isAuth, CompanyController.show);
companyRoutes.post("/companies", isAuth, isSuper, CompanyController.store);
companyRoutes.put("/companies/:id", isAuth, isSuper, CompanyController.update);
companyRoutes.put("/companies/:id/schedules",isAuth,CompanyController.updateSchedules);
companyRoutes.delete("/companies/:id", isAuth, isSuper, CompanyController.remove);
companyRoutes.post("/companies/cadastro", CompanyController.store);

// Funcionalidades habilitadas para a PRÓPRIA empresa do usuário logado
// (qualquer perfil) - usado pelo painel pra decidir o que exibir no menu.
companyRoutes.get(
  "/companies/features/mine",
  isAuth,
  CompanyFeatureController.indexMine
);

companyRoutes.get(
  "/companies/:companyId/features",
  isAuth,
  isSuper,
  CompanyFeatureController.index
);
companyRoutes.put(
  "/companies/:companyId/features",
  isAuth,
  isSuper,
  CompanyFeatureController.update
);

// Rota para listar o plano da empresa
companyRoutes.get("/companies/listPlan/:id", isAuth, CompanyController.listPlan);
companyRoutes.get("/companiesPlan", isAuth, CompanyController.indexPlan);

export default companyRoutes;
