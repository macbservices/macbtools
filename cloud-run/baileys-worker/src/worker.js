// Gerenciador de sessões Baileys — reescrita de `backend/src/libs/wbot.ts`
// como serviço Cloud Run (processo Node persistente, um por instalação do
// MacbTools). Mesma ideia do arquivo atual: um socket Baileys vivo por
// conexão, guardado num Map em memória do processo; a diferença é que QR
// code e status vão para o Firestore (lido pelo módulo `macbtools-conexoes`
// via `onSnapshot`) em vez de emitidos por Socket.IO — ver docs/decisoes.md,
// item 2.

import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  isJidBroadcast,
} from '@whiskeysockets/baileys';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import pino from 'pino';
import QRCode from 'qrcode';
import { carregarEstadoDaSessao } from './sessao-firestore.js';
import { processarMensagemDeTextoRecebida } from '../../../functions/_lib/mensageria.js';

const loggerBaileys = pino({ level: 'error' });

// conexaoId -> socket Baileys vivo. Mesma estrutura do array `sessions` do
// `wbot.ts` atual, só que indexado por id (Firestore usa string, Postgres
// usava número autoincrement).
const sessoesAtivas = new Map();

const LIMITE_TENTATIVAS_QR = 3;
const tentativasQrPorConexao = new Map();

export function socketDaConexao(conexaoId) {
  return sessoesAtivas.get(conexaoId) || null;
}

export async function pararConexao(conexaoId, comLogout = true) {
  const socket = sessoesAtivas.get(conexaoId);
  if (!socket) return;
  try {
    if (comLogout) {
      await socket.logout();
      socket.ws.close();
    }
  } catch (e) {
    console.error('WORKER: falha ao parar conexão', conexaoId, e?.message);
  } finally {
    sessoesAtivas.delete(conexaoId);
  }
}

// Inicia (ou reinicia) o socket Baileys de uma conexão. `conexao` é o
// documento já lido de `dados/app/conexoes/{id}` (precisa de `empresaId`).
export async function iniciarConexao(conexaoId, conexao) {
  const db = getFirestore();
  const refConexao = db.doc(`dados/app/conexoes/${conexaoId}`);

  const { version } = await fetchLatestBaileysVersion();
  const { state, salvar } = await carregarEstadoDaSessao(db, conexaoId);

  const socket = makeWASocket({
    logger: loggerBaileys,
    printQRInTerminal: false,
    browser: Browsers.appropriate('Desktop'),
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, loggerBaileys),
    },
    version,
    shouldIgnoreJid: jid => isJidBroadcast(jid),
  });

  sessoesAtivas.set(conexaoId, socket);

  socket.ev.on('creds.update', salvar);

  socket.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (qr !== undefined) {
      await tratarNovoQrCode(conexaoId, refConexao, qr);
    }

    if (connection === 'open') {
      tentativasQrPorConexao.delete(conexaoId);
      await refConexao.update({
        status: 'conectado',
        qrcode: FieldValue.delete(),
        atualizadaEm: FieldValue.serverTimestamp(),
      });
    }

    if (connection === 'close') {
      await tratarDesconexao(conexaoId, conexao, refConexao, lastDisconnect);
    }
  });

  socket.ev.on('messages.upsert', ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const msg of messages) {
      // eslint-disable-next-line no-await-in-loop
      tratarMensagemRecebida(db, conexaoId, conexao, msg, socket).catch(e =>
        console.error('WORKER: falha ao processar mensagem recebida', conexaoId, e?.message),
      );
    }
  });

  return socket;
}

async function tratarNovoQrCode(conexaoId, refConexao, qr) {
  const tentativas = (tentativasQrPorConexao.get(conexaoId) || 0) + 1;
  tentativasQrPorConexao.set(conexaoId, tentativas);

  if (tentativas > LIMITE_TENTATIVAS_QR) {
    await refConexao.update({
      status: 'desconectado',
      qrcode: FieldValue.delete(),
      atualizadaEm: FieldValue.serverTimestamp(),
    });
    await pararConexao(conexaoId, false);
    tentativasQrPorConexao.delete(conexaoId);
    return;
  }

  // Renderiza o QR Code como imagem AQUI (lado servidor, Cloud Run) e não no
  // browser: a doutrina do chassis proíbe dependência de runtime na Camada 1
  // (o navegador), mas a Camada 2 (server) pode ter os npm packages que
  // precisar — ver docs/decisoes.md, item 9. O client só recebe um data URL
  // pronto e desenha um `<img>`.
  const qrcodeDataUrl = await QRCode.toDataURL(qr, { margin: 1, width: 280 });

  await refConexao.update({
    status: 'aguardando_qr',
    qrcode: qrcodeDataUrl,
    atualizadaEm: FieldValue.serverTimestamp(),
  });
}

async function tratarDesconexao(conexaoId, conexao, refConexao, lastDisconnect) {
  const codigoSaida = lastDisconnect?.error?.output?.statusCode;
  const deslogado = codigoSaida === DisconnectReason.loggedOut;

  await pararConexao(conexaoId, false);

  if (deslogado) {
    await refConexao.update({
      status: 'desconectado',
      qrcode: FieldValue.delete(),
      atualizadaEm: FieldValue.serverTimestamp(),
    });
    // Sessão deslogada de verdade (usuário removeu o WhatsApp vinculado, ou
    // trocou de aparelho): a sessão salva não serve mais, apaga para a
    // próxima tentativa começar de um QR Code limpo.
    await getFirestore().doc(`dados/app/conexoes/${conexaoId}/segredo/sessao`).delete();
    return;
  }

  // Qualquer outro motivo (rede caiu, servidor da Meta reiniciou, etc.):
  // tenta de novo em alguns segundos, igual ao `setTimeout` do `wbot.ts`
  // atual — sem isso, uma instabilidade de rede passageira derrubaria a
  // conexão até alguém notar e reconectar manualmente pela tela.
  setTimeout(() => {
    iniciarConexao(conexaoId, conexao).catch(e =>
      console.error('WORKER: falha ao reconectar', conexaoId, e?.message),
    );
  }, 2000);
}

async function tratarMensagemRecebida(db, conexaoId, conexao, msg, socket) {
  if (msg.key.fromMe) return; // eco da própria mensagem enviada, Baileys reenvia via este mesmo evento
  if (!msg.message?.conversation && !msg.message?.extendedTextMessage) return; // só texto por enquanto, mesmo escopo da Fase 1/Cloud API

  const de = msg.key.remoteJid.replace(/@s\.whatsapp\.net$/, '');
  const texto = msg.message.conversation || msg.message.extendedTextMessage.text;

  await processarMensagemDeTextoRecebida(db, {
    empresaId: conexao.empresaId,
    conexaoId,
    de,
    nomeRemetente: msg.pushName,
    mensagemId: msg.key.id,
    texto,
    // A URA (functions/filas/fluxo-atendimento.js) pode precisar responder
    // automaticamente — no Baileys isso é mandar pelo socket já conectado,
    // sem token nem chamada HTTP nenhuma.
    enviarTexto: async corpo => {
      await socket.sendMessage(msg.key.remoteJid, { text: corpo });
    },
  });
}
