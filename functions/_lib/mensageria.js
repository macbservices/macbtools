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
    return { id: doc.id, ...doc.data() };
  }

  const ref = await colecao.add({
    empresaId,
    contatoId,
    conexaoId,
    status: 'pendente',
    mensagensNaoLidas: 0,
    isGrupo: false,
    criadoEm: FieldValue.serverTimestamp(),
    atualizadoEm: FieldValue.serverTimestamp(),
  });
  return { id: ref.id, empresaId, contatoId, conexaoId, status: 'pendente' };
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

// Ponto único de entrada: dado uma mensagem de texto já normalizada (número
// do remetente, nome, id, corpo), grava contato/ticket/mensagem. Usado tanto
// pelo webhook da Cloud API quanto pelo worker Baileys.
export async function processarMensagemDeTextoRecebida(db, { empresaId, conexaoId, de, nomeRemetente, mensagemId, texto }) {
  const contato = await encontrarOuCriarContato(db, empresaId, de, nomeRemetente);
  const ticket = await encontrarOuCriarTicket(db, empresaId, conexaoId, contato.id);
  await gravarMensagemRecebida(db, { empresaId, conexaoId, contato, ticket, mensagemId, texto });

  // TODO (Fase 5): acionar aqui a resposta automática da IA/base de
  // conhecimento, igual ao TODO já registrado no service atual.
}
