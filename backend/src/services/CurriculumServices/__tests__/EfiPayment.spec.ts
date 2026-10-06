import fs from "fs";
import os from "os";
import path from "path";

import { curriculumReference, isEfiConfigured, parseCurriculumReference } from "../EfiPix";
import HandleCurriculumPayment from "../HandleCurriculumPayment";
import { startCurriculumOrder } from "../CurriculumFlow";
import { getOrder, listPendingChargeOrders } from "../CurriculumOrderStore";
import CheckCurriculumPayments from "../CheckCurriculumPayments";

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
jest.mock("../GenerateCurriculumData", () => jest.fn());

/* eslint-disable @typescript-eslint/no-var-requires */
const Ticket = require("../../../models/Ticket");
const Whatsapp = require("../../../models/Whatsapp");
const Message = require("../../../models/Message");
const SendCloudApiTextMessage = require("../../CloudApiServices/SendCloudApiTextMessage");
const SendCloudApiDocument = require("../../CloudApiServices/SendCloudApiDocument");
const GenerateCurriculumData = require("../GenerateCurriculumData");

const EFI_VARS = ["GERENCIANET_CLIENT_ID", "GERENCIANET_CLIENT_SECRET", "GERENCIANET_PIX_CERT", "GERENCIANET_PIX_KEY"];
const sample = {
  nome: "Ana Ribeiro",
  contato: { telefone: "62 90000-2222" },
  resumo: "Recepcionista com experiência em atendimento."
};
const contact = { id: 5, number: "5562999990000" };
const makeTicket = () => ({ id: 42, companyId: 1, whatsappId: 1, contact, update: jest.fn() } as any);
const paid = { status: "CONCLUIDA", solicitacaoPagador: "#Curriculo:1-42", valor: { original: "25.00" } };

const openOrder = async (ticket: any) => {
  await startCurriculumOrder({ whatsapp: { id: 1 } as any, ticket, contact: contact as any }, {} as any);
  SendCloudApiDocument.mockClear();
  SendCloudApiTextMessage.mockClear();
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "log").mockImplementation(() => undefined);
  process.env.CURRICULUM_STORAGE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "curriculos-efi-"));
  process.env.CURRICULUM_PIX_KEY = "chave-fixa";
  delete process.env.CURRICULUM_PRICE;
  EFI_VARS.forEach(name => delete process.env[name]);
  SendCloudApiTextMessage.mockResolvedValue({ messages: [{ id: `t-${Math.random()}` }] });
  SendCloudApiDocument.mockResolvedValue({ messages: [{ id: `d-${Math.random()}` }] });
  GenerateCurriculumData.mockResolvedValue(sample);
  Message.findAll.mockResolvedValue([]);
  Whatsapp.findByPk.mockResolvedValue({ id: 1 });
  mockCreateCharge.mockResolvedValue({ txid: "tx123", loc: { id: 77 } });
  mockGenerateQRCode.mockResolvedValue({ qrcode: "00020126...COPIAECOLA" });
});

describe("referência da cobrança", () => {
  it("vai e volta, e não confunde com fatura de assinatura", () => {
    expect(curriculumReference(1, 42)).toBe("#Curriculo:1-42");
    expect(parseCurriculumReference("#Curriculo:1-42")).toEqual({ companyId: 1, ticketId: 42 });
    expect(parseCurriculumReference("#Fatura:9")).toBeNull();
    expect(parseCurriculumReference("#Curriculo:1-42; drop")).toBeNull();
    expect(parseCurriculumReference(undefined)).toBeNull();
  });

  it("só considera a Efí configurada com as quatro variáveis", () => {
    expect(isEfiConfigured()).toBe(false);
    EFI_VARS.forEach(name => { process.env[name] = "x"; });
    expect(isEfiConfigured()).toBe(true);
  });
});

describe("cobrança no pedido", () => {
  it("com a Efí configurada envia o copia e cola numa mensagem só dele", async () => {
    EFI_VARS.forEach(name => { process.env[name] = "x"; });
    await startCurriculumOrder({ whatsapp: { id: 1 } as any, ticket: makeTicket(), contact: contact as any }, {} as any);

    expect(mockCreateCharge.mock.calls[0][1]).toMatchObject({
      valor: { original: "25.00" },
      solicitacaoPagador: "#Curriculo:1-42"
    });
    const texts = SendCloudApiTextMessage.mock.calls.map((c: any[]) => c[0].body);
    expect(texts[0]).toContain("copia e cola");
    expect(texts[1]).toBe("00020126...COPIAECOLA");
    expect(texts.join(" ")).not.toContain("chave-fixa");
  });

  it("se a Efí falhar, cai na chave Pix fixa", async () => {
    EFI_VARS.forEach(name => { process.env[name] = "x"; });
    mockCreateCharge.mockRejectedValue(new Error("efi fora do ar"));
    await startCurriculumOrder({ whatsapp: { id: 1 } as any, ticket: makeTicket(), contact: contact as any }, {} as any);

    expect(SendCloudApiTextMessage.mock.calls[0][0].body).toContain("chave-fixa");
  });
});

