// Item da base de conhecimento — reescrita de `KnowledgeBaseItem.ts`. A
// busca em si mora em `base-de-conhecimento.js` (pura, testada à parte).

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { assertGestorDaEmpresa } from '../_lib/auth.js';

export const criarItemDeConhecimento = onCall(async request => {
  const { empresaId, promptId, titulo, conteudo } = request.data || {};
  if (!empresaId || !promptId || !titulo?.trim() || !conteudo?.trim()) {
    throw new HttpsError('invalid-argument', 'empresaId, promptId, titulo e conteudo são obrigatórios.');
  }
  await assertGestorDaEmpresa(request.auth, empresaId);

  const db = getFirestore();
  const ref = await db.collection('dados/app/base-de-conhecimento').add({
    empresaId,
    promptId,
    titulo: titulo.trim(),
    conteudo: conteudo.trim(),
    ativo: true,
    criadoEm: FieldValue.serverTimestamp(),
  });
  return { id: ref.id };
});

export const removerItemDeConhecimento = onCall(async request => {
  const { itemId } = request.data || {};
  if (!itemId) throw new HttpsError('invalid-argument', 'itemId é obrigatório.');

  const db = getFirestore();
  const snap = await db.doc(`dados/app/base-de-conhecimento/${itemId}`).get();
  if (!snap.exists) return { ok: true };
  await assertGestorDaEmpresa(request.auth, snap.data().empresaId);
  await snap.ref.delete();
  return { ok: true };
});
