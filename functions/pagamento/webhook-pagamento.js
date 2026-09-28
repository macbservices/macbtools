// O WEBHOOK: é ELE que libera saldo, nunca a tela de "pagamento aprovado" —
// a pessoa pode fechar a aba antes de voltar e mesmo assim ter pago (mesma
// regra do resto do sistema, ver docs/decisoes.md).
//
// ===========================================================================
// POR QUE A NOTIFICAÇÃO EM SI NUNCA É A PROVA
// ===========================================================================
// Um POST nesta URL é público por natureza — qualquer um sabe o endereço só
// de ler o código. Por isso o dado que credita saldo NUNCA vem do corpo da
// notificação: depois de identificar QUAL cobrança ela diz respeito, este
// arquivo sempre volta a perguntar pro gateway "isso foi pago de verdade?"
// usando a NOSSA chave secreta (`consultarCobranca`) — é essa resposta,
// autenticada com uma credencial que só nós temos, que decide.
//
// Onde o gateway assina a notificação (Stripe sempre; Mercado Pago quando
// configurado), a assinatura é conferida ANTES de gastar uma chamada de API
// — rejeita spam mais barato. Mas mesmo passando na assinatura, o crédito
// só acontece depois da consulta confirmar.
//
// IDEMPOTÊNCIA: gateways reenviam a mesma notificação (rede caiu, resposta
// demorou). A transação abaixo só credita se a recarga ainda estiver
// `pendente` — a segunda entrega da mesma notificação não credita de novo.

import { onRequest } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { lerSegredo, segredoChaveGateway, segredoWebhookGateway } from '../_lib/cofre.js';
import { registrarAuditoria } from '../_lib/auditoria.js';
import { adaptadorDoGateway } from './gateways/index.js';

export const webhookPagamento = onRequest(async (req, res) => {
  try {
    const db = getFirestore();
    const configSnap = await db.doc('dados/app/config/pagamento').get();
    if (!configSnap.exists) {
      // Nenhum gateway conectado — não há o que este POST poderia confirmar.
      res.status(200).send('sem gateway conectado');
      return;
    }
    const { gatewayAtivo } = configSnap.data();

    let adaptador;
    try {
      adaptador = adaptadorDoGateway(gatewayAtivo);
    } catch {
      res.status(200).send('gateway desconhecido');
      return;
    }

    const chave = await lerSegredo(segredoChaveGateway(gatewayAtivo));
    if (!chave) {
      res.status(200).send('chave não configurada');
      return;
    }

    // Confere assinatura ANTES de gastar chamada de API, nos gateways que
    // suportam. Stripe precisa do corpo CRU (Firebase já guarda em
    // `req.rawBody`); Asaas confere um token de cabeçalho.
    if (gatewayAtivo === 'stripe') {
      const segredoWebhook = await lerSegredo(segredoWebhookGateway(gatewayAtivo));
      const ok = adaptador.assinaturaValida({
        corpoCru: req.rawBody?.toString('utf8') || '',
        cabecalho: req.headers['stripe-signature'],
        segredoWebhook,
      });
      if (!ok) {
        console.warn('WEBHOOK-PAGAMENTO: assinatura Stripe inválida.');
        res.status(400).send('assinatura inválida');
        return;
      }
    }
    if (gatewayAtivo === 'asaas') {
      const segredoWebhook = await lerSegredo(segredoWebhookGateway(gatewayAtivo));
      const ok = adaptador.tokenWebhookValido({ headers: req.headers, segredoWebhook });
      if (!ok) {
        console.warn('WEBHOOK-PAGAMENTO: token Asaas inválido.');
        res.status(400).send('token inválido');
        return;
      }
    }

    const id = adaptador.extrairIdCobranca(req.body, req.query);
    if (!id) {
      // Notificação de um tipo que não nos interessa (ex.: teste do painel,
      // evento de outro tipo). Responde 200 pra o gateway não insistir.
      res.status(200).send('ignorado');
      return;
    }

    let confirmacao;
    try {
      confirmacao = await adaptador.consultarCobranca({ chave, id });
    } catch (e) {
      // Erro de rede/API deles: responde erro de verdade, pro gateway
      // tentar reentregar mais tarde — não é seguro assumir "não pagou".
      console.error('WEBHOOK-PAGAMENTO: falha ao consultar cobrança', e && e.message);
      res.status(502).send('falha ao consultar');
      return;
    }

    if (!confirmacao.pago || !confirmacao.referenciaExterna) {
      res.status(200).send('ainda não pago');
      return;
    }

    // A `referenciaExterna` é o id do próprio doc de recarga (definido em
    // `iniciar-recarga.js`) — vai direto no documento, sem precisar de
    // índice/consulta.
    const refRecarga = db.doc(`dados/app/recargas/${confirmacao.referenciaExterna}`);

    const resultado = await db.runTransaction(async tx => {
      const recargaSnap = await tx.get(refRecarga);
      if (!recargaSnap.exists) return { creditou: false, motivo: 'recarga não encontrada' };

      const recarga = recargaSnap.data();
      if (recarga.status !== 'pendente') return { creditou: false, motivo: 'já processada' };

      // O valor que credita é o que o GATEWAY confirmou, não o que estava
      // no nosso doc — se um dia divergirem, a fonte da verdade é quem
      // efetivamente recebeu o dinheiro.
      const valorCreditado = confirmacao.valorCentavos || recarga.valorCentavos;

      tx.update(refRecarga, {
        status: 'confirmada',
        valorConfirmadoCentavos: valorCreditado,
        confirmadaEm: FieldValue.serverTimestamp(),
      });
      tx.update(db.doc(`usuarios/${recarga.uid}`), {
        saldoCentavos: FieldValue.increment(valorCreditado),
      });

      return { creditou: true, uid: recarga.uid, valorCreditado };
    });

    if (resultado.creditou) {
      await registrarAuditoria({
        empresaId: null,
        uid: resultado.uid,
        acao: 'creditar_saldo',
        alvoTipo: 'recarga',
        alvoId: confirmacao.referenciaExterna,
        detalhes: { gatewayId: gatewayAtivo, valorCentavos: resultado.valorCreditado },
      });
    }

    res.status(200).send('ok');
  } catch (e) {
    console.error('WEBHOOK-PAGAMENTO: falha inesperada', e && e.message);
    res.status(500).send('erro interno');
  }
});
