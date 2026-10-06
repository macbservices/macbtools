import fs from "fs";
import os from "os";
import path from "path";

import { validateMealPlan } from "../MealPlanData";
import RenderMealPlanPdf from "../RenderMealPlanPdf";
import { MEALPLAN_COMMAND, deliverMealPlan, startMealPlanOrder } from "../MealPlanFlow";
import { getOrder, listPendingChargeOrders } from "../../CurriculumServices/CurriculumOrderStore";
import { parseOrderReference } from "../../CurriculumServices/EfiPix";
import HandleCurriculumPayment from "../../CurriculumServices/HandleCurriculumPayment";
import CheckCurriculumPayments from "../../CurriculumServices/CheckCurriculumPayments";

const mockCreateCharge = jest.fn();
const mockGenerateQRCode = jest.fn();
const mockDetailCharge = jest.fn();

jest.mock("gn-api-sdk-typescript", () =>
  jest.fn(() => ({
    pixCreateImmediateCharge: mockCreateCharge,
    pixGenerateQRCode: mockGenerateQRCode,
    pixDetailCharge: mockDetailCharge
  }))
);
jest.mock("../../../config/Gn", () => ({}));
jest.mock("../../../models/Contact", () => ({}));
jest.mock("../../../models/Prompt", () => ({}));
jest.mock("../../../models/Ticket", () => ({ findOne: jest.fn() }));
jest.mock("../../../models/Whatsapp", () => ({ findByPk: jest.fn() }));
jest.mock("../../../models/Message", () => ({ findAll: jest.fn() }));
jest.mock("../../MessageServices/CreateMessageService", () => jest.fn());
jest.mock("../../CloudApiServices/SendCloudApiTextMessage", () => jest.fn());
jest.mock("../../CloudApiServices/SendCloudApiDocument", () => jest.fn());
jest.mock("../GenerateMealPlanData", () => jest.fn());
jest.mock("../../CurriculumServices/GenerateCurriculumData", () => jest.fn());

/* eslint-disable @typescript-eslint/no-var-requires */
const Ticket = require("../../../models/Ticket");
const Whatsapp = require("../../../models/Whatsapp");
const Message = require("../../../models/Message");
const SendCloudApiTextMessage = require("../../CloudApiServices/SendCloudApiTextMessage");
const SendCloudApiDocument = require("../../CloudApiServices/SendCloudApiDocument");
const GenerateMealPlanData = require("../GenerateMealPlanData");

const EFI_VARS = ["GERENCIANET_CLIENT_ID", "GERENCIANET_CLIENT_SECRET", "GERENCIANET_PIX_CERT", "GERENCIANET_PIX_KEY"];
const DAYS = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
const sample = {
  pessoas: "4 pessoas",
  orcamento: "R$ 250",
  restricoes: "",
  dias: DAYS.map(dia => ({ dia, almoco: "Arroz, feijão e frango ensopado", jantar: "Sopa de legumes" })),
  compras: [
    { secao: "Hortifrúti", itens: ["Tomate – 1 kg", "Cebola – 1 kg"] },
    { secao: "Mercearia", itens: ["Arroz – 2 kg", "Feijão – 1 kg"] }
  ],
  dicas: ["Cozinhe o feijão no domingo e congele em porções."]
};
const contact = { id: 5, number: "5562999990000" };
const makeTicket = () => ({ id: 42, companyId: 1, whatsappId: 1, contact, update: jest.fn() } as any);
const context = (ticket: any) => ({ whatsapp: { id: 1 } as any, ticket, contact: contact as any });
const paid = { status: "CONCLUIDA", solicitacaoPagador: "#Cardapio:1-42", valor: { original: "2.00" } };
const pages = (pdf: Buffer) => (pdf.toString("latin1").match(/\/Type \/Page\b/g) || []).length;

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "log").mockImplementation(() => undefined);
  process.env.MEALPLAN_STORAGE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "cardapios-"));
  process.env.CURRICULUM_STORAGE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "curriculos-"));
  process.env.CURRICULUM_PIX_KEY = "chave-fixa";
  delete process.env.MEALPLAN_PRICE;
  EFI_VARS.forEach(name => { process.env[name] = "x"; });
  SendCloudApiTextMessage.mockResolvedValue({ messages: [{ id: `t-${Math.random()}` }] });
  SendCloudApiDocument.mockResolvedValue({ messages: [{ id: `d-${Math.random()}` }] });
  GenerateMealPlanData.mockResolvedValue(sample);
  Message.findAll.mockResolvedValue([]);
  Whatsapp.findByPk.mockResolvedValue({ id: 1 });
  mockCreateCharge.mockResolvedValue({ txid: "txcardapio", loc: { id: 77 } });
  mockGenerateQRCode.mockResolvedValue({ qrcode: "00020126...CARDAPIO" });
});

