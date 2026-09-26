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

test('normalizarNumero rejeita número curto demais pra ser um WhatsApp de verdade', () => {
  assert.equal(normalizarNumero('12345'), null);
  assert.equal(normalizarNumero('999999'), null); // 6 dígitos, abaixo do mínimo de 8
});

test('normalizarNumero rejeita número longo demais (acima do limite E.164 de 15 dígitos)', () => {
  assert.equal(normalizarNumero('123456789012345678'), null); // 18 dígitos
});

test('normalizarNumero aceita nos limites exatos (8 e 15 dígitos)', () => {
  assert.equal(normalizarNumero('12345678'), '12345678');
  assert.equal(normalizarNumero('123456789012345'), '123456789012345');
});
