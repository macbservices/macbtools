// O primeiro login desta instalação vira admin, automaticamente — sem isto,
// não existe caminho nenhum pra ligar o sistema (usuarios/{uid} é write:false
// pro client, e sem um admin não tem quem chame criarUsuario). Mesmo padrão
// do crm-base-premium (functions/equipe/bootstrap-admin.js).
//
// ⚠️ JANELA DE EXPOSIÇÃO CONHECIDA E ACEITA (mesma do chassis, registrada
// aqui e em docs/decisoes.md): entre o deploy e o primeiro login, QUALQUER
// conta Google que chamar esta function vira admin. Mitigação é
// operacional, não técnica — logar você mesmo assim que o deploy terminar.
// O sentinela (`config/_bootstrap`) garante que só o PRIMEIRO a chegar
// ganha; ninguém mais depois disso, nem que tente.

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { sincronizarClaimSemDerrubar } from '../_lib/claims.js';

export async function bootstrapAdminCore(uid, dadosAuth, deps) {
  const criado = await deps.bootstrapAtomico(uid, {
    nome: dadosAuth.nome || dadosAuth.email,
    email: dadosAuth.email,
    papel: 'admin',
    ativo: true,
    empresaId: null, // admin não pertence a uma empresa só — alcança todas (ver empresa.js)
  });
  return { criado };
}

export const bootstrapAdmin = onCall(async request => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Faça login.');
  const db = getFirestore();
  const token = request.auth.token || {};

  const deps = {
    // Atômico: um doc-sentinela garante um único 1º admin, sem corrida entre
    // logins simultâneos — só o primeiro a criar o sentinela vence.
    bootstrapAtomico: (uid, dadosAdmin) =>
      db.runTransaction(async tx => {
        const sentinela = db.doc('config/_bootstrap');
        const snap = await tx.get(sentinela);
        if (snap.exists) return false;
        tx.set(sentinela, { feito: true, por: uid, em: FieldValue.serverTimestamp() });
        tx.set(db.doc(`usuarios/${uid}`), {
          ...dadosAdmin,
          criadoPor: uid,
          criadoEm: FieldValue.serverTimestamp(),
        });
        return true;
      }),
  };

  try {
    const r = await bootstrapAdminCore(request.auth.uid, { nome: token.name, email: token.email }, deps);
    // `criado === true` é a ÚNICA condição pro carimbo — quem chega depois
    // do primeiro admin recebe `criado: false` sem cadastro nenhum;
    // carimbar essa pessoa daria acesso a alguém que não está na equipe.
    if (r && r.criado === true) {
      await sincronizarClaimSemDerrubar(request.auth.uid, { ativo: true, papel: 'admin', empresaId: null });
    }
    return r;
  } catch (e) {
    console.error('bootstrapAdmin falhou:', e);
    throw new HttpsError('internal', 'Não consegui concluir o primeiro acesso.');
  }
});
