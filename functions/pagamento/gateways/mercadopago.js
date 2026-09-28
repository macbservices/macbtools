// Adaptador Mercado Pago — Checkout Pro (Preferences API).
//
// Documentação: https://www.mercadopago.com.br/developers/pt/docs/checkout-pro
//
// FLUXO: `criarCobranca` cria uma "preference" (o link de pagamento) com o
// valor decidido pelo SERVIDOR (nunca pelo navegador — ver regra 1 do
// desenho de pagamento). O gestor paga nessa página do Mercado Pago. O
// Mercado Pago chama o nosso webhook avisando que ALGO mudou — o aviso não
// é a prova, é só "vá conferir". A prova de verdade é `consultarCobranca`,
// que busca o pagamento de volta na API deles com a NOSSA chave secreta.

export const idGateway = 'mercadopago';
export const nomeGateway = 'Mercado Pago';

export const instrucoes = [
  'Crie uma conta em mercadopago.com.br (ou entre na que já tem).',
  'No menu, vá em "Seu negócio" → "Configurações" → "Credenciais de produção".',
  'Copie o "Access Token de produção" (começa com APP_USR-) e cole no campo "Chave de API" abaixo.',
  'Ainda em Credenciais, abra a aba "Webhooks" → "Configurar notificações" → assinatura "payment". Copie a "Chave secreta" (assinatura) e cole no campo "Segredo do webhook" abaixo.',
  'Salve. A URL do webhook para colar lá no Mercado Pago é mostrada nesta tela depois de conectar.',
];

const BASE_URL = 'https://api.mercadopago.com';

export function montarRequisicaoDeCobranca({ valorCentavos, descricao, referenciaExterna, urlRetorno, urlWebhook }) {
  return {
    url: `${BASE_URL}/checkout/preferences`,
    corpo: {
      items: [
        {
          title: descricao,
          quantity: 1,
          currency_id: 'BRL',
          unit_price: Math.round(valorCentavos) / 100,
        },
      ],
      external_reference: referenciaExterna,
      notification_url: urlWebhook,
      back_urls: { success: urlRetorno, failure: urlRetorno, pending: urlRetorno },
      auto_return: 'approved',
    },
  };
}

export async function criarCobranca({ chave, valorCentavos, descricao, referenciaExterna, urlRetorno, urlWebhook }, fetchImpl = fetch) {
  const { url, corpo } = montarRequisicaoDeCobranca({ valorCentavos, descricao, referenciaExterna, urlRetorno, urlWebhook });
  const resposta = await fetchImpl(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo),
  });
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) {
    throw new Error(`ERR_MERCADOPAGO_COBRANCA: ${dados?.message || `HTTP ${resposta.status}`}`);
  }
  return { checkoutUrl: dados.init_point, cobrancaIdExterna: String(dados.id) };
}

// O Mercado Pago manda `data.id` (o id do PAGAMENTO, não da preference) no
// corpo ou na query string, dependendo do tipo de notificação. Devolve
// `null` quando a notificação não é do tipo que nos interessa (ex.: teste
// de webhook do próprio painel) — `null` não é erro, é "não fez nada".
export function extrairIdCobranca(payload, query) {
  const tipo = payload?.type || query?.type || query?.topic;
  if (tipo && tipo !== 'payment') return null;
  return payload?.data?.id ? String(payload.data.id) : query?.['data.id'] ? String(query['data.id']) : null;
}

// A prova de verdade: busca o pagamento na API deles com a NOSSA chave.
// Nunca confiamos no valor/status que vem dentro da notificação em si.
export async function consultarCobranca({ chave, id }, fetchImpl = fetch) {
  const resposta = await fetchImpl(`${BASE_URL}/v1/payments/${id}`, {
    headers: { Authorization: `Bearer ${chave}` },
  });
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) {
    throw new Error(`ERR_MERCADOPAGO_CONSULTA: ${dados?.message || `HTTP ${resposta.status}`}`);
  }
  return {
    referenciaExterna: dados.external_reference || null,
    pago: dados.status === 'approved',
    valorCentavos: Math.round((dados.transaction_amount || 0) * 100),
  };
}
