// Adaptador Asaas — Cobranças (PIX/Boleto/Cartão).
//
// Documentação: https://docs.asaas.com/reference/criar-nova-cobranca
//
// Asaas não assina o webhook com HMAC — a autenticação é um token fixo que
// você escolhe no painel deles e que eles devolvem em todo POST de webhook
// no cabeçalho `asaas-access-token`. Por isso `consultarCobranca` (que busca
// de volta na API deles com a nossa chave real) é o que decide de verdade
// aqui, não a notificação em si.

export const idGateway = 'asaas';
export const nomeGateway = 'Asaas';

export const instrucoes = [
  'Crie uma conta em asaas.com (ou entre na que já tem) e conclua a aprovação da conta.',
  'No menu, vá em "Integrações" → "Chave de API" → gerar uma chave de produção. Cole no campo "Chave de API" abaixo.',
  'Ainda em Integrações, abra "Webhooks" → "Nova configuração de webhook". Em "Token de acesso" (Access Token), invente uma senha longa e cole ela TAMBÉM no campo "Segredo do webhook" abaixo — tem que ser a mesma nos dois lugares.',
  'Salve. A URL do webhook para colar lá no Asaas é mostrada nesta tela depois de conectar.',
];

const BASE_URL = 'https://api.asaas.com/v3';

// Asaas cobra com uma "cobrança avulsa" ligada a um cliente cadastrado —
// como não temos CPF/CNPJ do gestor aqui (não é o público final, é a nossa
// própria equipe), criamos um cliente mínimo (nome + e-mail) a cada
// recarga; Asaas deduplica pelo e-mail, então não acumula lixo.
export async function criarCobranca({ chave, valorCentavos, descricao, referenciaExterna, urlWebhook: _urlWebhook, nomeCliente, emailCliente }, fetchImpl = fetch) {
  const headers = { 'access-token': chave, 'Content-Type': 'application/json' };

  const respostaCliente = await fetchImpl(`${BASE_URL}/customers`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: nomeCliente, email: emailCliente }),
  });
  const dadosCliente = await respostaCliente.json().catch(() => ({}));
  if (!respostaCliente.ok) {
    throw new Error(`ERR_ASAAS_CLIENTE: ${dadosCliente?.errors?.[0]?.description || `HTTP ${respostaCliente.status}`}`);
  }

  const vencimento = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const resposta = await fetchImpl(`${BASE_URL}/payments`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      customer: dadosCliente.id,
      billingType: 'UNDEFINED', // deixa a pessoa escolher PIX/boleto/cartão na página deles
      value: Math.round(valorCentavos) / 100,
      dueDate: vencimento,
      description: descricao,
      externalReference: referenciaExterna,
    }),
  });
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) {
    throw new Error(`ERR_ASAAS_COBRANCA: ${dados?.errors?.[0]?.description || `HTTP ${resposta.status}`}`);
  }
  return { checkoutUrl: dados.invoiceUrl, cobrancaIdExterna: String(dados.id) };
}

export function extrairIdCobranca(payload) {
  return payload?.payment?.id ? String(payload.payment.id) : null;
}

export function tokenWebhookValido({ headers, segredoWebhook }) {
  const recebido = headers?.['asaas-access-token'] || headers?.['Asaas-Access-Token'];
  return Boolean(segredoWebhook) && recebido === segredoWebhook;
}

export async function consultarCobranca({ chave, id }, fetchImpl = fetch) {
  const resposta = await fetchImpl(`${BASE_URL}/payments/${id}`, {
    headers: { 'access-token': chave },
  });
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) {
    throw new Error(`ERR_ASAAS_CONSULTA: ${dados?.errors?.[0]?.description || `HTTP ${resposta.status}`}`);
  }
  return {
    referenciaExterna: dados.externalReference || null,
    pago: ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'].includes(dados.status),
    valorCentavos: Math.round((dados.value || 0) * 100),
  };
}
