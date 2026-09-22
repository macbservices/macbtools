// Respostas rápidas: atalho de texto (ex.: "/bomdia") que expande para uma
// mensagem pronta — reescrita de `backend/src/models/QuickMessage.ts`.

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { assertMembroDaEmpresa } from '../_lib/auth.js';

// Pura: testável sem Firebase. Atalho não pode ter espaço (vira o comando
// que o atendente digita no meio da conversa, ex.: "/bomdia") nem ficar
// vazio.
export function validarRespostaRapida({ atalho, mensagem }) {
  const erros = [];
  if (!atalho || !atalho.trim()) erros.push('atalho é obrigatório');
  else if (/\s/.test(atalho.trim())) erros.push('atalho não pode ter espaço');
  if (!mensagem || !mensagem.trim()) erros.push('mensagem é obrigatória');
  return erros;
}

// Qualquer membro pode criar a própria resposta rápida — é uma ferramenta de
// produtividade pessoal do atendente, não uma configuração da empresa (por
// isso `assertMembroDaEmpresa`, não `assertGestorDaEmpresa`, diferente de
// tags/filas).
export const criarRespostaRapida = onCall(async request => {
  const { empresaId, atalho, mensagem } = request.data || {};
  if (!empresaId) throw new HttpsError('invalid-argument', 'empresaId é obrigatório.');
  const usuario = await assertMembroDaEmpresa(request.auth, empresaId);

  const erros = validarRespostaRapida({ atalho, mensagem });
  if (erros.length) throw new HttpsError('invalid-argument', erros.join('; '));

  const db = getFirestore();
  const ref = await db.collection('dados/app/respostas-rapidas').add({
    empresaId,
    usuarioId: usuario.uid,
    atalho: atalho.trim(),
    mensagem: mensagem.trim(),
    criadaEm: FieldValue.serverTimestamp(),
  });
  return { id: ref.id };
});

export const removerRespostaRapida = onCall(async request => {
  const { respostaId } = request.data || {};
  if (!respostaId) throw new HttpsError('invalid-argument', 'respostaId é obrigatório.');

  const db = getFirestore();
  const snap = await db.doc(`dados/app/respostas-rapidas/${respostaId}`).get();
  if (!snap.exists) return { ok: true };

  const dados = snap.data();
  const usuario = await assertMembroDaEmpresa(request.auth, dados.empresaId);
  // Cada atendente só apaga a própria resposta rápida (gestor+ apaga
  // qualquer uma, mesma régua de "gestor cuida do dia a dia" das outras
  // funções desta fase).
  if (dados.usuarioId !== usuario.uid && !['admin', 'gestor'].includes(usuario.papel)) {
    throw new HttpsError('permission-denied', 'Esta resposta rápida não é sua.');
  }

  await snap.ref.delete();
  return { ok: true };
});
