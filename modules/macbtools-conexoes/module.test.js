import { test } from 'node:test';
import assert from 'node:assert';
import { rotuloDoStatus } from './module.js';

test('rotuloDoStatus traduz cada status conhecido', () => {
  assert.equal(rotuloDoStatus('conectado'), 'Conectado');
  assert.equal(rotuloDoStatus('aguardando_qr'), 'Aguardando leitura do QR Code');
  assert.equal(rotuloDoStatus('desconectado'), 'Desconectado');
});

test('rotuloDoStatus não quebra num status desconhecido/ausente', () => {
  assert.equal(rotuloDoStatus('algo-novo'), 'Status desconhecido');
  assert.equal(rotuloDoStatus(undefined), 'Status desconhecido');
});
