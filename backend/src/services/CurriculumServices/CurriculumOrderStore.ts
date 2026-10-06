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
  // Identificador da cobrança Pix na Efí, quando o pedido foi cobrado por ela.
  txid?: string;
}

// Um pouco além das 24 h de validade da cobrança, para não perder um pagamento
// feito no último minuto.
const CHARGE_VALIDITY_MS = 25 * 60 * 60 * 1000;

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

// Guarda o identificador da cobrança Pix do pedido, para a conferência periódica.
export const setOrderTxid = (companyId: number, ticketId: number, txid: string): void => {
  const order = getOrder(companyId, ticketId);
  if (!order) return;
  fs.writeFileSync(
    path.join(orderDir(companyId, ticketId), "pedido.json"),
    JSON.stringify({ ...order, txid }, null, 2)
  );
};

// Pedidos com cobrança Pix ainda não paga e dentro da validade (24 h).
export const listPendingChargeOrders = (now: Date = new Date()): CurriculumOrder[] => {
  const root = baseDir();
  if (!fs.existsSync(root)) return [];
  const orders: CurriculumOrder[] = [];
  fs.readdirSync(root).forEach(company => {
    const companyDir = path.join(root, company);
    if (!fs.statSync(companyDir).isDirectory()) return;
    fs.readdirSync(companyDir).forEach(ticket => {
      const file = path.join(companyDir, ticket, "pedido.json");
      if (!fs.existsSync(file)) return;
      const order: CurriculumOrder = JSON.parse(fs.readFileSync(file, "utf8"));
      const ageMs = now.getTime() - new Date(order.createdAt).getTime();
      if (order.status === "aguardando_pagamento" && order.txid && ageMs <= CHARGE_VALIDITY_MS) {
        orders.push(order);
      }
    });
  });
  return orders;
};

export const markDelivered = (order: CurriculumOrder): CurriculumOrder => {
  const updated: CurriculumOrder = { ...order, status: "entregue", deliveredAt: new Date().toISOString() };
  fs.writeFileSync(
    path.join(orderDir(order.companyId, order.ticketId), "pedido.json"),
    JSON.stringify(updated, null, 2)
  );
  return updated;
};
