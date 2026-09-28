// Suíte de regras do Firestore — a ÚNICA trava real (ver CLAUDE.md do
// chassis: "a barra esconde, a tela não oferece, e só a regra do banco
// trava de verdade"). Roda contra o EMULADOR de verdade
// (`npm run test:regras`), não um dublê — é o teste mais rigoroso que existe
// nesta transformação sem uma instância real do crm-base-premium.
//
// Cobre, nesta ordem: isolamento entre empresas (o mais crítico — é o que
// impede o dado de um cliente MacbTools aparecer pro outro), hierarquia de
// papéis, coleções que só Cloud Function escreve, "login vencido" da
// empresa, e chat por participante.

import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing';

let testEnv;

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'demo-macbtools-teste',
    firestore: {
      rules: readFileSync('test/rules/firestore.rules.gerado', 'utf8'),
      host: '127.0.0.1',
      port: 8090,
    },
  });
});

after(async () => {
  await testEnv.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

// Semeia dados direto, ignorando as regras (é o Admin SDK/uma Cloud
// Function fazendo isso na vida real, não o client) — mesma técnica de
// `withSecurityRulesDisabled` recomendada pela própria lib.
async function semear(dados) {
  await testEnv.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    for (const [caminho, valor] of Object.entries(dados)) {
      // eslint-disable-next-line no-await-in-loop
      await db.doc(caminho).set(valor);
    }
  });
}

function como(uid) {
  return testEnv.authenticatedContext(uid).firestore();
}
function semLogin() {
  return testEnv.unauthenticatedContext().firestore();
}

// ===========================================================================
// Isolamento entre empresas — o teste mais importante desta suíte inteira.
// ===========================================================================

test('membro lê tickets da PRÓPRIA empresa', async () => {
  await semear({
    'usuarios/membro-e1': { papel: 'membro', ativo: true, empresaId: 'empresa-1' },
    'dados/app/tickets/t1': { empresaId: 'empresa-1', status: 'aberto' },
  });
  await assertSucceeds(como('membro-e1').doc('dados/app/tickets/t1').get());
});

test('membro NÃO lê ticket de OUTRA empresa — isolamento entre clientes MacbTools', async () => {
  await semear({
    'usuarios/membro-e1': { papel: 'membro', ativo: true, empresaId: 'empresa-1' },
    'dados/app/tickets/t2': { empresaId: 'empresa-2', status: 'aberto' },
  });
  await assertFails(como('membro-e1').doc('dados/app/tickets/t2').get());
});

test('membro NÃO lê contato de outra empresa', async () => {
  await semear({
    'usuarios/membro-e1': { papel: 'membro', ativo: true, empresaId: 'empresa-1' },
    'dados/app/contatos/c1': { empresaId: 'empresa-2', numero: '5511999999999' },
  });
  await assertFails(como('membro-e1').doc('dados/app/contatos/c1').get());
});

test('admin lê ticket de QUALQUER empresa (administra todas as empresas da instalação)', async () => {
  await semear({
    'usuarios/admin-1': { papel: 'admin', ativo: true },
    'dados/app/tickets/t3': { empresaId: 'empresa-9', status: 'aberto' },
  });
  await assertSucceeds(como('admin-1').doc('dados/app/tickets/t3').get());
});

test('sem login: nega tudo, mesmo dado que seria público em outra coleção', async () => {
  await semear({ 'dados/app/tickets/t1': { empresaId: 'empresa-1', status: 'aberto' } });
  await assertFails(semLogin().doc('dados/app/tickets/t1').get());
});

// ===========================================================================
// Coleções com bloco DEDICADO e `write: if false` — só Cloud Function
// escreve, nem admin escreve pelo client. Diferente de `tickets`/`contatos`
// (ver testes logo abaixo), que passam pela regra GENÉRICA e por isso
// aceitam escrita direta de gestor+ — a distinção entre as duas categorias
// é intencional (docs/decisoes.md), não um descuido, e é fácil confundir
// uma com a outra ao ler `firestore.rules.fragment` rápido demais.
for (const colecao of ['mensagens', 'conexoes', 'faturas', 'tags', 'filas', 'chats']) {
  test(`ninguém escreve em dados/app/${colecao} pelo client, nem admin — só Cloud Function`, async () => {
    await semear({ 'usuarios/admin-1': { papel: 'admin', ativo: true } });
    await assertFails(
      como('admin-1')
        .doc(`dados/app/${colecao}/x`)
        .set({ empresaId: 'empresa-1' }),
    );
  });
}

