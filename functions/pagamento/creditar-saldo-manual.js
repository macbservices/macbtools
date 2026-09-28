// Recarga manual: o admin credita saldo direto na conta de um gestor, sem
// passar pelo gateway. Dois usos de verdade:
//
//   1. O gestor pagou POR FORA do sistema (transferência, dinheiro na mão) —
//      sem isto, o admin não teria como refletir esse pagamento no saldo
//      que a régua de disparo confere.
//   2. Testar o fluxo de cota/saldo/disparo sem depender do simulador de
//      pagamento de um gateway em homologação.
//
// Grava em `dados/app/recargas` com `gatewayId: 'manual'` — mesma coleção
// das recargas por gateway, pro histórico do gestor (e do admin) mostrar
// as duas juntas, sem tela separada. Também registra em auditoria: é
// dinheiro entrando sem comprovante de gateway nenhum, é exatamente o tipo
// de ação que "quem fez, quando, quanto" precisa responder depois.

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { assertAdmin } from '../_lib/auth.js';
import { registrarAuditoria } from '../_lib/auditoria.js';

const VALOR_MINIMO_CENTAVOS = 1; // manual não tem taxa de gateway pra proteger — só não aceita zero/negativo

export const creditarSaldoManual = onCall(async request => {
  const eu = await assertAdmin(request.auth);
  const { uid, valorReais, motivo } = request.data || {};
  const valorCentavos = Math.round(Number(valorReais) * 100);

  if (!uid) {
    throw new HttpsError('invalid-argument', 'Diga de quem é a recarga.');
  }
  if (!Number.isFinite(valorCentavos) || valorCentavos < VALOR_MINIMO_CENTAVOS) {
    throw new HttpsError('invalid-argument', 'Valor precisa ser maior que zero.');
  }

  const db = getFirestore();
  const usuarioSnap = await db.doc(`usuarios/${uid}`).get();
  if (!usuarioSnap.exists) {
    throw new HttpsError('not-found', 'Essa pessoa não está mais na equipe.');
  }
  const usuario = usuarioSnap.data();

  const refRecarga = db.collection('dados/app/recargas').doc();

  await refRecarga.set({
    uid,
    empresaId: usuario.empresaId || null,
    gatewayId: 'manual',
    cobrancaIdExterna: null,
    valorCentavos,
    valorConfirmadoCentavos: valorCentavos,
    status: 'confirmada',
    motivo: motivo ? String(motivo).slice(0, 300) : null,
    creditadaPor: eu.uid,
    criadaEm: FieldValue.serverTimestamp(),
    confirmadaEm: FieldValue.serverTimestamp(),
  });

  await db.doc(`usuarios/${uid}`).update({
    saldoCentavos: FieldValue.increment(valorCentavos),
  });

  await registrarAuditoria({
    empresaId: usuario.empresaId || null,
    uid: eu.uid,
    acao: 'creditar_saldo_manual',
    alvoTipo: 'usuario',
    alvoId: uid,
    detalhes: { valorCentavos, motivo: motivo || null },
  });

  return { ok: true, recargaId: refRecarga.id };
});
