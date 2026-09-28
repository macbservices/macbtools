// O gestor pede pra recarregar o próprio saldo. Cria a cobrança no gateway
// que o admin conectou e devolve o link de pagamento — quem confirma que
// pagou de verdade é o webhook (`webhook-pagamento.js`), nunca esta função:
// a pessoa pode fechar a aba antes de voltar, e mesmo assim ter pago.

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { assertGestor } from '../_lib/auth.js';
import { lerSegredo, segredoChaveGateway } from '../_lib/cofre.js';
import { urlDaFuncaoHttp } from '../_lib/url.js';
import { adaptadorDoGateway } from './gateways/index.js';

// Abaixo disso a taxa do gateway come a recarga inteira — não é limite de
// negócio, é sanidade.
const VALOR_MINIMO_CENTAVOS = 1000;

export const iniciarRecarga = onCall(async request => {
  const eu = await assertGestor(request.auth);
  const { valorReais, urlRetorno } = request.data || {};
  const valorCentavos = Math.round(Number(valorReais) * 100);

  if (!Number.isFinite(valorCentavos) || valorCentavos < VALOR_MINIMO_CENTAVOS) {
    throw new HttpsError(
      'invalid-argument',
      `Valor mínimo de recarga: R$ ${(VALOR_MINIMO_CENTAVOS / 100).toFixed(2)}.`,
    );
  }

  const db = getFirestore();
  const configSnap = await db.doc('dados/app/config/pagamento').get();
  if (!configSnap.exists) {
    throw new HttpsError(
      'failed-precondition',
      'Nenhum meio de pagamento conectado ainda. Peça para um administrador conectar em Administração → Pagamento.',
    );
  }
  const { gatewayAtivo } = configSnap.data();

  let adaptador;
  try {
    adaptador = adaptadorDoGateway(gatewayAtivo);
  } catch {
    throw new HttpsError('failed-precondition', 'O gateway conectado não é mais suportado. Avise um administrador.');
  }

  const chave = await lerSegredo(segredoChaveGateway(gatewayAtivo));
  if (!chave) {
    throw new HttpsError(
      'failed-precondition',
      'A chave do gateway não está configurada. Peça para um administrador reconectar.',
    );
  }

  const refRecarga = db.collection('dados/app/recargas').doc();

  let cobranca;
  try {
    cobranca = await adaptador.criarCobranca({
      chave,
      valorCentavos,
      descricao: `Recarga de saldo — ${eu.nome || eu.email}`,
      referenciaExterna: refRecarga.id,
      urlRetorno: typeof urlRetorno === 'string' && urlRetorno ? urlRetorno : 'https://macbtools-crm-eaa89.web.app/',
      urlWebhook: urlDaFuncaoHttp('webhookPagamento'),
      nomeCliente: eu.nome || eu.email,
      emailCliente: eu.email,
    });
  } catch (e) {
    console.error('iniciarRecarga: falha ao criar cobrança', e && e.message);
    throw new HttpsError('internal', 'Não consegui criar a cobrança agora. Tente de novo.');
  }

  await refRecarga.set({
    uid: eu.uid,
    empresaId: eu.empresaId || null,
    gatewayId: gatewayAtivo,
    cobrancaIdExterna: cobranca.cobrancaIdExterna,
    valorCentavos,
    status: 'pendente',
    criadaEm: FieldValue.serverTimestamp(),
  });

  // Gateways de link (Mercado Pago/Asaas/PagBank/Stripe) devolvem
  // `checkoutUrl`; a Efí (PIX puro, sem link de checkout) devolve
  // `pixCopiaECola`/`qrCodeImagem` — a tela (macbtools-equipe/module.js)
  // sabe tratar os dois formatos.
  return {
    checkoutUrl: cobranca.checkoutUrl || null,
    pixCopiaECola: cobranca.pixCopiaECola || null,
    qrCodeImagem: cobranca.qrCodeImagem || null,
    recargaId: refRecarga.id,
  };
});
