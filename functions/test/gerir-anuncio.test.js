import { test } from 'node:test';
import assert from 'node:assert';
import { validarAnuncio } from '../anuncios/gerir-anuncio.js';

test('validarAnuncio aceita título, texto e prioridade válidos', () => {
  assert.deepEqual(validarAnuncio({ titulo: 'Manutenção', texto: 'Sistema fora do ar às 22h.', prioridade: 'alta' }), []);
});

test('validarAnuncio aceita sem prioridade (vira "baixa" na criação)', () => {
  assert.deepEqual(validarAnuncio({ titulo: 'Aviso', texto: 'x' }), []);
});

test('validarAnuncio acusa título/texto vazios', () => {
  assert.deepEqual(validarAnuncio({ titulo: '', texto: '' }), ['título é obrigatório', 'texto é obrigatório']);
});

test('validarAnuncio acusa prioridade fora da lista', () => {
  assert.deepEqual(validarAnuncio({ titulo: 'x', texto: 'y', prioridade: 'urgentissima' }), [
    'prioridade precisa ser baixa, media ou alta',
  ]);
});
