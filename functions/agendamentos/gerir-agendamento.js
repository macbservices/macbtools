// Agendamento de mensagem — reescrita de `backend/src/models/Schedule.ts`.
// O envio de verdade acontece em `despachar-agendamentos.js` (Cloud
// Scheduler, roda a cada minuto); aqui é só o CRUD.

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, Timestamp, FieldValue } from 'firebase-admin/firestore';
import { assertGestorDaEmpresa } from '../_lib/auth.js';

// Pura: testável sem Firebase. `agoraMs` é injetado (não `Date.now()` direto)
// pra dar pra testar "não pode agendar no passado" sem depender do relógio
// real no momento em que o teste rodar.
export function validarAgendamento({ corpo, enviarEmMs }, agoraMs = Date.now()) {
  const erros = [];
  if (!corpo || !corpo.trim()) erros.push('corpo da mensagem é obrigatório');
  if (!enviarEmMs || Number.isNaN(enviarEmMs)) erros.push('data de envio é obrigatória');
  else if (enviarEmMs <= agoraMs) erros.push('data de envio precisa ser no futuro');
  return erros;
}

export const criarAgendamento = onCall(async request => {
  const { empresaId, conexaoId, contatoId, corpo, enviarEm } = request.data || {};
  if (!empresaId || !conexaoId || !contatoId) {
    throw new HttpsError('invalid-argument', 'empresaId, conexaoId e contatoId são obrigatórios.');
  }
  const usuario = await assertGestorDaEmpresa(request.auth, empresaId);

  const enviarEmMs = Number(enviarEm);
  const erros = validarAgendamento({ corpo, enviarEmMs });
  if (erros.length) throw new HttpsError('invalid-argument', erros.join('; '));

  const db = getFirestore();
  const ref = await db.collection('dados/app/agendamentos').add({
    empresaId,
    conexaoId,
    contatoId,
    corpo: corpo.trim(),
    enviarEm: Timestamp.fromMillis(enviarEmMs),
    status: 'pendente',
    criadoPor: usuario.uid,
    criadoEm: FieldValue.serverTimestamp(),
  });
  return { id: ref.id };
});

export const cancelarAgendamento = onCall(async request => {
  const { agendamentoId } = request.data || {};
  if (!agendamentoId) throw new HttpsError('invalid-argument', 'agendamentoId é obrigatório.');

  const db = getFirestore();
  const ref = db.doc(`dados/app/agendamentos/${agendamentoId}`);
  const snap = await ref.get();
  if (!snap.exists) return { ok: true };

  const dados = snap.data();
  await assertGestorDaEmpresa(request.auth, dados.empresaId);

  if (dados.status !== 'pendente') {
    throw new HttpsError(
      'failed-precondition',
      `Este agendamento já está "${dados.status}" — só dá para cancelar o que ainda está pendente.`,
    );
  }

  await ref.update({ status: 'cancelado', atualizadoEm: FieldValue.serverTimestamp() });
  return { ok: true };
});
