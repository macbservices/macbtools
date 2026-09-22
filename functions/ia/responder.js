// Resposta automática da IA — reescrita da parte de chat completions de
// `wbotMessageListener.ts` (a AI atendente do MacbTools). Preserva os 3
// consertos documentados em `INSTALL.md`, "O que foi corrigido":
//
//   1. PROVEDOR CONFIGURÁVEL — `apiUrl`/`aiModel` vêm do documento
//      `prompts/{id}` (Fase 5), não estão fixados em código. Um prompt pode
//      apontar pra OpenAI, Groq, ou qualquer endpoint compatível com o
//      formato de chat completions da OpenAI.
//   2. RESILIÊNCIA — se a chamada falhar (API fora do ar, sem crédito,
//      chave errada), `responderComIA` devolve `{ tipo: 'transferir_humano' }`
//      em vez de deixar o erro subir e travar o atendimento. Quem chama
//      (mensageria.js) decide o que fazer com isso — hoje, só não trava.
//   3. SEM CACHE DE CLIENTE COM CONFIG VELHA — este arquivo nunca instancia
//      nem guarda um "cliente OpenAI" em memória entre chamadas; cada
//      resposta lê a chave do Secret Manager e monta a requisição do zero
//      (`fetch` puro, sem SDK com estado). O bug do INSTALL.md ("trocou a
//      chave e continuou usando a antiga até reiniciar") é estruturalmente
//      impossível aqui — não existe onde ficar velho.

// Pura: monta a URL e o corpo exatos da chamada de chat completions.
// Testável sem rede.
export function montarRequisicaoDeChat({ apiUrl, aiModel, promptSistema, historico, pergunta, maxTokens, temperature }) {
  const mensagens = [
    { role: 'system', content: promptSistema },
    ...(historico || []).map(m => ({ role: m.deNos ? 'assistant' : 'user', content: m.corpo })),
    { role: 'user', content: pergunta },
  ];

  return {
    url: `${apiUrl.replace(/\/$/, '')}/chat/completions`,
    corpo: {
      model: aiModel,
      messages: mensagens,
      max_tokens: maxTokens || 500,
      temperature: temperature ?? 0.7,
    },
  };
}

async function chamarChatCompletion({ apiUrl, aiModel, apiKey, promptSistema, historico, pergunta, maxTokens, temperature }, fetchImpl = fetch) {
  const { url, corpo } = montarRequisicaoDeChat({ apiUrl, aiModel, promptSistema, historico, pergunta, maxTokens, temperature });

  const resposta = await fetchImpl(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(corpo),
  });

  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) {
    const mensagemErro = dados?.error?.message || `HTTP ${resposta.status}`;
    throw new Error(mensagemErro); // nunca incluir apiKey aqui
  }

  const texto = dados?.choices?.[0]?.message?.content;
  if (!texto) throw new Error('Resposta da IA veio sem conteúdo.');
  return texto.trim();
}

// Ponto único de entrada: NUNCA lança — sempre devolve um resultado que
// mensageria.js sabe tratar. É o consertos #2 (resiliência) em código.
export async function responderComIA(dados, fetchImpl = fetch) {
  try {
    const texto = await chamarChatCompletion(dados, fetchImpl);
    return { tipo: 'resposta', texto };
  } catch (e) {
    console.error('IA: falha ao responder, transferindo para atendente humano', e && e.message);
    return { tipo: 'transferir_humano', motivo: e.message };
  }
}
