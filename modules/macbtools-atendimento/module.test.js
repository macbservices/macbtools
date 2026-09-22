// Testa só a parte pura do módulo (sem DOM/jsdom — ver nota em
// docs/decisoes.md sobre por que os testes de tela ficam para quando houver
// uma cópia real do chassis para montar `servicos`/`ui` de verdade).
import { test } from 'node:test';
import assert from 'node:assert';
import { compararTempo } from './module.js';

test('compararTempo lê millis de um Timestamp do Firestore', () => {
  const timestampFalso = { toMillis: () => 1700000000000 };
  assert.equal(compararTempo(timestampFalso), 1700000000000);
});

test('compararTempo trata null/undefined como "agora" (escrita otimista ainda sem serverTimestamp)', () => {
  const antes = Date.now();
  const resultado = compararTempo(null);
  const depois = Date.now();
  assert.ok(resultado >= antes && resultado <= depois);
  assert.equal(compararTempo(undefined) >= antes, true);
});
