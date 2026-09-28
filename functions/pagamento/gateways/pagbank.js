// Adaptador PagBank/PagSeguro — Orders API (checkout PIX/cartão/boleto).
//
// Documentação: https://developer.pagbank.com.br/reference/criar-pedido
//
// PagBank não assina o webhook — a notificação é só "algo mudou nesse
// pedido, vá conferir". `consultarCobranca` é o único lugar que decide se
// foi pago de verdade, buscando o pedido de volta com a nossa chave.

export const idGateway = 'pagbank';
export const nomeGateway = 'PagBank (PagSeguro)';

export const instrucoes = [
  'Crie uma conta em pagbank.com.br (ou entre na que já tem).',
  'No painel, vá em "Vender online" → "Integrações" → "Chaves de API" → gere um token de produção. Cole no campo "Chave de API" abaixo.',
  'Este gateway não usa "segredo do webhook" — pode deixar esse campo em branco.',
  'Salve. A URL do webhook para colar lá no PagBank é mostrada nesta tela depois de conectar.',
];

const BASE_URL = 'https://api.pagseguro.com';

export async function criarCobranca({ chave, valorCentavos, descricao, referenciaExterna, urlWebhook }, fetchImpl = fetch) {
  const resposta = await fetchImpl(`${BASE_URL}/orders`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      reference_id: referenciaExterna,
      items: [{ name: descricao, quantity: 1, unit_amount: Math.round(valorCentavos) }],
      notification_urls: [urlWebhook],
      qr_codes: [{ amount: { value: Math.round(valorCentavos) } }],
    }),
  });
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) {
    throw new Error(`ERR_PAGBANK_COBRANCA: ${dados?.error_messages?.[0]?.description || `HTTP ${resposta.status}`}`);
  }
  // PagBank devolve links[]; o de "PAY" é a página de pagamento hospedada.
  const linkPagamento = (dados.links || []).find(l => l.rel === 'PAY');
  return { checkoutUrl: linkPagamento?.href || null, cobrancaIdExterna: String(dados.id) };
}

export function extrairIdCobranca(payload) {
  return payload?.id ? String(payload.id) : null;
}

export async function consultarCobranca({ chave, id }, fetchImpl = fetch) {
  const resposta = await fetchImpl(`${BASE_URL}/orders/${id}`, {
    headers: { Authorization: `Bearer ${chave}` },
  });
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) {
    throw new Error(`ERR_PAGBANK_CONSULTA: ${dados?.error_messages?.[0]?.description || `HTTP ${resposta.status}`}`);
  }
  const cobrancaPaga = (dados.charges || []).some(c => c.status === 'PAID');
  const valorPago = (dados.charges || []).find(c => c.status === 'PAID')?.amount?.value || 0;
  return {
    referenciaExterna: dados.reference_id || null,
    pago: cobrancaPaga,
    valorCentavos: Math.round(valorPago),
  };
}
