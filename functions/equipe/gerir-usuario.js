// Gestão de quem já está na equipe: mudar papel/empresa, desativar/reativar
// e remover. Mesmo padrão do crm-base-premium (functions/equipe/
// gerir-usuario.js) — a regra que manda em tudo aqui: NUNCA pode sobrar
// zero administrador ativo (sem admin, ninguém entra pra consertar, e como
// o primeiro login vira admin — bootstrap-admin.js — a porta ficaria aberta
// de novo pra qualquer conta Google).

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { assertAdmin } from '../_lib/auth.js';
import { sincronizarClaimSemDerrubar } from '../_lib/claims.js';
import { registrarAuditoria } from '../_lib/auditoria.js';

// ---------- Partes puras (testáveis sem banco) ----------

export function adminsAtivosApos(usuarios, uidAlvo, mudanca = {}) {
  return (usuarios || []).filter(u => {
    if (u.uid !== uidAlvo) return u.papel === 'admin' && u.ativo === true;
    if (mudanca.remover) return false;
    const papel = mudanca.papel === undefined ? u.papel : mudanca.papel;
    const ativo = mudanca.ativo === undefined ? u.ativo : mudanca.ativo;
    return papel === 'admin' && ativo === true;
  }).length;
}

export function motivoDoBloqueio({ usuarios, uidAlvo, meuUid, mudanca }) {
  if (!uidAlvo) return 'Diga qual pessoa você quer alterar.';
  if (uidAlvo === meuUid) {
    return 'Você não pode alterar a própria conta. Peça para outro administrador.';
  }

  const alvo = (usuarios || []).find(u => u.uid === uidAlvo);
  if (!alvo) return 'Essa pessoa não está mais na equipe.';

  if (mudanca.papel !== undefined && !['membro', 'gestor', 'admin'].includes(mudanca.papel)) {
    return 'Papel inválido.';
  }
  // gestor/membro precisam de empresaId; admin não.
  const papelFinal = mudanca.papel === undefined ? alvo.papel : mudanca.papel;
  const empresaFinal = mudanca.empresaId === undefined ? alvo.empresaId : mudanca.empresaId;
  if (papelFinal !== 'admin' && !empresaFinal) {
    return 'Gestor/membro precisa estar vinculado a uma empresa.';
  }

  // Gestor NÃO conta como administrador aqui — rebaixar o único admin a
  // gestor tranca o sistema do mesmo jeito que rebaixá-lo a membro:
  // ninguém mais alcança Financeiro/Equipe, e não há caminho de volta pela
  // tela.
  if (adminsAtivosApos(usuarios, uidAlvo, mudanca) < 1) {
    return (
      'Esta é a única pessoa com acesso de ADMINISTRADOR ativo — e gestor não substitui. ' +
      'Promova outro administrador antes, senão ninguém consegue mais administrar o sistema.'
    );
  }
  return null;
}

async function carregarEquipe() {
  const snap = await getFirestore().collection('usuarios').get();
  return snap.docs.map(d => ({ uid: d.id, ...d.data() }));
}

