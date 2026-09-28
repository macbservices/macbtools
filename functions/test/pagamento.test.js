import { test } from 'node:test';
import assert from 'node:assert';
import { disparosJaFeitosHoje, quantosEnviosPermitidos } from '../campanhas/pipeline.js';
import { criarCobranca as criarCobrancaMP, extrairIdCobranca as extrairIdMP, consultarCobranca as consultarMP } from '../pagamento/gateways/mercadopago.js';
import { tokenWebhookValido, extrairIdCobranca as extrairIdAsaas } from '../pagamento/gateways/asaas.js';
import { assinaturaValida, extrairIdCobranca as extrairIdStripe } from '../pagamento/gateways/stripe.js';
import {
  parseCredenciais,
  autenticar,
  criarCobranca as criarCobrancaEfi,
  consultarCobranca as consultarEfi,
  extrairIdCobranca as extrairIdEfi,
} from '../pagamento/gateways/efi.js';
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

// ---------- adaptador Efí Bank (PIX + certificado) ----------

const CRED_EFI_VALIDAS = JSON.stringify({
  clientId: 'Client_Id_teste',
  clientSecret: 'Client_Secret_teste',
  certificado: Buffer.from('conteudo-falso-do-p12').toString('base64'),
  senhaCertificado: '',
  chavePix: 'gestor@empresa.com',
  ambiente: 'homologacao',
});

test('efi: parseCredenciais lê o JSON salvo no cofre', () => {
  const cred = parseCredenciais(CRED_EFI_VALIDAS);
  assert.equal(cred.clientId, 'Client_Id_teste');
  assert.equal(cred.ambiente, 'homologacao');
});

test('efi: parseCredenciais recusa JSON incompleto (faltando chavePix, por exemplo)', () => {
  const incompleto = JSON.stringify({ clientId: 'x', clientSecret: 'y', certificado: 'z', ambiente: 'homologacao' });
  assert.throws(() => parseCredenciais(incompleto), /incompletas|corrompidas/);
});

test('efi: parseCredenciais recusa string que não é JSON', () => {
  assert.throws(() => parseCredenciais('isto-nao-e-json'), /incompletas|corrompidas/);
});

test('efi: autenticar manda Basic client_id:client_secret e o certificado (pfx), usa a URL de homologação', async () => {
  let chamada;
  const transporteFalso = async opcoes => {
    chamada = opcoes;
    return { ok: true, status: 200, json: async () => ({ access_token: 'token-123' }) };
  };
  const cred = parseCredenciais(CRED_EFI_VALIDAS);
  const { accessToken } = await autenticar(cred, transporteFalso);

  assert.equal(accessToken, 'token-123');
  assert.equal(chamada.url, 'https://pix-h.api.efipay.com.br/oauth/token');
  assert.equal(chamada.method, 'POST');
  assert.equal(
    chamada.headers.Authorization,
    `Basic ${Buffer.from('Client_Id_teste:Client_Secret_teste').toString('base64')}`,
  );
  assert.ok(Buffer.isBuffer(chamada.pfx));
});

test('efi: autenticar usa a URL de produção quando o ambiente é produção', async () => {
  let urlChamada;
  const transporteFalso = async opcoes => {
    urlChamada = opcoes.url;
    return { ok: true, status: 200, json: async () => ({ access_token: 't' }) };
  };
  const cred = parseCredenciais(CRED_EFI_VALIDAS.replace('homologacao', 'producao'));
  await autenticar(cred, transporteFalso);
  assert.equal(urlChamada, 'https://pix.api.efipay.com.br/oauth/token');
});

test('efi: autenticar lança com a mensagem da Efí quando o login falha', async () => {
  const transporteFalso = async () => ({
    ok: false,
    status: 401,
    json: async () => ({ error_description: 'client credentials inválidas' }),
  });
  await assert.rejects(
    autenticar(parseCredenciais(CRED_EFI_VALIDAS), transporteFalso),
    /client credentials inválidas/,
  );
});