test('ninguém escreve no próprio cadastro (usuarios/{uid}) pelo client', async () => {
  await semear({ 'usuarios/membro-e1': { papel: 'membro', ativo: true, empresaId: 'empresa-1' } });
  await assertFails(como('membro-e1').doc('usuarios/membro-e1').update({ papel: 'admin' }));
});

// ===========================================================================
// Hierarquia de papéis na coleção GENÉRICA (/dados/app/{colecao}/{id}) — só
// `tickets`/`contatos` passam por aqui hoje (nenhuma das duas tem Cloud
// Function própria de criar/editar ainda, ver docs/decisoes.md). Uso
// `contatos` nestes testes porque escrever um ticket de teste válido exige
// mais campos que não vêm ao caso aqui.
// ===========================================================================

test('membro NÃO cria um contato — coleção genérica exige gestor+', async () => {
  await semear({ 'usuarios/membro-e1': { papel: 'membro', ativo: true, empresaId: 'empresa-1' } });
  await assertFails(
    como('membro-e1')
      .doc('dados/app/contatos/novo')
      .set({ empresaId: 'empresa-1', numero: '5511999999999' }),
  );
});

test('gestor CRIA um contato na própria empresa', async () => {
  await semear({ 'usuarios/gestor-e1': { papel: 'gestor', ativo: true, empresaId: 'empresa-1' } });
  await assertSucceeds(
    como('gestor-e1')
      .doc('dados/app/contatos/novo')
      .set({ empresaId: 'empresa-1', numero: '5511999999999' }),
  );
});

test('gestor NÃO cria contato em OUTRA empresa (mesmo sendo gestor)', async () => {
  await semear({ 'usuarios/gestor-e1': { papel: 'gestor', ativo: true, empresaId: 'empresa-1' } });
  await assertFails(
    como('gestor-e1')
      .doc('dados/app/contatos/novo')
      .set({ empresaId: 'empresa-2', numero: '5511999999999' }),
  );
});

test('gestor NÃO lê faturas — é dinheiro, só admin', async () => {
  await semear({
    'usuarios/gestor-e1': { papel: 'gestor', ativo: true, empresaId: 'empresa-1' },
    'dados/app/faturas/f1': { empresaId: 'empresa-1', status: 'pendente' },
  });
  await assertFails(como('gestor-e1').doc('dados/app/faturas/f1').get());
});

test('admin lê faturas', async () => {
  await semear({
    'usuarios/admin-1': { papel: 'admin', ativo: true },
    'dados/app/faturas/f1': { empresaId: 'empresa-1', status: 'pendente' },
  });
  await assertSucceeds(como('admin-1').doc('dados/app/faturas/f1').get());
});

// ===========================================================================
// Pagamento (gateway conectado + saldo dos gestores) — Fase 6
// ===========================================================================

test('gestor NÃO lê dados/app/config/pagamento — é o gateway conectado, só admin', async () => {
  await semear({
    'usuarios/gestor-e1': { papel: 'gestor', ativo: true, empresaId: 'empresa-1' },
    'dados/app/config/pagamento': { gatewayAtivo: 'mercadopago', chaveHint: '•••• 1234' },
  });
  await assertFails(como('gestor-e1').doc('dados/app/config/pagamento').get());
});

test('admin lê dados/app/config/pagamento', async () => {
  await semear({
    'usuarios/admin-1': { papel: 'admin', ativo: true },
    'dados/app/config/pagamento': { gatewayAtivo: 'mercadopago', chaveHint: '•••• 1234' },
  });
  await assertSucceeds(como('admin-1').doc('dados/app/config/pagamento').get());
});