export const atualizarUsuario = onCall(async request => {
  const eu = await assertAdmin(request.auth);
  const {
    uid, papel, ativo, empresaId,
    limiteDisparosDia, precoPorDisparoCentavos, conexoesPermitidas,
  } = request.data || {};
  const mudanca = {};
  if (papel !== undefined) mudanca.papel = papel;
  if (ativo !== undefined) mudanca.ativo = ativo === true;
  if (empresaId !== undefined) mudanca.empresaId = empresaId;

  // Cota de disparo (Fase 6 — saldo): só se aplica a gestor/membro que
  // dispara campanha. `null` em `limiteDisparosDia` significa "sem teto
  // diário" (só o saldo limita) — por isso `null` é um valor válido aqui, e
  // não "não veio nada" (checado com `!== undefined`, não truthiness).
  if (limiteDisparosDia !== undefined) {
    if (limiteDisparosDia !== null && (!Number.isInteger(limiteDisparosDia) || limiteDisparosDia < 0)) {
      throw new HttpsError('invalid-argument', 'Limite diário precisa ser um número inteiro (ou vazio para "sem limite").');
    }
    mudanca.limiteDisparosDia = limiteDisparosDia;
  }
  if (precoPorDisparoCentavos !== undefined) {
    if (!Number.isInteger(precoPorDisparoCentavos) || precoPorDisparoCentavos < 0) {
      throw new HttpsError('invalid-argument', 'Preço por disparo precisa ser um número inteiro de centavos.');
    }
    mudanca.precoPorDisparoCentavos = precoPorDisparoCentavos;
  }

  // Quais conexões (números da API Oficial) este gestor pode usar pra
  // campanha — `null` significa "todas as da empresa dele" (o gestor é,
  // via de regra, o próprio cliente que compra o serviço; sem restrição
  // definida, ele enxerga o que a empresa tem). Array (mesmo vazio) é uma
  // escolha deliberada do admin, checado em `conexaoPermitida()`
  // (functions/campanhas/gerir-campanha.js).
  if (conexoesPermitidas !== undefined) {
    if (conexoesPermitidas !== null && !Array.isArray(conexoesPermitidas)) {
      throw new HttpsError('invalid-argument', 'conexoesPermitidas precisa ser uma lista (ou vazio para "todas").');
    }
    mudanca.conexoesPermitidas = conexoesPermitidas;
  }

  if (!Object.keys(mudanca).length) {
    throw new HttpsError('invalid-argument', 'Não veio nenhuma alteração.');
  }

  try {
    const usuarios = await carregarEquipe();
    const bloqueio = motivoDoBloqueio({ usuarios, uidAlvo: uid, meuUid: request.auth.uid, mudanca });
    if (bloqueio) throw new HttpsError('failed-precondition', bloqueio);

    await getFirestore().doc(`usuarios/${uid}`).update(mudanca);

    // O carimbo do token segue o cadastro — mudou de papel/empresa ou foi
    // desativado, o token tem que dizer o mesmo. `u.uid`, não `u.id`:
    // `carregarEquipe` monta `{ uid, ...dados }`.
    const atual = usuarios.find(u => u.uid === uid) || {};
    await sincronizarClaimSemDerrubar(uid, {
      ativo: 'ativo' in mudanca ? mudanca.ativo : atual.ativo,
      papel: 'papel' in mudanca ? mudanca.papel : atual.papel,
      empresaId: 'empresaId' in mudanca ? mudanca.empresaId : atual.empresaId,
    });

    // Desativado não deve conseguir usar sessão que já estava aberta.
    if (mudanca.ativo === false) {
      await getAuth().revokeRefreshTokens(uid);
    }

    await registrarAuditoria({
      empresaId: atual.empresaId || null,
      uid: eu.uid,
      acao: 'atualizar_usuario',
      alvoTipo: 'usuario',
      alvoId: uid,
      detalhes: mudanca, // papel/ativo/empresaId — nunca segredo, isto é seguro de registrar
    });

    return { ok: true };
  } catch (e) {
    if (e instanceof HttpsError) throw e;
    console.error('atualizarUsuario falhou:', e, '| quem pediu:', eu && eu.email);
    throw new HttpsError('internal', 'Não consegui alterar agora. Tente de novo.');
  }
});

export const removerUsuario = onCall(async request => {
  const eu = await assertAdmin(request.auth);
  const { uid } = request.data || {};

  try {
    const usuarios = await carregarEquipe();
    const bloqueio = motivoDoBloqueio({ usuarios, uidAlvo: uid, meuUid: request.auth.uid, mudanca: { remover: true } });
    if (bloqueio) throw new HttpsError('failed-precondition', bloqueio);

    const alvo = usuarios.find(u => u.uid === uid) || {};

    // Primeiro tira o acesso, depois o cadastro: se falhar no meio, a
    // pessoa fica sem login em vez de com login e sem registro.
    try {
      await getAuth().deleteUser(uid);
    } catch (e) {
      if (!e || e.code !== 'auth/user-not-found') throw e;
    }
    await getFirestore().doc(`usuarios/${uid}`).delete();

    await registrarAuditoria({
      empresaId: alvo.empresaId || null,
      uid: eu.uid,
      acao: 'remover_usuario',
      alvoTipo: 'usuario',
      alvoId: uid,
      detalhes: { papel: alvo.papel },
    });

    return { ok: true };
  } catch (e) {
    if (e instanceof HttpsError) throw e;
    console.error('removerUsuario falhou:', e);
    throw new HttpsError('internal', 'Não consegui remover agora. Tente de novo.');
  }
});
