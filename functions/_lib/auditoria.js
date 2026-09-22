// Trilha de auditoria — mesmo padrão do crm-base-premium
// (functions/_lib/auditoria.js do chassis): grava QUEM fez O QUÊ, QUANDO,
// em ações sensíveis (trocar token de conexão, mudar papel de usuário,
// marcar fatura como paga). `firestore.rules.fragment` nega leitura E
// escrita direta a esta coleção pro client — só Admin SDK (isto aqui)
// escreve, e só `admin` lê (via tela futura de auditoria, ainda não
// construída — o registro em si já vale mesmo sem tela, é rastro pra
// investigar depois, não um recurso de UI).
//
// PRA QUE SERVE DE VERDADE: se um token vazar ou uma conta for comprometida,
// "quem mudou o quê" é a diferença entre reconstruir o que aconteceu e um
// chute. Não é burocracia — é a resposta a "isso é impecável contra
// ataque?" na hora em que o ataque já aconteceu e alguém precisa entender o
// estrago.

import { getFirestore, FieldValue } from 'firebase-admin/firestore';

// `detalhes` NUNCA deve conter segredo (token, chave de API, senha) — é
// registro de auditoria, não cofre; se um dia vazar (backup, export), não
// pode virar um vazamento de credencial por cima do incidente que já
// motivou olhar a auditoria. Quem chama é responsável por só passar
// metadado (id, nome do campo alterado, papel novo) — nunca o valor
// sensível em si.
export async function registrarAuditoria({ empresaId, uid, acao, alvoTipo, alvoId, detalhes }) {
  await getFirestore().collection('dados/app/auditoria').add({
    empresaId: empresaId || null,
    uid,
    acao,
    alvoTipo,
    alvoId,
    detalhes: detalhes || {},
    criadoEm: FieldValue.serverTimestamp(),
  });
}
