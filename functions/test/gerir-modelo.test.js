import { test } from 'node:test';
import assert from 'node:assert';
import {
  normalizarNomeDeModelo,
  contarVariaveis,
  contarVariaveisDoModeloAprovado,
  validarModelo,
  montarRequisicaoDeModelo,
  chamarGraphApiCriarModelo,
  chamarGraphApiListarModelos,
} from '../whatsapp-cloud/gerir-modelo.js';

test('normalizarNomeDeModelo converte pra minúsculas, tira acento e troca espaço/símbolo por "_"', () => {
  assert.equal(normalizarNomeDeModelo('Confirmação de Pedido'), 'confirmacao_de_pedido');
  assert.equal(normalizarNomeDeModelo('  Promoção-Black Friday!  '), 'promocao_black_friday');
});

test('normalizarNomeDeModelo devolve vazio pra entrada vazia/só símbolo (não quebra)', () => {
  assert.equal(normalizarNomeDeModelo(''), '');
  assert.equal(normalizarNomeDeModelo('!!!'), '');
  assert.equal(normalizarNomeDeModelo(undefined), '');
});

test('contarVariaveis conta {{1}}, {{2}}... únicas no corpo', () => {
  assert.equal(contarVariaveis('Olá {{1}}, seu pedido {{2}} chegou'), 2);
  assert.equal(contarVariaveis('Sem variável nenhuma'), 0);
  assert.equal(contarVariaveis('{{1}} repetida {{1}} de novo'), 1);
  assert.equal(contarVariaveis(''), 0);
});

const MODELOS_APROVADOS = [
  {
    name: 'macbtools_confirmacao_pedido_v2',
    language: 'pt_BR',
    components: [{ type: 'BODY', text: 'Olá {{1}}, seu pedido {{2}} foi confirmado.' }],
  },
  {
    name: 'hello_world',
    language: 'en_US',
    components: [
      { type: 'HEADER', format: 'TEXT', text: 'Hello World' },
      { type: 'BODY', text: 'Welcome and congratulations!!' },
    ],
  },
];

test('contarVariaveisDoModeloAprovado conta as variáveis do BODY de um modelo já aprovado', () => {
  assert.equal(contarVariaveisDoModeloAprovado(MODELOS_APROVADOS, 'macbtools_confirmacao_pedido_v2', 'pt_BR'), 2);
});

test('contarVariaveisDoModeloAprovado devolve 0 quando o BODY não tem variável', () => {
  assert.equal(contarVariaveisDoModeloAprovado(MODELOS_APROVADOS, 'hello_world', 'en_US'), 0);
});

test('contarVariaveisDoModeloAprovado devolve null quando o modelo não é achado na lista', () => {
  assert.equal(contarVariaveisDoModeloAprovado(MODELOS_APROVADOS, 'nao_existe', 'pt_BR'), null);
});

test('validarModelo aceita categoria/idioma/corpo válidos sem variável', () => {
  assert.deepEqual(
    validarModelo({ nome: 'Confirmação', idioma: 'pt_BR', categoria: 'UTILITY', corpo: 'Pedido confirmado.' }),
    [],
  );
});

test('validarModelo aceita corpo com variável QUANDO vem exemplo pra cada uma (a Meta exige isso)', () => {
  assert.deepEqual(
    validarModelo({
      nome: 'Confirmação',
      idioma: 'pt_BR',
      categoria: 'UTILITY',
      corpo: 'Olá {{1}}, pedido {{2}}',
      exemplo: ['Maria', '12345'],
    }),
    [],
  );
});

// Achado testando contra a Graph API real: a Meta REJEITA automaticamente
// (INVALID_FORMAT) um modelo com variável sem exemplo — por isso isto é
// validado aqui, não só descoberto depois de submeter.
test('validarModelo acusa variável no corpo sem exemplo suficiente', () => {
  assert.deepEqual(
    validarModelo({ nome: 'x', idioma: 'pt_BR', categoria: 'UTILITY', corpo: 'Olá {{1}}, pedido {{2}}' }),
    ['corpo usa 2 variável(is) ({{1}}, {{2}}...) — preencha um exemplo pra cada uma (a Meta rejeita sem isso)'],
  );
  assert.deepEqual(
    validarModelo({
      nome: 'x',
      idioma: 'pt_BR',
      categoria: 'UTILITY',
      corpo: 'Olá {{1}}, pedido {{2}}',
      exemplo: ['Maria'],
    }),
    ['corpo usa 2 variável(is) ({{1}}, {{2}}...) — preencha um exemplo pra cada uma (a Meta rejeita sem isso)'],
  );
});

test('validarModelo acusa nome vazio (depois de normalizado), idioma/categoria/corpo ausentes', () => {
  assert.deepEqual(validarModelo({ nome: '!!!', idioma: '', categoria: '', corpo: '' }), [
    'nome é obrigatório',
    'idioma é obrigatório (ex.: pt_BR)',
    'categoria precisa ser uma de: MARKETING, UTILITY, AUTHENTICATION',
    'corpo é obrigatório',
  ]);
});

