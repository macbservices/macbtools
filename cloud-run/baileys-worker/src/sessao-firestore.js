// Persistência de sessão Baileys em Firestore — reescrita de
// `backend/src/helpers/authState.ts`. Mesmo formato de serialização (JSON
// com o replacer/reviver de Buffer do próprio Baileys), só troca o destino:
// coluna `Whatsapp.session` (Postgres) vira campo `dados` no documento
// `dados/app/conexoes/{id}/segredo/sessao` (Firestore) — ver
// docs/decisoes.md, item 3: "migração direta de formato, não redesenho".
//
// ⚠️ CAMINHO ESCOLHIDO DE PROPÓSITO: uma SUBCOLEÇÃO (`segredo/sessao`), não
// um campo dentro do próprio documento `conexoes/{id}`. As chaves aqui dentro
// (identity key, signed prekeys, chaves de sessão do Signal Protocol) são
// segredo de verdade — quem as tem pode decifrar as conversas daquela
// conexão. O documento `conexoes/{id}` é lido por qualquer `membro`/`gestor`
// da empresa (nome, status, QR code); a subcoleção `segredo/` não tem
// nenhuma regra própria em firestore.rules.fragment, e por padrão-negado do
// Firestore isso já significa "ninguém no client lê isto" — só o Admin SDK
// deste worker (que ignora regras) e das Cloud Functions.

import { BufferJSON, initAuthCreds, proto } from '@whiskeysockets/baileys';

const KEY_MAP = {
  'pre-key': 'preKeys',
  session: 'sessions',
  'sender-key': 'senderKeys',
  'app-state-sync-key': 'appStateSyncKeys',
  'app-state-sync-version': 'appStateVersions',
  'sender-key-memory': 'senderKeyMemory',
};

function caminhoDoSegredo(db, conexaoId) {
  return db.doc(`dados/app/conexoes/${conexaoId}/segredo/sessao`);
}

// Pura o bastante para testar sem Firestore: dado o texto salvo (ou null,
// conexão nova), devolve `{ creds, keys }` prontos para o Baileys.
export function desserializarSessao(textoSalvo) {
  if (!textoSalvo) return { creds: initAuthCreds(), keys: {} };
  const resultado = JSON.parse(textoSalvo, BufferJSON.reviver);
  return { creds: resultado.creds, keys: resultado.keys || {} };
}

export function serializarSessao(creds, keys) {
  return JSON.stringify({ creds, keys }, BufferJSON.replacer, 0);
}

export async function carregarEstadoDaSessao(db, conexaoId) {
  const ref = caminhoDoSegredo(db, conexaoId);
  const snap = await ref.get();
  const { creds, keys } = desserializarSessao(snap.exists ? snap.data().dados : null);

  const salvar = async () => {
    await ref.set({ dados: serializarSessao(creds, keys) });
  };

  return {
    salvar,
    state: {
      creds,
      keys: {
        get: (type, ids) => {
          const chave = KEY_MAP[type];
          return ids.reduce((dict, id) => {
            let valor = keys[chave]?.[id];
            if (valor) {
              if (type === 'app-state-sync-key') {
                valor = proto.Message.AppStateSyncKeyData.fromObject(valor);
              }
              dict[id] = valor;
            }
            return dict;
          }, {});
        },
        set: data => {
          for (const tipo in data) {
            const chave = KEY_MAP[tipo];
            keys[chave] = keys[chave] || {};
            Object.assign(keys[chave], data[tipo]);
          }
          // fire-and-forget, igual ao `authState.ts` atual — o próprio
          // Baileys chama `set` com muita frequência (a cada chave nova de
          // sessão do Signal Protocol); esperar cada gravação terminar antes
          // de continuar deixaria a troca de mensagens perceptivelmente
          // mais lenta. O risco (perder a última gravação numa queda do
          // processo bem no meio) é o mesmo que o `authState.ts` atual já
          // aceita.
          salvar().catch(e => console.error('SESSAO: falha ao salvar', conexaoId, e?.message));
        },
      },
    },
  };
}
