import { test } from 'node:test';
import assert from 'node:assert';
import { montarRequisicaoDeTexto, chamarGraphApi } from '../whatsapp-cloud/enviar-texto.js';

test('montarRequisicaoDeTexto monta a URL e o corpo exatos da Graph API', () => {
  const { url, corpo } = montarRequisicaoDeTexto({
    phoneNumberId: '111222333',
    para: '5511999999999',
    corpo: 'Olá, tudo bem?',
  });

  assert.equal(url, 'https://graph.facebook.com/v20.0/111222333/messages');
  assert.deepEqual(corpo, {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: '5511999999999',
    type: 'text',
    text: { preview_url: false, body: 'Olá, tudo bem?' },
  });
});

test('chamarGraphApi manda Bearer token e devolve o id da mensagem enviada', async () => {
  let requisicaoCapturada;
  const fetchFalso = async (url, opcoes) => {
    requisicaoCapturada = { url, opcoes };
    return {
      ok: true,
      json: async () => ({ messages: [{ id: 'wamid.XYZ' }] }),
    };
  };

  const resposta = await chamarGraphApi(
    { phoneNumberId: '111222333', token: 'token-secreto', para: '5511999999999', corpo: 'Oi' },
    fetchFalso,
  );

  assert.equal(resposta.messages[0].id, 'wamid.XYZ');
  assert.equal(requisicaoCapturada.opcoes.headers.Authorization, 'Bearer token-secreto');
  assert.equal(requisicaoCapturada.opcoes.method, 'POST');
});

test('chamarGraphApi lança erro com a mensagem da Meta, sem vazar o token', async () => {
  const fetchFalso = async () => ({
    ok: false,
    status: 401,
    json: async () => ({ error: { message: 'Invalid OAuth access token' } }),
  });

  await assert.rejects(
    chamarGraphApi(
      { phoneNumberId: '111222333', token: 'token-secreto-nao-pode-vazar', para: '5511999999999', corpo: 'Oi' },
      fetchFalso,
    ),
    err => {
      assert.match(err.message, /Invalid OAuth access token/);
      assert.doesNotMatch(err.message, /token-secreto-nao-pode-vazar/);
      return true;
    },
  );
});

test('chamarGraphApi lança erro genérico quando a Meta não devolve corpo de erro', async () => {
  const fetchFalso = async () => ({
    ok: false,
    status: 500,
    json: async () => { throw new Error('corpo vazio'); },
  });

  await assert.rejects(
    chamarGraphApi(
      { phoneNumberId: '1', token: 't', para: '5511999999999', corpo: 'Oi' },
      fetchFalso,
    ),
    /HTTP 500/,
  );
});