describe("confirmação de pagamento", () => {
  it("ignora Pix que não é de currículo", async () => {
    expect(await HandleCurriculumPayment({ status: "CONCLUIDA", solicitacaoPagador: "#Fatura:9" })).toBe(false);
    expect(Ticket.findOne).not.toHaveBeenCalled();
  });

  it("entrega o PDF final quando o Pix do pedido é concluído, uma única vez", async () => {
    const ticket = makeTicket();
    await openOrder(ticket);
    Ticket.findOne.mockResolvedValue(ticket);

    expect(await HandleCurriculumPayment(paid)).toBe(true);
    expect(SendCloudApiDocument.mock.calls[0][0].fileName).toBe("Curriculo-Ana-Ribeiro.pdf");
    expect(getOrder(1, 42).status).toBe("entregue");

    await HandleCurriculumPayment(paid);   // aviso repetido da Efí
    expect(SendCloudApiDocument).toHaveBeenCalledTimes(1);
  });

  it("não entrega com cobrança pendente nem com valor abaixo do preço", async () => {
    const ticket = makeTicket();
    await openOrder(ticket);
    Ticket.findOne.mockResolvedValue(ticket);

    await HandleCurriculumPayment({ ...paid, status: "ATIVA" });
    await HandleCurriculumPayment({ ...paid, valor: { original: "1.00" } });

    expect(SendCloudApiDocument).not.toHaveBeenCalled();
    expect(getOrder(1, 42).status).toBe("aguardando_pagamento");
  });
});

describe("conferência periódica na Efí", () => {
  const configure = () => EFI_VARS.forEach(name => { process.env[name] = "x"; });

  it("guarda o txid da cobrança no pedido", async () => {
    configure();
    await openOrder(makeTicket());

    expect(getOrder(1, 42).txid).toBe("tx123");
    expect(listPendingChargeOrders().map(o => o.ticketId)).toEqual([42]);
  });

  it("não confere pedido sem cobrança na Efí nem cobrança vencida", async () => {
    await openOrder(makeTicket());   // sem Efí: chave fixa, sem txid
    expect(listPendingChargeOrders()).toEqual([]);

    configure();
    await openOrder(makeTicket());
    const depois = new Date(Date.now() + 26 * 60 * 60 * 1000);
    expect(listPendingChargeOrders(depois)).toEqual([]);
  });

  it("entrega quando a Efí informa a cobrança concluída, e só uma vez", async () => {
    configure();
    const ticket = makeTicket();
    await openOrder(ticket);
    Ticket.findOne.mockResolvedValue(ticket);

    mockDetailCharge.mockResolvedValue({ ...paid, status: "ATIVA" });
    expect(await CheckCurriculumPayments()).toBe(0);
    expect(SendCloudApiDocument).not.toHaveBeenCalled();

    mockDetailCharge.mockResolvedValue(paid);
    expect(await CheckCurriculumPayments()).toBe(1);
    expect(mockDetailCharge).toHaveBeenLastCalledWith({ txid: "tx123" });
    expect(getOrder(1, 42).status).toBe("entregue");

    expect(await CheckCurriculumPayments()).toBe(0);   // já entregue: nem consulta
    expect(SendCloudApiDocument).toHaveBeenCalledTimes(1);
    expect(mockDetailCharge).toHaveBeenCalledTimes(2);
  });

  it("uma falha na consulta não derruba a rodada nem entrega nada", async () => {
    configure();
    await openOrder(makeTicket());
    mockDetailCharge.mockRejectedValue(new Error("efi fora do ar"));

    expect(await CheckCurriculumPayments()).toBe(0);
    expect(SendCloudApiDocument).not.toHaveBeenCalled();
  });

  it("sem a Efí configurada não consulta nada", async () => {
    expect(await CheckCurriculumPayments()).toBe(0);
    expect(mockDetailCharge).not.toHaveBeenCalled();
  });
});
