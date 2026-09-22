import { test } from 'node:test';
import assert from 'node:assert';
import { formatarReais } from './module.js';

test('formatarReais formata centavos como moeda brasileira', () => {
  assert.equal(formatarReais(9990), 'R$ 99,90');
});

test('formatarReais formata valor exato (sem centavos quebrados)', () => {
  assert.equal(formatarReais(10000), 'R$ 100,00');
});
