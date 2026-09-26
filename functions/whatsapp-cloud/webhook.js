// Webhook da Meta Cloud API — reescrita de
// `backend/src/controllers/CloudApiWebhookController.ts` +
// `backend/src/services/CloudApiServices/HandleCloudApiInboundMessage.ts`
// como Cloud Function v2 `onRequest` (função HTTP pública — a Meta chama
// isto direto, sem passar pelo `onCall`/SDK do cliente).
//
// Uma única function pros dois métodos (GET verifica, POST recebe) — é a
// MESMA URL que vai no campo "URL de callback" do painel da Meta; ver o
// comentário mais abaixo, junto de `webhookReceber`, sobre o bug real que
// isso corrigiu.

import { onRequest } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { assinaturaValida } from './assinatura.js';
import { lerSegredo, segredoAppSecretConexao, segredoTokenConexao } from '../_lib/cofre.js';
import { processarMensagemDeTextoRecebida } from '../_lib/mensageria.js';
import { chamarGraphApi } from './enviar-texto.js';

// ===========================================================================
// PARTE PURA — extrai o que interessa do payload da Meta, sem tocar em
// Firestore nem em rede. Testável direto com `node --test`, com payloads de
// exemplo da própria documentação da Meta.
// ===========================================================================

export function extrairPhoneNumberId(corpo) {
  return corpo?.entry?.[0]?.changes?.[0]?.value?.metadata?.phone_number_id || null;
}

export function extrairMensagensDeTexto(corpo) {
  const valor = corpo?.entry?.[0]?.changes?.[0]?.value;
  const mensagens = valor?.messages || [];
  const nomeRemetente = valor?.contacts?.[0]?.profile?.name;

  return mensagens
    .filter(m => m.type === 'text')
    // TODO (Fase 1+): suportar mídia (imagem/áudio/documento), igual ao TODO
    // já registrado no controller atual — fica para quando houver um token
    // real para testar envio/recebimento de mídia de ponta a ponta.
    .map(m => ({
      de: m.from,
      nomeRemetente,
      waMessageId: m.id,
      texto: m.text?.body || '',
      timestamp: Number(m.timestamp),
    }));
}

// Códigos de `ack` já usados pelo restante do sistema (mesma convenção do
// Baileys/wbotMessageListener no backend legado): -1 erro/falhou, 0 pendente
// (valor gravado no envio, antes de qualquer confirmação), 1 enviado ao
// servidor da Meta, 2 entregue no aparelho, 3 lido.
const ACK_POR_STATUS_META = { sent: 1, delivered: 2, read: 3, failed: -1 };

export function extrairStatusDeMensagens(corpo) {
  const valor = corpo?.entry?.[0]?.changes?.[0]?.value;
  const statuses = valor?.statuses || [];

  return statuses
    .map(s => {
      // Achado em produção: um status "failed" sem o motivo é inútil pra
      // diagnosticar — a Meta manda o porquê em `errors[0]` (code/title/
      // message), e até então isso era descartado no chão, sem nem log.
      const erro = s.status === 'failed' ? s.errors?.[0] : undefined;
      return {
        waMessageId: s.id,
        ack: ACK_POR_STATUS_META[s.status],
        ...(erro
          ? { erro: { codigo: erro.code, titulo: erro.title, mensagem: erro.message } }
          : {}),
      };
    })
    // status que a Meta manda e este código ainda não conhece (ex.: "deleted")
    // não deve travar o webhook nem sobrescrever o ack atual com undefined.
    .filter(s => s.waMessageId && s.ack !== undefined);
}

