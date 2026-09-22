import { test } from 'node:test';
import assert from 'node:assert';
import { parsearLinhas } from './module.js';

test('parsearLinhas aceita "Nome, numero"', () => {
  assert.deepEqual(parsearLinhas('Maria, 5511999999999'), [{ nome: 'Maria', numero: '5511999999999' }]);
});

test('parsearLinhas aceita só o número, sem nome', () => {
  assert.deepEqual(parsearLinhas('5511988888888'), [{ nome: '', numero: '5511988888888' }]);
});

test('parsearLinhas ignora linhas vazias', () => {
  assert.deepEqual(parsearLinhas('5511999999999\n\n\n5511988888888'), [
    { nome: '', numero: '5511999999999' },
    { nome: '', numero: '5511988888888' },
  ]);
});

test('parsearLinhas processa várias linhas misturando os dois formatos', () => {
  assert.deepEqual(parsearLinhas('Maria, 5511999999999\n5511988888888\nJoão,5511977777777'), [
    { nome: 'Maria', numero: '5511999999999' },
    { nome: '', numero: '5511988888888' },
    { nome: 'João', numero: '5511977777777' },
  ]);
});
