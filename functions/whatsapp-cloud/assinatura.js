// Verificação da assinatura do webhook da Meta (X-Hub-Signature-256).
//
// POR QUE ISTO PRECISA EXISTIR (e não existe no `CloudApiWebhookController.ts`
// atual — conferido na Fase 0/1, ver docs/decisoes.md): sem checar a
// assinatura, o endpoint do webhook aceita QUALQUER POST que tenha o
// `phone_number_id` certo — que não é segredo, aparece em toda mensagem
// enviada. Um atacante que descobre o endpoint (previsível: é sempre
// `/webhook/whatsapp-cloud`) consegue forjar "mensagens recebidas" e injetar
// conteúdo direto nos tickets de um cliente, sem nunca ter mandado nada pelo
// WhatsApp de verdade.
//
// A Meta assina o corpo cru (bytes exatos, antes de qualquer parse) com
// HMAC-SHA256 usando o App Secret do app cadastrado no Meta for Developers —
// e manda o resultado no cabeçalho `X-Hub-Signature-256: sha256=<hex>`.
// Conferir é recalcular o mesmo HMAC sobre o corpo cru recebido e comparar.
//
// ⚠️ TEM QUE SER O CORPO CRU. Se o Express (ou o `onRequest` do Firebase) já
// tiver decodificado o JSON antes de chegar aqui, reserializar com
// `JSON.stringify` NÃO reproduz os bytes originais (ordem de chaves, espaços)
// — a assinatura bate por acaso em teste e falha em produção. `onRequest` do
// Firebase Functions v2 expõe `req.rawBody` para exatamente este caso.

import { createHmac, timingSafeEqual } from 'node:crypto';

// Pura, testável sem Firebase: recebe o corpo cru (Buffer ou string), o
// cabeçalho recebido e o segredo, devolve true/false.
export function assinaturaValida(corpoCru, cabecalhoAssinatura, appSecret) {
  if (!appSecret) return false; // sem segredo configurado, nunca aceitar por padrão
  if (!cabecalhoAssinatura || !cabecalhoAssinatura.startsWith('sha256=')) return false;

  const recebida = cabecalhoAssinatura.slice('sha256='.length);
  const esperada = createHmac('sha256', appSecret)
    .update(corpoCru)
    .digest('hex');

  // Comparação em tempo constante: comparar strings com `===` vaza quanto do
  // prefixo bateu através do tempo de execução (timing attack) — pouco
  // provável de ser explorado aqui, mas é o cuidado padrão para comparar
  // segredos/assinaturas, e não custa nada a mais.
  const bufRecebida = Buffer.from(recebida, 'hex');
  const bufEsperada = Buffer.from(esperada, 'hex');
  if (bufRecebida.length !== bufEsperada.length) return false;
  return timingSafeEqual(bufRecebida, bufEsperada);
}
