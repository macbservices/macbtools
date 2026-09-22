// Despacho de mensagens agendadas — reescrita dos jobs Bull `scheduleMonitor`
// (cron a cada minuto, `backend/src/queues.ts`) e `sendScheduledMessages`
// como uma única Cloud Function agendada (Cloud Scheduler, mesma cadência).
//
// ⚠️ LIMITAÇÃO ATUAL, registrada e não escondida: só despacha agendamentos de
// conexões tipo "cloudapi". Conexões Baileys precisariam de uma fila de
// saída que o worker (cloud-run/baileys-worker/) também observasse — o
// worker hoje só reage a mudanças na PRÓPRIA conexão (QR/status), não a
// pedidos de envio; estender isso é trabalho de uma fase futura (o mesmo
// padrão "outbox" que campanhas, Fase 4, também vai precisar).

import { onSchedule } from 'firebase-functions/v2/scheduler';
import { getFirestore, Timestamp, FieldValue } from 'firebase-admin/firestore';
import { lerSegredo, segredoTokenConexao } from '../_lib/cofre.js';
import { chamarGraphApi } from '../whatsapp-cloud/enviar-texto.js';

// Pura: dado o instante atual e a lista de agendamentos pendentes já lidos
// do Firestore, devolve só os que já venceram. Separada da consulta em si
// para não precisar do emulador só pra testar "o que conta como vencido".
export function agendamentosDevidos(agendamentos, agoraMs) {
  return agendamentos.filter(a => a.status === 'pendente' && a.enviarEm.toMillis() <= agoraMs);
}

export const despacharAgendamentosDevidos = onSchedule('every 1 minutes', async () => {
  const db = getFirestore();
  const agora = Date.now();

  const snap = await db
    .collection('dados/app/agendamentos')
    .where('status', '==', 'pendente')
    .where('enviarEm', '<=', Timestamp.fromMillis(agora))
    .get();

  const agendamentos = snap.docs.map(d => ({ id: d.id, ...d.data() }));

  for (const agendamento of agendamentos) {
    // eslint-disable-next-line no-await-in-loop
    await despacharUm(db, agendamento);
  }
});

async function despacharUm(db, agendamento) {
  const refAgendamento = db.doc(`dados/app/agendamentos/${agendamento.id}`);

  try {
    const [conexaoSnap, contatoSnap] = await Promise.all([
      db.doc(`dados/app/conexoes/${agendamento.conexaoId}`).get(),
      db.doc(`dados/app/contatos/${agendamento.contatoId}`).get(),
    ]);

    if (!conexaoSnap.exists || !contatoSnap.exists) {
      await refAgendamento.update({
        status: 'falhou',
        erro: 'conexão ou contato não existe mais',
        atualizadoEm: FieldValue.serverTimestamp(),
      });
      return;
    }

    const conexao = conexaoSnap.data();
    const contato = contatoSnap.data();

    if (conexao.tipo !== 'cloudapi') {
      // Ver limitação no topo do arquivo — não é erro do agendamento em si,
      // então não marca "falhou": fica pendente até essa lacuna ser
      // resolvida (evita mandar mensagem duplicada quando alguém
      // implementar o envio Baileys agendado e reprocessar o pendente).
      console.warn(
        `AGENDAMENTOS: ${agendamento.id} é de uma conexão Baileys — envio agendado por esse canal ainda não existe.`,
      );
      return;
    }

    const token = await lerSegredo(segredoTokenConexao(agendamento.conexaoId));
    if (!token) {
      await refAgendamento.update({
        status: 'falhou',
        erro: 'conexão sem token configurado',
        atualizadoEm: FieldValue.serverTimestamp(),
      });
      return;
    }

    await chamarGraphApi({
      phoneNumberId: conexao.cloudApiPhoneNumberId,
      token,
      para: contato.numero,
      corpo: agendamento.corpo,
    });

    await refAgendamento.update({ status: 'enviado', enviadoEm: FieldValue.serverTimestamp() });
  } catch (e) {
    console.error('AGENDAMENTOS: falha ao despachar', agendamento.id, e && e.message);
    await refAgendamento.update({
      status: 'falhou',
      erro: e.message,
      atualizadoEm: FieldValue.serverTimestamp(),
    });
  }
}
