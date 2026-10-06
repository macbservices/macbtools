import fs from "fs";
import os from "os";
import path from "path";

import { extractJson, validateCurriculum } from "../CurriculumData";
import RenderCurriculumPdf from "../RenderCurriculumPdf";
import {
  DELIVERY_COMMAND,
  GENERATE_COMMAND,
  deliverCurriculum,
  operatorCommand,
  paymentMessage,
  startCurriculumOrder
} from "../CurriculumFlow";
import { getOrder } from "../CurriculumOrderStore";

jest.mock("../../../models/Contact", () => ({}));
jest.mock("../../../models/Ticket", () => ({}));
jest.mock("../../../models/Whatsapp", () => ({}));
jest.mock("../../../models/Prompt", () => ({}));
jest.mock("../../../models/Message", () => ({ findAll: jest.fn() }));
jest.mock("../../MessageServices/CreateMessageService", () => jest.fn());
jest.mock("../../CloudApiServices/SendCloudApiTextMessage", () => jest.fn());
jest.mock("../../CloudApiServices/SendCloudApiDocument", () => jest.fn());
jest.mock("../GenerateCurriculumData", () => jest.fn());

/* eslint-disable @typescript-eslint/no-var-requires */
const Message = require("../../../models/Message");
const SendCloudApiTextMessage = require("../../CloudApiServices/SendCloudApiTextMessage");
const SendCloudApiDocument = require("../../CloudApiServices/SendCloudApiDocument");
const GenerateCurriculumData = require("../GenerateCurriculumData");

const sample = {
  nome: "João Pedro Santos",
  titulo: "Motorista Entregador",
  contato: { cidade: "Belo Horizonte, MG", telefone: "(31) 90000-1111", email: "joao@email.com" },
  resumo: "Profissional com 4 anos de experiência em entregas.",
  experiencias: [
    { cargo: "Motorista", empresa: "Transportes Minas", periodo: "jun/2021 – ago/2025", itens: ["Realização de entregas"] }
  ],
  formacao: [{ curso: "Ensino Médio completo", instituicao: "Escola Estadual", periodo: "2018" }],
  cursos: ["CNH B"],
  habilidades: ["Pontualidade"],
  idiomas: []
};

const makeContext = () => ({
  whatsapp: { id: 1 } as any,
  ticket: { id: 42, companyId: 1, update: jest.fn() } as any,
  contact: { id: 5, number: "5562999990000" } as any
});

beforeEach(() => {
  jest.clearAllMocks();
  process.env.CURRICULUM_STORAGE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "curriculos-"));
  delete process.env.CURRICULUM_PIX_KEY;
  delete process.env.CURRICULUM_PIX_NAME;
  delete process.env.CURRICULUM_PRICE;
  SendCloudApiTextMessage.mockResolvedValue({ messages: [{ id: "wamid.texto" }] });
  SendCloudApiDocument.mockResolvedValue({ messages: [{ id: "wamid.doc" }] });
  GenerateCurriculumData.mockResolvedValue(sample);
  Message.findAll.mockResolvedValue([
    { body: "Meu nome é João Pedro Santos", fromMe: false, mediaType: "chat" },
    { body: "Qual o seu nome?", fromMe: true, mediaType: "chat" }
  ]);
});

describe("dados do currículo", () => {
  it("aceita o formato combinado", () => {
    expect(validateCurriculum(sample)).toEqual([]);
  });

  it("aponta campos desconhecidos, ausentes e listas fora do formato", () => {
    const errors = validateCurriculum({
      nome: "",
      contato: "31 9999",
      objetivo: "x",
      experiencias: [{ cargo: "a", atividades: [] }],
      habilidades: "muitas"
    });
    expect(errors).toEqual(
      expect.arrayContaining([
        "campo desconhecido: objetivo",
        "campo obrigatório ausente: nome",
        "campo obrigatório ausente: resumo",
        "contato deve ser um objeto com cidade, telefone, email, linkedin",
        "experiencias[1] tem chaves fora do formato: atividades",
        "habilidades deve ser uma lista de textos"
      ])
    );
  });

  it("extrai o JSON mesmo com texto ou bloco de código em volta", () => {
    expect(extractJson('```json\n{"nome": "Ana"}\n```')).toEqual({ nome: "Ana" });
    expect(() => extractJson("sem json aqui")).toThrow();
  });
});

describe("PDF", () => {
  it("gera um PDF válido, e a prévia é diferente da versão final", async () => {
    const final = await RenderCurriculumPdf(sample);
    const preview = await RenderCurriculumPdf(sample, { watermark: "PRÉVIA" });
    expect(final.subarray(0, 5).toString()).toBe("%PDF-");
    expect(preview.subarray(0, 5).toString()).toBe("%PDF-");
    expect(preview.equals(final)).toBe(false);
  });
});

