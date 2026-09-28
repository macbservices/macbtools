// Conecta (ou troca) o gateway de pagamento desta instalação. Só admin — é
// dinheiro entrando na conta de quem for dona da chave colada aqui.
//
// A CHAVE NUNCA VOLTA PRA TELA depois de salva (ver functions/_lib/cofre.js)
// — o que a tela mostra depois é a pista de 4 caracteres, o bastante pra
// responder "é a chave que colei ontem?".

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { assertAdmin } from '../_lib/auth.js';
import { registrarAuditoria } from '../_lib/auditoria.js';
import { gravarSegredo, pistaDaChave, segredoChaveGateway, segredoWebhookGateway } from '../_lib/cofre.js';
import { adaptadorDoGateway } from './gateways/index.js';

export const conectarGateway = onCall(async request => {
  const eu = await assertAdmin(request.auth);
  const { gatewayId, chaveApi, segredoWebhook } = request.data || {};

  let adaptador;
  try {
    adaptador = adaptadorDoGateway(gatewayId);
  } catch {
    throw new HttpsError('invalid-argument', 'Gateway desconhecido.');
  }

  if (!chaveApi || !String(chaveApi).trim()) {
    throw new HttpsError('invalid-argument', 'Cole a chave de API.');
  }

  try {
    await gravarSegredo(segredoChaveGateway(gatewayId), chaveApi);
    if (segredoWebhook && String(segredoWebhook).trim()) {
      await gravarSegredo(segredoWebhookGateway(gatewayId), segredoWebhook);
    }

    await getFirestore().doc('dados/app/config/pagamento').set({
      gatewayAtivo: gatewayId,
      chaveHint: pistaDaChave(chaveApi),
      temSegredoWebhook: Boolean(segredoWebhook && String(segredoWebhook).trim()),
      conectadoEm: FieldValue.serverTimestamp(),
      conectadoPor: eu.uid,
    });

    await registrarAuditoria({
      empresaId: null,
      uid: eu.uid,
      acao: 'conectar_gateway',
      alvoTipo: 'pagamento',
      alvoId: gatewayId,
      // Nunca a chave em si — só o fato de ter trocado, e pra qual gateway.
      detalhes: { gatewayId },
    });

    return { ok: true, nome: adaptador.nomeGateway };
  } catch (e) {
    console.error('conectarGateway falhou:', e && e.message);
    throw new HttpsError('internal', 'Não consegui salvar a conexão agora. Tente de novo.');
  }
});