test('efi: criarCobranca monta a cobrança Pix (valor em reais, chave Pix) e devolve QR Code + copia-e-cola', async () => {
  const chamadas = [];
  const transporteFalso = async opcoes => {
    chamadas.push(opcoes);
    if (opcoes.url.endsWith('/oauth/token')) {
      return { ok: true, status: 200, json: async () => ({ access_token: 'token-abc' }) };
    }
    if (opcoes.url.endsWith('/v2/cob')) {
      return { ok: true, status: 200, json: async () => ({ txid: 'TXID123', loc: { id: 555 } }) };
    }
    if (opcoes.url.endsWith('/v2/loc/555/qrcode')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ qrcode: '000201...copia-e-cola', imagemQrcode: 'data:image/png;base64,AAAA' }),
      };
    }
    throw new Error(`URL inesperada nesta chamada falsa: ${opcoes.url}`);
  };

  const r = await criarCobrancaEfi(
    { chave: CRED_EFI_VALIDAS, valorCentavos: 2500, descricao: 'Recarga — Fulano', referenciaExterna: 'recarga-9' },
    transporteFalso,
  );

  assert.equal(r.cobrancaIdExterna, 'TXID123');
  assert.equal(r.pixCopiaECola, '000201...copia-e-cola');
  assert.equal(r.qrCodeImagem, 'data:image/png;base64,AAAA');

  const chamadaCob = chamadas.find(c => c.url.endsWith('/v2/cob'));
  const corpo = JSON.parse(chamadaCob.corpo);
  assert.equal(corpo.valor.original, '25.00'); // 2500 centavos = R$25,00
  assert.equal(corpo.chave, 'gestor@empresa.com');
  assert.deepEqual(corpo.infoAdicionais, [{ nome: 'referencia', valor: 'recarga-9' }]);
});

test('efi: criarCobranca lança com a mensagem da Efí quando a cobrança é recusada', async () => {
  const transporteFalso = async opcoes => {
    if (opcoes.url.endsWith('/oauth/token')) {
      return { ok: true, status: 200, json: async () => ({ access_token: 't' }) };
    }
    return { ok: false, status: 400, json: async () => ({ mensagem: 'Chave Pix inválida' }) };
  };
  await assert.rejects(
    criarCobrancaEfi(
      { chave: CRED_EFI_VALIDAS, valorCentavos: 1000, descricao: 'x', referenciaExterna: 'r1' },
      transporteFalso,
    ),
    /Chave Pix inválida/,
  );
});

test('efi: extrairIdCobranca lê o txid do primeiro pagamento do webhook', () => {
  assert.equal(extrairIdEfi({ pix: [{ txid: 'TXID123', valor: '25.00' }] }), 'TXID123');
  assert.equal(extrairIdEfi({ pix: [] }), null);
  assert.equal(extrairIdEfi({}), null);
});

test('efi: consultarCobranca nunca confia no webhook — busca a cobrança de volta com a nossa credencial', async () => {
  const transporteFalso = async opcoes => {
    if (opcoes.url.endsWith('/oauth/token')) {
      return { ok: true, status: 200, json: async () => ({ access_token: 't' }) };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        status: 'CONCLUIDA',
        valor: { original: '25.00' },
        infoAdicionais: [{ nome: 'referencia', valor: 'recarga-9' }],
      }),
    };
  };
  const r = await consultarEfi({ chave: CRED_EFI_VALIDAS, id: 'TXID123' }, transporteFalso);
  assert.equal(r.pago, true);
  assert.equal(r.referenciaExterna, 'recarga-9');
  assert.equal(r.valorCentavos, 2500);
});

test('efi: consultarCobranca devolve pago=false pra qualquer status que não seja CONCLUIDA', async () => {
  const transporteFalso = async opcoes => {
    if (opcoes.url.endsWith('/oauth/token')) {
      return { ok: true, status: 200, json: async () => ({ access_token: 't' }) };
    }
    return { ok: true, status: 200, json: async () => ({ status: 'ATIVA', valor: { original: '25.00' } }) };
  };
  const r = await consultarEfi({ chave: CRED_EFI_VALIDAS, id: 'TXID123' }, transporteFalso);
  assert.equal(r.pago, false);
});
