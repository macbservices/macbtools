// Criação e configuração de uma conexão WhatsApp tipo "API Oficial" (Cloud
// API). Campos de identificação (nome, phoneNumberId, wabaId, verifyToken)
// ficam no Firestore; token de acesso e App Secret NUNCA — vão para o Secret
// Manager (ver functions/_lib/cofre.js e docs/decisoes.md).

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { assertGestorDaEmpresa } from '../_lib/auth.js';
import {
  gravarSegredo,
  segredoTokenConexao,
  segredoAppSecretConexao,
  pistaDaChave,
} from '../_lib/cofre.js';
import { registrarAuditoria } from '../_lib/auditoria.js';

// Pura: valida os campos obrigatórios de uma conexão Cloud API. Separada do
// `onCall` para não precisar do emulador só para testar a validação.
export function validarCamposCloudApi({
  nome,
  cloudApiPhoneNumberId,
  cloudApiWabaId,
  cloudApiVerifyToken,
  cloudApiToken,
  cloudApiAppSecret,
}) {
  const faltando = [];
  if (!nome) faltando.push('nome');
  if (!cloudApiPhoneNumberId) faltando.push('cloudApiPhoneNumberId');
  if (!cloudApiWabaId) faltando.push('cloudApiWabaId');
  if (!cloudApiVerifyToken) faltando.push('cloudApiVerifyToken');
  if (!cloudApiToken) faltando.push('cloudApiToken');
  if (!cloudApiAppSecret) faltando.push('cloudApiAppSecret');
  return faltando;
}

export const criarConexaoCloudApi = onCall(async request => {
  const dados = request.data || {};
  const { empresaId } = dados;
  if (!empresaId) throw new HttpsError('invalid-argument', 'empresaId é obrigatório.');

  await assertGestorDaEmpresa(request.auth, empresaId);

  const faltando = validarCamposCloudApi(dados);
  if (faltando.length) {
    throw new HttpsError(
      'invalid-argument',
      `Campos obrigatórios faltando: ${faltando.join(', ')}.`,
    );
  }

  const db = getFirestore();
  const ref = db.collection('dados/app/conexoes').doc();

  // Grava primeiro no cofre — se falhar aqui, não sobra uma conexão "pela
  // metade" no Firestore apontando para um segredo que não existe.
  await gravarSegredo(segredoTokenConexao(ref.id), dados.cloudApiToken);
  await gravarSegredo(segredoAppSecretConexao(ref.id), dados.cloudApiAppSecret);

  await ref.set({
    empresaId,
    nome: dados.nome,
    tipo: 'cloudapi',
    status: 'conectado', // Cloud API não tem handshake de QR — token válido já basta
    cloudApiPhoneNumberId: dados.cloudApiPhoneNumberId,
    cloudApiWabaId: dados.cloudApiWabaId,
    cloudApiVerifyToken: dados.cloudApiVerifyToken,
    // pista visível na tela, para confirmar "é o token que colei?" sem expor
    // o valor — nunca o token completo fora do cofre.
    tokenPista: pistaDaChave(dados.cloudApiToken),
    criadaEm: FieldValue.serverTimestamp(),
    atualizadaEm: FieldValue.serverTimestamp(),
  });

  return { id: ref.id };
});

// Troca só o token/App Secret de uma conexão já existente (ex.: cliente
// renovou o token permanente no Meta Business Manager). Reaproveita o mesmo
// nome de segredo — "trocar o token" grava uma versão nova e desliga a
// anterior (ver cofre.js), então o valor velho para de funcionar na hora.
export const atualizarCredenciaisCloudApi = onCall(async request => {
  const { conexaoId, cloudApiToken, cloudApiAppSecret } = request.data || {};
  if (!conexaoId || (!cloudApiToken && !cloudApiAppSecret)) {
    throw new HttpsError(
      'invalid-argument',
      'conexaoId e ao menos um de cloudApiToken/cloudApiAppSecret são obrigatórios.',
    );
  }

  const db = getFirestore();
  const snap = await db.doc(`dados/app/conexoes/${conexaoId}`).get();
  if (!snap.exists) throw new HttpsError('not-found', 'Conexão não encontrada.');
  const conexao = snap.data();

  const usuario = await assertGestorDaEmpresa(request.auth, conexao.empresaId);

  if (cloudApiToken) {
    await gravarSegredo(segredoTokenConexao(conexaoId), cloudApiToken);
  }
  if (cloudApiAppSecret) {
    await gravarSegredo(segredoAppSecretConexao(conexaoId), cloudApiAppSecret);
  }

  await snap.ref.update({
    ...(cloudApiToken ? { tokenPista: pistaDaChave(cloudApiToken) } : {}),
    atualizadaEm: FieldValue.serverTimestamp(),
  });

  // Auditoria: QUAL credencial mudou, nunca o VALOR — token/segredo nunca
  // entra em `detalhes` (ver functions/_lib/auditoria.js).
  await registrarAuditoria({
    empresaId: conexao.empresaId,
    uid: usuario.uid,
    acao: 'trocar_credenciais_cloudapi',
    alvoTipo: 'conexao',
    alvoId: conexaoId,
    detalhes: { trocouToken: !!cloudApiToken, trocouAppSecret: !!cloudApiAppSecret },
  });

  return { ok: true };
});

// Conexão Baileys (QR Code): bem mais simples que a Cloud API — não pede
// token nem App Secret, o "login" é o próprio WhatsApp do celular escaneando
// o QR Code. Só cria o documento; o worker Cloud Run
// (cloud-run/baileys-worker/) detecta a conexão nova por `onSnapshot` e
// inicia o socket sozinho (ver docs/decisoes.md, item 9) — esta função não
// fala com o worker diretamente.
export const criarConexaoBaileys = onCall(async request => {
  const { empresaId, nome } = request.data || {};
  if (!empresaId) throw new HttpsError('invalid-argument', 'empresaId é obrigatório.');
  if (!nome) throw new HttpsError('invalid-argument', 'nome é obrigatório.');

  await assertGestorDaEmpresa(request.auth, empresaId);

  const db = getFirestore();
  const ref = db.collection('dados/app/conexoes').doc();

  await ref.set({
    empresaId,
    nome,
    tipo: 'baileys',
    status: 'aguardando_qr',
    criadaEm: FieldValue.serverTimestamp(),
    atualizadaEm: FieldValue.serverTimestamp(),
  });

  return { id: ref.id };
});
