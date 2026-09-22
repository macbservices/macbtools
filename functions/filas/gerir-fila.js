// Filas (departamentos de atendimento) — reescrita de
// `backend/src/models/Queue.ts`. Cada conexão/ticket é atribuído a uma fila;
// a URA (functions/filas/gerir-opcao-ura.js) é a árvore de menus que decide
// pra qual fila um contato vai, conforme a opção que ele digita.

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { assertGestorDaEmpresa } from '../_lib/auth.js';

export function validarFila({ nome, cor }) {
  const erros = [];
  if (!nome || !nome.trim()) erros.push('nome é obrigatório');
  if (!cor || !/^#[0-9a-fA-F]{6}$/.test(cor)) erros.push('cor precisa ser um hexadecimal tipo #RRGGBB');
  return erros;
}

export const criarFila = onCall(async request => {
  const { empresaId, nome, cor, saudacao, foraDoExpediente } = request.data || {};
  if (!empresaId) throw new HttpsError('invalid-argument', 'empresaId é obrigatório.');
  await assertGestorDaEmpresa(request.auth, empresaId);

  const erros = validarFila({ nome, cor });
  if (erros.length) throw new HttpsError('invalid-argument', erros.join('; '));

  const db = getFirestore();
  const ref = await db.collection('dados/app/filas').add({
    empresaId,
    nome: nome.trim(),
    cor,
    saudacao: saudacao || '',
    foraDoExpediente: foraDoExpediente || '',
    criadaEm: FieldValue.serverTimestamp(),
  });
  return { id: ref.id };
});

export const removerFila = onCall(async request => {
  const { filaId } = request.data || {};
  if (!filaId) throw new HttpsError('invalid-argument', 'filaId é obrigatório.');

  const db = getFirestore();
  const snap = await db.doc(`dados/app/filas/${filaId}`).get();
  if (!snap.exists) return { ok: true };

  await assertGestorDaEmpresa(request.auth, snap.data().empresaId);

  // Apagar a fila não pode deixar as opções de URA dela órfãs — o service
  // atual (QueueService) também limpa em cascata; aqui é explícito porque o
  // Firestore não tem `onDelete: CASCADE` do Postgres.
  const opcoes = await db
    .collection('dados/app/opcoes-ura')
    .where('filaId', '==', filaId)
    .get();
  const lote = db.batch();
  opcoes.docs.forEach(doc => lote.delete(doc.ref));
  lote.delete(snap.ref);
  await lote.commit();

  return { ok: true };
});
