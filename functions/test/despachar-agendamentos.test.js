import { test } from 'node:test';
import assert from 'node:assert';
import { agendamentosDevidos } from '../agendamentos/despachar-agendamentos.js';

function timestampFalso(ms) {
  return { toMillis: () => ms };
}

const AGORA = new Date('2026-01-01T12:00:00Z').getTime();

test('agendamentosDevidos pega só pendente + já venceu', () => {
  const lista = [
    { id: 'a', status: 'pendente', enviarEm: timestampFalso(AGORA - 1000) }, // venceu
    { id: 'b', status: 'pendente', enviarEm: timestampFalso(AGORA + 1000) }, // ainda não
    { id: 'c', status: 'enviado', enviarEm: timestampFalso(AGORA - 1000) }, // já foi
    { id: 'd', status: 'cancelado', enviarEm: timestampFalso(AGORA - 1000) }, // cancelado
  ];
  const devidos = agendamentosDevidos(lista, AGORA);
  assert.deepEqual(devidos.map(a => a.id), ['a']);
});

test('agendamentosDevidos aceita o exato instante atual como vencido (<=, não <)', () => {
  const lista = [{ id: 'a', status: 'pendente', enviarEm: timestampFalso(AGORA) }];
  assert.deepEqual(agendamentosDevidos(lista, AGORA).map(a => a.id), ['a']);
});

test('agendamentosDevidos devolve lista vazia sem quebrar', () => {
  assert.deepEqual(agendamentosDevidos([], AGORA), []);
});
