import { test } from 'node:test';
import assert from 'node:assert';
import { montarRequisicaoDeChat, responderComIA } from '../ia/responder.js';

test('montarRequisicaoDeChat monta a URL a partir do apiUrl configurado (provedor configurável — fix 1 do INSTALL.md)', () => {
  const { url } = montarRequisicaoDeChat({
    apiUrl: 'https://api.groq.com/openai/v1',
    aiModel: 'llama-3.1-8b-instant',
    promptSistema: 'Você é um atendente.',
    historico: [],
    pergunta: 'oi',
  });
  assert.equal(url, 'https://api.groq.com/openai/v1/chat/completions');
});

test('montarRequisicaoDeChat funciona igual pra OpenAI, só trocando apiUrl/aiModel', () => {
  const { url, corpo } = montarRequisicaoDeChat({
    apiUrl: 'https://api.openai.com/v1',
    aiModel: 'gpt-4o-mini',
    promptSistema: 'Você é um atendente.',
    historico: [],
    pergunta: 'oi',
  });
  assert.equal(url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(corpo.model, 'gpt-4o-mini');
});

test('montarRequisicaoDeChat inclui o histórico na ordem certa, com o papel certo', () => {
  const { corpo } = montarRequisicaoDeChat({
    apiUrl: 'https://api.openai.com/v1',
    aiModel: 'gpt-4o-mini',
    promptSistema: 'sistema',
    historico: [
      { deNos: false, corpo: 'oi, quanto custa?' },
      { deNos: true, corpo: 'Custa R$ 50.' },
    ],
    pergunta: 'tem desconto?',
  });
  assert.deepEqual(
    corpo.messages.map(m => m.role),
    ['system', 'user', 'assistant', 'user'],
  );
  assert.equal(corpo.messages[3].content, 'tem desconto?');
});

test('responderComIA devolve o texto quando a chamada dá certo', async () => {
  const fetchFalso = async () => ({
    ok: true,
    json: async () => ({ choices: [{ message: { content: '  Olá! Como posso ajudar?  ' } }] }),
  });
  const r = await responderComIA(
    { apiUrl: 'https://api.openai.com/v1', aiModel: 'gpt-4o-mini', apiKey: 'sk-teste', promptSistema: 's', historico: [], pergunta: 'oi' },
    fetchFalso,
  );
  assert.deepEqual(r, { tipo: 'resposta', texto: 'Olá! Como posso ajudar?' });
});

test('responderComIA transfere pra humano em vez de travar quando a API falha (fix 2 do INSTALL.md — resiliência)', async () => {
  const fetchFalso = async () => ({
    ok: false,
    status: 401,
    json: async () => ({ error: { message: 'Invalid API key' } }),
  });
  const r = await responderComIA(
    { apiUrl: 'https://api.openai.com/v1', aiModel: 'gpt-4o-mini', apiKey: 'chave-errada', promptSistema: 's', historico: [], pergunta: 'oi' },
    fetchFalso,
  );
  assert.equal(r.tipo, 'transferir_humano');
  assert.match(r.motivo, /Invalid API key/);
});

test('responderComIA transfere pra humano quando a rede cai (fetch rejeita)', async () => {
  const fetchFalso = async () => {
    throw new Error('network error');
  };
  const r = await responderComIA(
    { apiUrl: 'https://api.openai.com/v1', aiModel: 'gpt-4o-mini', apiKey: 'sk', promptSistema: 's', historico: [], pergunta: 'oi' },
    fetchFalso,
  );
  assert.equal(r.tipo, 'transferir_humano');
});

test('responderComIA transfere pra humano quando a resposta não tem texto nenhum', async () => {
  const fetchFalso = async () => ({ ok: true, json: async () => ({ choices: [] }) });
  const r = await responderComIA(
    { apiUrl: 'https://api.openai.com/v1', aiModel: 'gpt-4o-mini', apiKey: 'sk', promptSistema: 's', historico: [], pergunta: 'oi' },
    fetchFalso,
  );
  assert.equal(r.tipo, 'transferir_humano');
});

test('responderComIA nunca lança — sempre devolve um resultado (não pode travar o atendimento)', async () => {
  const fetchFalso = async () => {
    throw new Error('qualquer coisa catastrófica');
  };
  await assert.doesNotReject(
    responderComIA(
      { apiUrl: 'https://api.openai.com/v1', aiModel: 'x', apiKey: 'sk', promptSistema: 's', historico: [], pergunta: 'oi' },
      fetchFalso,
    ),
  );
});
