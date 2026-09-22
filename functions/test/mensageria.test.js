// Testa a ORQUESTRAÇÃO (mensageria.js): que ela chama o Firestore certo, na
// ordem certa, e que o resultado da decisão pura (fluxo-atendimento.js, já
// testada à parte) realmente vira uma escrita/envio. Não retesta as regras
// de decisão em si.
import { test } from 'node:test';
import assert from 'node:assert';
import { criarFirestoreFalso } from './_firestore-falso.js';
import { processarMensagemDeTextoRecebida } from '../_lib/mensageria.js';

function coletarEnvios() {
  const enviados = [];
  const enviarTexto = async corpo => enviados.push(corpo);
  return { enviados, enviarTexto };
}

test('empresa sem nenhuma fila: grava a mensagem e não tenta enviar nada (não quebra)', async () => {
  const db = criarFirestoreFalso();
  const { enviados, enviarTexto } = coletarEnvios();

  await processarMensagemDeTextoRecebida(db, {
    empresaId: 'e1', conexaoId: 'c1', de: '5511999999999', nomeRemetente: 'Fulano',
    mensagemId: 'msg1', texto: 'oi', enviarTexto,
  });

  assert.deepEqual(enviados, []);
  const mensagens = db._dump('dados/app/mensagens');
  assert.equal(mensagens.length, 1);
  assert.equal(mensagens[0].corpo, 'oi');
});

test('empresa com uma fila só: ticket é criado já com a fila atribuída, sem perguntar nada', async () => {
  const db = criarFirestoreFalso();
  await db.collection('dados/app/filas').add({ empresaId: 'e1', nome: 'Geral' });
  const { enviados, enviarTexto } = coletarEnvios();

  await processarMensagemDeTextoRecebida(db, {
    empresaId: 'e1', conexaoId: 'c1', de: '5511999999999', nomeRemetente: 'Fulano',
    mensagemId: 'msg1', texto: 'oi', enviarTexto,
  });

  assert.deepEqual(enviados, []);
  const tickets = db._dump('dados/app/tickets');
  assert.equal(tickets.length, 1);
  assert.equal(tickets[0].filaId, 'falso-1'); // id da fila "Geral" criada acima
});

test('empresa com duas filas: primeira mensagem recebe o menu, fila continua indefinida', async () => {
  const db = criarFirestoreFalso();
  await db.collection('dados/app/filas').add({ empresaId: 'e1', nome: 'Vendas' });
  await db.collection('dados/app/filas').add({ empresaId: 'e1', nome: 'Suporte' });
  const { enviados, enviarTexto } = coletarEnvios();

  await processarMensagemDeTextoRecebida(db, {
    empresaId: 'e1', conexaoId: 'c1', de: '5511999999999', nomeRemetente: 'Fulano',
    mensagemId: 'msg1', texto: 'oi', enviarTexto,
  });

  assert.deepEqual(enviados, ['1 - Vendas\n2 - Suporte']);
  const tickets = db._dump('dados/app/tickets');
  assert.equal(tickets[0].filaId, null);
});

test('empresa com duas filas: segunda mensagem (resposta ao menu) atribui a fila escolhida', async () => {
  const db = criarFirestoreFalso();
  await db.collection('dados/app/filas').add({ empresaId: 'e1', nome: 'Vendas' });
  await db.collection('dados/app/filas').add({ empresaId: 'e1', nome: 'Suporte' });
  const { enviarTexto } = coletarEnvios();

  // primeira mensagem: cria o ticket e manda o menu
  await processarMensagemDeTextoRecebida(db, {
    empresaId: 'e1', conexaoId: 'c1', de: '5511999999999', nomeRemetente: 'Fulano',
    mensagemId: 'msg1', texto: 'oi', enviarTexto,
  });

  // segunda mensagem: mesmo contato, escolhe "2" (Suporte)
  const segunda = coletarEnvios();
  await processarMensagemDeTextoRecebida(db, {
    empresaId: 'e1', conexaoId: 'c1', de: '5511999999999', nomeRemetente: 'Fulano',
    mensagemId: 'msg2', texto: '2', enviarTexto: segunda.enviarTexto,
  });

  assert.deepEqual(segunda.enviados, []); // atribuir fila não manda mensagem própria
  const tickets = db._dump('dados/app/tickets');
  assert.equal(tickets.length, 1, 'é o MESMO ticket (ticket pendente é reaberto, não duplicado)');
  assert.equal(tickets[0].filaId, 'falso-2'); // id da fila "Suporte"

  const mensagens = db._dump('dados/app/mensagens');
  assert.equal(mensagens.length, 2, 'as duas mensagens do contato ficam visíveis no ticket');
});
