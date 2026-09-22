import { test } from 'node:test';
import assert from 'node:assert';
import { presetDoProvedor, validarPrompt } from '../ia/gerir-prompt.js';

test('presetDoProvedor preenche URL e modelo pra Groq automaticamente (mesmo texto do INSTALL.md)', () => {
  assert.deepEqual(presetDoProvedor('groq'), {
    apiUrl: 'https://api.groq.com/openai/v1',
    aiModel: 'llama-3.1-8b-instant',
  });
});

test('presetDoProvedor preenche URL e modelo pra OpenAI', () => {
  const r = presetDoProvedor('openai');
  assert.equal(r.apiUrl, 'https://api.openai.com/v1');
});

test('presetDoProvedor não preenche nada pra "custom" (endpoint compatível qualquer)', () => {
  assert.deepEqual(presetDoProvedor('custom'), { apiUrl: '', aiModel: '' });
});

test('validarPrompt aceita um prompt Groq válido', () => {
  const erros = validarPrompt({
    nome: 'Atendente Vendas',
    promptSistema: 'Você é um atendente educado.',
    provider: 'groq',
    apiUrl: 'https://api.groq.com/openai/v1',
    aiModel: 'llama-3.1-8b-instant',
  });
  assert.deepEqual(erros, []);
});

test('validarPrompt acusa provedor fora da lista', () => {
  const erros = validarPrompt({ nome: 'x', promptSistema: 'y', provider: 'bard', apiUrl: 'https://x', aiModel: 'm' });
  assert.ok(erros.includes('provedor precisa ser openai, groq ou custom'));
});

test('validarPrompt acusa campos obrigatórios ausentes', () => {
  const erros = validarPrompt({});
  assert.ok(erros.length >= 4);
});
