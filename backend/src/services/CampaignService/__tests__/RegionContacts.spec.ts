import { createRegionContactList, dddOf, listRegionContacts, regionLimit } from "../RegionContacts";

jest.mock("../../../models/Campaign", () => ({}));
jest.mock("../../../models/CampaignShipping", () => ({ findAll: jest.fn() }));
jest.mock("../../../models/Contact", () => ({ findAll: jest.fn() }));
jest.mock("../../../models/ContactList", () => ({ create: jest.fn() }));
jest.mock("../../../models/ContactListItem", () => ({ findAll: jest.fn(), bulkCreate: jest.fn() }));

/* eslint-disable @typescript-eslint/no-var-requires */
const CampaignShipping = require("../../../models/CampaignShipping");
const Contact = require("../../../models/Contact");
const ContactList = require("../../../models/ContactList");
const ContactListItem = require("../../../models/ContactListItem");

beforeEach(() => {
  jest.clearAllMocks();
  Contact.findAll.mockResolvedValue([
    { name: "Ana", number: "5562999990001" },
    { name: "Bruno", number: "556299990002" },
    { name: "Carla", number: "5511988880003" }
  ]);
  ContactListItem.findAll.mockResolvedValue([
    { name: "Ana (lista)", number: "556299990001" },   // mesma Ana, sem o nono dígito
    { name: "Davi", number: "5564977770004" },
    { name: "Fora", number: "12025550123" }
  ]);
  CampaignShipping.findAll.mockResolvedValue([]);
  ContactList.create.mockResolvedValue({ id: 9 });
});

describe("DDD do número", () => {
  it("lê o DDD de número com 55 e ignora o que não é do Brasil", () => {
    expect(dddOf("5562999990001")).toBe("62");
    expect(dddOf("556299990001")).toBe("62");
    expect(dddOf("+55 (11) 98888-0003")).toBe("11");
    expect(dddOf("(11) 98888-0003")).toBeNull();
    expect(dddOf("12025550123")).toBeNull();
    expect(dddOf("5500999990001")).toBeNull();
    expect(dddOf("")).toBeNull();
  });

  it("usa 250 quando o teto não é um número válido", () => {
    expect(regionLimit(undefined)).toBe(250);
    expect(regionLimit("0")).toBe(250);
    expect(regionLimit("2000")).toBe(2000);
  });
});

describe("contatos da região", () => {
  it("junta agenda e listas, filtra pelo DDD e não repete a mesma pessoa", async () => {
    const result = await listRegionContacts({ companyId: 1, ddds: ["62", "64"] });
    expect(result.map(c => c.name)).toEqual(["Ana", "Bruno", "Davi"]);
    expect(Contact.findAll.mock.calls[0][0].where).toEqual({ companyId: 1, isGroup: false });
  });

  it("sem DDD válido não devolve ninguém", async () => {
    expect(await listRegionContacts({ companyId: 1, ddds: [] })).toEqual([]);
    expect(await listRegionContacts({ companyId: 1, ddds: ["00"] })).toEqual([]);
  });

  it("pula quem já recebeu campanha, quando pedido", async () => {
    CampaignShipping.findAll.mockResolvedValue([
      { number: "5562999990001", deliveredAt: new Date() },
      { number: "5564977770004", deliveredAt: null }
    ]);
    const result = await listRegionContacts({ companyId: 1, ddds: ["62", "64"], skipAlreadySent: true });
    expect(result.map(c => c.name)).toEqual(["Bruno", "Davi"]);
  });
});

describe("lista da campanha por região", () => {
  it("respeita o teto e grava a lista com os DDDs no nome", async () => {
    const id = await createRegionContactList({ companyId: 1, ddds: ["62", "64"], limit: 2, campaignName: "Cardápio" });

    expect(id).toBe(9);
    expect(ContactList.create.mock.calls[0][0].name).toContain("Cardápio | Região DDD 62");
    const items = ContactListItem.bulkCreate.mock.calls[0][0];
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ number: "5562999990001", contactListId: 9, companyId: 1, isWhatsappValid: true });
  });

  it("recusa quando ninguém é da região", async () => {
    await expect(
      createRegionContactList({ companyId: 1, ddds: ["85"], campaignName: "Cardápio" })
    ).rejects.toMatchObject({ message: expect.stringContaining("ERR_CAMPAIGN_REGION_EMPTY") });
    expect(ContactList.create).not.toHaveBeenCalled();
  });
});
