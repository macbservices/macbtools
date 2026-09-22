// Tags: rótulos coloridos aplicados a tickets/contatos (reescrita de
// `backend/src/models/Tag.ts` + `TagController.ts`). Também usada como
// coluna do Kanban (Fase 3, `modules/macbtools-kanban/`), por isso o campo
// `kanban` guarda a ordem das colunas — mesmo nome de campo do modelo atual.

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { assertGestorDaEmpresa } from '../_lib/auth.js';

const CORES_HEX = /^#[0-9a-fA-F]{6}$/;

// Pura: testável sem Firebase.
export function validarTag({ nome, cor }) {
  const erros = [];
  if (!nome || !nome.trim()) erros.push('nome é obrigatório');
  if (cor && !CORES_HEX.test(cor)) erros.push('cor precisa ser um hexadecimal tipo #RRGGBB');
  return erros;
}

export const criarTag = onCall(async request => {
  const { empresaId, nome, cor, kanban } = request.data || {};
  if (!empresaId) throw new HttpsError('invalid-argument', 'empresaId é obrigatório.');
  await assertGestorDaEmpresa(request.auth, empresaId);

  const erros = validarTag({ nome, cor });
  if (erros.length) throw new HttpsError('invalid-argument', erros.join('; '));

  const db = getFirestore();
  const ref = await db.collection('dados/app/tags').add({
    empresaId,
    nome: nome.trim(),
    cor: cor || '#7c3aed',
    kanban: kanban ?? null,
    criadaEm: FieldValue.serverTimestamp(),
  });
  return { id: ref.id };
});

export const removerTag = onCall(async request => {
  const { tagId } = request.data || {};
  if (!tagId) throw new HttpsError('invalid-argument', 'tagId é obrigatório.');

  const db = getFirestore();
  const snap = await db.doc(`dados/app/tags/${tagId}`).get();
  if (!snap.exists) return { ok: true }; // já não existe — remover é idempotente

  await assertGestorDaEmpresa(request.auth, snap.data().empresaId);
  await snap.ref.delete();
  return { ok: true };
});
