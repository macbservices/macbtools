// Adaptador Stripe — Checkout Session.
//
// Documentação: https://docs.stripe.com/api/checkout/sessions/create
//
// Stripe ASSINA o webhook de verdade (HMAC-SHA256 sobre `timestamp.corpoCru`)
// — por isso `webhook-pagamento.js` precisa do CORPO CRU da requisição pra
// este gateway, não o JSON já interpretado. Mesmo assim, `consultarCobranca`
// continua sendo quem decide: assinatura só prova QUEM mandou o aviso, não
// dispensa confirmar o pagamento na API deles.

import { createHmac, timingSafeEqual } from 'node:crypto';

export const idGateway = 'stripe';
export const nomeGateway = 'Stripe';

export const instrucoes = [
  'Crie uma conta em stripe.com (ou entre na que já tem) e ative o modo produção (sai do "modo teste" no canto superior).',
  'No menu, vá em "Desenvolvedores" → "Chaves de API". Copie a "Chave secreta" (começa com sk_live_) e cole no campo "Chave de API" abaixo.',
  'Ainda em Desenvolvedores, abra "Webhooks" → "Adicionar endpoint" (a URL é mostrada nesta tela depois de conectar) → selecione o evento "checkout.session.completed". Copie o "Signing secret" (começa com whsec_) e cole no campo "Segredo do webhook" abaixo.',
];

const BASE_URL = 'https://api.stripe.com/v1';

function paraFormUrlEncoded(obj, prefixo = '') {
  const partes = [];
  for (const [chave, valor] of Object.entries(obj)) {
    const nome = prefixo ? `${prefixo}[${chave}]` : chave;
    if (valor && typeof valor === 'object' && !Array.isArray(valor)) {
      partes.push(paraFormUrlEncoded(valor, nome));
    } else if (Array.isArray(valor)) {
      valor.forEach((item, i) => {
        if (item && typeof item === 'object') partes.push(paraFormUrlEncoded(item, `${nome}[${i}]`));
        else partes.push(`${encodeURIComponent(`${nome}[${i}]`)}=${encodeURIComponent(item)}`);
      });
    } else {
      partes.push(`${encodeURIComponent(nome)}=${encodeURIComponent(valor)}`);
    }
  }
  return partes.join('&');
}

export async function criarCobranca({ chave, valorCentavos, descricao, referenciaExterna, urlRetorno }, fetchImpl = fetch) {
  const corpo = paraFormUrlEncoded({
    mode: 'payment',
    success_url: urlRetorno,
    cancel_url: urlRetorno,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: 'brl',
          unit_amount: Math.round(valorCentavos),
          product_data: { name: descricao },
        },
      },
    ],
    metadata: { referenciaExterna },
  });

  const resposta = await fetchImpl(`${BASE_URL}/checkout/sessions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: corpo,
  });
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) {
    throw new Error(`ERR_STRIPE_COBRANCA: ${dados?.error?.message || `HTTP ${resposta.status}`}`);
  }
  return { checkoutUrl: dados.url, cobrancaIdExterna: dados.id };
}

// Confere a assinatura `Stripe-Signature: t=...,v1=...` contra o CORPO CRU
// (string/Buffer exato que chegou, antes de qualquer JSON.parse). Rejeita
// timestamp com mais de 5 minutos — evita replay de uma notificação antiga
// capturada em algum log.
export function assinaturaValida({ corpoCru, cabecalho, segredoWebhook }) {
  if (!cabecalho || !segredoWebhook) return false;
  const partes = Object.fromEntries(
    cabecalho.split(',').map(p => p.trim().split('=')).filter(p => p.length === 2),
  );
  const { t: timestamp, v1: assinaturaRecebida } = partes;
  if (!timestamp || !assinaturaRecebida) return false;

  const cincoMinutos = 5 * 60;
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > cincoMinutos) return false;

  const payloadAssinado = `${timestamp}.${corpoCru}`;
  const assinaturaEsperada = createHmac('sha256', segredoWebhook).update(payloadAssinado).digest('hex');

  const bufA = Buffer.from(assinaturaEsperada, 'utf8');
  const bufB = Buffer.from(assinaturaRecebida, 'utf8');
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

export function extrairIdCobranca(payload) {
  if (payload?.type !== 'checkout.session.completed') return null;
  return payload?.data?.object?.id || null;
}

export async function consultarCobranca({ chave, id }, fetchImpl = fetch) {
  const resposta = await fetchImpl(`${BASE_URL}/checkout/sessions/${id}`, {
    headers: { Authorization: `Bearer ${chave}` },
  });
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) {
    throw new Error(`ERR_STRIPE_CONSULTA: ${dados?.error?.message || `HTTP ${resposta.status}`}`);
  }
  return {
    referenciaExterna: dados.metadata?.referenciaExterna || null,
    pago: dados.payment_status === 'paid',
    valorCentavos: dados.amount_total || 0,
  };
}
