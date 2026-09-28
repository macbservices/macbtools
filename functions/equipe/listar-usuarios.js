// Lista a equipe — admin vê todo mundo (todas as empresas da instalação);
// gestor só vê quem é da própria empresa (não pode ver nem gerenciar equipe
// de um cliente MacbTools diferente).

import { onCall } from 'firebase-functions/v2/https';
import { getFirestore } from 'firebase-admin/firestore';
import { assertGestor } from '../_lib/auth.js';

export const listarUsuarios = onCall(async request => {
  const eu = await assertGestor(request.auth);

  const db = getFirestore();
  const query = eu.papel === 'admin' ? db.collection('usuarios') : db.collection('usuarios').where('empresaId', '==', eu.empresaId);

  const snap = await query.get();
  const usuarios = snap.docs.map(d => {
    const {
      email, nome, papel, ativo, empresaId,
      saldoCentavos, limiteDisparosDia, precoPorDisparoCentavos, disparosHojeContagem,
      conexoesPermitidas,
    } = d.data();
    // nunca devolve campo que não seja isto — cadastro pode ter metadado interno que a tela não precisa
    return {
      uid: d.id, email, nome, papel, ativo, empresaId,
      saldoCentavos: saldoCentavos || 0,
      limiteDisparosDia: limiteDisparosDia ?? null,
      precoPorDisparoCentavos: precoPorDisparoCentavos || 0,
      disparosHojeContagem: disparosHojeContagem || 0,
      conexoesPermitidas: conexoesPermitidas ?? null,
    };
  });

  return { usuarios };
});
