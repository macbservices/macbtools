// Sincroniza o papel/empresa do usuário para os custom claims do token de
// Auth — mesmo padrão do crm-base-premium (functions/_lib/claims.js). É o
// que o Storage (que não consegue ler o Firestore nas suas regras) usa para
// decidir acesso a mídia de mensagem por empresa.
//
// Toda função que cria/edita um vínculo de usuário (papel, empresa, ativo)
// precisa chamar isto depois de gravar o Firestore — é um passo fácil de
// esquecer (mesmo aviso do chassis).

import { getAuth } from 'firebase-admin/auth';

export async function sincronizarClaim(uid, { ativo, papel, empresaId }) {
  await getAuth().setCustomUserClaims(uid, { ativo, papel, empresaId: empresaId || null });
}

// Variante que não derruba a função chamadora se a sincronização falhar (ex.:
// usuário do Auth já foi removido em paralelo). Preferir esta na maioria dos
// casos — perder o claim é recuperável na próxima sincronização; interromper
// a ação de negócio no meio não é.
export async function sincronizarClaimSemDerrubar(uid, dados) {
  try {
    await sincronizarClaim(uid, dados);
  } catch (e) {
    console.error('CLAIMS: não consegui sincronizar', uid, e && e.message);
  }
}
