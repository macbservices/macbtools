import { test } from 'node:test';
import assert from 'node:assert';
import { compararTempo, formatarData } from './module.js';

test('compararTempo lê millis de um Timestamp do Firestore', () => {
  assert.equal(compararTempo({ toMillis: () => 123 }), 123);
});

test('compararTempo devolve 0 pra valor ausente (não quebra a ordenação)', () => {
  assert.equal(compararTempo(null), 0);
  assert.equal(compararTempo(undefined), 0);
});

test('formatarData devolve travessão pra valor ausente', () => {
  assert.equal(formatarData(null), '—');
});

test('formatarData formata um Timestamp em pt-BR', () => {
  const timestamp = { toMillis: () => new Date('2026-03-14T10:00:00Z').getTime() };
  const resultado = formatarData(timestamp);
  assert.ok(resultado.includes('2026'), `esperava conter o ano, veio "${resultado}"`);
});
