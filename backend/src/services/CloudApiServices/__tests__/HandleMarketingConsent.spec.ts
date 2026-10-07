import HandleMarketingConsent, { CONSENT_QUESTION, CONSENT_TAG, isStop, isYes } from "../HandleMarketingConsent";

jest.mock("../../../models/Contact", () => ({}));
jest.mock("../../../models/Whatsapp", () => ({}));
jest.mock("../../../models/Message", () => ({ findOne: jest.fn() }));
jest.mock("../../../models/Tag", () => ({ findOne: jest.fn(), findOrCreate: jest.fn() }));
jest.mock("../../../models/Ticket", () => ({ findAll: jest.fn() }));
jest.mock("../../../models/TicketTag", () => ({ findOrCreate: jest.fn(), destroy: jest.fn() }));
jest.mock("../../CurriculumServices/CurriculumFlow", () => ({
  CONSENT_QUESTION: "Posso te avisar por aqui quando tiver novidade ou promoção? Responda SIM.",
  sendText: jest.fn()
}));

/* eslint-disable @typescript-eslint/no-var-requires */
const Message = require("../../../models/Message");
const Tag = require("../../../models/Tag");
const Ticket = require("../../../models/Ticket");
const TicketTag = require("../../../models/TicketTag");
const { sendText } = require("../../CurriculumServices/CurriculumFlow");

const whatsapp = { id: 1 } as any;
const ticket = { id: 42, companyId: 1 } as any;
const contact = { id: 5, number: "5562999990000" } as any;
const run = (body: string) => HandleMarketingConsent({ whatsapp, ticket, contact, body });

beforeEach(() => {
  jest.clearAllMocks();
  Message.findOne.mockResolvedValue({ body: `Obrigado!\n\n${CONSENT_QUESTION}` });
  Tag.findOrCreate.mockResolvedValue([{ id: 7 }, true]);
  Tag.findOne.mockResolvedValue({ id: 7 });
  Ticket.findAll.mockResolvedValue([{ id: 42 }, { id: 30 }]);
  sendText.mockResolvedValue(undefined);
});

describe("leitura da resposta", () => {
  it("reconhece sim e sair com variações, e nada além disso", () => {
    ["Sim", "SIM!", "pode sim", "Claro", "s"].forEach(body => expect(isYes(body)).toBe(true));
    ["sim, mas quanto custa?", "não", "talvez", ""].forEach(body => expect(isYes(body)).toBe(false));
    ["SAIR", "Sair.", "parar", "não quero mais"].forEach(body => expect(isStop(body)).toBe(true));
    expect(isStop("quero sair do grupo da família")).toBe(false);
  });
});

describe("autorização para novidades", () => {
  it("marca a tag e agradece quando o sim responde à pergunta", async () => {
    expect(await run("Sim")).toBe(true);

    expect(Tag.findOrCreate.mock.calls[0][0].where).toEqual({ name: CONSENT_TAG, companyId: 1 });
    expect(TicketTag.findOrCreate.mock.calls[0][0].where).toEqual({ ticketId: 42, tagId: 7 });
    expect(sendText.mock.calls[0][1]).toContain("SAIR");
  });

  it("ignora o sim quando a última mensagem enviada não era a pergunta", async () => {
    Message.findOne.mockResolvedValue({ body: "Posso enviar as perguntas?" });

    expect(await run("sim")).toBe(false);
    expect(TicketTag.findOrCreate).not.toHaveBeenCalled();
    expect(sendText).not.toHaveBeenCalled();
  });

  it("não faz nada com mensagem comum", async () => {
    expect(await run("qual o valor?")).toBe(false);
    expect(Message.findOne).not.toHaveBeenCalled();
  });

  it("sair tira a tag de todas as conversas da pessoa e deixa o atendimento seguir", async () => {
    expect(await run("SAIR")).toBe(false);

    expect(TicketTag.destroy).toHaveBeenCalledWith({ where: { tagId: 7, ticketId: [42, 30] } });
    expect(sendText).not.toHaveBeenCalled();
  });

  it("sair sem a tag existir não dá erro", async () => {
    Tag.findOne.mockResolvedValue(null);
    expect(await run("sair")).toBe(false);
    expect(TicketTag.destroy).not.toHaveBeenCalled();
  });
});
