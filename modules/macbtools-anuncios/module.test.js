import { test } from 'node:test';
import assert from 'node:assert';
import { ordemDePrioridade } from './module.js';

test('ordemDePrioridade ordena alta > media > baixa', () => {
  assert.ok(ordemDePrioridade('alta') > ordemDePrioridade('media'));
  assert.ok(ordemDePrioridade('media') > ordemDePrioridade('baixa'));
});

test('ordemDePrioridade devolve 0 pra prioridade desconhecida/ausente (não quebra a ordenação)', () => {
  assert.equal(ordemDePrioridade(undefined), 0);
  assert.equal(ordemDePrioridade('bizarra'), 0);
});
