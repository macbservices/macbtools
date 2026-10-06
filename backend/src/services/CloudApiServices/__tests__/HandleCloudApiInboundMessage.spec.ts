import HandleCloudApiInboundMessage from "../HandleCloudApiInboundMessage";

jest.mock("../../../models/Whatsapp", () => ({}));
jest.mock("../../../models/Message", () => ({ findByPk: jest.fn() }));
jest.mock("../../ContactServices/CreateOrUpdateContactService", () => jest.fn());
jest.mock("../../TicketServices/FindOrCreateTicketService", () => jest.fn());
jest.mock("../../MessageServices/CreateMessageService", () => jest.fn());
jest.mock("../HandleCloudApiAi", () => jest.fn());
jest.mock("../../../libs/socket", () => ({
  getIO: () => ({ to: jest.fn().mockReturnThis(), emit: jest.fn() })
}));

/* eslint-disable @typescript-eslint/no-var-requires */
const Message = require("../../../models/Message");
const CreateOrUpdateContactService = require("../../ContactServices/CreateOrUpdateContactService");
const FindOrCreateTicketService = require("../../TicketServices/FindOrCreateTicketService");
const CreateMessageService = require("../../MessageServices/CreateMessageService");
const HandleCloudApiAi = require("../HandleCloudApiAi");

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
  Message.findByPk.mockResolvedValue(null);
});

describe("HandleCloudApiInboundMessage", () => {
  it("grava a mensagem e aciona a IA", async () => {
    const ticket = makeTicket("pending");
    FindOrCreateTicketService.mockResolvedValue(ticket);

    await HandleCloudApiInboundMessage(inbound);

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

    expect(ticket.update).toHaveBeenCalledWith({ status: "pending" });
    expect(HandleCloudApiAi.mock.calls[0][0].ticket.status).toBe("pending");
  });

  it("não aciona a IA de novo quando a Meta reenvia a mesma mensagem", async () => {
    FindOrCreateTicketService.mockResolvedValue(makeTicket("pending"));
    Message.findByPk.mockResolvedValue({ id: "wamid.1" });

    await HandleCloudApiInboundMessage(inbound);

    expect(HandleCloudApiAi).not.toHaveBeenCalled();
  });
});
