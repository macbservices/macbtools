// Empresas-cliente — cadastro de quem o `empresaId` (usado em toda a
// isolação multiempresa, ver functions/_lib/empresa.js) aponta.
//
// GAP ENCONTRADO TESTANDO O PREVIEW LOCAL (Fase 8): sem esta function, o
// único jeito de um `empresaId` passar a existir era um admin digitá-lo à
// mão em `criarUsuario` — e o próprio admin, que nasce com `empresaId: null`
// (`bootstrap-admin.js`, "alcança todas, não pertence a nenhuma"), não tinha
// como criar UMA sequer pra trabalhar. Resultado: toda tela de "criar X"
// (fila, tag, lista de contatos, campanha...) que monta o payload com
// `empresaId: servicos.usuario.empresaId` travava pro admin com `null` —
// não é um bug de UI, é a ausência completa de gestão de empresa no
// produto. Ver docs/decisoes.md.

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { assertAdmin } from '../_lib/auth.js';
import { registrarAuditoria } from '../_lib/auditoria.js';

// Pura, testável sem Firebase — mesmo padrão de `validarAnuncio`/
// `validarAgendamento` no resto do módulo.
export function validarNomeDeEmpresa(nome) {
  const erros = [];
  if (!nome || !nome.trim()) erros.push('nome é obrigatório');
  return erros;
}

export const criarEmpresa = onCall(async request => {
  const { nome } = request.data || {};
  const erros = validarNomeDeEmpresa(nome);
  if (erros.length) throw new HttpsError('invalid-argument', erros.join(', '));
  const usuario = await assertAdmin(request.auth);

  const db = getFirestore();
  // Raiz (`/empresas/{id}`), igual `usuarios` — ver firestore.rules.fragment.
  const ref = await db.collection('empresas').add({
    nome: nome.trim(),
    dueDate: null, // sem prazo definido ainda; financeiro/gerir-fatura.js seta isto ao registrar cobrança
    criadaEm: FieldValue.serverTimestamp(),
  });

  await registrarAuditoria({
    empresaId: ref.id,
    uid: usuario.uid,
    acao: 'criar_empresa',
    alvoTipo: 'empresa',
    alvoId: ref.id,
    detalhes: { nome: nome.trim() },
  });

  return { id: ref.id, nome: nome.trim() };
});

// Só admin lista (mesma régua de `empresas/{id}`: `allow read: if ehAdmin()`
// no firestore.rules.fragment) — gestor/membro já sabem a própria empresa
// pelo cadastro deles, não precisam de uma listagem geral.
export const listarEmpresas = onCall(async request => {
  await assertAdmin(request.auth);

  const db = getFirestore();
  const snap = await db.collection('empresas').orderBy('criadaEm', 'asc').get();
  const empresas = snap.docs.map(d => ({ id: d.id, nome: d.data().nome, dueDate: d.data().dueDate || null }));

  return { empresas };
});
