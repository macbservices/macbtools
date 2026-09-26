import { test } from 'node:test';
import assert from 'node:assert';
import {
  montarRequisicaoDeModelo,
  chamarGraphApiEnviarModelo,
  chamarGraphApiUploadDeMidia,
} from '../whatsapp-cloud/enviar-modelo.js';

test('montarRequisicaoDeModelo monta um modelo sem cabeçalho quando não há imagem', () => {
  const { url, corpo } = montarRequisicaoDeModelo({
    phoneNumberId: '111222333',
    para: '5511999999999',
    templateName: 'hello_world',
    templateLanguage: 'en_US',
  });

  assert.equal(url, 'https://graph.facebook.com/v20.0/111222333/messages');
  assert.deepEqual(corpo, {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: '5511999999999',
    type: 'template',
    template: { name: 'hello_world', language: { code: 'en_US' } },
  });
});

test('montarRequisicaoDeModelo inclui o componente de cabeçalho quando há imagem', () => {
  const { corpo } = montarRequisicaoDeModelo({
    phoneNumberId: '111222333',
    para: '5511999999999',
    templateName: 'mercadolivre',
    templateLanguage: 'pt_BR',
    headerImageId: 'media-id-123',
  });

  assert.deepEqual(corpo.template.components, [
    { type: 'header', parameters: [{ type: 'image', image: { id: 'media-id-123' } }] },
  ]);
});

test('montarRequisicaoDeModelo inclui o componente de corpo quando há variáveis', () => {
  const { corpo } = montarRequisicaoDeModelo({
    phoneNumberId: '111222333',
    para: '5511999999999',
    templateName: 'macbtools_confirmacao_pedido_v2',
    templateLanguage: 'pt_BR',
    bodyParams: ['Maria', '12345'],
  });

  assert.deepEqual(corpo.template.components, [
    {
      type: 'body',
      parameters: [
        { type: 'text', text: 'Maria' },
        { type: 'text', text: '12345' },
      ],
    },
  ]);
});

test('montarRequisicaoDeModelo inclui cabeçalho E corpo juntos, na ordem certa', () => {
  const { corpo } = montarRequisicaoDeModelo({
    phoneNumberId: '111222333',
    para: '5511999999999',
    templateName: 'macbtools',
    templateLanguage: 'pt_BR',
    headerImageId: 'media-id-999',
    bodyParams: ['Maria'],
  });

  assert.deepEqual(corpo.template.components, [
    { type: 'header', parameters: [{ type: 'image', image: { id: 'media-id-999' } }] },
    { type: 'body', parameters: [{ type: 'text', text: 'Maria' }] },
  ]);
});

test('montarRequisicaoDeModelo não inclui "components" quando não há cabeçalho nem variável', () => {
  const { corpo } = montarRequisicaoDeModelo({
    phoneNumberId: '111222333',
    para: '5511999999999',
    templateName: 'teste_criador_modelos',
    templateLanguage: 'pt_BR',
  });

  assert.equal(corpo.template.components, undefined);
});

test('chamarGraphApiEnviarModelo manda Bearer token e devolve o id da mensagem', async () => {
  let requisicaoCapturada;
  const fetchFalso = async (url, opcoes) => {
    requisicaoCapturada = { url, opcoes };
    return { ok: true, json: async () => ({ messages: [{ id: 'wamid.ABC' }] }) };
  };

  const resposta = await chamarGraphApiEnviarModelo(
    {
      phoneNumberId: '111222333',
      token: 'token-secreto',
      para: '5511999999999',
      templateName: 'hello_world',
      templateLanguage: 'en_US',
    },
    fetchFalso,
  );

  assert.equal(resposta.messages[0].id, 'wamid.ABC');
  assert.equal(requisicaoCapturada.opcoes.headers.Authorization, 'Bearer token-secreto');
});

test('chamarGraphApiEnviarModelo lança erro com a mensagem da Meta, sem vazar o token', async () => {
  const fetchFalso = async () => ({
    ok: false,
    status: 400,
    json: async () => ({ error: { message: 'Template name does not exist' } }),
  });

  await assert.rejects(
    chamarGraphApiEnviarModelo(
      {
        phoneNumberId: '1',
        token: 'token-nao-pode-vazar',
        para: '5511999999999',
        templateName: 'nao_existe',
        templateLanguage: 'pt_BR',
      },
      fetchFalso,
    ),
    err => {
      assert.match(err.message, /Template name does not exist/);
      assert.doesNotMatch(err.message, /token-nao-pode-vazar/);
      return true;
    },
  );
});

test('chamarGraphApiUploadDeMidia devolve o id do arquivo subido', async () => {
  let requisicaoCapturada;
  const fetchFalso = async (url, opcoes) => {
    requisicaoCapturada = { url, opcoes };
    return { ok: true, json: async () => ({ id: 'media-id-999' }) };
  };

  const id = await chamarGraphApiUploadDeMidia(
    {
      phoneNumberId: '111222333',
      token: 'token-secreto',
      bufferBase64: Buffer.from('fake-image-bytes').toString('base64'),
      mimeType: 'image/jpeg',
    },
    fetchFalso,
  );

  assert.equal(id, 'media-id-999');
  assert.equal(requisicaoCapturada.url, 'https://graph.facebook.com/v20.0/111222333/media');
  assert.equal(requisicaoCapturada.opcoes.headers.Authorization, 'Bearer token-secreto');
  // Content-Type não é setado à mão — o FormData define o boundary sozinho.
  assert.equal(requisicaoCapturada.opcoes.headers['Content-Type'], undefined);
});

test('chamarGraphApiUploadDeMidia lança erro quando a Meta não devolve id', async () => {
  const fetchFalso = async () => ({
    ok: true,
    json: async () => ({}),
  });

  await assert.rejects(
    chamarGraphApiUploadDeMidia(
      { phoneNumberId: '1', token: 't', bufferBase64: 'YQ==', mimeType: 'image/png' },
      fetchFalso,
    ),
    /ERR_CLOUDAPI_MEDIA_UPLOAD_FAILED/,
  );
});