test('ninguém escreve em dados/app/config/pagamento pelo client, nem admin — só conectarGateway (Cloud Function)', async () => {
  await semear({ 'usuarios/admin-1': { papel: 'admin', ativo: true } });
  await assertFails(
    como('admin-1').doc('dados/app/config/pagamento').set({ gatewayAtivo: 'stripe' }),
  );
});

test('gestor lê a PRÓPRIA recarga', async () => {
  await semear({
    'usuarios/gestor-e1': { papel: 'gestor', ativo: true, empresaId: 'empresa-1' },
    'dados/app/recargas/r1': { uid: 'gestor-e1', valorCentavos: 2000, status: 'pendente' },
  });
  await assertSucceeds(como('gestor-e1').doc('dados/app/recargas/r1').get());
});

test('gestor NÃO lê recarga de OUTRO gestor, mesmo da mesma empresa', async () => {
  await semear({
    'usuarios/gestor-e1': { papel: 'gestor', ativo: true, empresaId: 'empresa-1' },
    'usuarios/gestor-e1-b': { papel: 'gestor', ativo: true, empresaId: 'empresa-1' },
    'dados/app/recargas/r1': { uid: 'gestor-e1-b', valorCentavos: 2000, status: 'pendente' },
  });
  await assertFails(como('gestor-e1').doc('dados/app/recargas/r1').get());
});

test('admin lê recarga de qualquer gestor', async () => {
  await semear({
    'usuarios/admin-1': { papel: 'admin', ativo: true },
    'dados/app/recargas/r1': { uid: 'gestor-qualquer', valorCentavos: 2000, status: 'pendente' },
  });
  await assertSucceeds(como('admin-1').doc('dados/app/recargas/r1').get());
});

test('ninguém escreve em dados/app/recargas pelo client, nem admin — só iniciarRecarga/webhookPagamento (Cloud Function)', async () => {
  await semear({ 'usuarios/gestor-e1': { papel: 'gestor', ativo: true, empresaId: 'empresa-1' } });
  await assertFails(
    como('gestor-e1').doc('dados/app/recargas/r-forjada').set({ uid: 'gestor-e1', status: 'confirmada', valorCentavos: 999999999 }),
  );
});

// ===========================================================================
// "Login vencido" — acessoDaEmpresaNoPrazo()
// ===========================================================================

test('gestor de empresa com dueDate VENCIDO fica bloqueado de tudo', async () => {
  const ontem = new Date(Date.now() - 24 * 60 * 60 * 1000);
  await semear({
    'usuarios/gestor-e1': { papel: 'gestor', ativo: true, empresaId: 'empresa-vencida' },
    'empresas/empresa-vencida': { dueDate: ontem },
    'dados/app/tickets/t1': { empresaId: 'empresa-vencida', status: 'aberto' },
  });
  await assertFails(como('gestor-e1').doc('dados/app/tickets/t1').get());
});

test('gestor de empresa com dueDate no FUTURO continua acessando normalmente', async () => {
  const amanha = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await semear({
    'usuarios/gestor-e1': { papel: 'gestor', ativo: true, empresaId: 'empresa-em-dia' },
    'empresas/empresa-em-dia': { dueDate: amanha },
    'dados/app/tickets/t1': { empresaId: 'empresa-em-dia', status: 'aberto' },
  });
  await assertSucceeds(como('gestor-e1').doc('dados/app/tickets/t1').get());
});

test('admin NUNCA é bloqueado por dueDate vencido — não é o admin que vence, é a empresa dele', async () => {
  const ontem = new Date(Date.now() - 24 * 60 * 60 * 1000);
  await semear({
    'usuarios/admin-1': { papel: 'admin', ativo: true, empresaId: 'empresa-vencida' },
    'empresas/empresa-vencida': { dueDate: ontem },
    'dados/app/tickets/t1': { empresaId: 'empresa-vencida', status: 'aberto' },
  });
  await assertSucceeds(como('admin-1').doc('dados/app/tickets/t1').get());
});

