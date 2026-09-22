// Escrita de contato/ticket/mensagem em Firestore — lógica compartilhada
// entre os DOIS caminhos que recebem mensagem de WhatsApp: o webhook da
// Cloud API (functions/whatsapp-cloud/webhook.js, Fase 1) e o worker Baileys
// no Cloud Run (cloud-run/baileys-worker/, Fase 2). É a mesma regra de
// negócio nos dois canais — reescrita de
// `HandleCloudApiInboundMessage.ts`/`FindOrCreateTicketService.ts`/
// `CreateOrUpdateContactService.ts`, generalizada para não depender de qual
// canal trouxe a mensagem.
//
// ⚠️ IMPORTADO POR DOIS DEPLOYS SEPARADOS (Cloud Functions e Cloud Run), via
// caminho relativo — ver docs/decisoes.md, item 9: é uma conveniência de
// desenvolvimento local, registrada como pendência de empacotamento pra
// resolver antes do deploy de verdade (Fase 7): virar pacote npm privado, ou
// aceitar a duplicação com um teste que garante que os dois lados não
// divergem.

import { FieldValue } from 'firebase-admin/firestore';
import { decidirFluxo } from '../filas/fluxo-atendimento.js';
import { buscarNaBaseDeConhecimento, montarContextoDaBase } from '../ia/base-de-conhecimento.js';
import { responderComIA } from '../ia/responder.js';
import { lerSegredo, segredoChaveIA } from './cofre.js';

export async function encontrarOuCriarContato(db, empresaId, numero, nome) {
  const colecao = db.collection('dados/app/contatos');
  const busca = await colecao
    .where('empresaId', '==', empresaId)
    .where('numero', '==', numero)
    .limit(1)
    .get();

  if (!busca.empty) {
    const doc = busca.docs[0];
    return { id: doc.id, ...doc.data() };
  }

  const ref = await colecao.add({
    empresaId,
    nome: nome || numero,
    numero,
    isGrupo: false,
    criadoEm: FieldValue.serverTimestamp(),
  });
  return { id: ref.id, nome: nome || numero, numero };
}

// Réplica simplificada de `FindOrCreateTicketService.ts` para as Fases 1/2:
// reabre o ticket mais recente do contato se ainda estiver aberto/pendente,
// senão cria um novo "pendente". A regra mais fina de reabrir um ticket
// FECHADO só dentro de uma janela de 2h (presente no serviço atual) fica
// para quando o módulo de filas/transferência for portado (Fase 3).
export async function encontrarOuCriarTicket(db, empresaId, conexaoId, contatoId) {
  const colecao = db.collection('dados/app/tickets');
  const busca = await colecao
    .where('empresaId', '==', empresaId)
    .where('contatoId', '==', contatoId)
    .where('status', 'in', ['aberto', 'pendente'])
    .orderBy('atualizadoEm', 'desc')
    .limit(1)
    .get();

  if (!busca.empty) {
    const doc = busca.docs[0];
    return { ticket: { id: doc.id, ...doc.data() }, novo: false };
  }

  const ref = await colecao.add({
    empresaId,
    contatoId,
    conexaoId,
    filaId: null,
    noAtualId: null,
    status: 'pendente',
    mensagensNaoLidas: 0,
    isGrupo: false,
    criadoEm: FieldValue.serverTimestamp(),
    atualizadoEm: FieldValue.serverTimestamp(),
  });
  const ticket = { id: ref.id, empresaId, contatoId, conexaoId, filaId: null, noAtualId: null, status: 'pendente' };
  return { ticket, novo: true };
}

// `mensagemId`: no canal Cloud API é o id que a própria Meta deu à mensagem
// (`wamid...`); no Baileys é o `key.id` do protocolo. Nos dois casos, usar o
// id de origem como id do documento é o que permite casar com eventos de
// status (entregue/lido) que chegam depois, sem precisar guardar um
// mapeamento à parte — mesmo raciocínio do `Message.upsert` atual.
export async function gravarMensagemRecebida(db, { empresaId, conexaoId, contato, ticket, mensagemId, texto }) {
  await db.doc(`dados/app/mensagens/${mensagemId}`).set({
    empresaId,
    ticketId: ticket.id,
    contatoId: contato.id,
    conexaoId,
    corpo: texto,
    deNos: false,
    lida: false,
    tipoMidia: 'chat',
    criadaEm: FieldValue.serverTimestamp(),
  });

  await db.doc(`dados/app/tickets/${ticket.id}`).update({
    ultimaMensagem: texto,
    mensagensNaoLidas: FieldValue.increment(1),
    atualizadoEm: FieldValue.serverTimestamp(),
  });
}

