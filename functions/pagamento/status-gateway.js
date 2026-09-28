// O que a tela de Pagamento mostra: qual gateway está conectado (se algum),
// a pista da chave, e a lista de gateways disponíveis com as instruções de
// cada um — pra montar o seletor mesmo antes de conectar nada. Admin só:
// mesma tela que conecta é quem lê o estado.

import { onCall } from 'firebase-functions/v2/https';
import { getFirestore } from 'firebase-admin/firestore';
import { assertAdmin } from '../_lib/auth.js';
import { urlDaFuncaoHttp } from '../_lib/url.js';
import { listarGateways } from './gateways/index.js';

export const statusGateway = onCall(async request => {
  await assertAdmin(request.auth);

  const snap = await getFirestore().doc('dados/app/config/pagamento').get();
  const conectado = snap.exists ? snap.data() : null;

  return {
    urlWebhook: urlDaFuncaoHttp('webhookPagamento'),
    gateways: listarGateways(),
    conectado: conectado
      ? {
          gatewayId: conectado.gatewayAtivo,
          chaveHint: conectado.chaveHint,
          temSegredoWebhook: conectado.temSegredoWebhook === true,
        }
      : null,
  };
});
