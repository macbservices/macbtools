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
  criarConexaoBaileys,
} from './conexoes/gerir-conexao.js';

// Fase 2 — o worker em si (cloud-run/baileys-worker/) não é uma Cloud
// Function, é um deploy separado (Cloud Run) — ver docs/decisoes.md, item 3.

// Fases seguintes (campanhas, IA, financeiro, ...) entram aqui à medida que
// forem implementadas — ver docs/decisoes.md, "Estado da migração".
