// Anúncios (mural interno) — reescrita de `Announcement.ts`. No app atual é
// `isSuper` quem escreve (dono da SaaS, cross-empresa); aqui isolação é por
// projeto Firebase (ver docs/decisoes.md, item 1), então quem escreve é
// `admin` — o nível mais alto que existe dentro de uma instalação.

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { assertAdmin } from '../_lib/auth.js';

const PRIORIDADES = ['baixa', 'media', 'alta'];

export function validarAnuncio({ titulo, texto, prioridade }) {
  const erros = [];
  if (!titulo || !titulo.trim()) erros.push('título é obrigatório');
  if (!texto || !texto.trim()) erros.push('texto é obrigatório');
  if (prioridade && !PRIORIDADES.includes(prioridade)) erros.push('prioridade precisa ser baixa, media ou alta');
  return erros;
}

export const criarAnuncio = onCall(async request => {
  const { empresaId, titulo, texto, prioridade } = request.data || {};
  if (!empresaId) throw new HttpsError('invalid-argument', 'empresaId é obrigatório.');
  await assertAdmin(request.auth);

  const erros = validarAnuncio({ titulo, texto, prioridade });
  if (erros.length) throw new HttpsError('invalid-argument', erros.join('; '));

  const db = getFirestore();
  const ref = await db.collection('dados/app/anuncios').add({
    empresaId,
    titulo: titulo.trim(),
    texto: texto.trim(),
    prioridade: prioridade || 'baixa',
    criadoEm: FieldValue.serverTimestamp(),
  });
  return { id: ref.id };
});

export const removerAnuncio = onCall(async request => {
  const { anuncioId } = request.data || {};
  if (!anuncioId) throw new HttpsError('invalid-argument', 'anuncioId é obrigatório.');
  await assertAdmin(request.auth);

  await getFirestore().doc(`dados/app/anuncios/${anuncioId}`).delete();
  return { ok: true };
});
