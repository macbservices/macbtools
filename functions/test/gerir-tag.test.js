import { test } from 'node:test';
import assert from 'node:assert';
import { validarTag } from '../tags/gerir-tag.js';

test('validarTag aceita nome e cor válidos', () => {
  assert.deepEqual(validarTag({ nome: 'Urgente', cor: '#ff0000' }), []);
});

test('validarTag aceita sem cor (usa a cor padrão na criação)', () => {
  assert.deepEqual(validarTag({ nome: 'Urgente' }), []);
});

test('validarTag acusa nome vazio/só espaço', () => {
  assert.deepEqual(validarTag({ nome: '' }), ['nome é obrigatório']);
  assert.deepEqual(validarTag({ nome: '   ' }), ['nome é obrigatório']);
});

test('validarTag acusa cor fora do formato hexadecimal', () => {
  assert.deepEqual(validarTag({ nome: 'Urgente', cor: 'vermelho' }), [
    'cor precisa ser um hexadecimal tipo #RRGGBB',
  ]);
  assert.deepEqual(validarTag({ nome: 'Urgente', cor: '#fff' }), [
    'cor precisa ser um hexadecimal tipo #RRGGBB',
  ]);
});
