import { test } from 'node:test';
import assert from 'node:assert';
import {
  extrairPhoneNumberId,
  extrairMensagensDeTexto,
  extrairStatusDeMensagens,
} from '../whatsapp-cloud/webhook.js';

// Payload no formato documentado pela Meta:
// https://developers.facebook.com/docs/whatsapp/cloud-api/webhooks/payload-examples
function payloadComMensagem({ tipo = 'text', texto = 'Olá' } = {}) {
  return {
    entry: [
      {
        changes: [
          {
            value: {
              metadata: { phone_number_id: '1234567890' },
              contacts: [{ profile: { name: 'Cliente Teste' } }],
              messages: [
                {
                  from: '5511999999999',
                  id: 'wamid.ABC123',
                  timestamp: '1700000000',
                  type: tipo,
                  text: tipo === 'text' ? { body: texto } : undefined,
                },
              ],
            },
          },
        ],
      },
    ],
  };
}

test('extrairPhoneNumberId lê o phone_number_id do payload', () => {
  assert.equal(extrairPhoneNumberId(payloadComMensagem()), '1234567890');
});

test('extrairPhoneNumberId devolve null para um evento de status (sem metadata)', () => {
  assert.equal(extrairPhoneNumberId({ entry: [{ changes: [{ value: {} }] }] }), null);
  assert.equal(extrairPhoneNumberId({}), null);
});

test('extrairMensagensDeTexto normaliza uma mensagem de texto', () => {
  const msgs = extrairMensagensDeTexto(payloadComMensagem());
  assert.equal(msgs.length, 1);
  assert.deepEqual(msgs[0], {
    de: '5511999999999',
    nomeRemetente: 'Cliente Teste',
    waMessageId: 'wamid.ABC123',
    texto: 'Olá',
    timestamp: 1700000000,
  });
});

test('extrairMensagensDeTexto ignora mensagens que não são de texto (imagem/áudio/documento)', () => {
  const msgs = extrairMensagensDeTexto(payloadComMensagem({ tipo: 'image' }));
  assert.equal(msgs.length, 0);
});

test('extrairMensagensDeTexto devolve lista vazia sem quebrar num payload de status', () => {
  const msgs = extrairMensagensDeTexto({ entry: [{ changes: [{ value: { statuses: [] } }] }] });
  assert.deepEqual(msgs, []);
});

// Payload no formato documentado pela Meta:
// https://developers.facebook.com/docs/whatsapp/cloud-api/webhooks/payload-examples#status--object
function payloadComStatus(status, { id = 'wamid.ABC123' } = {}) {
  return {
    entry: [
      {
        changes: [
          {
            value: {
              metadata: { phone_number_id: '1234567890' },
              statuses: [{ id, status, timestamp: '1700000000' }],
            },
          },
        ],
      },
    ],
  };
}

test('extrairStatusDeMensagens mapeia sent/delivered/read/failed pro ack já usado no sistema', () => {
  assert.deepEqual(extrairStatusDeMensagens(payloadComStatus('sent')), [
    { waMessageId: 'wamid.ABC123', ack: 1 },
  ]);
  assert.deepEqual(extrairStatusDeMensagens(payloadComStatus('delivered')), [
    { waMessageId: 'wamid.ABC123', ack: 2 },
  ]);
  assert.deepEqual(extrairStatusDeMensagens(payloadComStatus('read')), [
    { waMessageId: 'wamid.ABC123', ack: 3 },
  ]);
  assert.deepEqual(extrairStatusDeMensagens(payloadComStatus('failed')), [
    { waMessageId: 'wamid.ABC123', ack: -1 },
  ]);
});

test('extrairStatusDeMensagens ignora status desconhecido em vez de gravar ack undefined', () => {
  assert.deepEqual(extrairStatusDeMensagens(payloadComStatus('deleted')), []);
});

test('extrairStatusDeMensagens devolve lista vazia sem quebrar num payload de mensagem', () => {
  assert.deepEqual(extrairStatusDeMensagens(payloadComMensagem()), []);
});
