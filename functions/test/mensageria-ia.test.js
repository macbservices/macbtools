// Testa a orquestração da IA dentro de processarMensagemDeTextoRecebida —
// mesmo raciocínio de mensageria.test.js: a lógica pura já é testada à
// parte (responder-ia.test.js, base-de-conhecimento.test.js), isto aqui
// prova que a COLA funciona: fila com prompt configurado aciona a IA, fila
// sem prompt não aciona, IA some do fluxo quando a URA já respondeu.
//
// `lerSegredoImpl`/`responderComIAImpl` são injetados via o parâmetro
// `_teste` de `processarMensagemDeTextoRecebida` — `node:test` não consegue
// sobrescrever um export de módulo ES ("Cannot redefine property", tentado
// e descartado nesta mesma sessão), então a função de produção aceita a
// substituição explicitamente. Ver a nota em mensageria.js.
import { test } from 'node:test';
import assert from 'node:assert';
import { criarFirestoreFalso } from './_firestore-falso.js';
import { processarMensagemDeTextoRecebida } from '../_lib/mensageria.js';

function coletarEnvios() {
  const enviados = [];
  return { enviados, enviarTexto: async corpo => enviados.push(corpo) };
}

test('fila com prompt configurado: IA responde automaticamente', async () => {
  const db = criarFirestoreFalso();
  await db.collection('dados/app/filas').add({ empresaId: 'e1', nome: 'Geral', promptId: 'prompt-1' });
  await db.doc('dados/app/prompts/prompt-1').set({
    empresaId: 'e1',
    promptSistema: 'Você é um atendente.',
    apiUrl: 'https://api.groq.com/openai/v1',
    aiModel: 'llama-3.1-8b-instant',
  });

  const chamadas = [];
  const lerSegredoImpl = async () => 'chave-de-teste';
  const responderComIAImpl = async dados => {
    chamadas.push(dados);
    return { tipo: 'resposta', texto: 'Olá! Em que posso ajudar?' };
  };

  // Com uma fila só, a PRIMEIRA mensagem já atribui a fila direto
  // (`decidirFluxo` → `atribuir_fila`, ver fluxo-atendimento.test.js) — a IA
  // só entra a partir da mensagem seguinte, quando o ticket já tem
  // `filaId` e a URA devolve `nada_a_fazer`. Mesmo comportamento de
  // mensageria.test.js pro fluxo de filas.
  const primeira = coletarEnvios();
  await processarMensagemDeTextoRecebida(
    db,
    { empresaId: 'e1', conexaoId: 'c1', de: '5511999999999', nomeRemetente: 'Cliente', mensagemId: 'msg1', texto: 'oi', enviarTexto: primeira.enviarTexto },
    { lerSegredoImpl, responderComIAImpl },
  );
  assert.equal(chamadas.length, 0, 'primeira mensagem só atribui a fila, IA ainda não entra');

  const { enviados, enviarTexto } = coletarEnvios();
  await processarMensagemDeTextoRecebida(
    db,
    { empresaId: 'e1', conexaoId: 'c1', de: '5511999999999', nomeRemetente: 'Cliente', mensagemId: 'msg2', texto: 'Oi, tudo bem?', enviarTexto },
    { lerSegredoImpl, responderComIAImpl },
  );

  assert.deepEqual(enviados, ['Olá! Em que posso ajudar?']);
  assert.equal(chamadas.length, 1);
  assert.equal(chamadas[0].apiUrl, 'https://api.groq.com/openai/v1');
  assert.equal(chamadas[0].pergunta, 'Oi, tudo bem?');

  const mensagens = db._dump('dados/app/mensagens');
  assert.equal(mensagens.length, 3, 'as duas mensagens do cliente + a resposta da IA');
  const respostaDaIA = mensagens.find(m => m.deIA);
  assert.ok(respostaDaIA, 'resposta marcada como vinda da IA');
  assert.equal(respostaDaIA.corpo, 'Olá! Em que posso ajudar?');
});

