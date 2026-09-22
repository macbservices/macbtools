// Mesmo padrão de `functions/_lib/auth.js` do crm-base-premium, adaptado ao
// vocabulário do MacbTools (papéis admin/gestor/membro + empresa, em vez de
// projeto/escopo — ver empresa.js).

import { getFirestore } from 'firebase-admin/firestore';
import { getApps, initializeApp } from 'firebase-admin/app';
import { HttpsError } from 'firebase-functions/v2/https';
import { alcancaEmpresa } from './empresa.js';

if (!getApps().length) initializeApp();

async function carregarUsuario(auth) {
  if (!auth) throw new HttpsError('unauthenticated', 'Faça login.');
  const snap = await getFirestore().doc(`usuarios/${auth.uid}`).get();
  if (!snap.exists || snap.data().ativo !== true) {
    throw new HttpsError('permission-denied', 'Acesso não autorizado.');
  }
  return { uid: auth.uid, ...snap.data() };
}

export async function assertMembro(auth) {
  return carregarUsuario(auth);
}

export async function assertAdmin(auth) {
  const u = await carregarUsuario(auth);
  if (u.papel !== 'admin') throw new HttpsError('permission-denied', 'Só administradores.');
  return u;
}

// O GESTOR: supervisiona filas/campanhas/conexões sem acesso a financeiro ou
// equipe. ADMIN passa por aqui também — admin é gestor mais o resto (mesmo
// raciocínio do chassis: o dono não pode precisar de uma segunda conta para
// transferir um atendimento).
export async function assertGestor(auth) {
  const u = await carregarUsuario(auth);
  if (!['admin', 'gestor'].includes(u.papel)) {
    throw new HttpsError('permission-denied', 'Só administradores e gestores.');
  }
  return u;
}

// A regra do Firestore já barra o navegador, mas as funções escrevem com
// poder de servidor (Admin SDK) — passam por cima das regras. Por isso toda
// função que age sobre dado de uma empresa específica precisa repetir esta
// checagem (mesmo motivo do `assertAlcanca` do chassis).
export function assertAlcancaEmpresa(usuario, empresaId) {
  if (!alcancaEmpresa(usuario, empresaId)) {
    throw new HttpsError(
      'permission-denied',
      'Você não pertence a esta empresa. Peça para um administrador.',
    );
  }
  return usuario;
}

export async function assertMembroDaEmpresa(auth, empresaId) {
  return assertAlcancaEmpresa(await carregarUsuario(auth), empresaId);
}

export async function assertGestorDaEmpresa(auth, empresaId) {
  return assertAlcancaEmpresa(await assertGestor(auth), empresaId);
}
