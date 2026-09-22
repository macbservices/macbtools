// Prompt (uma "personalidade" de IA vinculada a uma fila) — reescrita de
// `Prompt.ts`. Chave de API nunca em texto puro no Firestore — vai pro
// Secret Manager (`functions/_lib/cofre.js`, `segredoChaveIA`).

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { assertGestorDaEmpresa } from '../_lib/auth.js';
import { gravarSegredo, segredoChaveIA, pistaDaChave } from '../_lib/cofre.js';
import { registrarAuditoria } from '../_lib/auditoria.js';

// Preenche URL/modelo automaticamente pro provedor escolhido — mesma
// experiência descrita no INSTALL.md ("A URL e o modelo já vêm preenchidos
// automaticamente" ao escolher Groq). `custom` não preenche nada: é pra
// quem está apontando pra outro endpoint compatível com OpenAI.
export function presetDoProvedor(provider) {
  const presets = {
    openai: { apiUrl: 'https://api.openai.com/v1', aiModel: 'gpt-4o-mini' },
    groq: { apiUrl: 'https://api.groq.com/openai/v1', aiModel: 'llama-3.1-8b-instant' },
  };
  return presets[provider] || { apiUrl: '', aiModel: '' };
}

export function validarPrompt({ nome, promptSistema, provider, apiUrl, aiModel }) {
  const erros = [];
  if (!nome || !nome.trim()) erros.push('nome é obrigatório');
  if (!promptSistema || !promptSistema.trim()) erros.push('prompt do sistema é obrigatório');
  if (!['openai', 'groq', 'custom'].includes(provider)) erros.push('provedor precisa ser openai, groq ou custom');
  if (!apiUrl) erros.push('URL da API é obrigatória');
  if (!aiModel) erros.push('modelo é obrigatório');
  return erros;
}

export const criarPrompt = onCall(async request => {
  const dados = request.data || {};
  const { empresaId, apiKey } = dados;
  if (!empresaId) throw new HttpsError('invalid-argument', 'empresaId é obrigatório.');
  await assertGestorDaEmpresa(request.auth, empresaId);

  const erros = validarPrompt(dados);
  if (erros.length) throw new HttpsError('invalid-argument', erros.join('; '));
  if (!apiKey) throw new HttpsError('invalid-argument', 'apiKey é obrigatória.');

  const db = getFirestore();
  const ref = db.collection('dados/app/prompts').doc();

  await gravarSegredo(segredoChaveIA(ref.id), apiKey);

  await ref.set({
    empresaId,
    nome: dados.nome.trim(),
    promptSistema: dados.promptSistema.trim(),
    provider: dados.provider,
    apiUrl: dados.apiUrl,
    aiModel: dados.aiModel,
    filaId: dados.filaId || null,
    maxTokens: dados.maxTokens || 500,
    temperature: dados.temperature ?? 0.7,
    chavePista: pistaDaChave(apiKey),
    criadoEm: FieldValue.serverTimestamp(),
  });
  return { id: ref.id };
});

export const atualizarChaveDoPrompt = onCall(async request => {
  const { promptId, apiKey } = request.data || {};
  if (!promptId || !apiKey) throw new HttpsError('invalid-argument', 'promptId e apiKey são obrigatórios.');

  const db = getFirestore();
  const snap = await db.doc(`dados/app/prompts/${promptId}`).get();
  if (!snap.exists) throw new HttpsError('not-found', 'Prompt não encontrado.');
  const usuario = await assertGestorDaEmpresa(request.auth, snap.data().empresaId);

  // Grava uma versão nova e desliga a anterior (ver cofre.js) — é o que
  // resolve o conserto #3 do INSTALL.md pela raiz: não existe cliente
  // guardado em memória com a chave velha, e a chave velha nem funciona
  // mais no cofre depois desta troca.
  await gravarSegredo(segredoChaveIA(promptId), apiKey);
  await snap.ref.update({ chavePista: pistaDaChave(apiKey), atualizadoEm: FieldValue.serverTimestamp() });

  await registrarAuditoria({
    empresaId: snap.data().empresaId,
    uid: usuario.uid,
    acao: 'trocar_chave_ia',
    alvoTipo: 'prompt',
    alvoId: promptId,
    detalhes: {}, // nunca o valor da chave
  });

  return { ok: true };
});

export const removerPrompt = onCall(async request => {
  const { promptId } = request.data || {};
  if (!promptId) throw new HttpsError('invalid-argument', 'promptId é obrigatório.');

  const db = getFirestore();
  const snap = await db.doc(`dados/app/prompts/${promptId}`).get();
  if (!snap.exists) return { ok: true };
  await assertGestorDaEmpresa(request.auth, snap.data().empresaId);
  await snap.ref.delete();
  return { ok: true };
});