describe("dados do cardápio", () => {
  it("aceita o formato completo e aponta o que falta", () => {
    expect(validateMealPlan(sample)).toEqual([]);
    expect(validateMealPlan({ ...sample, dias: sample.dias.slice(0, 5) })).toHaveLength(1);
    expect(validateMealPlan({ ...sample, compras: [{ secao: "Mercearia", itens: [] }] })).toHaveLength(1);
    expect(validateMealPlan({ ...sample, preco: "R$ 200" })).toEqual(["campo desconhecido: preco"]);
    expect(validateMealPlan("texto")).toHaveLength(1);
  });
});

describe("PDF do cardápio", () => {
  it("cabe em uma página no caso comum e quebra sem falhar com lista enorme", async () => {
    const pdf = await RenderMealPlanPdf(sample);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pages(pdf)).toBe(1);

    const enorme = {
      ...sample,
      compras: Array.from({ length: 12 }, (_, s) => ({
        secao: `Seção ${s}`,
        itens: Array.from({ length: 30 }, (_x, i) => `Item ${i} com nome comprido para quebrar linha – 2 kg`)
      }))
    };
    expect(pages(await RenderMealPlanPdf(enorme))).toBeGreaterThan(1);
  });
});

describe("pedido de cardápio", () => {
  it("cobra R$ 2 pela Efí com referência própria e não envia o PDF antes de pagar", async () => {
    await startMealPlanOrder(context(makeTicket()), {} as any);

    expect(mockCreateCharge.mock.calls[0][1]).toMatchObject({
      valor: { original: "2.00" },
      solicitacaoPagador: "#Cardapio:1-42"
    });
    expect(SendCloudApiDocument).not.toHaveBeenCalled();
    expect(SendCloudApiTextMessage.mock.calls[1][0].body).toBe("00020126...CARDAPIO");
    expect(getOrder(1, 42, "cardapio")).toMatchObject({ status: "aguardando_pagamento", txid: "txcardapio" });
    expect(getOrder(1, 42)).toBeNull();   // não se mistura com pedido de currículo
    expect(listPendingChargeOrders(new Date(), "cardapio")).toHaveLength(1);
  });

  it("se a Efí falhar, cai na chave Pix fixa", async () => {
    mockCreateCharge.mockRejectedValue(new Error("efi fora do ar"));
    await startMealPlanOrder(context(makeTicket()), {} as any);

    expect(SendCloudApiTextMessage.mock.calls[0][0].body).toContain("chave-fixa");
  });

  it("entrega uma única vez", async () => {
    const ticket = makeTicket();
    await startMealPlanOrder(context(ticket), {} as any);

    expect(await deliverMealPlan(context(ticket))).toBe(true);
    expect(await deliverMealPlan(context(ticket))).toBe(false);
    expect(SendCloudApiDocument).toHaveBeenCalledTimes(1);
    expect(SendCloudApiDocument.mock.calls[0][0].fileName).toBe("Cardapio-da-semana.pdf");
  });
});

describe("pagamento do cardápio", () => {
  it("reconhece a referência e o comando", () => {
    expect(parseOrderReference("#Cardapio:1-42")).toEqual({ product: "cardapio", companyId: 1, ticketId: 42 });
    expect(parseOrderReference("#Curriculo:3-7")).toEqual({ product: "curriculo", companyId: 3, ticketId: 7 });
    expect(parseOrderReference("#Fatura:9")).toBeNull();
    expect(MEALPLAN_COMMAND).toBe("#cardapio");
  });

  it("não entrega com valor abaixo de R$ 2", async () => {
    const ticket = makeTicket();
    await startMealPlanOrder(context(ticket), {} as any);
    Ticket.findOne.mockResolvedValue(ticket);

    await HandleCurriculumPayment({ ...paid, valor: { original: "1.00" } });
    expect(SendCloudApiDocument).not.toHaveBeenCalled();
  });

  it("a conferência periódica entrega o cardápio pago", async () => {
    const ticket = makeTicket();
    await startMealPlanOrder(context(ticket), {} as any);
    Ticket.findOne.mockResolvedValue(ticket);

    mockDetailCharge.mockResolvedValue({ ...paid, status: "ATIVA" });
    expect(await CheckCurriculumPayments()).toBe(0);

    mockDetailCharge.mockResolvedValue(paid);
    expect(await CheckCurriculumPayments()).toBe(1);
    expect(mockDetailCharge).toHaveBeenLastCalledWith({ txid: "txcardapio" });
    expect(getOrder(1, 42, "cardapio").status).toBe("entregue");
    expect(SendCloudApiDocument).toHaveBeenCalledTimes(1);
  });
});
