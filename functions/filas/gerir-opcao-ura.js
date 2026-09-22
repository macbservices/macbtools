// CRUD das opções de menu (URA) de uma fila — a lógica de decisão da árvore
// em si mora em `arvore-ura.js` (pura, testada à parte).

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { assertGestorDaEmpresa } from '../_lib/auth.js';

export function validarOpcaoDeMenu({ opcao, titulo }) {
  const erros = [];
  if (!opcao || !String(opcao).trim()) erros.push('opção (o número/tecla) é obrigatória');
  if (!titulo || !titulo.trim()) erros.push('título é obrigatório');
  return erros;
}

export const criarOpcaoDeMenu = onCall(async request => {
  const { empresaId, filaId, parentId, opcao, titulo, mensagem } = request.data || {};
  if (!empresaId || !filaId) {
    throw new HttpsError('invalid-argument', 'empresaId e filaId são obrigatórios.');
  }
  await assertGestorDaEmpresa(request.auth, empresaId);

  const erros = validarOpcaoDeMenu({ opcao, titulo });
  if (erros.length) throw new HttpsError('invalid-argument', erros.join('; '));

  const db = getFirestore();

  // Dois irmãos com o mesmo dígito no mesmo nível é uma URA ambígua (o
  // contato digita "1" e ninguém sabe qual das duas opções ele quis) — barra
  // aqui, antes de gravar, em vez de deixar acontecer em produção e alguém
  // descobrir só quando um cliente reclamar de menu bugado.
  const irmaos = await db
    .collection('dados/app/opcoes-ura')
    .where('filaId', '==', filaId)
    .where('parentId', '==', parentId ?? null)
    .where('opcao', '==', String(opcao).trim())
    .limit(1)
    .get();
  if (!irmaos.empty) {
    throw new HttpsError(
      'already-exists',
      `Já existe uma opção "${opcao}" neste mesmo nível do menu.`,
    );
  }

  const ref = await db.collection('dados/app/opcoes-ura').add({
    empresaId,
    filaId,
    parentId: parentId ?? null,
    opcao: String(opcao).trim(),
    titulo: titulo.trim(),
    mensagem: mensagem || '',
    criadaEm: FieldValue.serverTimestamp(),
  });
  return { id: ref.id };
});

export const removerOpcaoDeMenu = onCall(async request => {
  const { opcaoId } = request.data || {};
  if (!opcaoId) throw new HttpsError('invalid-argument', 'opcaoId é obrigatório.');

  const db = getFirestore();
  const snap = await db.doc(`dados/app/opcoes-ura/${opcaoId}`).get();
  if (!snap.exists) return { ok: true };

  await assertGestorDaEmpresa(request.auth, snap.data().empresaId);

  // Remover em cascata os filhos (e netos, etc.) — senão a árvore fica com
  // nós órfãos que `montarArvore` (arvore-ura.js) trata como raiz solta,
  // aparecendo fora do lugar pro atendente que for editar o menu depois.
  await removerSubarvore(db, opcaoId);
  return { ok: true };
});

async function removerSubarvore(db, opcaoId) {
  const filhos = await db.collection('dados/app/opcoes-ura').where('parentId', '==', opcaoId).get();
  for (const filho of filhos.docs) {
    // eslint-disable-next-line no-await-in-loop
    await removerSubarvore(db, filho.id);
  }
  await db.doc(`dados/app/opcoes-ura/${opcaoId}`).delete();
}
