// Central de ajuda (vídeos/links tutoriais) — reescrita de `Help.ts`.
// Escrita só por admin, leitura por toda a equipe (mesmo padrão de
// anúncios).

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { assertAdmin } from '../_lib/auth.js';

export function validarItemDeAjuda({ titulo, link }) {
  const erros = [];
  if (!titulo || !titulo.trim()) erros.push('título é obrigatório');
  if (!link || !link.trim()) erros.push('link é obrigatório');
  return erros;
}

export const criarItemDeAjuda = onCall(async request => {
  const { empresaId, titulo, descricao, video, link } = request.data || {};
  if (!empresaId) throw new HttpsError('invalid-argument', 'empresaId é obrigatório.');
  await assertAdmin(request.auth);

  const erros = validarItemDeAjuda({ titulo, link });
  if (erros.length) throw new HttpsError('invalid-argument', erros.join('; '));

  const db = getFirestore();
  const ref = await db.collection('dados/app/ajuda').add({
    empresaId,
    titulo: titulo.trim(),
    descricao: descricao || '',
    video: video || '',
    link: link.trim(),
    criadoEm: FieldValue.serverTimestamp(),
  });
  return { id: ref.id };
});

export const removerItemDeAjuda = onCall(async request => {
  const { itemId } = request.data || {};
  if (!itemId) throw new HttpsError('invalid-argument', 'itemId é obrigatório.');
  await assertAdmin(request.auth);
  await getFirestore().doc(`dados/app/ajuda/${itemId}`).delete();
  return { ok: true };
});
