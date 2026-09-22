// Chat interno (equipe-a-equipe, não é WhatsApp) — reescrita de `Chat.ts` +
// `ChatUser.ts` + `ChatMessage.ts`. Simplificado pro Firestore: em vez de um
// join table `ChatUser`, os participantes ficam num array no próprio
// documento do chat, e "não lidas por pessoa" é um mapa
// `{ [uid]: quantidade }` no mesmo documento — dá pra fazer isso porque um
// chat tem poucos participantes (não é um canal de milhares de pessoas).

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { assertMembroDaEmpresa } from '../_lib/auth.js';

export const criarChat = onCall(async request => {
  const { empresaId, titulo, participantes } = request.data || {};
  if (!empresaId || !Array.isArray(participantes) || !participantes.length) {
    throw new HttpsError('invalid-argument', 'empresaId e participantes (lista) são obrigatórios.');
  }
  const usuario = await assertMembroDaEmpresa(request.auth, empresaId);

  // O criador sempre entra na lista, mesmo que tenha esquecido de se
  // incluir — um chat que o próprio dono não consegue ver é um bug
  // silencioso clássico.
  const listaCompleta = [...new Set([usuario.uid, ...participantes])];

  const db = getFirestore();
  const ref = await db.collection('dados/app/chats').add({
    empresaId,
    titulo: titulo || '',
    donoId: usuario.uid,
    participantes: listaCompleta,
    naoLidas: Object.fromEntries(listaCompleta.map(uid => [uid, 0])),
    ultimaMensagem: '',
    criadoEm: FieldValue.serverTimestamp(),
    atualizadoEm: FieldValue.serverTimestamp(),
  });
  return { id: ref.id };
});

export const enviarMensagemDeChat = onCall(async request => {
  const { chatId, texto } = request.data || {};
  if (!chatId || !texto?.trim()) throw new HttpsError('invalid-argument', 'chatId e texto são obrigatórios.');

  const db = getFirestore();
  const refChat = db.doc(`dados/app/chats/${chatId}`);
  const snapChat = await refChat.get();
  if (!snapChat.exists) throw new HttpsError('not-found', 'Chat não encontrado.');
  const chat = snapChat.data();

  const usuario = await assertMembroDaEmpresa(request.auth, chat.empresaId);
  if (!chat.participantes.includes(usuario.uid)) {
    throw new HttpsError('permission-denied', 'Você não participa desta conversa.');
  }

  await db.collection(`dados/app/chats/${chatId}/mensagens`).add({
    empresaId: chat.empresaId, // repetido aqui pela mesma razão de arquivos/itens — a regra do item lê direto, sem get() no pai
    remetenteId: usuario.uid,
    texto: texto.trim(),
    criadaEm: FieldValue.serverTimestamp(),
  });

  // Incrementa não-lidas de todo mundo, MENOS de quem está mandando —
  // ninguém precisa de badge de "não lida" na própria mensagem.
  const naoLidasAtualizadas = { ...chat.naoLidas };
  for (const participanteId of chat.participantes) {
    if (participanteId === usuario.uid) continue;
    naoLidasAtualizadas[participanteId] = (naoLidasAtualizadas[participanteId] || 0) + 1;
  }

  await refChat.update({
    ultimaMensagem: texto.trim(),
    naoLidas: naoLidasAtualizadas,
    atualizadoEm: FieldValue.serverTimestamp(),
  });

  return { ok: true };
});

export const marcarChatComoLido = onCall(async request => {
  const { chatId } = request.data || {};
  if (!chatId) throw new HttpsError('invalid-argument', 'chatId é obrigatório.');

  const db = getFirestore();
  const refChat = db.doc(`dados/app/chats/${chatId}`);
  const snapChat = await refChat.get();
  if (!snapChat.exists) return { ok: true };
  const chat = snapChat.data();

  const usuario = await assertMembroDaEmpresa(request.auth, chat.empresaId);
  if (!chat.participantes.includes(usuario.uid)) {
    throw new HttpsError('permission-denied', 'Você não participa desta conversa.');
  }

  await refChat.update({ [`naoLidas.${usuario.uid}`]: 0 });
  return { ok: true };
});
