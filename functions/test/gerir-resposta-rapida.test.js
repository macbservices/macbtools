import { test } from 'node:test';
import assert from 'node:assert';
import { validarRespostaRapida } from '../respostas-rapidas/gerir-resposta-rapida.js';

test('validarRespostaRapida aceita atalho e mensagem válidos', () => {
  assert.deepEqual(
    validarRespostaRapida({ atalho: '/bomdia', mensagem: 'Bom dia! Como posso ajudar?' }),
    [],
  );
});

test('validarRespostaRapida acusa atalho vazio', () => {
  assert.deepEqual(validarRespostaRapida({ atalho: '', mensagem: 'oi' }), ['atalho é obrigatório']);
});

test('validarRespostaRapida acusa atalho com espaço (não dá pra digitar como comando)', () => {
  assert.deepEqual(validarRespostaRapida({ atalho: '/bom dia', mensagem: 'oi' }), [
    'atalho não pode ter espaço',
  ]);
});

test('validarRespostaRapida acusa mensagem vazia', () => {
  assert.deepEqual(validarRespostaRapida({ atalho: '/oi', mensagem: '  ' }), [
    'mensagem é obrigatória',
  ]);
});
