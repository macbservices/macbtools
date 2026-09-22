// Ponto de registro das Cloud Functions do módulo MacbTools. Mesmo padrão do
// crm-base-premium: cada arquivo exporta as suas, este arquivo só reúne.
//
// PRIMEIRO import, sempre: define os limites globais (região, instâncias)
// antes de qualquer função se registrar.
import './_lib/opcoes.js';

// Fase 1 — núcleo de atendimento + disparo real via Meta Cloud API
export { enviarTextoCloudApi } from './whatsapp-cloud/enviar-texto.js';
export { webhookVerificar, webhookReceber } from './whatsapp-cloud/webhook.js';
export {
  criarConexaoCloudApi,
  atualizarCredenciaisCloudApi,
} from './conexoes/gerir-conexao.js';

// Fases seguintes (Baileys/Cloud Run, campanhas, IA, financeiro, ...) entram
// aqui à medida que forem implementadas — ver docs/decisoes.md, "Estado da
// migração".
