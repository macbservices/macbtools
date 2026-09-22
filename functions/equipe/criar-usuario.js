// Convida/cadastra um novo membro da equipe. Mesmo padrão do
// crm-base-premium (functions/equipe/criar-usuario.js), adaptado: sem lista
// de "projetos" — aqui é `empresaId` único (gestor/membro pertencem a UMA
// empresa-cliente; admin não pertence a nenhuma em particular, alcança
// todas — ver docs/decisoes.md item 1).

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { assertAdmin } from '../_lib/auth.js';
import { sincronizarClaimSemDerrubar } from '../_lib/claims.js';
import { registrarAuditoria } from '../_lib/auditoria.js';

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function erroValidacao(msg) {
  const e = new Error(msg);
  e.ehValidacao = true;
  return e;
}

// Núcleo puro com dependências injetadas — testável sem Firebase.
export async function criarUsuarioCore(dados, deps) {
  const { nome, email, papel, empresaId } = dados || {};
  if (!nome || !nome.trim()) throw erroValidacao('nome obrigatório');
  if (!EMAIL_RE.test(email || '')) throw erroValidacao('email inválido');
  if (!['membro', 'gestor', 'admin'].includes(papel)) throw erroValidacao('papel inválido');
  // admin não tem empresa (alcança todas); gestor/membro precisam de uma.
  if (papel !== 'admin' && !empresaId) throw erroValidacao('empresaId é obrigatório pra gestor/membro');

  let uid;
  let adotado = false;
  try {
    ({ uid } = await deps.criarAuthUser({ email, displayName: nome }));
  } catch (e) {
    if (!e || e.code !== 'auth/email-already-exists') throw e;
    const existente = await deps.acharAuthUserPorEmail(email);
    if (!existente) throw e;
    if (await deps.usuarioJaCadastrado(existente.uid)) {
      const dup = new Error('Esse email já está cadastrado.');
      dup.ehDuplicado = true;
      throw dup;
    }
    uid = existente.uid;
    adotado = true;
  }

  try {
    await deps.gravarUsuario(uid, {
      nome,
      email,
      papel,
      ativo: true,
      empresaId: papel === 'admin' ? null : empresaId,
    });
  } catch (e) {
    // Rollback: evita usuário de auth órfão. Só do que ESTA chamada criou —
    // apagar um login que já existia tiraria da pessoa o acesso ao Google.
    if (!adotado && deps.removerAuthUser) {
      try {
        await deps.removerAuthUser(uid);
      } catch {
        /* rollback best-effort */
      }
    }
    throw e;
  }
  return { uid, email, adotado };
}

export const criarUsuario = onCall(async request => {
  const eu = await assertAdmin(request.auth);
  const deps = {
    criarAuthUser: d => getAuth().createUser(d),
    acharAuthUserPorEmail: e =>
      getAuth()
        .getUserByEmail(e)
        .catch(() => null),
    usuarioJaCadastrado: async uid => (await getFirestore().doc(`usuarios/${uid}`).get()).exists,
    removerAuthUser: uid => getAuth().deleteUser(uid),
    gravarUsuario: async (uid, d) => {
      await getFirestore()
        .doc(`usuarios/${uid}`)
        .set({ ...d, criadoPor: request.auth.uid, criadoEm: FieldValue.serverTimestamp() });
      await sincronizarClaimSemDerrubar(uid, { ativo: d.ativo, papel: d.papel, empresaId: d.empresaId });
    },
  };

  try {
    const r = await criarUsuarioCore(request.data, deps);
    await registrarAuditoria({
      empresaId: request.data?.empresaId || null,
      uid: eu.uid,
      acao: 'criar_usuario',
      alvoTipo: 'usuario',
      alvoId: r.uid,
      detalhes: { papel: request.data?.papel },
    });
    return r;
  } catch (e) {
    if (e && e.ehValidacao) throw new HttpsError('invalid-argument', e.message);
    if (e && (e.ehDuplicado || e.code === 'auth/email-already-exists')) {
      throw new HttpsError('already-exists', 'Essa pessoa já está na equipe.');
    }
    console.error('criarUsuario falhou:', e);
    throw new HttpsError('internal', 'Não consegui cadastrar agora. Tente de novo.');
  }
});
