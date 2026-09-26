// Criação e configuração de uma conexão WhatsApp tipo "API Oficial" (Cloud
// API). Campos de identificação (nome, phoneNumberId, wabaId, verifyToken)
// ficam no Firestore; token de acesso e App Secret NUNCA — vão para o Secret
// Manager (ver functions/_lib/cofre.js e docs/decisoes.md).

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { assertGestorDaEmpresa } from '../_lib/auth.js';
import {
  gravarSegredo,
  apagarSegredo,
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

  // ⚠️ TRIM EM TUDO — achado em produção: um espaço a mais no início do
  // Verify Token (colado do lugar errado) fez o handshake do webhook falhar
  // silenciosamente, porque a Meta manda o token SEM o espaço e a comparação
  // em webhookVerificar.js é exata (`==`). Token/App Secret já passavam por
  // isso dentro de `gravarSegredo` (cofre.js); os campos que ficam direto no
  // Firestore não tinham a mesma proteção.
  await ref.set({
    empresaId,
    nome: dados.nome.trim(),
    tipo: 'cloudapi',
    status: 'conectado', // Cloud API não tem handshake de QR — token válido já basta
    cloudApiPhoneNumberId: dados.cloudApiPhoneNumberId.trim(),
    cloudApiWabaId: dados.cloudApiWabaId.trim(),
    cloudApiVerifyToken: dados.cloudApiVerifyToken.trim(),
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
  const { conexaoId, cloudApiToken, cloudApiAppSecret, cloudApiVerifyToken } = request.data || {};
  if (!conexaoId || (!cloudApiToken && !cloudApiAppSecret && !cloudApiVerifyToken)) {
    throw new HttpsError(
      'invalid-argument',
      'conexaoId e ao menos um de cloudApiToken/cloudApiAppSecret/cloudApiVerifyToken são obrigatórios.',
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
    // ⚠️ TRIM — o mesmo achado de criarConexaoCloudApi: colar de um lugar
    // com espaço extra quebra o handshake do webhook silenciosamente.
    ...(cloudApiVerifyToken ? { cloudApiVerifyToken: cloudApiVerifyToken.trim() } : {}),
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
    detalhes: {
      trocouToken: !!cloudApiToken,
      trocouAppSecret: !!cloudApiAppSecret,
      trocouVerifyToken: !!cloudApiVerifyToken,
    },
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

// ⚠️ ACHADO EM PRODUÇÃO (25/set/2026): não existia jeito nenhum de remover
// uma conexão — toda outra coleção (filas, tags, respostas rápidas...) tem
// seu `remover*`, só Conexões não. Uma conexão duplicada criada por engano
// ficava presa pra sempre.
export const removerConexao = onCall(async request => {
  const { conexaoId } = request.data || {};
  if (!conexaoId) throw new HttpsError('invalid-argument', 'conexaoId é obrigatório.');

  const db = getFirestore();
  const snap = await db.doc(`dados/app/conexoes/${conexaoId}`).get();
  if (!snap.exists) return { ok: true };

  const conexao = snap.data();
  const usuario = await assertGestorDaEmpresa(request.auth, conexao.empresaId);

  // Baileys não tem segredo no cofre (o "login" é o QR Code, ver
  // criarConexaoBaileys acima) — só a Cloud API guarda token/App Secret.
  // O worker (cloud-run/baileys-worker/) detecta a conexão sumindo do
  // Firestore sozinho e derruba o socket; nada a fazer aqui além do doc.
  if (conexao.tipo === 'cloudapi') {
    await apagarSegredo(segredoTokenConexao(conexaoId));
    await apagarSegredo(segredoAppSecretConexao(conexaoId));
  }

  await snap.ref.delete();

  await registrarAuditoria({
    empresaId: conexao.empresaId,
    uid: usuario.uid,
    acao: 'remover_conexao',
    alvoTipo: 'conexao',
    alvoId: conexaoId,
    detalhes: { tipo: conexao.tipo, nome: conexao.nome },
  });

  return { ok: true };
});