// Conduz o ticket pela URA (seleção de fila + árvore de opcoes-ura da fila
// escolhida — ver filas/fluxo-atendimento.js, que faz a decisão de verdade;
// isto aqui só busca o que falta no Firestore e executa a decisão).
//
// Regra de quando a mensagem atual É uma escolha de menu, e não é: ticket
// RECÉM-CRIADO (`novo === true`) nunca é interpretado como resposta — é a
// primeira mensagem do contato, ninguém mostrou menu nenhum ainda. Ticket
// existente com `filaId` ainda nulo (ou navegando numa URA não concluída)
// significa que um menu já foi mandado antes, então a mensagem atual é a
// resposta a ele. É esse contraste (novo vs. existente-mas-indeciso) que
// substitui precisar guardar um campo à parte tipo "menuJaEnviado".
async function conduzirFluxoDeFilas(db, { empresaId, ticket, ticketNovo, texto, enviarTexto }) {
  const filasSnap = await db.collection('dados/app/filas').where('empresaId', '==', empresaId).get();
  const filas = filasSnap.docs.map(d => ({ id: d.id, ...d.data() }));

  let opcoesDaFilaEscolhida = [];
  if (ticket.filaId) {
    const opcoesSnap = await db
      .collection('dados/app/opcoes-ura')
      .where('filaId', '==', ticket.filaId)
      .get();
    opcoesDaFilaEscolhida = opcoesSnap.docs.map(d => ({ id: d.id, ...d.data() }));
  }

  const decisao = decidirFluxo({
    filas,
    opcoesDaFilaEscolhida,
    ticket,
    textoDigitado: ticketNovo ? null : texto,
  });

  const refTicket = db.doc(`dados/app/tickets/${ticket.id}`);

  switch (decisao.tipo) {
    case 'enviar_menu_filas':
    case 'enviar_submenu':
    case 'opcao_invalida':
    case 'fim_de_menu':
      await enviarTexto(decisao.mensagem);
      if (decisao.tipo === 'enviar_submenu') {
        await refTicket.update({ noAtualId: decisao.noAtualId ?? null });
      } else if (decisao.tipo === 'fim_de_menu') {
        await refTicket.update({ noAtualId: 'concluido' });
      }
      break;

    case 'atribuir_fila':
      await refTicket.update({ filaId: decisao.filaId, noAtualId: null });
      break;

    case 'nada_a_fazer':
    default:
      break;
  }

  return decisao;
}