describe("comandos do atendente", () => {
  it("reconhece o comando mesmo com a assinatura do painel na linha de cima", () => {
    expect(operatorCommand("*Macb:*\n#PAGO ")).toBe(DELIVERY_COMMAND);
    expect(operatorCommand("#curriculo")).toBe(GENERATE_COMMAND);
    expect(operatorCommand("já foi #pago ontem")).not.toBe(DELIVERY_COMMAND);
  });
});

describe("fluxo do pedido", () => {
  it("gera, guarda as duas versões e envia a prévia antes da cobrança", async () => {
    process.env.CURRICULUM_PIX_KEY = "chave-teste";
    process.env.CURRICULUM_PIX_NAME = "Fulano";
    const context = makeContext();

    await startCurriculumOrder(context, { apiKey: "k", apiUrl: "u", aiModel: "m" } as any);

    // a conversa vai para a IA em ordem cronológica
    expect(GenerateCurriculumData.mock.calls[0][0].transcript).toBe(
      "Atendente: Qual o seu nome?\nCliente: Meu nome é João Pedro Santos"
    );
    const doc = SendCloudApiDocument.mock.calls[0][0];
    expect(doc.fileName).toBe("Previa-Curriculo-Joao-Pedro-Santos.pdf");
    expect(doc.to).toBe("5562999990000");
    const text = SendCloudApiTextMessage.mock.calls[0][0].body;
    expect(text).toContain("R$ 25");
    expect(text).toContain("chave-teste (Fulano)");
    expect(getOrder(1, 42)).toMatchObject({ status: "aguardando_pagamento", fileName: "Curriculo-Joao-Pedro-Santos.pdf" });
  });

  it("sem chave Pix configurada não informa dados de pagamento", () => {
    expect(paymentMessage()).not.toContain("Chave:");
    expect(paymentMessage()).toContain("atendente");
  });

  it("entrega o PDF final uma única vez", async () => {
    const context = makeContext();
    await startCurriculumOrder(context, { apiKey: "k", apiUrl: "u", aiModel: "m" } as any);
    const previewFile: Buffer = SendCloudApiDocument.mock.calls[0][0].file;
    jest.clearAllMocks();
    SendCloudApiTextMessage.mockResolvedValue({ messages: [{ id: "wamid.t2" }] });
    SendCloudApiDocument.mockResolvedValue({ messages: [{ id: "wamid.d2" }] });

    expect(await deliverCurriculum(context)).toBe(true);
    const finalDoc = SendCloudApiDocument.mock.calls[0][0];
    expect(finalDoc.fileName).toBe("Curriculo-Joao-Pedro-Santos.pdf");
    expect(finalDoc.file.equals(previewFile)).toBe(false);
    expect(getOrder(1, 42).status).toBe("entregue");

    expect(await deliverCurriculum(context)).toBe(false);
    expect(SendCloudApiDocument).toHaveBeenCalledTimes(1);
  });

  it("não entrega nada quando o ticket não tem pedido", async () => {
    expect(await deliverCurriculum(makeContext())).toBe(false);
    expect(SendCloudApiDocument).not.toHaveBeenCalled();
    expect(SendCloudApiTextMessage).not.toHaveBeenCalled();
  });
});

describe("PDF com muito conteúdo", () => {
  it("quebra em mais de uma página sem falhar, com e sem marca de prévia", async () => {
    const longo: any = {
      ...sample,
      contato: { telefone: "62983398393", email: "nome.muito.comprido.para.caber.na.lateral@provedor.com.br" },
      experiencias: Array.from({ length: 8 }, (_, i) => ({
        cargo: `Cargo ${i}`,
        empresa: "Empresa",
        periodo: "jan/2020 – dez/2021",
        itens: ["Atendimento a clientes.", "Emissão de notas fiscais.", "Controle de estoque.", "Organização do setor."]
      })),
      habilidades: Array.from({ length: 40 }, (_, i) => `Habilidade ${i}`)
    };
    const pages = (pdf: Buffer) => (pdf.toString("latin1").match(/\/Type \/Page\b/g) || []).length;

    expect(pages(await RenderCurriculumPdf(longo))).toBeGreaterThan(1);
    expect(pages(await RenderCurriculumPdf(longo, { watermark: "PRÉVIA" }))).toBeGreaterThan(1);
    expect(pages(await RenderCurriculumPdf(sample))).toBe(1);
  });
});
