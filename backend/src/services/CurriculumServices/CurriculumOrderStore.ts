/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import fs from "fs";
import path from "path";

export type OrderStatus = "aguardando_pagamento" | "entregue";

export interface CurriculumOrder {
  ticketId: number;
  companyId: number;
  contactNumber: string;
  fileName: string;
  status: OrderStatus;
  createdAt: string;
  deliveredAt?: string;
}

// Fora da pasta public/ de propósito: currículo tem dado pessoal e não pode
// ficar acessível por URL.
const baseDir = (): string =>
  process.env.CURRICULUM_STORAGE_DIR || path.resolve(__dirname, "..", "..", "..", "private", "curriculos");

const orderDir = (companyId: number, ticketId: number): string =>
  path.join(baseDir(), `empresa-${Number(companyId)}`, `ticket-${Number(ticketId)}`);

export const saveOrder = (order: CurriculumOrder, preview: Buffer, final: Buffer): void => {
  const dir = orderDir(order.companyId, order.ticketId);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "previa.pdf"), preview);
  fs.writeFileSync(path.join(dir, "final.pdf"), final);
  fs.writeFileSync(path.join(dir, "pedido.json"), JSON.stringify(order, null, 2));
};

export const getOrder = (companyId: number, ticketId: number): CurriculumOrder | null => {
  const file = path.join(orderDir(companyId, ticketId), "pedido.json");
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
};

export const readFinalPdf = (companyId: number, ticketId: number): Buffer =>
  fs.readFileSync(path.join(orderDir(companyId, ticketId), "final.pdf"));

export const markDelivered = (order: CurriculumOrder): CurriculumOrder => {
  const updated: CurriculumOrder = { ...order, status: "entregue", deliveredAt: new Date().toISOString() };
  fs.writeFileSync(
    path.join(orderDir(order.companyId, order.ticketId), "pedido.json"),
    JSON.stringify(updated, null, 2)
  );
  return updated;
};
