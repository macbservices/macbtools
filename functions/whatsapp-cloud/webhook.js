// Webhook da Meta Cloud API — reescrita de
// `backend/src/controllers/CloudApiWebhookController.ts` +
// `backend/src/services/CloudApiServices/HandleCloudApiInboundMessage.ts`
// como Cloud Function v2 `onRequest` (função HTTP pública — a Meta chama
// isto direto, sem passar pelo `onCall`/SDK do cliente).
//
// Duas rotas no mesmo endpoint, como o Express atual: GET é o handshake de
// verificação, POST é a entrega de eventos (mensagem nova, status).

import { onRequest } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { assinaturaValida } from './assinatura.js';
import { lerSegredo, segredoAppSecretConexao } from '../_lib/cofre.js';

// ===========================================================================
// PARTE PURA — extrai o que interessa do payload da Meta, sem tocar em
// Firestore nem em rede. Testável direto com `node --test`, com payloads de
// exemplo da própria documentação da Meta.
// ===========================================================================

export function extrairPhoneNumberId(corpo) {
  return corpo?.entry?.[0]?.changes?.[0]?.value?.metadata?.phone_number_id || null;
}

export function extrairMensagensDeTexto(corpo) {
  const valor = corpo?.entry?.[0]?.changes?.[0]?.value;
  const mensagens = valor?.messages || [];
  const nomeRemetente = valor?.contacts?.[0]?.profile?.name;

  return mensagens
    .filter(m => m.type === 'text')
    // TODO (Fase 1+): suportar mídia (imagem/áudio/documento), igual ao TODO
    // já registrado no controller atual — fica para quando houver um token
    // real para testar envio/recebimento de mídia de ponta a ponta.
    .map(m => ({
      de: m.from,
      nomeRemetente,
      waMessageId: m.id,
      texto: m.text?.body || '',
      timestamp: Number(m.timestamp),
    }));
}

// ===========================================================================
// GET — handshake de verificação
// ===========================================================================

export const webhookVerificar = onRequest(async (req, res) => {
  const modo = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (modo !== 'subscribe') {
    res.sendStatus(403);
    return;
  }

  const db = getFirestore();
  const busca = await db
    .collection('dados/app/conexoes')
    .where('tipo', '==', 'cloudapi')
    .where('cloudApiVerifyToken', '==', token)
    .limit(1)
    .get();

  if (busca.empty) {
    res.sendStatus(403);
    return;
  }

  res.status(200).send(challenge);
});

// ===========================================================================
// POST — recepção de mensagens
// ===========================================================================

export const webhookReceber = onRequest(async (req, res) => {
  try {
    const phoneNumberId = extrairPhoneNumberId(req.body);
    if (!phoneNumberId) {
      // provavelmente um evento de status (entregue/lido), não de mensagem
      // nova — mesmo comportamento do controller atual.
      res.sendStatus(200);
      return;
    }

    const db = getFirestore();
    const busca = await db
      .collection('dados/app/conexoes')
      .where('tipo', '==', 'cloudapi')
      .where('cloudApiPhoneNumberId', '==', phoneNumberId)
      .limit(1)
      .get();

    if (busca.empty) {
      console.log(`WEBHOOK: nenhuma conexão configurada para phone_number_id ${phoneNumberId}`);
      res.sendStatus(200);
      return;
    }

    const conexaoDoc = busca.docs[0];
    const conexao = conexaoDoc.data();

    // ⚠️ A TRAVA DE VERDADE: sem isto, qualquer POST com o phone_number_id
    // certo (que não é segredo) era aceito como mensagem real — ver
    // assinatura.js para o raciocínio completo.
    const appSecret = await lerSegredo(segredoAppSecretConexao(conexaoDoc.id));
    const cabecalho = req.get('X-Hub-Signature-256');
    if (!assinaturaValida(req.rawBody, cabecalho, appSecret)) {
      console.warn(`WEBHOOK: assinatura inválida para a conexão ${conexaoDoc.id}`);
      res.sendStatus(401);
      return;
    }

    const mensagens = extrairMensagensDeTexto(req.body);

    for (const msg of mensagens) {
      // eslint-disable-next-line no-await-in-loop
      await processarMensagemRecebida(db, conexaoDoc.id, conexao, msg);
    }

    res.sendStatus(200);
  } catch (e) {
    console.error('WEBHOOK: erro ao processar', e && e.message);
    // Sempre 200 num erro de processamento (não de assinatura) — a Meta
    // reenvia o mesmo evento em loop se não receber 200, e um erro nosso não
    // deveria virar um martelo batendo na conta dela. Mesmo comportamento do
    // controller atual.
    res.sendStatus(200);
  }
});

async function processarMensagemRecebida(db, conexaoId, conexao, msg) {
  const empresaId = conexao.empresaId;

  const contato = await encontrarOuCriarContato(db, empresaId, msg.de, msg.nomeRemetente);
  const ticket = await encontrarOuCriarTicket(db, empresaId, conexaoId, contato.id);

  await db.doc(`dados/app/mensagens/${msg.waMessageId}`).set({
    empresaId,
    ticketId: ticket.id,
    contatoId: contato.id,
    conexaoId,
    corpo: msg.texto,
    deNos: false,
    lida: false,
    tipoMidia: 'chat',
    criadaEm: FieldValue.serverTimestamp(),
  });

  await db.doc(`dados/app/tickets/${ticket.id}`).update({
    ultimaMensagem: msg.texto,
    mensagensNaoLidas: FieldValue.increment(1),
    atualizadoEm: FieldValue.serverTimestamp(),
  });

  // TODO (Fase 5): acionar aqui a resposta automática da IA/base de
  // conhecimento, igual ao TODO já registrado no service atual — fica para
  // a fase da IA atendente, preservando os 3 fixes do INSTALL.md.
}

async function encontrarOuCriarContato(db, empresaId, numero, nome) {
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

// Réplica simplificada de `FindOrCreateTicketService.ts` para a Fase 1:
// reabre o ticket mais recente do contato se ainda estiver aberto/pendente,
// senão cria um novo "pendente". A regra mais fina de reabrir um ticket
// FECHADO só dentro de uma janela de 2h (presente no serviço atual) fica
// para quando o módulo de filas/transferência for portado (Fase 3).
async function encontrarOuCriarTicket(db, empresaId, conexaoId, contatoId) {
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
