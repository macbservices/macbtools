// Ponto de entrada do worker Baileys no Cloud Run.
//
// Reage a mudanças na coleção `dados/app/conexoes` (filtrada por
// `tipo == 'baileys'`) em vez de só ler uma vez na subida, como
// `StartAllWhatsAppsSessions` faz hoje no boot do Express: como este worker
// não recebe requisição por conexão criada (a tela de Conexões só escreve no
// Firestore, não fala direto com este serviço), é ele quem observa e reage —
// nasce uma conexão nova, sobe o socket; alguém apaga a conexão, derruba o
// socket. Isso também cobre o caso do próprio worker reiniciar (deploy novo,
// crash, Cloud Run escalando a zero e voltando): ele re-sincroniza do zero a
// partir do que está no Firestore, sem depender de lembrar de nada em disco.

import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import http from 'node:http';
import { iniciarConexao, pararConexao, socketDaConexao } from './worker.js';

if (!getApps().length) initializeApp();

async function observarConexoesBaileys() {
  const db = getFirestore();

  db.collection('dados/app/conexoes')
    .where('tipo', '==', 'baileys')
    .onSnapshot(
      snap => {
        for (const mudanca of snap.docChanges()) {
          const conexaoId = mudanca.doc.id;
          const conexao = mudanca.doc.data();

          if (mudanca.type === 'removed') {
            pararConexao(conexaoId, false);
            continue;
          }

          // 'added' (conexão nova) ou 'modified' (ex.: reconectar depois de
          // desconectada manualmente): só inicia se ainda não tem um socket
          // vivo — evita derrubar/recriar a conexão a cada escrita
          // irrelevante no documento (ex.: alguém editando o nome).
          if (!socketDaConexao(conexaoId)) {
            iniciarConexao(conexaoId, conexao).catch(e =>
              console.error('WORKER: falha ao iniciar conexão', conexaoId, e?.message),
            );
          }
        }
      },
      erro => console.error('WORKER: observação de conexões caiu', erro?.message),
    );
}

observarConexoesBaileys().catch(e => {
  console.error('WORKER: falha fatal ao iniciar', e?.message);
  process.exit(1);
});

// Cloud Run exige que o container escute em $PORT — não serve tráfego de
// verdade (Baileys fala direto com os servidores do WhatsApp, não por HTTP
// de entrada), é só o que mantém o serviço "saudável" para a plataforma e dá
// um jeito simples de conferir de fora que o processo está de pé.
const PORT = process.env.PORT || 8080;
http
  .createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('macbtools-baileys-worker: ok\n');
  })
  .listen(PORT, () => console.log(`WORKER: escutando na porta ${PORT} (health check)`));
