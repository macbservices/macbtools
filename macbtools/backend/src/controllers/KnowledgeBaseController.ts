/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import { Request, Response } from "express";
import { verify } from "jsonwebtoken";
import authConfig from "../config/auth";
import CreateKnowledgeBaseItemService from "../services/KnowledgeBaseServices/CreateKnowledgeBaseItemService";
import DeleteKnowledgeBaseItemService from "../services/KnowledgeBaseServices/DeleteKnowledgeBaseItemService";
import ListKnowledgeBaseItemsService from "../services/KnowledgeBaseServices/ListKnowledgeBaseItemsService";
import ShowKnowledgeBaseItemService from "../services/KnowledgeBaseServices/ShowKnowledgeBaseItemService";
import UpdateKnowledgeBaseItemService from "../services/KnowledgeBaseServices/UpdateKnowledgeBaseItemService";
import { getIO } from "../libs/socket";

interface TokenPayload {
  id: string;
  username: string;
  profile: string;
  companyId: number;
  iat: number;
  exp: number;
}

const getCompanyId = (req: Request): number => {
  const authHeader = req.headers.authorization;
  const [, token] = authHeader.split(" ");
  const decoded = verify(token, authConfig.secret);
  const { companyId } = decoded as TokenPayload;
  return companyId;
};

type IndexQuery = {
  searchParam?: string;
  pageNumber?: string | number;
  promptId?: string | number;
};

export const index = async (req: Request, res: Response): Promise<Response> => {
  const { pageNumber, searchParam, promptId } = req.query as IndexQuery;
  const companyId = getCompanyId(req);

  const { items, count, hasMore } = await ListKnowledgeBaseItemsService({
    searchParam,
    pageNumber,
    promptId,
    companyId
  });

  return res.status(200).json({ items, count, hasMore });
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const companyId = getCompanyId(req);
  const { title, content, active, promptId } = req.body;

  const item = await CreateKnowledgeBaseItemService({
    title,
    content,
    active,
    promptId,
    companyId
  });

  const io = getIO();
  io.to(`company-${companyId}-mainchannel`).emit("knowledgeBaseItem", {
    action: "update",
    item
  });

  return res.status(200).json(item);
};

export const show = async (req: Request, res: Response): Promise<Response> => {
  const { itemId } = req.params;
  const companyId = getCompanyId(req);

  const item = await ShowKnowledgeBaseItemService({ itemId, companyId });

  return res.status(200).json(item);
};

export const update = async (req: Request, res: Response): Promise<Response> => {
  const { itemId } = req.params;
  const companyId = getCompanyId(req);

  const item = await UpdateKnowledgeBaseItemService({
    itemId,
    companyId,
    itemData: req.body
  });

  const io = getIO();
  io.to(`company-${companyId}-mainchannel`).emit("knowledgeBaseItem", {
    action: "update",
    item
  });

  return res.status(200).json(item);
};

export const remove = async (req: Request, res: Response): Promise<Response> => {
  const { itemId } = req.params;
  const companyId = getCompanyId(req);

  await DeleteKnowledgeBaseItemService(itemId, companyId);

  const io = getIO();
  io.to(`company-${companyId}-mainchannel`).emit("knowledgeBaseItem", {
    action: "delete",
    itemId: +itemId
  });

  return res.status(200).json({ message: "Knowledge base item deleted" });
};
