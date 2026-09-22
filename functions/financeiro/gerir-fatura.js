// Financeiro — reescrita de `Invoices.ts`/`Subscriptions.ts`. Só admin
// mexe (é dinheiro — mesma régua do chassis: "ofertas, cupons... é
// dinheiro", `firestore.rules` do crm-base-premium).
//
// ⚠️ SEM GATEWAY DE PAGAMENTO CONECTADO — registrado, não escondido. O app
// atual usa Gerencianet/PIX (`backend/src/config/Gn.ts`); esta reescrita não
// tem credenciais de gateway pra testar contra uma API real (mesma situação
// do token da Meta — ver docs/decisoes.md, é uma decisão do dono, não uma
// omissão). O que ESTE arquivo cobre é a parte que não depende de gateway
// nenhum: registrar fatura manualmente (cliente pagou por fora — Pix direto,
// transferência) e marcar como paga, o que já resolve o "login vencido"
// (`empresas/{id}.dueDate`, ver firestore.rules.fragment,
// `acessoDaEmpresaNoPrazo()`) sem depender de webhook nenhum.
//
// QUANDO conectar um gateway de verdade, as 6 regras já documentadas no
// crm-base-premium (docs/decisoes.md, item 10, ou functions/index.js do
// chassis) se aplicam direto: preço decidido no servidor, acesso liberado
// só pelo webhook (nunca pela tela de "obrigado"), webhook com segredo
// próprio verificado a cada chamada (mesmo padrão de
// functions/whatsapp-cloud/assinatura.js), chave do gateway via
// `functions/_lib/cofre.js` (nunca por variável de ambiente/terminal),
// cancelar tão fácil quanto assinar, e vencimento comparado contra o
// relógio do servidor a cada leitura — isso último já está pronto, é
// literalmente o `acessoDaEmpresaNoPrazo()` que este arquivo usa.

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, Timestamp, FieldValue } from 'firebase-admin/firestore';
import { assertAdmin } from '../_lib/auth.js';
import { registrarAuditoria } from '../_lib/auditoria.js';

export const criarFaturaManual = onCall(async request => {
  const { empresaId, descricao, valorCentavos, vencimento } = request.data || {};
  if (!empresaId || !descricao?.trim() || !valorCentavos || !vencimento) {
    throw new HttpsError('invalid-argument', 'empresaId, descricao, valorCentavos e vencimento são obrigatórios.');
  }
  await assertAdmin(request.auth);

  const db = getFirestore();
  const ref = await db.collection('dados/app/faturas').add({
    empresaId,
    descricao: descricao.trim(),
    valorCentavos,
    vencimento: Timestamp.fromMillis(Number(vencimento)),
    status: 'pendente',
    criadaEm: FieldValue.serverTimestamp(),
  });
  return { id: ref.id };
});

// Marca a fatura como paga E atualiza `empresas/{id}.dueDate` — é essa
// segunda parte que de fato libera o acesso de novo (a fatura sozinha é só
// registro contábil; quem trava/destrava é o campo lido em
// `acessoDaEmpresaNoPrazo()`).
export const marcarFaturaComoPaga = onCall(async request => {
  const { faturaId, proximoVencimento } = request.data || {};
  if (!faturaId || !proximoVencimento) {
    throw new HttpsError('invalid-argument', 'faturaId e proximoVencimento são obrigatórios.');
  }
  const usuario = await assertAdmin(request.auth);

  const db = getFirestore();
  const refFatura = db.doc(`dados/app/faturas/${faturaId}`);
  const snapFatura = await refFatura.get();
  if (!snapFatura.exists) throw new HttpsError('not-found', 'Fatura não encontrada.');
  const fatura = snapFatura.data();

  await refFatura.update({ status: 'paga', pagaEm: FieldValue.serverTimestamp() });
  await db.doc(`empresas/${fatura.empresaId}`).update({
    dueDate: Timestamp.fromMillis(Number(proximoVencimento)),
  });

  // Ação financeira mais sensível deste módulo: é ela que decide se uma
  // empresa continua com acesso ou não. Auditoria aqui é o que permite
  // responder "quem liberou o acesso desta empresa, e quando" mais tarde.
  await registrarAuditoria({
    empresaId: fatura.empresaId,
    uid: usuario.uid,
    acao: 'marcar_fatura_paga',
    alvoTipo: 'fatura',
    alvoId: faturaId,
    detalhes: { valorCentavos: fatura.valorCentavos, proximoVencimento },
  });

  return { ok: true };
});