test('empresa SEM dueDate cadastrado ainda não bloqueia ninguém (migração seguindo o mesmo padrão de acessoNoPrazo)', async () => {
  await semear({
    'usuarios/gestor-e1': { papel: 'gestor', ativo: true, empresaId: 'empresa-sem-cobranca' },
    'dados/app/tickets/t1': { empresaId: 'empresa-sem-cobranca', status: 'aberto' },
  });
  await assertSucceeds(como('gestor-e1').doc('dados/app/tickets/t1').get());
});

// ===========================================================================
// Usuário inativo/desconhecido
// ===========================================================================

test('usuário com ativo:false é barrado de tudo, mesmo com papel admin', async () => {
  await semear({
    'usuarios/admin-desativado': { papel: 'admin', ativo: false },
    'dados/app/tickets/t1': { empresaId: 'empresa-1', status: 'aberto' },
  });
  await assertFails(como('admin-desativado').doc('dados/app/tickets/t1').get());
});

test('uid autenticado mas SEM cadastro em usuarios/{uid} (nunca foi convidado): barrado de tudo', async () => {
  await semear({ 'dados/app/tickets/t1': { empresaId: 'empresa-1', status: 'aberto' } });
  await assertFails(como('estranho-nunca-convidado').doc('dados/app/tickets/t1').get());
});

// ===========================================================================
// Chat interno — acesso por PARTICIPANTE, não por empresa (diferente de tudo
// mais nesta suíte, ver nota em firestore.rules.fragment).
// ===========================================================================

test('participante do chat lê a conversa', async () => {
  await semear({
    'usuarios/membro-a': { papel: 'membro', ativo: true, empresaId: 'empresa-1' },
    'dados/app/chats/chat1': { empresaId: 'empresa-1', participantes: ['membro-a', 'membro-b'] },
  });
  await assertSucceeds(como('membro-a').doc('dados/app/chats/chat1').get());
});

test('colega da MESMA empresa mas que NÃO participa da conversa não lê — ser da empresa não basta aqui', async () => {
  await semear({
    'usuarios/membro-c': { papel: 'membro', ativo: true, empresaId: 'empresa-1' },
    'dados/app/chats/chat1': { empresaId: 'empresa-1', participantes: ['membro-a', 'membro-b'] },
  });
  await assertFails(como('membro-c').doc('dados/app/chats/chat1').get());
});

test('participante lê as mensagens da conversa (subcoleção, checada via get() no documento pai)', async () => {
  await semear({
    'usuarios/membro-a': { papel: 'membro', ativo: true, empresaId: 'empresa-1' },
    'dados/app/chats/chat1': { empresaId: 'empresa-1', participantes: ['membro-a', 'membro-b'] },
    'dados/app/chats/chat1/mensagens/m1': { empresaId: 'empresa-1', remetenteId: 'membro-b', texto: 'oi' },
  });
  await assertSucceeds(como('membro-a').doc('dados/app/chats/chat1/mensagens/m1').get());
});

test('não-participante não lê mensagem, mesmo sabendo o id exato do documento', async () => {
  await semear({
    'usuarios/membro-c': { papel: 'membro', ativo: true, empresaId: 'empresa-1' },
    'dados/app/chats/chat1': { empresaId: 'empresa-1', participantes: ['membro-a', 'membro-b'] },
    'dados/app/chats/chat1/mensagens/m1': { empresaId: 'empresa-1', remetenteId: 'membro-b', texto: 'oi' },
  });
  await assertFails(como('membro-c').doc('dados/app/chats/chat1/mensagens/m1').get());
});

// ===========================================================================
// Sessão Baileys — padrão-negado do Firestore, sem bloco de regra nenhum.
// ===========================================================================

test('sessão Baileys (subcoleção "segredo") é inacessível pra QUALQUER client, inclusive admin', async () => {
  await semear({
    'usuarios/admin-1': { papel: 'admin', ativo: true },
    'dados/app/conexoes/c1/segredo/sessao': { dados: 'blob-fake-de-credenciais' },
  });
  await assertFails(como('admin-1').doc('dados/app/conexoes/c1/segredo/sessao').get());
});
