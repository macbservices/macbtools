/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import { Request, Response } from "express";
import AppError from "../errors/AppError";
import hasCompanyFeature from "../helpers/hasCompanyFeature";
import CreateNfExpirationItemService from "../services/NfExpirationServices/CreateNfExpirationItemService";
import ListNfExpirationItemsService from "../services/NfExpirationServices/ListNfExpirationItemsService";
import ShowNfExpirationItemService from "../services/NfExpirationServices/ShowNfExpirationItemService";
import UpdateNfExpirationItemService from "../services/NfExpirationServices/UpdateNfExpirationItemService";
import DeleteNfExpirationItemService from "../services/NfExpirationServices/DeleteNfExpirationItemService";

type IndexQuery = {
  searchParam?: string;
  pageNumber?: string;
};

const ensureFeatureEnabled = async (companyId: number): Promise<void> => {
  const enabled = await hasCompanyFeature(companyId, "nfExpirationTracker");
  if (!enabled) {
    throw new AppError("ERR_FEATURE_NOT_ENABLED", 403);
  }
};

export const index = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  await ensureFeatureEnabled(companyId);

  const { searchParam, pageNumber } = req.query as IndexQuery;

  const { records, count, hasMore } = await ListNfExpirationItemsService({
    companyId,
    searchParam,
    pageNumber
  });

  return res.json({ records, count, hasMore });
};

export const show = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  await ensureFeatureEnabled(companyId);

  const { id } = req.params;
  const record = await ShowNfExpirationItemService(id, companyId);

  return res.status(200).json(record);
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const { companyId, id: userId } = req.user;
  await ensureFeatureEnabled(companyId);

  const {
    contactId,
    description,
    invoiceNumber,
    purchaseDate,
    expirationDate
  } = req.body;

  const record = await CreateNfExpirationItemService({
    companyId,
    userId: +userId,
    contactId,
    description,
    invoiceNumber,
    purchaseDate,
    expirationDate
  });

  return res.status(200).json(record);
};

export const update = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  await ensureFeatureEnabled(companyId);

  const { id } = req.params;
  const {
    contactId,
    description,
    invoiceNumber,
    purchaseDate,
    expirationDate
  } = req.body;

  const record = await UpdateNfExpirationItemService({
    id,
    companyId,
    contactId,
    description,
    invoiceNumber,
    purchaseDate,
    expirationDate
  });

  return res.status(200).json(record);
};

export const remove = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  await ensureFeatureEnabled(companyId);

  const { id } = req.params;
  await DeleteNfExpirationItemService(id, companyId);

  return res.status(200).json({ message: "NF_EXPIRATION_ITEM_DELETED" });
};
