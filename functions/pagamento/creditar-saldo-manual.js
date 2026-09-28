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

function erroValidacao(msg) {
  const e = new Error(msg);
  e.ehValidacao = true;
  return e;
}

// Núcleo com dependências injetadas — mesmo padrão de `criarUsuarioCore`
// (functions/equipe/criar-usuario.js): testável contra o EMULADOR do
// Firestore de verdade (não o dublê em memória, que ignora
// `FieldValue.increment` de propósito — ver test/_firestore-falso.js),
// sem precisar de um token de admin autenticado.
export async function creditarSaldoManualCore({ uid, valorReais, motivo }, deps) {
  const valorCentavos = Math.round(Number(valorReais) * 100);

  if (!uid) throw erroValidacao('Diga de quem é a recarga.');
  if (!Number.isFinite(valorCentavos) || valorCentavos < VALOR_MINIMO_CENTAVOS) {
    throw erroValidacao('Valor precisa ser maior que zero.');
  }

  const usuario = await deps.buscarUsuario(uid);
  if (!usuario) throw erroValidacao('Essa pessoa não está mais na equipe.');

  const recargaId = await deps.criarRecarga({
    uid,
    empresaId: usuario.empresaId || null,
    valorCentavos,
    motivo: motivo ? String(motivo).slice(0, 300) : null,
  });

  await deps.creditarSaldo(uid, valorCentavos);

  await deps.registrarAuditoria({
    empresaId: usuario.empresaId || null,
    alvoId: uid,
    valorCentavos,
    motivo: motivo || null,
  });

  return { ok: true, recargaId };
}

// As dependências DE VERDADE (Admin SDK) — separadas pra poder testar
// `creditarSaldoManualCore` contra o EMULADOR do Firestore com o mesmo
// código que roda em produção, em vez de reescrever uma cópia só pro
// teste (que poderia divergir sem ninguém notar).
export function dependenciasReais(db, euUid) {
  return {
    buscarUsuario: async uid => {
      const snap = await db.doc(`usuarios/${uid}`).get();
      return snap.exists ? snap.data() : null;
    },
    criarRecarga: async ({ uid, empresaId, valorCentavos, motivo }) => {
      const ref = db.collection('dados/app/recargas').doc();
      await ref.set({
        uid,
        empresaId,
        gatewayId: 'manual',
        cobrancaIdExterna: null,
        valorCentavos,
        valorConfirmadoCentavos: valorCentavos,
        status: 'confirmada',
        motivo,
        creditadaPor: euUid,
        criadaEm: FieldValue.serverTimestamp(),
        confirmadaEm: FieldValue.serverTimestamp(),
      });
      return ref.id;
    },
    creditarSaldo: async (uid, valorCentavos) => {
      await db.doc(`usuarios/${uid}`).update({ saldoCentavos: FieldValue.increment(valorCentavos) });
    },
    registrarAuditoria: async ({ empresaId, alvoId, valorCentavos, motivo }) =>
      registrarAuditoria({
        empresaId,
        uid: euUid,
        acao: 'creditar_saldo_manual',
        alvoTipo: 'usuario',
        alvoId,
        detalhes: { valorCentavos, motivo },
      }),
  };
}

export const creditarSaldoManual = onCall(async request => {
  const eu = await assertAdmin(request.auth);
  const db = getFirestore();

  try {
    return await creditarSaldoManualCore(request.data, dependenciasReais(db, eu.uid));
  } catch (e) {
    if (e.ehValidacao) throw new HttpsError('invalid-argument', e.message);
    console.error('creditarSaldoManual falhou:', e, '| quem pediu:', eu && eu.email);
    throw new HttpsError('internal', 'Não consegui creditar o saldo agora. Tente de novo.');
  }
});
