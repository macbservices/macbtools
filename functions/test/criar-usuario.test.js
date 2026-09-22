import { test } from 'node:test';
import assert from 'node:assert';
import { criarUsuarioCore } from '../equipe/criar-usuario.js';

function depsFalsos(overrides = {}) {
  const gravados = [];
  return {
    gravados,
    criarAuthUser: async ({ email }) => ({ uid: `uid-${email}` }),
    acharAuthUserPorEmail: async () => null,
    usuarioJaCadastrado: async () => false,
    removerAuthUser: async () => {},
    gravarUsuario: async (uid, dados) => {
      gravados.push({ uid, ...dados });
    },
    ...overrides,
  };
}

test('criarUsuarioCore cria membro vinculado a uma empresa', async () => {
  const deps = depsFalsos();
  const r = await criarUsuarioCore({ nome: 'Ana', email: 'ana@exemplo.com', papel: 'membro', empresaId: 'e1' }, deps);
  assert.equal(r.uid, 'uid-ana@exemplo.com');
  assert.equal(deps.gravados[0].empresaId, 'e1');
  assert.equal(deps.gravados[0].ativo, true);
});

test('criarUsuarioCore recusa gestor/membro SEM empresaId', async () => {
  await assert.rejects(
    criarUsuarioCore({ nome: 'Ana', email: 'ana@exemplo.com', papel: 'membro' }, depsFalsos()),
    /empresaId é obrigatório/,
  );
});

test('criarUsuarioCore aceita admin SEM empresaId (admin não pertence a uma empresa só)', async () => {
  const deps = depsFalsos();
  await criarUsuarioCore({ nome: 'Dono', email: 'dono@exemplo.com', papel: 'admin' }, deps);
  assert.equal(deps.gravados[0].empresaId, null);
});

test('criarUsuarioCore recusa nome vazio', async () => {
  await assert.rejects(
    criarUsuarioCore({ nome: '', email: 'x@x.com', papel: 'membro', empresaId: 'e1' }, depsFalsos()),
    /nome obrigatório/,
  );
});

test('criarUsuarioCore recusa email inválido', async () => {
  await assert.rejects(
    criarUsuarioCore({ nome: 'X', email: 'não é email', papel: 'membro', empresaId: 'e1' }, depsFalsos()),
    /email inválido/,
  );
});

test('criarUsuarioCore recusa papel fora da lista', async () => {
  await assert.rejects(
    criarUsuarioCore({ nome: 'X', email: 'x@x.com', papel: 'super-admin', empresaId: 'e1' }, depsFalsos()),
    /papel inválido/,
  );
});

test('criarUsuarioCore adota conta de auth já existente (login prévio sem cadastro) em vez de duplicar', async () => {
  const deps = depsFalsos({
    criarAuthUser: async () => {
      const erro = new Error('já existe');
      erro.code = 'auth/email-already-exists';
      throw erro;
    },
    acharAuthUserPorEmail: async () => ({ uid: 'uid-ja-existente' }),
    usuarioJaCadastrado: async () => false, // login existe, mas ainda não tem cadastro em usuarios/
  });
  const r = await criarUsuarioCore({ nome: 'Ana', email: 'ana@exemplo.com', papel: 'membro', empresaId: 'e1' }, deps);
  assert.equal(r.uid, 'uid-ja-existente');
  assert.equal(r.adotado, true);
});

test('criarUsuarioCore recusa quando a pessoa JÁ tem login E JÁ está cadastrada (duplicado de verdade)', async () => {
  const deps = depsFalsos({
    criarAuthUser: async () => {
      const erro = new Error('já existe');
      erro.code = 'auth/email-already-exists';
      throw erro;
    },
    acharAuthUserPorEmail: async () => ({ uid: 'uid-ja-existente' }),
    usuarioJaCadastrado: async () => true,
  });
  await assert.rejects(
    criarUsuarioCore({ nome: 'Ana', email: 'ana@exemplo.com', papel: 'membro', empresaId: 'e1' }, deps),
    err => err.ehDuplicado === true,
  );
});

test('criarUsuarioCore desfaz a conta de auth recém-criada se gravar o cadastro falhar (não deixa login órfão)', async () => {
  let removeuAuth = false;
  const deps = depsFalsos({
    gravarUsuario: async () => {
      throw new Error('Firestore fora do ar');
    },
    removerAuthUser: async () => {
      removeuAuth = true;
    },
  });
  await assert.rejects(criarUsuarioCore({ nome: 'Ana', email: 'ana@exemplo.com', papel: 'membro', empresaId: 'e1' }, deps));
  assert.equal(removeuAuth, true);
});

test('criarUsuarioCore NÃO desfaz uma conta de auth ADOTADA (ela já existia antes desta chamada)', async () => {
  let removeuAuth = false;
  const deps = depsFalsos({
    criarAuthUser: async () => {
      const erro = new Error('já existe');
      erro.code = 'auth/email-already-exists';
      throw erro;
    },
    acharAuthUserPorEmail: async () => ({ uid: 'uid-ja-existente' }),
    usuarioJaCadastrado: async () => false,
    gravarUsuario: async () => {
      throw new Error('Firestore fora do ar');
    },
    removerAuthUser: async () => {
      removeuAuth = true;
    },
  });
  await assert.rejects(criarUsuarioCore({ nome: 'Ana', email: 'ana@exemplo.com', papel: 'membro', empresaId: 'e1' }, deps));
  assert.equal(removeuAuth, false, 'apagar o login dela tiraria acesso que ela já tinha antes de nada disto acontecer');
});
