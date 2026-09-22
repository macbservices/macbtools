import { test } from 'node:test';
import assert from 'node:assert';
import { normalizarNumero } from '../campanhas/gerir-lista-de-contatos.js';

test('normalizarNumero remove tudo que não é dígito', () => {
  assert.equal(normalizarNumero('+55 (11) 99999-9999'), '5511999999999');
});

test('normalizarNumero devolve null para string sem nenhum dígito', () => {
  assert.equal(normalizarNumero('não é número'), null);
  assert.equal(normalizarNumero(''), null);
  assert.equal(normalizarNumero(null), null);
  assert.equal(normalizarNumero(undefined), null);
});

test('normalizarNumero aceita número já limpo', () => {
  assert.equal(normalizarNumero('5511999999999'), '5511999999999');
});
