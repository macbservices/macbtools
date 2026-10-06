import axios from "axios";
import ListAiModelsService from "../ListAiModelsService";

jest.mock("axios");
const mockedGet = axios.get as jest.Mock;

beforeEach(() => jest.clearAllMocks());

describe("ListAiModelsService", () => {
  it("consulta /models com a chave e devolve os ids ordenados, sem duplicatas", async () => {
    mockedGet.mockResolvedValue({
      data: { data: [{ id: "gpt-4o" }, { id: "gpt-3.5-turbo" }, { id: "gpt-4o" }] }
    });

    const models = await ListAiModelsService({ apiUrl: "https://api.openai.com/v1/", apiKey: " sk-1 " });

    expect(mockedGet).toHaveBeenCalledWith("https://api.openai.com/v1/models", {
      headers: { Authorization: "Bearer sk-1" },
      timeout: 15000
    });
    expect(models).toEqual(["gpt-3.5-turbo", "gpt-4o"]);
  });

  it("remove o prefixo models/ usado pelo Gemini", async () => {
    mockedGet.mockResolvedValue({ data: { data: [{ id: "models/gemini-3.5-flash-lite" }] } });

    expect(
      await ListAiModelsService({ apiUrl: "https://generativelanguage.googleapis.com/v1beta/openai", apiKey: "k" })
    ).toEqual(["gemini-3.5-flash-lite"]);
  });

  it("recusa URL que não é http(s) e chave vazia, sem chamar a API", async () => {
    await expect(ListAiModelsService({ apiUrl: "file:///etc/passwd", apiKey: "k" })).rejects.toMatchObject({
      message: "ERR_AI_MODELS_INVALID_URL"
    });
    await expect(ListAiModelsService({ apiUrl: "https://x/v1", apiKey: "  " })).rejects.toMatchObject({
      message: "ERR_AI_MODELS_NO_API_KEY"
    });
    expect(mockedGet).not.toHaveBeenCalled();
  });

  it("diferencia chave inválida de outras falhas", async () => {
    mockedGet.mockRejectedValueOnce({ response: { status: 401 } });
    await expect(ListAiModelsService({ apiUrl: "https://x/v1", apiKey: "k" })).rejects.toMatchObject({
      message: "ERR_AI_MODELS_UNAUTHORIZED"
    });
    mockedGet.mockRejectedValueOnce(new Error("timeout"));
    await expect(ListAiModelsService({ apiUrl: "https://x/v1", apiKey: "k" })).rejects.toMatchObject({
      message: "ERR_AI_MODELS_LIST_FAILED"
    });
  });
});
