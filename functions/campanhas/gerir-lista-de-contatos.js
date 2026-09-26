// Listas de contatos para campanhas — reescrita de `ContactList.ts` +
// `ContactListItem.ts`. Uma lista é só um nome; os números ficam numa
// subcoleção (`dados/app/listas-de-contatos/{id}/itens/{itemId}`), porque
// uma lista pode ter milhares de números e não faz sentido carregar todos
// só pra mostrar o nome da lista numa tela de seleção.

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { assertGestorDaEmpresa } from '../_lib/auth.js';

// Faixa de tamanho de um número internacional de verdade (E.164: até 15
// dígitos no total, contando o código do país) — qualquer coisa fora disso
// não é WhatsApp válido nenhum, é lixo de importação (um CPF colado na
// coluna errada, um código postal, texto sem separador). Mínimo de 8 cobre
// os países com número mais curto sem abrir demais pra aceitar besteira.
const MINIMO_DE_DIGITOS = 8;
const MAXIMO_DE_DIGITOS = 15;

// Pura: normaliza um número de telefone pro formato que a Graph API espera
// (internacional, só dígitos, sem "+") E valida que o tamanho é plausível
// pra um WhatsApp de verdade. Testável sem Firebase, e é a MESMA regra usada
// tanto ao importar uma lista quanto ao validar um número avulso — divergir
// as duas seria o tipo de bug que só aparece quando uma campanha falha
// silenciosamente pra metade dos números.
//
// ⚠️ Achado em produção: antes só descartava string vazia (aceitava
// QUALQUER quantidade de dígitos) — uma campanha então tentava disparar pra
// número claramente inválido (curto demais, comprido demais), e a Meta
// rejeitava o envio na hora H, gastando um item do lote sem avisar durante
// a importação. Validar aqui, na entrada, é o que evita "não faz disparo
// pra número inválido" virar "descobre que era inválido só quando falhou".
export function normalizarNumero(bruto) {
  const soDigitos = String(bruto || '').replace(/\D/g, '');
  if (soDigitos.length < MINIMO_DE_DIGITOS || soDigitos.length > MAXIMO_DE_DIGITOS) return null;
  return soDigitos;
}

export const criarListaDeContatos = onCall(async request => {
  const { empresaId, nome } = request.data || {};
  if (!empresaId || !nome?.trim()) {
    throw new HttpsError('invalid-argument', 'empresaId e nome são obrigatórios.');
  }
  await assertGestorDaEmpresa(request.auth, empresaId);

  const db = getFirestore();
  const ref = await db.collection('dados/app/listas-de-contatos').add({
    empresaId,
    nome: nome.trim(),
    totalDeItens: 0,
    criadaEm: FieldValue.serverTimestamp(),
  });
  return { id: ref.id };
});

// Importação em lote: recebe uma lista de `{ nome, numero }` (ex.: vinda de
// um CSV já parseado na tela — parsear CSV em si é responsabilidade do
// client, esta function só grava). Descarta silenciosamente números que não
// sobram nada depois de normalizados (ex.: linha vazia, texto sem dígito) —
// registra quantos descartou, não trava a importação inteira por causa de
// uma linha ruim no meio de mil.
export const importarContatosNaLista = onCall(async request => {
  const { listaId, contatos } = request.data || {};
  if (!listaId || !Array.isArray(contatos)) {
    throw new HttpsError('invalid-argument', 'listaId e contatos (lista) são obrigatórios.');
  }

  const db = getFirestore();
  const refLista = db.doc(`dados/app/listas-de-contatos/${listaId}`);
  const snapLista = await refLista.get();
  if (!snapLista.exists) throw new HttpsError('not-found', 'Lista não encontrada.');
  await assertGestorDaEmpresa(request.auth, snapLista.data().empresaId);

  const validos = contatos
    .map(c => ({ nome: c.nome || '', numero: normalizarNumero(c.numero) }))
    .filter(c => c.numero);

  const lote = db.batch();
  const colecaoItens = refLista.collection('itens');
  for (const contato of validos) {
    lote.set(colecaoItens.doc(), contato);
  }
  lote.update(refLista, { totalDeItens: FieldValue.increment(validos.length) });
  await lote.commit();

  return { importados: validos.length, descartados: contatos.length - validos.length };
});

export const removerListaDeContatos = onCall(async request => {
  const { listaId } = request.data || {};
  if (!listaId) throw new HttpsError('invalid-argument', 'listaId é obrigatório.');

  const db = getFirestore();
  const ref = db.doc(`dados/app/listas-de-contatos/${listaId}`);
  const snap = await ref.get();
  if (!snap.exists) return { ok: true };
  await assertGestorDaEmpresa(request.auth, snap.data().empresaId);

  // Apaga os itens em lotes de 500 (limite de um `batch` do Firestore) —
  // uma lista de campanha pode ter milhares de números.
  let apagouAlgum = true;
  while (apagouAlgum) {
    // eslint-disable-next-line no-await-in-loop
    const pagina = await ref.collection('itens').limit(500).get();
    apagouAlgum = !pagina.empty;
    if (apagouAlgum) {
      const lote = db.batch();
      pagina.docs.forEach(doc => lote.delete(doc.ref));
      // eslint-disable-next-line no-await-in-loop
      await lote.commit();
    }
  }
  await ref.delete();
  return { ok: true };
});
