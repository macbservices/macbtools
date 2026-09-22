import { test } from 'node:test';
import assert from 'node:assert';
import { decidirFluxo } from '../filas/fluxo-atendimento.js';

const UMA_FILA = [{ id: 'geral', nome: 'Geral' }];
const DUAS_FILAS = [
  { id: 'vendas', nome: 'Vendas' },
  { id: 'suporte', nome: 'Suporte' },
];
const TICKET_SEM_FILA = { filaId: null, noAtualId: null };

test('empresa sem nenhuma fila: nada a fazer (não trava, não quebra)', () => {
  const r = decidirFluxo({ filas: [], opcoesDaFilaEscolhida: [], ticket: TICKET_SEM_FILA, textoDigitado: 'oi' });
  assert.deepEqual(r, { tipo: 'nada_a_fazer' });
});

test('empresa com uma fila só: atribui direto, sem perguntar nada', () => {
  const r = decidirFluxo({ filas: UMA_FILA, opcoesDaFilaEscolhida: [], ticket: TICKET_SEM_FILA, textoDigitado: 'primeira mensagem' });
  assert.deepEqual(r, { tipo: 'atribuir_fila', filaId: 'geral' });
});

test('empresa com várias filas, ticket novo, primeira mensagem: manda o menu de filas', () => {
  const r = decidirFluxo({ filas: DUAS_FILAS, opcoesDaFilaEscolhida: [], ticket: TICKET_SEM_FILA, textoDigitado: null });
  assert.equal(r.tipo, 'enviar_menu_filas');
  assert.equal(r.mensagem, '1 - Vendas\n2 - Suporte');
});

test('empresa com várias filas, contato responde com um número válido: atribui a fila escolhida', () => {
  const r = decidirFluxo({ filas: DUAS_FILAS, opcoesDaFilaEscolhida: [], ticket: TICKET_SEM_FILA, textoDigitado: '2' });
  assert.deepEqual(r, { tipo: 'atribuir_fila', filaId: 'suporte' });
});

test('empresa com várias filas, contato digita algo inválido: pede de novo (não trava, não vira mensagem solta)', () => {
  const r = decidirFluxo({ filas: DUAS_FILAS, opcoesDaFilaEscolhida: [], ticket: TICKET_SEM_FILA, textoDigitado: '9' });
  assert.equal(r.tipo, 'opcao_invalida');
  assert.equal(r.mensagem, '1 - Vendas\n2 - Suporte');
});

test('fila escolhida sem URA configurada: segue fluxo normal (não fica preso em menu vazio)', () => {
  const ticket = { filaId: 'vendas', noAtualId: null };
  const r = decidirFluxo({ filas: DUAS_FILAS, opcoesDaFilaEscolhida: [], ticket, textoDigitado: 'quero comprar' });
  assert.deepEqual(r, { tipo: 'nada_a_fazer' });
});

test('fila escolhida com URA: nível raiz, contato escolhe uma folha - fim de menu com a mensagem dela', () => {
  const opcoes = [{ id: 'faq', parentId: null, opcao: '1', titulo: 'Perguntas frequentes', mensagem: 'Veja nosso site: exemplo.com/faq' }];
  const ticket = { filaId: 'suporte', noAtualId: null };
  const r = decidirFluxo({ filas: DUAS_FILAS, opcoesDaFilaEscolhida: opcoes, ticket, textoDigitado: '1' });
  assert.deepEqual(r, { tipo: 'fim_de_menu', mensagem: 'Veja nosso site: exemplo.com/faq' });
});

test('fila escolhida com URA: opção com filhos desce um nível (submenu)', () => {
  const opcoes = [
    { id: 'tecnico', parentId: null, opcao: '1', titulo: 'Técnico', mensagem: '' },
    { id: 'bug', parentId: 'tecnico', opcao: '1', titulo: 'Reportar bug', mensagem: 'Descreva o problema' },
  ];
  const ticket = { filaId: 'suporte', noAtualId: null };
  const r = decidirFluxo({ filas: DUAS_FILAS, opcoesDaFilaEscolhida: opcoes, ticket, textoDigitado: '1' });
  assert.equal(r.tipo, 'enviar_submenu');
  assert.equal(r.mensagem, '1 - Reportar bug');
  assert.equal(r.noAtualId, 'tecnico');
});

test('fila escolhida com URA, ticket já navegando num submenu (noAtualId setado): usa o nível certo, não a raiz', () => {
  const opcoes = [
    { id: 'tecnico', parentId: null, opcao: '1', titulo: 'Técnico', mensagem: '' },
    { id: 'bug', parentId: 'tecnico', opcao: '1', titulo: 'Reportar bug', mensagem: 'Descreva o problema' },
  ];
  const ticket = { filaId: 'suporte', noAtualId: 'tecnico' };
  const r = decidirFluxo({ filas: DUAS_FILAS, opcoesDaFilaEscolhida: opcoes, ticket, textoDigitado: '1' });
  assert.deepEqual(r, { tipo: 'fim_de_menu', mensagem: 'Descreva o problema' });
});

test('menu já concluído (noAtualId "concluido"): não intercepta mais a mensagem, segue fluxo normal', () => {
  const opcoes = [{ id: 'faq', parentId: null, opcao: '1', titulo: 'FAQ', mensagem: 'x' }];
  const ticket = { filaId: 'suporte', noAtualId: 'concluido' };
  const r = decidirFluxo({ filas: DUAS_FILAS, opcoesDaFilaEscolhida: opcoes, ticket, textoDigitado: 'obrigado!' });
  assert.deepEqual(r, { tipo: 'nada_a_fazer' });
});
