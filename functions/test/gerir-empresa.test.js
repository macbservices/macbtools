import { test } from 'node:test';
import assert from 'node:assert';
import { validarNomeDeEmpresa } from '../equipe/gerir-empresa.js';

test('validarNomeDeEmpresa aceita nome preenchido', () => {
  assert.deepEqual(validarNomeDeEmpresa('Empresa Cliente'), []);
});

test('validarNomeDeEmpresa acusa nome vazio ou só espaços', () => {
  assert.deepEqual(validarNomeDeEmpresa(''), ['nome é obrigatório']);
  assert.deepEqual(validarNomeDeEmpresa('   '), ['nome é obrigatório']);
  assert.deepEqual(validarNomeDeEmpresa(undefined), ['nome é obrigatório']);
});
