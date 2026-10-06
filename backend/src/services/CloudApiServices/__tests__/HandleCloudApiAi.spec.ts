import HandleCloudApiAi, {
  TRANSFER_ACTION,
  buildChatMessages,
  shouldAnswer,
  splitTransferAction
} from "../HandleCloudApiAi";

const mockCreateChatCompletion = jest.fn();

jest.mock("openai", () => ({
  Configuration: jest.fn(),
  OpenAIApi: jest.fn().mockImplementation(() => ({
    createChatCompletion: mockCreateChatCompletion
  }))
}));
jest.mock("../../../models/Contact", () => ({}));
jest.mock("../../../models/Ticket", () => ({}));
jest.mock("../../../models/Whatsapp", () => ({}));
jest.mock("../../../models/Message", () => ({ findAll: jest.fn() }));
jest.mock("../../../models/Prompt", () => ({ findOne: jest.fn() }));
jest.mock("../../KnowledgeBaseServices/SearchKnowledgeBaseService", () => jest.fn());
jest.mock("../../MessageServices/CreateMessageService", () => jest.fn());
jest.mock("../../TicketServices/UpdateTicketService", () => jest.fn());
jest.mock("../SendCloudApiTextMessage", () => jest.fn());

/* eslint-disable @typescript-eslint/no-var-requires */
const Message = require("../../../models/Message");
const Prompt = require("../../../models/Prompt");
const SearchKnowledgeBaseService = require("../../KnowledgeBaseServices/SearchKnowledgeBaseService");
const CreateMessageService = require("../../MessageServices/CreateMessageService");
const UpdateTicketService = require("../../TicketServices/UpdateTicketService");
const SendCloudApiTextMessage = require("../SendCloudApiTextMessage");

const prompt = {
  id: 7,
  prompt: "Você é o assistente.",
  apiKey: "k",
  apiUrl: "https://exemplo/v1",
  aiModel: "modelo-x",
  maxMessages: 30,
  maxTokens: 700,
  temperature: 0.5,
  queueId: 3
};

const makeArgs = (over: any = {}) => ({
  whatsapp: { promptId: 7, ...over.whatsapp } as any,
  ticket: { id: 10, companyId: 1, queueId: null, userId: null, update: jest.fn(), ...over.ticket } as any,
  contact: { id: 5, name: "Maria Silva", number: "5562999990000" } as any,
  body: over.body ?? "Quero meu currículo"
});

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "log").mockImplementation(() => undefined);
  Prompt.findOne.mockResolvedValue(prompt);
  SearchKnowledgeBaseService.mockResolvedValue([]);
  // o banco devolve as mais recentes primeiro
  Message.findAll.mockResolvedValue([
    { body: "Quero meu currículo", fromMe: false, mediaType: "chat" },
    { body: "Olá, tudo bem?", fromMe: true, mediaType: "chat" },
    { body: "oi", fromMe: false, mediaType: "chat" }
  ]);
  SendCloudApiTextMessage.mockResolvedValue({ messages: [{ id: "wamid.resposta" }] });
});

describe("shouldAnswer", () => {
  it("responde só enquanto o ticket não tem fila nem atendente", () => {
    expect(shouldAnswer({ promptId: 1 }, { queueId: null, userId: null } as any, "oi")).toBe(true);
    expect(shouldAnswer({ promptId: 1 }, { queueId: 2, userId: null } as any, "oi")).toBe(false);
    expect(shouldAnswer({ promptId: 1 }, { queueId: null, userId: 9 } as any, "oi")).toBe(false);
  });

  it("não responde sem prompt na conexão nem a mensagem vazia", () => {
    expect(shouldAnswer({ promptId: null } as any, { queueId: null, userId: null } as any, "oi")).toBe(false);
    expect(shouldAnswer({ promptId: 1 }, { queueId: null, userId: null } as any, "   ")).toBe(false);
  });
});

describe("splitTransferAction", () => {
  it("remove a linha de ação e sinaliza a transferência", () => {
    expect(splitTransferAction(`Vou chamar um atendente.\n${TRANSFER_ACTION}`)).toEqual({
      text: "Vou chamar um atendente.",
      transfer: true
    });
    expect(splitTransferAction("Posso enviar as perguntas?")).toEqual({
      text: "Posso enviar as perguntas?",
      transfer: false
    });
    expect(splitTransferAction(undefined)).toEqual({ text: "", transfer: false });
  });
});

describe("buildChatMessages", () => {
  it("monta o histórico em ordem, ignorando mídia", () => {
    const out = buildChatMessages("sistema", [
      { body: "oi", fromMe: false, mediaType: "chat" },
      { body: "", fromMe: false, mediaType: "image" },
      { body: "Olá!", fromMe: true, mediaType: "chat" }
    ]);
    expect(out).toEqual([
      { role: "system", content: "sistema" },
      { role: "user", content: "oi" },
      { role: "assistant", content: "Olá!" }
    ]);
  });
});

describe("HandleCloudApiAi", () => {
  it("consulta a IA com o histórico em ordem cronológica, envia e grava a resposta", async () => {
    mockCreateChatCompletion.mockResolvedValue({
      data: { choices: [{ message: { content: "Posso enviar as perguntas?" } }] }
    });
    const args = makeArgs();
    await HandleCloudApiAi(args);

    const request = mockCreateChatCompletion.mock.calls[0][0];
    expect(request.model).toBe("modelo-x");
    expect(request.max_tokens).toBe(700);
    expect(request.messages.slice(1).map((m: any) => m.content)).toEqual([
      "oi",
      "Olá, tudo bem?",
      "Quero meu currículo"
    ]);
    expect(request.messages[0].content).toContain("Maria");
    expect(SendCloudApiTextMessage).toHaveBeenCalledWith({
      whatsapp: args.whatsapp,
      to: "5562999990000",
      body: "Posso enviar as perguntas?"
    });
    expect(CreateMessageService.mock.calls[0][0].messageData).toMatchObject({
      id: "wamid.resposta",
      fromMe: true,
      body: "Posso enviar as perguntas?"
    });
    expect(UpdateTicketService).not.toHaveBeenCalled();
  });

  it("transfere para a fila do prompt quando a IA pede e não mostra a linha de ação ao cliente", async () => {
    mockCreateChatCompletion.mockResolvedValue({
      data: { choices: [{ message: { content: `Vou chamar um atendente.\n${TRANSFER_ACTION}` } }] }
    });
    await HandleCloudApiAi(makeArgs());

    expect(SendCloudApiTextMessage.mock.calls[0][0].body).toBe("Vou chamar um atendente.");
    expect(UpdateTicketService).toHaveBeenCalledWith({
      ticketData: { queueId: 3, useIntegration: false, promptId: null },
      ticketId: 10,
      companyId: 1
    });
  });

  it("em falha da IA avisa o cliente e transfere para humano", async () => {
    mockCreateChatCompletion.mockRejectedValue(new Error("503"));
    await HandleCloudApiAi(makeArgs());

    expect(SendCloudApiTextMessage.mock.calls[0][0].body).toContain("encaminhar para um atendente");
    expect(UpdateTicketService).toHaveBeenCalledTimes(1);
  });

  it("fica calado quando o ticket já está com fila ou atendente", async () => {
    await HandleCloudApiAi(makeArgs({ ticket: { queueId: 3 } }));
    await HandleCloudApiAi(makeArgs({ ticket: { userId: 2 } }));

    expect(mockCreateChatCompletion).not.toHaveBeenCalled();
    expect(SendCloudApiTextMessage).not.toHaveBeenCalled();
  });
});
