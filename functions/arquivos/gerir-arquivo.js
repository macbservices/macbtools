// Listas de arquivos reutilizáveis (catálogo de mídia pra campanhas/
// respostas rápidas) — reescrita de `Files.ts` + `FilesOptions.ts`. O
// UPLOAD em si acontece direto do client pro Firebase Storage
// (`servicos.storage.enviar`, já provido pelo chassis) — esta function só
// registra o item na lista depois do upload terminar, com a URL que o
// Storage devolveu.
//
// ⚠️ `storage.rules` (quem pode enviar/ler no Storage) ainda não foi escrito
// nesta transformação — pendência registrada em docs/decisoes.md, não
// escondida. Sem essa regra, o comportamento padrão do Storage é negar
// tudo, então isto aqui não abre brecha nenhuma sozinho — só não FUNCIONA
// até a regra ser escrita.

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { assertGestorDaEmpresa } from '../_lib/auth.js';

export const criarListaDeArquivos = onCall(async request => {
  const { empresaId, nome } = request.data || {};
  if (!empresaId || !nome?.trim()) throw new HttpsError('invalid-argument', 'empresaId e nome são obrigatórios.');
  await assertGestorDaEmpresa(request.auth, empresaId);

  const db = getFirestore();
  const ref = await db.collection('dados/app/arquivos').add({
    empresaId,
    nome: nome.trim(),
    criadaEm: FieldValue.serverTimestamp(),
  });
  return { id: ref.id };
});

// Chamado DEPOIS do upload (`servicos.storage.enviar`) já ter terminado no
// client — esta function só grava o resultado, não lida com o arquivo em si.
export const adicionarItemNaListaDeArquivos = onCall(async request => {
  const { listaId, nome, urlArquivo, tipoMidia } = request.data || {};
  if (!listaId || !nome?.trim() || !urlArquivo) {
    throw new HttpsError('invalid-argument', 'listaId, nome e urlArquivo são obrigatórios.');
  }

  const db = getFirestore();
  const snapLista = await db.doc(`dados/app/arquivos/${listaId}`).get();
  if (!snapLista.exists) throw new HttpsError('not-found', 'Lista de arquivos não encontrada.');
  await assertGestorDaEmpresa(request.auth, snapLista.data().empresaId);

  const ref = await db.collection(`dados/app/arquivos/${listaId}/itens`).add({
    empresaId: snapLista.data().empresaId, // repetido aqui (não só no pai) porque a regra do item lê direto deste campo, sem get() no pai
    nome: nome.trim(),
    urlArquivo,
    tipoMidia: tipoMidia || 'documento',
    criadoEm: FieldValue.serverTimestamp(),
  });
  return { id: ref.id };
});

export const removerListaDeArquivos = onCall(async request => {
  const { listaId } = request.data || {};
  if (!listaId) throw new HttpsError('invalid-argument', 'listaId é obrigatório.');

  const db = getFirestore();
  const ref = db.doc(`dados/app/arquivos/${listaId}`);
  const snap = await ref.get();
  if (!snap.exists) return { ok: true };
  await assertGestorDaEmpresa(request.auth, snap.data().empresaId);

  const itens = await ref.collection('itens').get();
  const lote = db.batch();
  itens.docs.forEach(doc => lote.delete(doc.ref));
  lote.delete(ref);
  await lote.commit();
  return { ok: true };
});
