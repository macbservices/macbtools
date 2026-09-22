import { test } from 'node:test';
import assert from 'node:assert';
import { rotuloDoStatus, rotuloDoStatusDeModelo } from './module.js';

test('rotuloDoStatus traduz cada status conhecido', () => {
  assert.equal(rotuloDoStatus('conectado'), 'Conectado');
  assert.equal(rotuloDoStatus('aguardando_qr'), 'Aguardando leitura do QR Code');
  assert.equal(rotuloDoStatus('desconectado'), 'Desconectado');
});

test('rotuloDoStatus não quebra num status desconhecido/ausente', () => {
  assert.equal(rotuloDoStatus('algo-novo'), 'Status desconhecido');
  assert.equal(rotuloDoStatus(undefined), 'Status desconhecido');
});

test('rotuloDoStatusDeModelo traduz cada status que a Meta devolve', () => {
  assert.equal(rotuloDoStatusDeModelo('APPROVED'), 'Aprovado');
  assert.equal(rotuloDoStatusDeModelo('PENDING'), 'Em análise pela Meta');
  assert.equal(rotuloDoStatusDeModelo('REJECTED'), 'Rejeitado');
});

test('rotuloDoStatusDeModelo não quebra com status desconhecido/ausente', () => {
  assert.equal(rotuloDoStatusDeModelo('ALGO_NOVO'), 'ALGO_NOVO'); // devolve o bruto — melhor que esconder um status novo da Meta
  assert.equal(rotuloDoStatusDeModelo(undefined), 'Desconhecido');
});
