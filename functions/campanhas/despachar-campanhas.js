// Pipeline de disparo de campanha — reescrita dos 4 jobs Bull
// `VerifyCampaigns` → `ProcessCampaign` → `PrepareContact` → `DispatchCampaign`
// (`backend/src/queues.ts`) como uma Cloud Function agendada só, rodando a
// cada minuto (mesma cadência do Bull atual).
//
// ⚠️ MESMA LIMITAÇÃO do agendamento de mensagens (Fase 3, ver
// docs/decisoes.md item 9): só dispara em conexões tipo "cloudapi".

import { onSchedule } from 'firebase-functions/v2/scheduler';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { lerSegredo, segredoTokenConexao } from '../_lib/cofre.js';
import { chamarGraphApi } from '../whatsapp-cloud/enviar-texto.js';
import { chamarGraphApiEnviarModelo } from '../whatsapp-cloud/enviar-modelo.js';
import {
  campanhasParaIniciar,
  selecionarLoteDeEnvios,
  campanhaEstaConcluida,
  resolverVariaveisDoContato,
  quantosEnviosPermitidos,
} from './pipeline.js';

export const despacharCampanhas = onSchedule('every 1 minutes', async () => {
  const db = getFirestore();
  const agora = Date.now();

  await iniciarCampanhasDevidas(db, agora);
  await despacharEnviosPendentes(db);
});

// Etapa 1 (ex-"VerifyCampaigns" + "ProcessCampaign" + "PrepareContact"):
// acha campanhas programadas que já venceram e "explode" a lista de
// contatos em documentos de envio individuais — um por número, é o que
// permite acompanhar o progresso item a item (e retomar do ponto certo se o
// despacho for interrompido no meio).
async function iniciarCampanhasDevidas(db, agoraMs) {
  const snap = await db
    .collection('dados/app/campanhas')
    .where('status', '==', 'programada')
    .get();
  const campanhas = snap.docs.map(d => ({ id: d.id, ...d.data() }));

  for (const campanha of campanhasParaIniciar(campanhas, agoraMs)) {
    // eslint-disable-next-line no-await-in-loop
    await prepararEnviosDaCampanha(db, campanha);
  }
}

// Campanha antiga (criada antes do disparo por modelo existir) não tem
// `tipoDisparo` gravado — cai em 'texto', o mesmo comportamento que ela já
// tinha, sem precisar de migração. `{nome}`/`{numero}` são resolvidos aqui,
// por contato — mesma convenção do painel de produção legado (comparado ao
// replicar a tela de campanhas), tanto no texto livre quanto em cada valor
// de variável de um modelo aprovado.
function dadosDoDisparoParaContato(campanha, contato) {
  if (campanha.tipoDisparo === 'modelo') {
    return {
      tipoDisparo: 'modelo',
      templateName: campanha.templateName,
      templateLanguage: campanha.templateLanguage,
      headerMediaId: campanha.headerMediaId || null,
      templateBodyParams: (campanha.templateBodyParams || []).map(p => resolverVariaveisDoContato(p, contato)),
    };
  }
  return { tipoDisparo: 'texto', mensagem: resolverVariaveisDoContato(campanha.mensagem, contato) };
}

async function prepararEnviosDaCampanha(db, campanha) {
  const itensSnap = await db
    .collection(`dados/app/listas-de-contatos/${campanha.listaId}/itens`)
    .get();

  if (itensSnap.empty) {
    // Lista vazia (ou some entre criar a campanha e ela disparar): não é
    // erro de despacho, é uma campanha sem ninguém pra mandar — finaliza
    // direto em vez de ficar "em andamento" pra sempre com zero envios.
    await db.doc(`dados/app/campanhas/${campanha.id}`).update({
      status: 'finalizada',
      totalDeEnvios: 0,
      enviosResolvidos: 0,
      atualizadaEm: FieldValue.serverTimestamp(),
    });
    return;
  }

  // Lotes de 500 (limite de um `batch` do Firestore).
  const paginas = [];
  for (let i = 0; i < itensSnap.docs.length; i += 500) paginas.push(itensSnap.docs.slice(i, i + 500));

  for (const pagina of paginas) {
    const lote = db.batch();
    for (const item of pagina) {
      const contato = item.data();
      const ref = db.collection('dados/app/envios-de-campanha').doc();
      lote.set(ref, {
        campanhaId: campanha.id,
        empresaId: campanha.empresaId,
        numero: contato.numero,
        ...dadosDoDisparoParaContato(campanha, contato),
        status: 'pendente',
        criadoEm: FieldValue.serverTimestamp(),
      });
    }
    // eslint-disable-next-line no-await-in-loop
    await lote.commit();
  }

  await db.doc(`dados/app/campanhas/${campanha.id}`).update({
    status: 'em_andamento',
    totalDeEnvios: itensSnap.size,
    enviosResolvidos: 0,
    iniciadaEm: FieldValue.serverTimestamp(),
  });
}

// Etapa 2 (ex-"DispatchCampaign"): manda um LOTE de envios pendentes por
// campanha em andamento — não todos de uma vez, ver `ENVIOS_POR_TICK` em
// pipeline.js.
async function despacharEnviosPendentes(db) {
  const campanhasSnap = await db
    .collection('dados/app/campanhas')
    .where('status', '==', 'em_andamento')
    .get();

  for (const campanhaDoc of campanhasSnap.docs) {
    // eslint-disable-next-line no-await-in-loop
    await despacharLoteDaCampanha(db, { id: campanhaDoc.id, ...campanhaDoc.data() });
  }
}

