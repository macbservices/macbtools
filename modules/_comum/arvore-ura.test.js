import { test } from 'node:test';
import assert from 'node:assert';
import { montarArvore, textoDoMenu, processarEscolha } from './arvore-ura.js';

const OPCOES_FLAT = [
  { id: 'vendas', parentId: null, opcao: '1', titulo: 'Vendas', mensagem: '' },
  { id: 'suporte', parentId: null, opcao: '2', titulo: 'Suporte', mensagem: '' },
  { id: 'suporte-tecnico', parentId: 'suporte', opcao: '1', titulo: 'Suporte técnico', mensagem: '' },
  { id: 'suporte-financeiro', parentId: 'suporte', opcao: '2', titulo: 'Suporte financeiro', mensagem: '' },
];

test('montarArvore agrupa raízes (parentId null) e aninha os filhos', () => {
  const arvore = montarArvore(OPCOES_FLAT);
  assert.equal(arvore.length, 2);
  assert.equal(arvore[0].titulo, 'Vendas');
  assert.equal(arvore[0].filhos.length, 0);
  assert.equal(arvore[1].titulo, 'Suporte');
  assert.equal(arvore[1].filhos.length, 2);
  assert.equal(arvore[1].filhos[0].titulo, 'Suporte técnico');
});

test('montarArvore ordena por número do campo opcao, não alfabeticamente (10 depois de 2)', () => {
  const arvore = montarArvore([
    { id: 'a', parentId: null, opcao: '10', titulo: 'Dez' },
    { id: 'b', parentId: null, opcao: '2', titulo: 'Dois' },
    { id: 'c', parentId: null, opcao: '1', titulo: 'Um' },
  ]);
  assert.deepEqual(arvore.map(o => o.titulo), ['Um', 'Dois', 'Dez']);
});

test('montarArvore trata parentId órfão (fila deletada por baixo) como raiz, em vez de sumir', () => {
  const arvore = montarArvore([{ id: 'x', parentId: 'nao-existe-mais', opcao: '1', titulo: 'X' }]);
  assert.equal(arvore.length, 1);
});

test('textoDoMenu monta o texto no formato "opcao - titulo"', () => {
  const arvore = montarArvore(OPCOES_FLAT);
  assert.equal(textoDoMenu(arvore), '1 - Vendas\n2 - Suporte');
});

test('processarEscolha desce um nível quando a opção escolhida tem filhos (submenu)', () => {
  const arvore = montarArvore(OPCOES_FLAT);
  const resultado = processarEscolha(arvore, '2');
  assert.equal(resultado.tipo, 'submenu');
  assert.equal(resultado.mensagem, '1 - Suporte técnico\n2 - Suporte financeiro');
});

test('processarEscolha devolve "fim" com a opção quando ela não tem filhos (folha)', () => {
  const arvore = montarArvore(OPCOES_FLAT);
  const resultado = processarEscolha(arvore, '1');
  assert.equal(resultado.tipo, 'fim');
  assert.equal(resultado.opcao.titulo, 'Vendas');
});

test('processarEscolha devolve "invalido" para um dígito que não existe neste nível', () => {
  const arvore = montarArvore(OPCOES_FLAT);
  assert.deepEqual(processarEscolha(arvore, '9'), { tipo: 'invalido' });
});

test('processarEscolha aceita espaço em volta do texto digitado (contato digitou " 1 ")', () => {
  const arvore = montarArvore(OPCOES_FLAT);
  assert.equal(processarEscolha(arvore, ' 1 ').tipo, 'fim');
});