// Resposta automática da IA (Fase 5) — só entra em ação quando a URA NÃO
// interceptou a mensagem (`decisao.tipo === 'nada_a_fazer'`, ver
// conduzirFluxoDeFilas acima): não faz sentido a IA responder um dígito de
// menu, e não faz sentido as duas coisas responderem a mesma mensagem.
//
// Preserva os 3 consertos do INSTALL.md — ver o cabeçalho de
// functions/ia/responder.js para o detalhe de cada um.
//
// `lerSegredoImpl`/`responderComIAImpl` são injetados (em vez de chamados
// direto) só pra dar pra testar sem Secret Manager/rede — `node:test` não
// consegue sobrescrever um export de módulo ES (`Cannot redefine property`,
// tentado e descartado nesta mesma sessão). Mesma técnica já usada em
// `chamarGraphApi`/`responderComIA` com o `fetchImpl`.
async function conduzirRespostaDeIA(
  db,
  { empresaId, ticket, texto, enviarTexto },
  lerSegredoImpl = lerSegredo,
  responderComIAImpl = responderComIA,
) {
  if (!ticket.filaId) return; // sem fila, sem prompt vinculado — nada a fazer

  const filaSnap = await db.doc(`dados/app/filas/${ticket.filaId}`).get();
  const promptId = filaSnap.exists ? filaSnap.data().promptId : null;
  if (!promptId) return; // fila sem IA configurada — segue pro atendimento humano normal

  const promptSnap = await db.doc(`dados/app/prompts/${promptId}`).get();
  if (!promptSnap.exists) return;
  const prompt = promptSnap.data();

  const apiKey = await lerSegredoImpl(segredoChaveIA(promptId));
  if (!apiKey) return; // prompt criado mas sem chave colada ainda

  const [itensSnap, historicoSnap] = await Promise.all([
    db.collection('dados/app/base-de-conhecimento').where('promptId', '==', promptId).get(),
    db
      .collection('dados/app/mensagens')
      .where('ticketId', '==', ticket.id)
      .orderBy('criadaEm', 'desc')
      .limit(10)
      .get(),
  ]);

  const itensRelevantes = buscarNaBaseDeConhecimento(
    itensSnap.docs.map(d => d.data()),
    texto,
  );
  const contexto = montarContextoDaBase(itensRelevantes);
  const promptSistema = contexto ? `${prompt.promptSistema}\n\n${contexto}` : prompt.promptSistema;

  const historico = historicoSnap.docs
    .map(d => d.data())
    .reverse() // veio mais-recente-primeiro da query; a conversa precisa estar em ordem cronológica
    .slice(0, -1); // a última é a própria mensagem atual (já gravada antes desta função ser chamada) — não duplicar como "pergunta" e "histórico" ao mesmo tempo

  const resultado = await responderComIAImpl({
    apiUrl: prompt.apiUrl,
    aiModel: prompt.aiModel,
    apiKey,
    promptSistema,
    historico,
    pergunta: texto,
    maxTokens: prompt.maxTokens,
    temperature: prompt.temperature,
  });

  if (resultado.tipo !== 'resposta') return; // conserto #2: falhou, fica pro atendente humano, sem travar nada

  await enviarTexto(resultado.texto);
  await db.collection('dados/app/mensagens').add({
    empresaId,
    ticketId: ticket.id,
    conexaoId: ticket.conexaoId,
    corpo: resultado.texto,
    deNos: true,
    deIA: true, // marca visualmente na tela que quem respondeu foi a IA, não um humano
    lida: true,
    tipoMidia: 'chat',
    criadaEm: FieldValue.serverTimestamp(),
  });
  await db.doc(`dados/app/tickets/${ticket.id}`).update({
    ultimaMensagem: resultado.texto,
    atualizadoEm: FieldValue.serverTimestamp(),
  });
}

// Ponto único de entrada: dado uma mensagem de texto já normalizada (número
// do remetente, nome, id, corpo), grava contato/ticket/mensagem e conduz a
// URA (se a empresa tiver mais de uma fila ou a fila escolhida tiver
// submenu configurado). Usado tanto pelo webhook da Cloud API quanto pelo
// worker Baileys.
//
// `enviarTexto`: função `async (corpo) => void` que manda uma mensagem de
// volta pro contato — quem chama decide COMO (Graph API na Cloud API,
// socket Baileys no worker); esta função não sabe nem precisa saber qual
// canal trouxe a mensagem. Opcional: sem ela, a mensagem só é registrada,
// sem acionar a URA (útil pra quem só quer gravar histórico, ex.: testes).
// `_teste`: só usado pelos testes (functions/test/mensageria-ia.test.js),
// pra injetar `lerSegredoImpl`/`responderComIAImpl` falsos sem precisar de
// Secret Manager/rede — ver a nota em `conduzirRespostaDeIA` sobre por que a
// injeção existe em vez de sobrescrever o export de cofre.js/responder.js
// direto.
export async function processarMensagemDeTextoRecebida(
  db,
  { empresaId, conexaoId, de, nomeRemetente, mensagemId, texto, enviarTexto },
  _teste = {},
) {
  const contato = await encontrarOuCriarContato(db, empresaId, de, nomeRemetente);
  const { ticket, novo } = await encontrarOuCriarTicket(db, empresaId, conexaoId, contato.id);
  await gravarMensagemRecebida(db, { empresaId, conexaoId, contato, ticket, mensagemId, texto });

  if (enviarTexto) {
    const decisao = await conduzirFluxoDeFilas(db, { empresaId, ticket, ticketNovo: novo, texto, enviarTexto });
    if (decisao.tipo === 'nada_a_fazer') {
      await conduzirRespostaDeIA(
        db,
        { empresaId, ticket, texto, enviarTexto },
        _teste.lerSegredoImpl,
        _teste.responderComIAImpl,
      );
    }
  }
}
