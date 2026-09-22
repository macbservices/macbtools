import { test } from 'node:test';
import assert from 'node:assert';
import { buscarNaBaseDeConhecimento, montarContextoDaBase } from '../ia/base-de-conhecimento.js';

const ITENS = [
  { id: '1', titulo: 'Horário de funcionamento', conteudo: 'Atendemos de segunda a sábado, das 8h às 18h.', ativo: true },
  { id: '2', titulo: 'Formas de pagamento', conteudo: 'Aceitamos Pix, cartão e boleto.', ativo: true },
  { id: '3', titulo: 'Política de troca (desativada)', conteudo: 'Trocas em até 30 dias.', ativo: false },
];

test('buscarNaBaseDeConhecimento acha o item certo pela palavra-chave', () => {
  const r = buscarNaBaseDeConhecimento(ITENS, 'Qual o horário de vocês?');
  assert.equal(r.length, 1);
  assert.equal(r[0].id, '1');
});

test('buscarNaBaseDeConhecimento ignora acento (horário casa com horario)', () => {
  const r = buscarNaBaseDeConhecimento(ITENS, 'qual o horario');
  assert.equal(r[0].id, '1');
});

test('buscarNaBaseDeConhecimento ignora item inativo mesmo que a palavra bata', () => {
  const r = buscarNaBaseDeConhecimento(ITENS, 'quero saber sobre troca');
  assert.deepEqual(r, []);
});

test('buscarNaBaseDeConhecimento devolve vazio quando nada bate', () => {
  assert.deepEqual(buscarNaBaseDeConhecimento(ITENS, 'previsão do tempo amanhã'), []);
});

test('buscarNaBaseDeConhecimento devolve vazio pra pergunta vazia/só palavra ignorada', () => {
  assert.deepEqual(buscarNaBaseDeConhecimento(ITENS, ''), []);
  assert.deepEqual(buscarNaBaseDeConhecimento(ITENS, 'de para com'), []);
});

test('buscarNaBaseDeConhecimento respeita o limite e ordena por relevância', () => {
  const r = buscarNaBaseDeConhecimento(ITENS, 'horário pagamento pix', 1);
  assert.equal(r.length, 1);
  assert.equal(r[0].id, '2', 'pix+pagamento = 2 palavras batendo, mais relevante que horário sozinho');
});

test('montarContextoDaBase monta o texto com os itens, ou string vazia sem nenhum', () => {
  assert.equal(montarContextoDaBase([]), '');
  const texto = montarContextoDaBase([ITENS[0]]);
  assert.match(texto, /Horário de funcionamento/);
  assert.match(texto, /8h às 18h/);
});
