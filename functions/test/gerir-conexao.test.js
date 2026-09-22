import { test } from 'node:test';
import assert from 'node:assert';
import { validarCamposCloudApi } from '../conexoes/gerir-conexao.js';

const CONEXAO_VALIDA = {
  nome: 'Suporte',
  cloudApiPhoneNumberId: '111',
  cloudApiWabaId: '222',
  cloudApiVerifyToken: 'verify-abc',
  cloudApiToken: 'token-abc',
  cloudApiAppSecret: 'app-secret-abc',
};

test('validarCamposCloudApi aceita quando todos os campos obrigatórios estão presentes', () => {
  assert.deepEqual(validarCamposCloudApi(CONEXAO_VALIDA), []);
});

test('validarCamposCloudApi acusa cada campo obrigatório ausente', () => {
  for (const campo of Object.keys(CONEXAO_VALIDA)) {
    const incompleta = { ...CONEXAO_VALIDA, [campo]: undefined };
    assert.ok(
      validarCamposCloudApi(incompleta).includes(campo),
      `deveria acusar ${campo} faltando`,
    );
  }
});

test('validarCamposCloudApi acusa o App Secret faltando (é o campo novo da Fase 1)', () => {
  const semAppSecret = { ...CONEXAO_VALIDA, cloudApiAppSecret: '' };
  assert.deepEqual(validarCamposCloudApi(semAppSecret), ['cloudApiAppSecret']);
});
