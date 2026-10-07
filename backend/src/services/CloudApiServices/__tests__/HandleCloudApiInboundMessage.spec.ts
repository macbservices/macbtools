import HandleCloudApiInboundMessage from "../HandleCloudApiInboundMessage";

jest.mock("../../../models/Whatsapp", () => ({}));
jest.mock("../../../models/Message", () => ({ findByPk: jest.fn() }));
jest.mock("../../ContactServices/CreateOrUpdateContactService", () => jest.fn());
jest.mock("../../TicketServices/FindOrCreateTicketService", () => jest.fn());
jest.mock("../../MessageServices/CreateMessageService", () => jest.fn());
jest.mock("../HandleCloudApiAi", () => jest.fn());
jest.mock("../HandleMarketingConsent", () => jest.fn());
jest.mock("../../../libs/socket", () => ({
  getIO: () => ({ to: jest.fn().mockReturnThis(), emit: jest.fn() })
}));

/* eslint-disable @typescript-eslint/no-var-requires */
const Message = require("../../../models/Message");
const CreateOrUpdateContactService = require("../../ContactServices/CreateOrUpdateContactService");
const FindOrCreateTicketService = require("../../TicketServices/FindOrCreateTicketService");
const CreateMessageService = require("../../MessageServices/CreateMessageService");
const HandleCloudApiAi = require("../HandleCloudApiAi");
const HandleMarketingConsent = require("../HandleMarketingConsent");

// A IA é acionada depois da checagem de autorização, fora do await do handler.
const settle = () => new Promise(resolve => setImmediate(resolve));

const whatsapp = { id: 1, companyId: 1, promptId: 1 } as any;
const inbound = {
  whatsapp,
  from: "5562999990000",
  senderName: "Maria",
  waMessageId: "wamid.1",
  body: "Quero meu currículo",
  timestamp: 1
};

const makeTicket = (status: string) => {
  const ticket: any = { id: 4, status, update: jest.fn() };
  ticket.update.mockImplementation(async (fields: any) => Object.assign(ticket, fields));
  return ticket;
};

beforeEach(() => {
  jest.clearAllMocks();
  CreateOrUpdateContactService.mockResolvedValue({ id: 5, number: inbound.from });
  CreateMessageService.mockResolvedValue({ id: "wamid.1" });
  HandleCloudApiAi.mockResolvedValue(undefined);
  HandleMarketingConsent.mockResolvedValue(false);
  Message.findByPk.mockResolvedValue(null);
});

describe("HandleCloudApiInboundMessage", () => {
  it("grava a mensagem e aciona a IA", async () => {
    const ticket = makeTicket("pending");
    FindOrCreateTicketService.mockResolvedValue(ticket);

    await HandleCloudApiInboundMessage(inbound);
    await settle();

    expect(CreateMessageService.mock.calls[0][0].messageData).toMatchObject({
      id: "wamid.1",
      fromMe: false,
      body: "Quero meu currículo"
    });
    expect(HandleCloudApiAi).toHaveBeenCalledWith(
      expect.objectContaining({ whatsapp, ticket, body: "Quero meu currículo" })
    );
    expect(ticket.update).not.toHaveBeenCalled();
  });

  it("reabre a conversa encerrada antes de acionar a IA", async () => {
    const ticket = makeTicket("closed");
    FindOrCreateTicketService.mockResolvedValue(ticket);

    await HandleCloudApiInboundMessage(inbound);
    await settle();

    expect(ticket.update).toHaveBeenCalledWith({ status: "pending" });
    expect(HandleCloudApiAi.mock.calls[0][0].ticket.status).toBe("pending");
  });

  it("não aciona a IA de novo quando a Meta reenvia a mesma mensagem", async () => {
    FindOrCreateTicketService.mockResolvedValue(makeTicket("pending"));
    Message.findByPk.mockResolvedValue({ id: "wamid.1" });

    await HandleCloudApiInboundMessage(inbound);
    await settle();

    expect(HandleCloudApiAi).not.toHaveBeenCalled();
  });

  it("não aciona a IA quando a mensagem era o sim à pergunta de novidades", async () => {
    FindOrCreateTicketService.mockResolvedValue(makeTicket("pending"));
    HandleMarketingConsent.mockResolvedValue(true);

    await HandleCloudApiInboundMessage(inbound);
    await settle();

    expect(HandleMarketingConsent).toHaveBeenCalled();
    expect(HandleCloudApiAi).not.toHaveBeenCalled();
  });

  it("se o registro da autorização falhar, a IA responde assim mesmo", async () => {
    FindOrCreateTicketService.mockResolvedValue(makeTicket("pending"));
    HandleMarketingConsent.mockRejectedValue(new Error("banco fora"));
    jest.spyOn(console, "log").mockImplementation(() => undefined);

    await HandleCloudApiInboundMessage(inbound);
    await settle();

    expect(HandleCloudApiAi).toHaveBeenCalled();
  });
});
