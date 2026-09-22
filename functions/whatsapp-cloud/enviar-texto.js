// Envio de mensagem de texto pela API oficial da Meta (Cloud API). Reescrita
// de `backend/src/services/CloudApiServices/SendCloudApiTextMessage.ts` no
// formato de Cloud Function v2 — mesma chamada HTTP à Graph API, mesmo
// comportamento, token lido do Secret Manager em vez de uma coluna do banco
// (ver functions/_lib/cofre.js).

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { assertGestorDaEmpresa } from '../_lib/auth.js';
import { lerSegredo, segredoTokenConexao } from '../_lib/cofre.js';

const VERSAO_GRAPH_API = 'v20.0';

// Pura, testável sem rede/Firebase: monta a URL e o corpo exatos que vão para
// a Graph API. Separada da função publicada para poder testar o formato do
// payload sem precisar de um token real nem do emulador.
export function montarRequisicaoDeTexto({ phoneNumberId, para, corpo }) {
  return {
    url: `https://graph.facebook.com/${VERSAO_GRAPH_API}/${phoneNumberId}/messages`,
    corpo: {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: para,
      type: 'text',
      text: { preview_url: false, body: corpo },
    },
  };
}

// Efetivamente chama a Graph API. Separada de `enviarTextoCloudApi` (o
// `onCall`) para poder ser testada com um `fetch` falso, sem depender do
// Secret Manager nem do Firestore.
export async function chamarGraphApi({ phoneNumberId, token, para, corpo }, fetchImpl = fetch) {
  const { url, corpo: corpoRequisicao } = montarRequisicaoDeTexto({ phoneNumberId, para, corpo });

  const resposta = await fetchImpl(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(corpoRequisicao),
  });

  const dados = await resposta.json().catch(() => ({}));

  if (!resposta.ok) {
    const mensagemMeta = dados?.error?.message || `HTTP ${resposta.status}`;
    // Nunca incluir o token no erro — ele pode ir parar em log/Sentry.
    throw new Error(`ERR_CLOUDAPI_SEND_FAILED: ${mensagemMeta}`);
  }

  return dados;
}

export const enviarTextoCloudApi = onCall(async request => {
  const { conexaoId, ticketId, para, corpo } = request.data || {};

  if (!conexaoId || !ticketId || !para || !corpo) {
    throw new HttpsError(
      'invalid-argument',
      'conexaoId, ticketId, para e corpo são obrigatórios.',
    );
  }

  const db = getFirestore();
  const conexaoSnap = await db.doc(`dados/app/conexoes/${conexaoId}`).get();
  if (!conexaoSnap.exists) {
    throw new HttpsError('not-found', 'Conexão não encontrada.');
  }
  const conexao = conexaoSnap.data();

  await assertGestorDaEmpresa(request.auth, conexao.empresaId);

  if (conexao.tipo !== 'cloudapi') {
    throw new HttpsError(
      'failed-precondition',
      'Esta conexão não é do tipo API Oficial (Cloud API).',
    );
  }
  if (!conexao.cloudApiPhoneNumberId) {
    throw new HttpsError(
      'failed-precondition',
      'Phone Number ID não configurado nesta conexão.',
    );
  }

  const token = await lerSegredo(segredoTokenConexao(conexaoId));
  if (!token) {
    throw new HttpsError(
      'failed-precondition',
      'Token da API Oficial não configurado nesta conexão.',
    );
  }

  let respostaMeta;
  try {
    respostaMeta = await chamarGraphApi({
      phoneNumberId: conexao.cloudApiPhoneNumberId,
      token,
      para,
      corpo,
    });
  } catch (e) {
    console.error('ENVIAR-TEXTO: falha ao chamar a Graph API', e && e.message);
    throw new HttpsError('internal', e.message || 'Falha ao enviar a mensagem.');
  }

  const waMessageId = respostaMeta?.messages?.[0]?.id;

  // Grava a mensagem enviada no ticket, com o mesmo id que o WhatsApp deu a
  // ela — é o que permite casar com o evento de status (entregue/lido) que
  // chega depois pelo webhook, sem precisar guardar um mapeamento à parte.
  const mensagemRef = waMessageId
    ? db.doc(`dados/app/mensagens/${waMessageId}`)
    : db.collection('dados/app/mensagens').doc();

  await mensagemRef.set({
    empresaId: conexao.empresaId,
    ticketId,
    conexaoId,
    corpo,
    deNos: true,
    lida: true,
    tipoMidia: 'chat',
    ack: 0,
    criadaEm: FieldValue.serverTimestamp(),
  });

  await db.doc(`dados/app/tickets/${ticketId}`).update({
    ultimaMensagem: corpo,
    atualizadoEm: FieldValue.serverTimestamp(),
  });

  return { ok: true, waMessageId: waMessageId || mensagemRef.id };
});
