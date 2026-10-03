// Semeia um admin de teste + dados de exemplo no emulador, só pra visualizar
// o preview local descartável do macbtools. Roda de dentro de
// macbtools/functions (onde firebase-admin já está instalado), apontado pro
// emulador via variáveis de ambiente.
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8091';
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';

import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';

initializeApp({ projectId: 'demo-comunidade-ninja' });
const auth = getAuth();
const db = getFirestore();

const EMAIL = 'admin@macbtools-preview.local';
const SENHA = 'preview123';

let uid;
try {
  const existente = await auth.getUserByEmail(EMAIL);
  uid = existente.uid;
  console.log('Usuário de teste já existia:', uid);
} catch {
  const criado = await auth.createUser({ email: EMAIL, password: SENHA, displayName: 'Admin Preview' });
  uid = criado.uid;
  console.log('Usuário de teste criado:', uid);
}

await db.doc(`usuarios/${uid}`).set({
  nome: 'Admin Preview',
  email: EMAIL,
  papel: 'admin',
  ativo: true,
  empresaId: null,
});

const empresaId = 'empresa-preview';
await db.doc(`empresas/${empresaId}`).set({ nome: 'Empresa Preview', dueDate: null });

async function add(colecao, dados) {
  const ref = await db.collection(`dados/app/${colecao}`).add(dados);
  return ref.id;
}

const contatoId = await add('contatos', { empresaId, nome: 'Maria Cliente', numero: '5511999999999', isGrupo: false });
const contato2Id = await add('contatos', { empresaId, nome: 'João Cliente', numero: '5511988888888', isGrupo: false });

const filaId = await add('filas', { empresaId, nome: 'Suporte', cor: '#682ee3', saudacao: 'Olá! Bem-vindo ao suporte.' });
await add('filas', { empresaId, nome: 'Vendas', cor: '#16a34a' });

const conexaoId = await add('conexoes', {
  empresaId,
  nome: 'WhatsApp Principal',
  tipo: 'cloudapi',
  status: 'conectado',
  cloudApiPhoneNumberId: '000000000',
  tokenPista: '•••• demo',
});

const ticketId = await add('tickets', {
  empresaId,
  contatoId,
  conexaoId,
  filaId,
  status: 'aberto',
  mensagensNaoLidas: 2,
  ultimaMensagem: 'Preciso de ajuda com meu pedido',
});
await add('tickets', {
  empresaId,
  contatoId: contato2Id,
  conexaoId,
  filaId: null,
  status: 'pendente',
  mensagensNaoLidas: 1,
  ultimaMensagem: 'Quero saber sobre os planos',
});

await db.doc(`dados/app/mensagens/msg-preview-1`).set({
  empresaId,
  ticketId,
  contatoId,
  conexaoId,
  corpo: 'Preciso de ajuda com meu pedido',
  deNos: false,
  lida: false,
  tipoMidia: 'chat',
  criadaEm: Timestamp.now(),
});
await db.doc(`dados/app/mensagens/msg-preview-2`).set({
  empresaId,
  ticketId,
  contatoId,
  conexaoId,
  corpo: 'Oi! Já estou vendo seu pedido, um momento.',
  deNos: true,
  lida: true,
  tipoMidia: 'chat',
  criadaEm: Timestamp.now(),
});

await add('tags', { empresaId, nome: 'Urgente', cor: '#dc2626', kanban: 1 });
await add('tags', { empresaId, nome: 'Aguardando', cor: '#b45309', kanban: 2 });

console.log('Seed concluído. Login:', EMAIL, '/', SENHA);