// ===========================================================================
// GET (verificação) e POST (recepção) — MESMO endpoint, porque é isso que a
// Meta espera: um único "URL de callback" cadastrado no painel dela, chamado
// com GET na hora de verificar e com POST em todo evento depois.
// ===========================================================================
//
// ⚠️ Achado em produção (26/set/2026): a versão anterior deste arquivo tinha
// GET e POST como DUAS functions exportadas separadas (`webhookVerificar` +
// `webhookReceber`) — o comentário no topo do arquivo já dizia "duas rotas
// no MESMO endpoint", mas cada `onRequest` vira um serviço Cloud Run PRÓPRIO,
// com sua PRÓPRIA URL. Resultado: não existe (nem nunca existiu) uma URL
// única que sirva as duas — o clique em "Verificar e salvar" no painel da
// Meta falhava sempre, silenciosamente, não importa qual das duas URLs
// fosse colada lá. Unificado num `onRequest` só, que decide pelo método
// (`req.method`), exatamente como o controller Express original
// (`CloudApiWebhookController.ts`) já fazia com uma rota por método no MESMO
// caminho.
export const webhookReceber = onRequest(async (req, res) => {
  if (req.method === 'GET') {
    const modo = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    if (modo !== 'subscribe') {
      res.sendStatus(403);
      return;
    }

    const db = getFirestore();
    const busca = await db
      .collection('dados/app/conexoes')
      .where('tipo', '==', 'cloudapi')
      .where('cloudApiVerifyToken', '==', token)
      .limit(1)
      .get();

    if (busca.empty) {
      res.sendStatus(403);
      return;
    }

    res.status(200).send(challenge);
    return;
  }

  try {
    const phoneNumberId = extrairPhoneNumberId(req.body);
    if (!phoneNumberId) {
      // payload sem metadata reconhecível (nem mensagem nem status) — a
      // documentação da Meta garante metadata.phone_number_id tanto em
      // `messages` quanto em `statuses`, então isto só deve acontecer com
      // um formato inesperado; devolve 200 pra não entrar em loop de retry.
      res.sendStatus(200);
      return;
    }

    const db = getFirestore();
    const busca = await db
      .collection('dados/app/conexoes')
      .where('tipo', '==', 'cloudapi')
      .where('cloudApiPhoneNumberId', '==', phoneNumberId)
      .limit(1)
      .get();

    if (busca.empty) {
      console.log(`WEBHOOK: nenhuma conexão configurada para phone_number_id ${phoneNumberId}`);
      res.sendStatus(200);
      return;
    }

    const conexaoDoc = busca.docs[0];
    const conexao = conexaoDoc.data();

    // ⚠️ A TRAVA DE VERDADE: sem isto, qualquer POST com o phone_number_id
    // certo (que não é segredo) era aceito como mensagem real — ver
    // assinatura.js para o raciocínio completo.
    const appSecret = await lerSegredo(segredoAppSecretConexao(conexaoDoc.id));
    const cabecalho = req.get('X-Hub-Signature-256');
    if (!assinaturaValida(req.rawBody, cabecalho, appSecret)) {
      console.warn(`WEBHOOK: assinatura inválida para a conexão ${conexaoDoc.id}`);
      res.sendStatus(401);
      return;
    }

    const statusDeMensagens = extrairStatusDeMensagens(req.body);
    for (const evento of statusDeMensagens) {
      if (evento.erro) {
        // Log, não só Firestore: uma falha de envio é o tipo de coisa que
        // se quer ver rápido nos logs da function, sem precisar abrir o
        // Firestore — achado em produção, onde "failed" sem o motivo não
        // dava pra diagnosticar nada.
        console.error(
          `WEBHOOK: mensagem ${evento.waMessageId} falhou — código ${evento.erro.codigo}: ${evento.erro.titulo} (${evento.erro.mensagem})`,
        );
      }
      // merge: true porque o doc já existe (criado no envio, em
      // enviar-texto.js) — isto só atualiza o ack, nunca recria a mensagem.
      // eslint-disable-next-line no-await-in-loop
      await db.doc(`dados/app/mensagens/${evento.waMessageId}`).set(
        {
          ack: evento.ack,
          ...(evento.erro ? { erro: evento.erro } : {}),
          atualizadaEm: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
    }

    const mensagens = extrairMensagensDeTexto(req.body);

    for (const msg of mensagens) {
      // eslint-disable-next-line no-await-in-loop
      await processarMensagemDeTextoRecebida(db, {
        empresaId: conexao.empresaId,
        conexaoId: conexaoDoc.id,
        de: msg.de,
        nomeRemetente: msg.nomeRemetente,
        mensagemId: msg.waMessageId,
        texto: msg.texto,
        // A URA (functions/filas/fluxo-atendimento.js) pode precisar
        // responder automaticamente (menu de filas, submenu, "opção
        // inválida") — este é o "como enviar" que ela não precisa conhecer.
        enviarTexto: async corpo => {
          const token = await lerSegredo(segredoTokenConexao(conexaoDoc.id));
          if (!token) return; // conexão sem token configurado: não trava o recebimento por isso
          await chamarGraphApi({
            phoneNumberId: conexao.cloudApiPhoneNumberId,
            token,
            para: msg.de,
            corpo,
          });
        },
      });
    }

    res.sendStatus(200);
  } catch (e) {
    console.error('WEBHOOK: erro ao processar', e && e.message);
    // Sempre 200 num erro de processamento (não de assinatura) — a Meta
    // reenvia o mesmo evento em loop se não receber 200, e um erro nosso não
    // deveria virar um martelo batendo na conta dela. Mesmo comportamento do
    // controller atual.
    res.sendStatus(200);
  }
});

