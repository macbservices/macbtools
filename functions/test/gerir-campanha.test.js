import { test } from 'node:test';
import assert from 'node:assert';
import { validarCampanha, modeloExigeImagemNoCabecalho } from '../campanhas/gerir-campanha.js';

const AGORA = new Date('2026-01-01T12:00:00Z').getTime();
const FUTURO = AGORA + 60 * 60 * 1000;

test('validarCampanha (texto): exige mensagem', () => {
  const erros = validarCampanha(
    { nome: 'Promoção', tipoDisparo: 'texto', mensagem: '', programadaParaMs: FUTURO },
    AGORA,
  );
  assert.deepEqual(erros, ['mensagem é obrigatória']);
});

test('validarCampanha (texto): passa com mensagem preenchida', () => {
  const erros = validarCampanha(
    { nome: 'Promoção', tipoDisparo: 'texto', mensagem: 'Oi!', programadaParaMs: FUTURO },
    AGORA,
  );
  assert.deepEqual(erros, []);
});

test('validarCampanha (modelo): exige templateName e templateLanguage, não mensagem', () => {
  const erros = validarCampanha(
    { nome: 'Promoção', tipoDisparo: 'modelo', programadaParaMs: FUTURO },
    AGORA,
  );
  assert.deepEqual(erros, ['modelo aprovado é obrigatório', 'idioma do modelo é obrigatório']);
});

test('validarCampanha (modelo): passa sem mensagem, com templateName/templateLanguage', () => {
  const erros = validarCampanha(
    {
      nome: 'Promoção',
      tipoDisparo: 'modelo',
      templateName: 'macbtools',
      templateLanguage: 'pt_BR',
      programadaParaMs: FUTURO,
    },
    AGORA,
  );
  assert.deepEqual(erros, []);
});

test('validarCampanha: rejeita tipo de disparo desconhecido', () => {
  const erros = validarCampanha(
    { nome: 'Promoção', tipoDisparo: 'sms', programadaParaMs: FUTURO },
    AGORA,
  );
  assert.ok(erros.some(e => e.includes('tipo de disparo')));
});

test('validarCampanha: data de disparo no passado é rejeitada', () => {
  const erros = validarCampanha(
    { nome: 'Promoção', tipoDisparo: 'texto', mensagem: 'Oi', programadaParaMs: AGORA - 1000 },
    AGORA,
  );
  assert.ok(erros.includes('data de disparo precisa ser no futuro'));
});

const MODELOS_DA_META = [
  {
    name: 'hello_world',
    language: 'en_US',
    components: [{ type: 'HEADER', format: 'TEXT', text: 'Hello World' }, { type: 'BODY', text: '...' }],
  },
  {
    name: 'mercadolivre',
    language: 'pt_BR',
    components: [{ type: 'HEADER', format: 'IMAGE' }, { type: 'BODY', text: '...' }],
  },
  {
    name: 'teste_criador_modelos',
    language: 'pt_BR',
    components: [{ type: 'BODY', text: '...' }],
  },
];

test('modeloExigeImagemNoCabecalho: true quando o cabeçalho é IMAGE', () => {
  assert.equal(modeloExigeImagemNoCabecalho(MODELOS_DA_META, 'mercadolivre', 'pt_BR'), true);
});

test('modeloExigeImagemNoCabecalho: false quando o cabeçalho é TEXT', () => {
  assert.equal(modeloExigeImagemNoCabecalho(MODELOS_DA_META, 'hello_world', 'en_US'), false);
});

test('modeloExigeImagemNoCabecalho: false quando não há cabeçalho nenhum', () => {
  assert.equal(modeloExigeImagemNoCabecalho(MODELOS_DA_META, 'teste_criador_modelos', 'pt_BR'), false);
});

test('modeloExigeImagemNoCabecalho: null quando o modelo não é achado na lista', () => {
  assert.equal(modeloExigeImagemNoCabecalho(MODELOS_DA_META, 'nao_existe', 'pt_BR'), null);
});