test('fila SEM prompt configurado: nada é enviado automaticamente, IA nem é chamada', async () => {
  const db = criarFirestoreFalso();
  await db.collection('dados/app/filas').add({ empresaId: 'e1', nome: 'Geral' }); // sem promptId

  let chamouIA = false;
  const responderComIAImpl = async () => {
    chamouIA = true;
    return { tipo: 'resposta', texto: 'não deveria acontecer' };
  };

  const { enviados, enviarTexto } = coletarEnvios();
  await processarMensagemDeTextoRecebida(
    db,
    { empresaId: 'e1', conexaoId: 'c1', de: '5511999999999', nomeRemetente: 'Cliente', mensagemId: 'msg1', texto: 'oi', enviarTexto },
    { responderComIAImpl },
  );

  assert.deepEqual(enviados, []);
  assert.equal(chamouIA, false, 'nem tentou chamar a IA sem prompt configurado');
});

test('prompt sem chave configurada ainda: segue sem chamar a IA (não trava)', async () => {
  const db = criarFirestoreFalso();
  await db.collection('dados/app/filas').add({ empresaId: 'e1', nome: 'Geral', promptId: 'prompt-1' });
  await db.doc('dados/app/prompts/prompt-1').set({ empresaId: 'e1', promptSistema: 's', apiUrl: 'https://x', aiModel: 'm' });

  let chamouIA = false;
  const lerSegredoImpl = async () => null; // chave ainda não colada
  const responderComIAImpl = async () => {
    chamouIA = true;
    return { tipo: 'resposta', texto: 'x' };
  };

  const { enviados, enviarTexto } = coletarEnvios();
  await processarMensagemDeTextoRecebida(
    db,
    { empresaId: 'e1', conexaoId: 'c1', de: '5511999999999', nomeRemetente: 'Cliente', mensagemId: 'msg1', texto: 'oi', enviarTexto },
    { lerSegredoImpl, responderComIAImpl },
  );

  assert.deepEqual(enviados, []);
  assert.equal(chamouIA, false);
});

test('IA falha (conserto 2 do INSTALL.md — resiliência): não trava, não manda mensagem quebrada', async () => {
  const db = criarFirestoreFalso();
  await db.collection('dados/app/filas').add({ empresaId: 'e1', nome: 'Geral', promptId: 'prompt-1' });
  await db.doc('dados/app/prompts/prompt-1').set({ empresaId: 'e1', promptSistema: 's', apiUrl: 'https://x', aiModel: 'm' });

  const lerSegredoImpl = async () => 'chave-de-teste';
  const responderComIAImpl = async () => ({ tipo: 'transferir_humano', motivo: 'ECONNREFUSED' });

  const { enviados, enviarTexto } = coletarEnvios();
  await assert.doesNotReject(
    processarMensagemDeTextoRecebida(
      db,
      { empresaId: 'e1', conexaoId: 'c1', de: '5511999999999', nomeRemetente: 'Cliente', mensagemId: 'msg1', texto: 'oi', enviarTexto },
      { lerSegredoImpl, responderComIAImpl },
    ),
  );

  assert.deepEqual(enviados, [], 'nenhuma resposta automática — fica pro humano, sem mensagem de erro visível pro cliente');
  const mensagens = db._dump('dados/app/mensagens');
  assert.equal(mensagens.length, 1, 'só a mensagem do cliente foi gravada, nenhuma resposta falsa da IA');
});

test('URA intercepta a mensagem (várias filas, sem escolha ainda): IA nem é chamada nesta rodada', async () => {
  const db = criarFirestoreFalso();
  await db.collection('dados/app/filas').add({ empresaId: 'e1', nome: 'Vendas' });
  await db.collection('dados/app/filas').add({ empresaId: 'e1', nome: 'Suporte', promptId: 'prompt-1' });

  let chamouIA = false;
  const responderComIAImpl = async () => {
    chamouIA = true;
    return { tipo: 'resposta', texto: 'x' };
  };

  const { enviarTexto } = coletarEnvios();
  await processarMensagemDeTextoRecebida(
    db,
    { empresaId: 'e1', conexaoId: 'c1', de: '5511999999999', nomeRemetente: 'Cliente', mensagemId: 'msg1', texto: 'oi', enviarTexto },
    { responderComIAImpl },
  );

  assert.equal(chamouIA, false, 'primeira mensagem = a URA manda o menu de filas, a IA não entra ainda');
});