test('validarModelo acusa categoria fora da lista aceita pela Meta', () => {
  assert.deepEqual(
    validarModelo({ nome: 'x', idioma: 'pt_BR', categoria: 'PROMO', corpo: 'y' }),
    ['categoria precisa ser uma de: MARKETING, UTILITY, AUTHENTICATION'],
  );
});

test('montarRequisicaoDeModelo monta a URL e o corpo exatos da Graph API, com o nome já normalizado', () => {
  const { url, corpo } = montarRequisicaoDeModelo({
    wabaId: '1406363887843896',
    nome: 'Confirmação de Pedido',
    idioma: 'pt_BR',
    categoria: 'UTILITY',
    corpo: 'Olá {{1}}, seu pedido {{2}} foi confirmado.',
  });

  assert.equal(url, 'https://graph.facebook.com/v20.0/1406363887843896/message_templates');
  assert.deepEqual(corpo, {
    name: 'confirmacao_de_pedido',
    language: 'pt_BR',
    category: 'UTILITY',
    components: [{ type: 'BODY', text: 'Olá {{1}}, seu pedido {{2}} foi confirmado.' }],
  });
});

test('montarRequisicaoDeModelo inclui example.body_text quando o corpo tem variável e exemplo foi passado', () => {
  const { corpo } = montarRequisicaoDeModelo({
    wabaId: '1406363887843896',
    nome: 'Confirmação de Pedido',
    idioma: 'pt_BR',
    categoria: 'UTILITY',
    corpo: 'Olá {{1}}, seu pedido {{2}} foi confirmado.',
    exemplo: ['Maria', '12345'],
  });

  assert.deepEqual(corpo.components, [
    {
      type: 'BODY',
      text: 'Olá {{1}}, seu pedido {{2}} foi confirmado.',
      example: { body_text: [['Maria', '12345']] },
    },
  ]);
});

test('montarRequisicaoDeModelo NÃO inclui example quando o corpo não tem variável, mesmo se exemplo vier preenchido por engano', () => {
  const { corpo } = montarRequisicaoDeModelo({
    wabaId: '999',
    nome: 'x',
    idioma: 'pt_BR',
    categoria: 'UTILITY',
    corpo: 'Sem variável nenhuma.',
    exemplo: ['isso aqui não devia aparecer'],
  });

  assert.deepEqual(corpo.components, [{ type: 'BODY', text: 'Sem variável nenhuma.' }]);
});

test('chamarGraphApiCriarModelo manda Bearer token e devolve id/status devolvidos pela Meta', async () => {
  let requisicaoCapturada;
  const fetchFalso = async (url, opcoes) => {
    requisicaoCapturada = { url, opcoes };
    return { ok: true, json: async () => ({ id: '123456', status: 'PENDING', category: 'UTILITY' }) };
  };

  const resposta = await chamarGraphApiCriarModelo(
    { wabaId: '999', token: 'token-secreto', nome: 'x', idioma: 'pt_BR', categoria: 'UTILITY', corpo: 'y' },
    fetchFalso,
  );

  assert.equal(resposta.id, '123456');
  assert.equal(resposta.status, 'PENDING');
  assert.equal(requisicaoCapturada.opcoes.headers.Authorization, 'Bearer token-secreto');
  assert.equal(requisicaoCapturada.opcoes.method, 'POST');
});

test('chamarGraphApiCriarModelo lança erro com a mensagem da Meta, sem vazar o token', async () => {
  const fetchFalso = async () => ({
    ok: false,
    status: 400,
    json: async () => ({ error: { message: 'Template name already exists' } }),
  });

  await assert.rejects(
    chamarGraphApiCriarModelo(
      { wabaId: '999', token: 'token-secreto-nao-pode-vazar', nome: 'x', idioma: 'pt_BR', categoria: 'UTILITY', corpo: 'y' },
      fetchFalso,
    ),
    err => {
      assert.match(err.message, /Template name already exists/);
      assert.doesNotMatch(err.message, /token-secreto-nao-pode-vazar/);
      return true;
    },
  );
});

test('chamarGraphApiListarModelos devolve a lista de modelos (campo "data" da Meta)', async () => {
  const fetchFalso = async () => ({
    ok: true,
    json: async () => ({ data: [{ name: 'confirmacao_pedido', status: 'APPROVED', category: 'UTILITY' }] }),
  });

  const modelos = await chamarGraphApiListarModelos({ wabaId: '999', token: 't' }, fetchFalso);
  assert.equal(modelos.length, 1);
  assert.equal(modelos[0].status, 'APPROVED');
});

test('chamarGraphApiListarModelos lança erro com a mensagem da Meta quando a chamada falha', async () => {
  const fetchFalso = async () => ({
    ok: false,
    status: 401,
    json: async () => ({ error: { message: 'Invalid OAuth access token' } }),
  });

  await assert.rejects(
    chamarGraphApiListarModelos({ wabaId: '999', token: 't' }, fetchFalso),
    /Invalid OAuth access token/,
  );
});
