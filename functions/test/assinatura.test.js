import { test } from 'node:test';
import assert from 'node:assert';
import { createHmac } from 'node:crypto';
import { assinaturaValida } from '../whatsapp-cloud/assinatura.js';

const SEGREDO = 'app-secret-de-teste';
const CORPO = Buffer.from(JSON.stringify({ entry: [{ id: '1' }] }));

function assinar(corpo, segredo) {
  return `sha256=${createHmac('sha256', segredo).update(corpo).digest('hex')}`;
}

test('aceita assinatura correta', () => {
  assert.equal(assinaturaValida(CORPO, assinar(CORPO, SEGREDO), SEGREDO), true);
});

test('recusa sem App Secret configurado (nunca aceita por padrão)', () => {
  assert.equal(assinaturaValida(CORPO, assinar(CORPO, SEGREDO), null), false);
  assert.equal(assinaturaValida(CORPO, assinar(CORPO, SEGREDO), ''), false);
});

test('recusa cabeçalho ausente', () => {
  assert.equal(assinaturaValida(CORPO, undefined, SEGREDO), false);
  assert.equal(assinaturaValida(CORPO, '', SEGREDO), false);
});

test('recusa cabeçalho sem o prefixo sha256=', () => {
  const semPrefixo = createHmac('sha256', SEGREDO).update(CORPO).digest('hex');
  assert.equal(assinaturaValida(CORPO, semPrefixo, SEGREDO), false);
});

test('recusa assinatura calculada com o segredo errado', () => {
  assert.equal(assinaturaValida(CORPO, assinar(CORPO, 'segredo-errado'), SEGREDO), false);
});

test('recusa quando o corpo foi alterado depois de assinado (é o ataque que isto existe para barrar)', () => {
  const assinaturaDoOriginal = assinar(CORPO, SEGREDO);
  const corpoForjado = Buffer.from(JSON.stringify({ entry: [{ id: '2 - forjado' }] }));
  assert.equal(assinaturaValida(corpoForjado, assinaturaDoOriginal, SEGREDO), false);
});

test('recusa assinatura de tamanho diferente sem lançar exceção', () => {
  assert.equal(assinaturaValida(CORPO, 'sha256=abc123', SEGREDO), false);
});
