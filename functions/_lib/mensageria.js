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
export async function processarMensagemDeTextoRecebida(db, { empresaId, conexaoId, de, nomeRemetente, mensagemId, texto, enviarTexto }) {
  const contato = await encontrarOuCriarContato(db, empresaId, de, nomeRemetente);
  const { ticket, novo } = await encontrarOuCriarTicket(db, empresaId, conexaoId, contato.id);
  await gravarMensagemRecebida(db, { empresaId, conexaoId, contato, ticket, mensagemId, texto });

  if (enviarTexto) {
    await conduzirFluxoDeFilas(db, { empresaId, ticket, ticketNovo: novo, texto, enviarTexto });
  }

  // TODO (Fase 5): acionar aqui a resposta automática da IA/base de
  // conhecimento, igual ao TODO já registrado no service atual — só quando
  // a URA não interceptou a mensagem (`decisao.tipo === 'nada_a_fazer'`).
}
