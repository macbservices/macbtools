import { test } from 'node:test';
import assert from 'node:assert';
import { contarPorStatus, contarPorUsuario, contarPorDia } from './estatisticas.js';

test('contarPorStatus conta cada status, ignora status desconhecido', () => {
  const tickets = [{ status: 'aberto' }, { status: 'aberto' }, { status: 'pendente' }, { status: 'algo-estranho' }];
  assert.deepEqual(contarPorStatus(tickets), { aberto: 2, pendente: 1, fechado: 0 });
});

test('contarPorUsuario ignora ticket sem userId e ordena por total decrescente', () => {
  const usuarios = new Map([['u1', { nome: 'Ana' }], ['u2', { nome: 'Bia' }]]);
  const tickets = [{ userId: 'u1' }, { userId: 'u2' }, { userId: 'u1' }, { userId: null }];
  const r = contarPorUsuario(tickets, usuarios);
  assert.deepEqual(r, [
    { userId: 'u1', nome: 'Ana', total: 2 },
    { userId: 'u2', nome: 'Bia', total: 1 },
  ]);
});

test('contarPorUsuario usa o próprio id como nome quando o usuário não é encontrado (não quebra)', () => {
  const r = contarPorUsuario([{ userId: 'fantasma' }], new Map());
  assert.equal(r[0].nome, 'fantasma');
});

test('contarPorDia devolve os últimos N dias, com zero nos dias sem ticket (não some do gráfico)', () => {
  const hoje = new Date('2026-03-10T12:00:00Z');
  const r = contarPorDia([], 3, hoje);
  assert.deepEqual(r.map(d => d.dia), ['2026-03-08', '2026-03-09', '2026-03-10']);
  assert.deepEqual(r.map(d => d.total), [0, 0, 0]);
});

test('contarPorDia conta um ticket no dia certo', () => {
  const hoje = new Date('2026-03-10T12:00:00Z');
  const tickets = [{ criadoEm: { toMillis: () => new Date('2026-03-09T08:00:00Z').getTime() } }];
  const r = contarPorDia(tickets, 3, hoje);
  const dia9 = r.find(d => d.dia === '2026-03-09');
  assert.equal(dia9.total, 1);
});

test('contarPorDia ignora ticket fora da janela de dias pedida', () => {
  const hoje = new Date('2026-03-10T12:00:00Z');
  const tickets = [{ criadoEm: { toMillis: () => new Date('2026-01-01T08:00:00Z').getTime() } }];
  const r = contarPorDia(tickets, 3, hoje);
  assert.equal(r.reduce((soma, d) => soma + d.total, 0), 0);
});
