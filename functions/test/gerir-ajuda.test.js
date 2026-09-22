import { test } from 'node:test';
import assert from 'node:assert';
import { validarItemDeAjuda } from '../ajuda/gerir-ajuda.js';

test('validarItemDeAjuda aceita título e link', () => {
  assert.deepEqual(validarItemDeAjuda({ titulo: 'Como conectar o WhatsApp', link: 'https://exemplo.com/video' }), []);
});

test('validarItemDeAjuda acusa título/link ausentes', () => {
  assert.deepEqual(validarItemDeAjuda({}), ['título é obrigatório', 'link é obrigatório']);
});
