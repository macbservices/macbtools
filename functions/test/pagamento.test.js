import { test } from 'node:test';
import assert from 'node:assert';
import { disparosJaFeitosHoje, quantosEnviosPermitidos } from '../campanhas/pipeline.js';
import { criarCobranca as criarCobrancaMP, extrairIdCobranca as extrairIdMP, consultarCobranca as consultarMP } from '../pagamento/gateways/mercadopago.js';
import { tokenWebhookValido, extrairIdCobranca as extrairIdAsaas } from '../pagamento/gateways/asaas.js';
import { assinaturaValida, extrairIdCobranca as extrairIdStripe } from '../pagamento/gateways/stripe.js';
import { createHmac } from 'node:crypto';

// ---------- cota do gestor (pipeline.js) ----------

test('disparosJaFeitosHoje devolve 0 quando a data gravada não é hoje', () => {
  assert.equal(disparosJaFeitosHoje({ disparosHojeData: '2026-09-01', disparosHojeContagem: 40 }, '2026-09-27'), 0);
});

test('disparosJaFeitosHoje devolve a contagem gravada quando a data bate', () => {
  assert.equal(disparosJaFeitosHoje({ disparosHojeData: '2026-09-27', disparosHojeContagem: 12 }, '2026-09-27'), 12);
});

test('quantosEnviosPermitidos: sem preço configurado, dispara sem restrição (opt-in)', () => {
  const r = quantosEnviosPermitidos({ gestor: { papel: 'gestor', saldoCentavos: 0 }, tamanhoDoLote: 30, hojeISO: '2026-09-27' });
  assert.deepEqual(r, { permitidos: 30, motivoBloqueio: null });
});

test('quantosEnviosPermitidos: admin nunca é restringido, mesmo com preço configurado', () => {
  const r = quantosEnviosPermitidos({
    gestor: { papel: 'admin', precoPorDisparoCentavos: 10, saldoCentavos: 0 },
    tamanhoDoLote: 30,
    hojeISO: '2026-09-27',
  });
  assert.deepEqual(r, { permitidos: 30, motivoBloqueio: null });
});

test('quantosEnviosPermitidos: bloqueia por saldo insuficiente', () => {
  const r = quantosEnviosPermitidos({
    gestor: { papel: 'gestor', precoPorDisparoCentavos: 10, saldoCentavos: 5 },
    tamanhoDoLote: 30,
    hojeISO: '2026-09-27',
  });
  assert.deepEqual(r, { permitidos: 0, motivoBloqueio: 'saldo insuficiente' });
});

test('quantosEnviosPermitidos: bloqueia por limite diário já atingido', () => {
  const r = quantosEnviosPermitidos({
    gestor: {
      papel: 'gestor',
      precoPorDisparoCentavos: 10,
      saldoCentavos: 100000,
      limiteDisparosDia: 50,
      disparosHojeData: '2026-09-27',
      disparosHojeContagem: 50,
    },
    tamanhoDoLote: 30,
    hojeISO: '2026-09-27',
  });
  assert.deepEqual(r, { permitidos: 0, motivoBloqueio: 'limite diário de disparos atingido' });
});

test('quantosEnviosPermitidos: limite diário reseta num dia novo, mesmo com contagem alta ontem', () => {
  const r = quantosEnviosPermitidos({
    gestor: {
      papel: 'gestor',
      precoPorDisparoCentavos: 10,
      saldoCentavos: 100000,
      limiteDisparosDia: 50,
      disparosHojeData: '2026-09-26',
      disparosHojeContagem: 50,
    },
    tamanhoDoLote: 30,
    hojeISO: '2026-09-27',
  });
  assert.deepEqual(r, { permitidos: 30, motivoBloqueio: null });
});

test('quantosEnviosPermitidos: usa o menor teto entre saldo, limite diário e tamanho do lote', () => {
  const r = quantosEnviosPermitidos({
    gestor: {
      papel: 'gestor',
      precoPorDisparoCentavos: 100, // R$1,00 por disparo
      saldoCentavos: 500, // dá pra 5
      limiteDisparosDia: 3, // mas só restam 3 hoje
      disparosHojeData: '2026-09-27',
      disparosHojeContagem: 0,
    },
    tamanhoDoLote: 30,
    hojeISO: '2026-09-27',
  });
  assert.deepEqual(r, { permitidos: 3, motivoBloqueio: null });
});

// ---------- adaptador Mercado Pago ----------

test('mercadopago: criarCobranca manda Bearer token e devolve init_point/id', async () => {
  let requisicaoCapturada;
  const fetchFalso = async (url, opcoes) => {
    requisicaoCapturada = { url, opcoes };
    return { ok: true, json: async () => ({ id: 999, init_point: 'https://mp.example/checkout/999' }) };
  };

  const r = await criarCobrancaMP(
    { chave: 'APP_USR-token', valorCentavos: 5000, descricao: 'Recarga', referenciaExterna: 'recarga-1', urlRetorno: 'https://x', urlWebhook: 'https://y' },
    fetchFalso,
  );

  assert.equal(r.checkoutUrl, 'https://mp.example/checkout/999');
  assert.equal(r.cobrancaIdExterna, '999');
  assert.equal(requisicaoCapturada.opcoes.headers.Authorization, 'Bearer APP_USR-token');
  const corpo = JSON.parse(requisicaoCapturada.opcoes.body);
  assert.equal(corpo.items[0].unit_price, 50); // 5000 centavos = R$50,00
  assert.equal(corpo.external_reference, 'recarga-1');
});

