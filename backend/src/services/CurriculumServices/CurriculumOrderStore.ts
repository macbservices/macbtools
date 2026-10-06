/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import fs from "fs";
import path from "path";

export type OrderStatus = "aguardando_pagamento" | "entregue";

// Produtos vendidos pela conversa. Cada um guarda os pedidos na sua pasta, então
// o mesmo ticket pode ter um pedido de cada.
export type Product = "curriculo" | "cardapio";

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
  // Ausente nos pedidos antigos, que são todos de currículo.
  product?: Product;
}

// Um pouco além das 24 h de validade da cobrança, para não perder um pagamento
// feito no último minuto.
const CHARGE_VALIDITY_MS = 25 * 60 * 60 * 1000;

// Fora da pasta public/ de propósito: currículo tem dado pessoal e não pode
// ficar acessível por URL.
const baseDir = (product: Product): string =>
  product === "cardapio"
    ? process.env.MEALPLAN_STORAGE_DIR || path.resolve(__dirname, "..", "..", "..", "private", "cardapios")
    : process.env.CURRICULUM_STORAGE_DIR || path.resolve(__dirname, "..", "..", "..", "private", "curriculos");

const orderDir = (companyId: number, ticketId: number, product: Product): string =>
  path.join(baseDir(product), `empresa-${Number(companyId)}`, `ticket-${Number(ticketId)}`);

// `preview` é null nos produtos vendidos sem prévia.
export const saveOrder = (order: CurriculumOrder, preview: Buffer | null, final: Buffer): void => {
  const dir = orderDir(order.companyId, order.ticketId, order.product || "curriculo");
  fs.mkdirSync(dir, { recursive: true });
  if (preview) fs.writeFileSync(path.join(dir, "previa.pdf"), preview);
  fs.writeFileSync(path.join(dir, "final.pdf"), final);
  fs.writeFileSync(path.join(dir, "pedido.json"), JSON.stringify(order, null, 2));
};

export const getOrder = (
  companyId: number,
  ticketId: number,
  product: Product = "curriculo"
): CurriculumOrder | null => {
  const file = path.join(orderDir(companyId, ticketId, product), "pedido.json");
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
};

export const readFinalPdf = (companyId: number, ticketId: number, product: Product = "curriculo"): Buffer =>
  fs.readFileSync(path.join(orderDir(companyId, ticketId, product), "final.pdf"));

// Guarda o identificador da cobrança Pix do pedido, para a conferência periódica.
export const setOrderTxid = (
  companyId: number,
  ticketId: number,
  txid: string,
  product: Product = "curriculo"
): void => {
  const order = getOrder(companyId, ticketId, product);
  if (!order) return;
  fs.writeFileSync(
    path.join(orderDir(companyId, ticketId, product), "pedido.json"),
    JSON.stringify({ ...order, txid }, null, 2)
  );
};

// Pedidos com cobrança Pix ainda não paga e dentro da validade (24 h).
export const listPendingChargeOrders = (
  now: Date = new Date(),
  product: Product = "curriculo"
): CurriculumOrder[] => {
  const root = baseDir(product);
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
    path.join(orderDir(order.companyId, order.ticketId, order.product || "curriculo"), "pedido.json"),
    JSON.stringify(updated, null, 2)
  );
  return updated;
};