async function despacharLoteDaCampanha(db, campanha) {
  const pendentesSnap = await db
    .collection('dados/app/envios-de-campanha')
    .where('campanhaId', '==', campanha.id)
    .where('status', '==', 'pendente')
    .get();
  const pendentes = pendentesSnap.docs.map(d => ({ id: d.id, ...d.data() }));
  const loteTotal = selecionarLoteDeEnvios(pendentes);
  if (!loteTotal.length) return;

  const conexaoSnap = await db.doc(`dados/app/conexoes/${campanha.conexaoId}`).get();
  const conexao = conexaoSnap.data();

  if (!conexaoSnap.exists || conexao.tipo !== 'cloudapi') {
    console.warn(`CAMPANHAS: ${campanha.id} não é de uma conexão Cloud API — pausada até essa lacuna ser resolvida.`);
    return;
  }

  // Trava de saldo/cota (Fase 6): só se aplica a campanha de GESTOR com
  // preço configurado — ver quantosEnviosPermitidos. `criadoPor` vem de
  // `gerir-campanha.js` (é sempre quem chamou `criarCampanha`).
  const gestorSnap = await db.doc(`usuarios/${campanha.criadoPor}`).get();
  const gestor = gestorSnap.exists ? { uid: gestorSnap.id, ...gestorSnap.data() } : null;
  const hojeISO = new Date().toISOString().slice(0, 10);
  const { permitidos, motivoBloqueio } = quantosEnviosPermitidos({
    gestor,
    tamanhoDoLote: loteTotal.length,
    hojeISO,
  });

  if (permitidos === 0) {
    // NÃO marca como falhou/resolvido — fica pendente pra ser retomado
    // sozinho assim que o gestor recarregar ou o dia virar. Loga uma vez
    // por tick só pra não sumir do radar, sem virar spam de log.
    console.warn(`CAMPANHAS: ${campanha.id} pausada por cota do gestor (${motivoBloqueio}).`);
    return;
  }
  const lote = loteTotal.slice(0, permitidos);

  const token = await lerSegredo(segredoTokenConexao(campanha.conexaoId));

  let resolvidosNesteLote = 0;
  for (const envio of lote) {
    // eslint-disable-next-line no-await-in-loop
    await despacharUmEnvio(db, { conexao, token, envio });
    resolvidosNesteLote += 1;
  }

  // Debita saldo/cota do gestor de UMA VEZ pelo lote inteiro (não por
  // envio) — mais barato, e correto porque o despacho inteiro roda sem
  // paralelismo (um `await` por vez, ver `despacharEnviosPendentes`).
  if (gestor && gestor.papel === 'gestor' && gestor.precoPorDisparoCentavos) {
    // eslint-disable-next-line no-await-in-loop
    await debitarCotaDoGestor(db, {
      uid: gestor.uid,
      hojeISO,
      quantidade: resolvidosNesteLote,
      precoPorDisparoCentavos: gestor.precoPorDisparoCentavos,
    });
  }

  const campanhaAtualizada = {
    ...campanha,
    enviosResolvidos: (campanha.enviosResolvidos || 0) + resolvidosNesteLote,
  };

  await db.doc(`dados/app/campanhas/${campanha.id}`).update({
    enviosResolvidos: campanhaAtualizada.enviosResolvidos,
    atualizadaEm: FieldValue.serverTimestamp(),
  });

  if (campanhaEstaConcluida(campanhaAtualizada)) {
    await db.doc(`dados/app/campanhas/${campanha.id}`).update({
      status: 'finalizada',
      finalizadaEm: FieldValue.serverTimestamp(),
    });
  }
}

// Debita o lote inteiro numa transação: lê o contador de hoje, reseta se a
// data gravada não é hoje (mesmo raciocínio de `disparosJaFeitosHoje` em
// pipeline.js), soma a quantidade enviada, e desconta o saldo. Uma
// transação por LOTE, não por envio — ver comentário em
// `despacharLoteDaCampanha`.
async function debitarCotaDoGestor(db, { uid, hojeISO, quantidade, precoPorDisparoCentavos }) {
  const ref = db.doc(`usuarios/${uid}`);
  await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists) return;
    const atual = snap.data();
    const jaFeitosHoje = atual.disparosHojeData === hojeISO ? (atual.disparosHojeContagem || 0) : 0;
    tx.update(ref, {
      disparosHojeData: hojeISO,
      disparosHojeContagem: jaFeitosHoje + quantidade,
      saldoCentavos: FieldValue.increment(-(quantidade * precoPorDisparoCentavos)),
    });
  });
}

async function despacharUmEnvio(db, { conexao, token, envio }) {
  const refEnvio = db.doc(`dados/app/envios-de-campanha/${envio.id}`);
  try {
    if (!token) throw new Error('conexão sem token configurado');

    if (envio.tipoDisparo === 'modelo') {
      await chamarGraphApiEnviarModelo({
        phoneNumberId: conexao.cloudApiPhoneNumberId,
        token,
        para: envio.numero,
        templateName: envio.templateName,
        templateLanguage: envio.templateLanguage,
        headerImageId: envio.headerMediaId,
        bodyParams: envio.templateBodyParams,
      });
    } else {
      await chamarGraphApi({
        phoneNumberId: conexao.cloudApiPhoneNumberId,
        token,
        para: envio.numero,
        corpo: envio.mensagem, // copiado da campanha ao preparar o envio (prepararEnviosDaCampanha) — cada envio já sabe o próprio disparo, não precisa reconsultar a campanha por número
      });
    }
    await refEnvio.update({ status: 'enviado', enviadoEm: FieldValue.serverTimestamp() });
  } catch (e) {
    await refEnvio.update({ status: 'falhou', erro: e.message, atualizadoEm: FieldValue.serverTimestamp() });
  }
}
