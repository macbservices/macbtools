import { test } from 'node:test';
import assert from 'node:assert';
import { adminsAtivosApos, motivoDoBloqueio } from '../equipe/gerir-usuario.js';

const EQUIPE = [
  { uid: 'a1', papel: 'admin', ativo: true, empresaId: null },
  { uid: 'a2', papel: 'admin', ativo: true, empresaId: null },
  { uid: 'g1', papel: 'gestor', ativo: true, empresaId: 'e1' },
  { uid: 'm1', papel: 'membro', ativo: true, empresaId: 'e1' },
  { uid: 'a3-inativo', papel: 'admin', ativo: false, empresaId: null },
];
const SO_UM_ADMIN = [
  { uid: 'unico', papel: 'admin', ativo: true, empresaId: null },
  { uid: 'g1', papel: 'gestor', ativo: true, empresaId: 'e1' },
];

test('adminsAtivosApos conta só admin ativo (o inativo não conta)', () => {
  assert.equal(adminsAtivosApos(EQUIPE, 'nenhum', {}), 2);
});

test('adminsAtivosApos enxerga o efeito de rebaixar, desativar e remover', () => {
  assert.equal(adminsAtivosApos(EQUIPE, 'a1', { papel: 'membro' }), 1);
  assert.equal(adminsAtivosApos(EQUIPE, 'a1', { ativo: false }), 1);
  assert.equal(adminsAtivosApos(EQUIPE, 'a1', { remover: true }), 1);
  assert.equal(adminsAtivosApos(EQUIPE, 'g1', { papel: 'admin' }), 3, 'promover soma');
  assert.equal(adminsAtivosApos(EQUIPE, 'a3-inativo', { ativo: true }), 3, 'reativar soma');
});

test('motivoDoBloqueio deixa alterar outra pessoa quando sobra admin', () => {
  // rebaixar precisa vir com empresaId junto — a1 é admin (empresaId null)
  assert.equal(
    motivoDoBloqueio({ usuarios: EQUIPE, uidAlvo: 'a1', meuUid: 'a2', mudanca: { papel: 'membro', empresaId: 'e1' } }),
    null,
  );
});

test('motivoDoBloqueio recusa rebaixar o ÚNICO admin (gestor não substitui)', () => {
  const motivo = motivoDoBloqueio({
    usuarios: SO_UM_ADMIN,
    uidAlvo: 'unico',
    meuUid: 'g1',
    mudanca: { papel: 'gestor', empresaId: 'e1' },
  });
  assert.match(motivo, /única pessoa com acesso de ADMINISTRADOR/);
});

test('motivoDoBloqueio recusa desativar o único admin', () => {
  const motivo = motivoDoBloqueio({ usuarios: SO_UM_ADMIN, uidAlvo: 'unico', meuUid: 'g1', mudanca: { ativo: false } });
  assert.ok(motivo);
});

test('motivoDoBloqueio recusa remover o único admin', () => {
  const motivo = motivoDoBloqueio({ usuarios: SO_UM_ADMIN, uidAlvo: 'unico', meuUid: 'g1', mudanca: { remover: true } });
  assert.ok(motivo);
});

test('motivoDoBloqueio recusa alguém alterar a própria conta', () => {
  const motivo = motivoDoBloqueio({ usuarios: EQUIPE, uidAlvo: 'a1', meuUid: 'a1', mudanca: { papel: 'membro' } });
  assert.match(motivo, /não pode alterar a própria conta/);
});

test('motivoDoBloqueio recusa alvo que não está mais na equipe', () => {
  const motivo = motivoDoBloqueio({ usuarios: EQUIPE, uidAlvo: 'fantasma', meuUid: 'a1', mudanca: { papel: 'membro' } });
  assert.match(motivo, /não está mais na equipe/);
});

test('motivoDoBloqueio recusa papel inválido', () => {
  const motivo = motivoDoBloqueio({ usuarios: EQUIPE, uidAlvo: 'm1', meuUid: 'a1', mudanca: { papel: 'super-admin' } });
  assert.match(motivo, /Papel inválido/);
});

test('motivoDoBloqueio recusa rebaixar pra gestor/membro sem empresaId', () => {
  const motivo = motivoDoBloqueio({
    usuarios: [...EQUIPE, { uid: 'admin-sem-empresa', papel: 'admin', ativo: true, empresaId: null }],
    uidAlvo: 'admin-sem-empresa',
    meuUid: 'a1',
    mudanca: { papel: 'gestor' }, // sem passar empresaId junto
  });
  assert.match(motivo, /vinculado a uma empresa/);
});

test('motivoDoBloqueio aceita rebaixar pra gestor QUANDO empresaId vem junto na mudança', () => {
  const motivo = motivoDoBloqueio({
    usuarios: [...EQUIPE, { uid: 'admin-extra', papel: 'admin', ativo: true, empresaId: null }],
    uidAlvo: 'admin-extra',
    meuUid: 'a1',
    mudanca: { papel: 'gestor', empresaId: 'e1' },
  });
  assert.equal(motivo, null);
});
