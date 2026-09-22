// Campanha de disparo em massa — reescrita de `Campaign.ts`. O CRUD mora
// aqui; o pipeline de disparo em si (achar campanhas programadas, preparar
// os envios, mandar de verdade) mora em `despachar-campanhas.js`.

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, Timestamp, FieldValue } from 'firebase-admin/firestore';
import { assertGestorDaEmpresa } from '../_lib/auth.js';

export function validarCampanha({ nome, mensagem, programadaParaMs }, agoraMs = Date.now()) {
  const erros = [];
  if (!nome || !nome.trim()) erros.push('nome é obrigatório');
  if (!mensagem || !mensagem.trim()) erros.push('mensagem é obrigatória');
  if (!programadaParaMs || Number.isNaN(programadaParaMs)) erros.push('data de disparo é obrigatória');
  else if (programadaParaMs <= agoraMs) erros.push('data de disparo precisa ser no futuro');
  return erros;
}

export const criarCampanha = onCall(async request => {
  const { empresaId, conexaoId, listaId, nome, mensagem, programadaPara } = request.data || {};
  if (!empresaId || !conexaoId || !listaId) {
    throw new HttpsError('invalid-argument', 'empresaId, conexaoId e listaId são obrigatórios.');
  }
  const usuario = await assertGestorDaEmpresa(request.auth, empresaId);

  const programadaParaMs = Number(programadaPara);
  const erros = validarCampanha({ nome, mensagem, programadaParaMs });
  if (erros.length) throw new HttpsError('invalid-argument', erros.join('; '));

  const db = getFirestore();
  const ref = await db.collection('dados/app/campanhas').add({
    empresaId,
    conexaoId,
    listaId,
    nome: nome.trim(),
    mensagem: mensagem.trim(),
    programadaPara: Timestamp.fromMillis(programadaParaMs),
    status: 'programada',
    totalDeEnvios: 0,
    enviosResolvidos: 0, // enviados + falhados — ver campanhaEstaConcluida em pipeline.js
    criadoPor: usuario.uid,
    criadaEm: FieldValue.serverTimestamp(),
  });
  return { id: ref.id };
});

export const cancelarCampanha = onCall(async request => {
  const { campanhaId } = request.data || {};
  if (!campanhaId) throw new HttpsError('invalid-argument', 'campanhaId é obrigatório.');

  const db = getFirestore();
  const ref = db.doc(`dados/app/campanhas/${campanhaId}`);
  const snap = await ref.get();
  if (!snap.exists) return { ok: true };
  const campanha = snap.data();

  await assertGestorDaEmpresa(request.auth, campanha.empresaId);

  if (!['programada', 'em_andamento'].includes(campanha.status)) {
    throw new HttpsError(
      'failed-precondition',
      `Esta campanha já está "${campanha.status}" — só dá pra cancelar programada ou em andamento.`,
    );
  }

  await ref.update({ status: 'cancelada', atualizadaEm: FieldValue.serverTimestamp() });
  return { ok: true };
});