test('mercadopago: extrairIdCobranca ignora notificação que não é de pagamento', () => {
  assert.equal(extrairIdMP({ type: 'merchant_order', data: { id: 1 } }), null);
});

test('mercadopago: extrairIdCobranca lê data.id de uma notificação de pagamento', () => {
  assert.equal(extrairIdMP({ type: 'payment', data: { id: 123 } }), '123');
});

test('mercadopago: consultarCobranca nunca confia no que veio do webhook — busca de volta na API', async () => {
  const fetchFalso = async () => ({
    ok: true,
    json: async () => ({ status: 'approved', external_reference: 'recarga-1', transaction_amount: 50 }),
  });
  const r = await consultarMP({ chave: 'x', id: '123' }, fetchFalso);
  assert.equal(r.pago, true);
  assert.equal(r.referenciaExterna, 'recarga-1');
  assert.equal(r.valorCentavos, 5000);
});

test('mercadopago: consultarCobranca devolve pago=false para status diferente de approved', async () => {
  const fetchFalso = async () => ({ ok: true, json: async () => ({ status: 'pending' }) });
  const r = await consultarMP({ chave: 'x', id: '123' }, fetchFalso);
  assert.equal(r.pago, false);
});

// ---------- adaptador Asaas ----------

test('asaas: tokenWebhookValido aceita só quando o cabeçalho bate com o segredo salvo', () => {
  assert.equal(tokenWebhookValido({ headers: { 'asaas-access-token': 'segredo-certo' }, segredoWebhook: 'segredo-certo' }), true);
  assert.equal(tokenWebhookValido({ headers: { 'asaas-access-token': 'errado' }, segredoWebhook: 'segredo-certo' }), false);
  assert.equal(tokenWebhookValido({ headers: {}, segredoWebhook: 'segredo-certo' }), false);
});

test('asaas: extrairIdCobranca lê payment.id do corpo do webhook', () => {
  assert.equal(extrairIdAsaas({ payment: { id: 'pay_123' } }), 'pay_123');
  assert.equal(extrairIdAsaas({}), null);
});

// ---------- adaptador Stripe ----------

function assinarComoStripe(corpoCru, segredo, timestamp = Math.floor(Date.now() / 1000)) {
  const assinatura = createHmac('sha256', segredo).update(`${timestamp}.${corpoCru}`).digest('hex');
  return `t=${timestamp},v1=${assinatura}`;
}

test('stripe: assinaturaValida aceita uma assinatura calculada corretamente', () => {
  const corpoCru = JSON.stringify({ type: 'checkout.session.completed' });
  const cabecalho = assinarComoStripe(corpoCru, 'whsec_teste');
  assert.equal(assinaturaValida({ corpoCru, cabecalho, segredoWebhook: 'whsec_teste' }), true);
});

test('stripe: assinaturaValida rejeita corpo alterado depois de assinado (a proteção real)', () => {
  const cabecalho = assinarComoStripe('{"a":1}', 'whsec_teste');
  assert.equal(assinaturaValida({ corpoCru: '{"a":2}', cabecalho, segredoWebhook: 'whsec_teste' }), false);
});

test('stripe: assinaturaValida rejeita segredo errado', () => {
  const corpoCru = '{"a":1}';
  const cabecalho = assinarComoStripe(corpoCru, 'whsec_correto');
  assert.equal(assinaturaValida({ corpoCru, cabecalho, segredoWebhook: 'whsec_diferente' }), false);
});

test('stripe: assinaturaValida rejeita timestamp velho (proteção contra replay)', () => {
  const corpoCru = '{"a":1}';
  const dezMinutosAtras = Math.floor(Date.now() / 1000) - 10 * 60;
  const cabecalho = assinarComoStripe(corpoCru, 'whsec_teste', dezMinutosAtras);
  assert.equal(assinaturaValida({ corpoCru, cabecalho, segredoWebhook: 'whsec_teste' }), false);
});

test('stripe: assinaturaValida rejeita cabeçalho ausente ou malformado', () => {
  assert.equal(assinaturaValida({ corpoCru: '{}', cabecalho: undefined, segredoWebhook: 'x' }), false);
  assert.equal(assinaturaValida({ corpoCru: '{}', cabecalho: 'lixo-sem-formato', segredoWebhook: 'x' }), false);
});

test('stripe: extrairIdCobranca só reage a checkout.session.completed', () => {
  assert.equal(extrairIdStripe({ type: 'payment_intent.created', data: { object: { id: 'cs_1' } } }), null);
  assert.equal(extrairIdStripe({ type: 'checkout.session.completed', data: { object: { id: 'cs_1' } } }), 'cs_1');
});
