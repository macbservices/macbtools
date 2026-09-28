// Ponto de registro das Cloud Functions do módulo MacbTools. Mesmo padrão do
// crm-base-premium: cada arquivo exporta as suas, este arquivo só reúne.
//
// PRIMEIRO import, sempre: define os limites globais (região, instâncias)
// antes de qualquer função se registrar.
import './_lib/opcoes.js';

// Fase 7 — gestão de equipe (achado como lacuna fundamental durante o
// endurecimento de segurança: sem isto não existe caminho legítimo pra
// criar o primeiro admin nem gerenciar quem está na equipe — ver
// docs/decisoes.md). Vem primeiro na lista por ser pré-requisito de tudo
// mais, não porque foi a primeira fase construída.
export { bootstrapAdmin } from './equipe/bootstrap-admin.js';
export { criarUsuario } from './equipe/criar-usuario.js';
export { atualizarUsuario, removerUsuario } from './equipe/gerir-usuario.js';
export { listarUsuarios } from './equipe/listar-usuarios.js';

// Fase 8 — gestão de empresa-cliente (achado testando o preview local: sem
// isto, admin não tinha como criar a primeira empresa pra trabalhar — ver
// docs/decisoes.md e o comentário no topo de equipe/gerir-empresa.js).
export { criarEmpresa, listarEmpresas } from './equipe/gerir-empresa.js';

// Fase 1 — núcleo de atendimento + disparo real via Meta Cloud API
export { enviarTextoCloudApi } from './whatsapp-cloud/enviar-texto.js';
export { criarModeloDeMensagem, listarModelosDeMensagem } from './whatsapp-cloud/gerir-modelo.js';
export { webhookReceber } from './whatsapp-cloud/webhook.js';
export {
  criarConexaoCloudApi,
  atualizarCredenciaisCloudApi,
  criarConexaoBaileys,
  removerConexao,
} from './conexoes/gerir-conexao.js';

// Fase 2 — o worker em si (cloud-run/baileys-worker/) não é uma Cloud
// Function, é um deploy separado (Cloud Run) — ver docs/decisoes.md, item 3.

// Fase 3 — automação: filas + URA, tags, respostas rápidas, agendamentos
export { criarFila, removerFila } from './filas/gerir-fila.js';
export { criarOpcaoDeMenu, removerOpcaoDeMenu } from './filas/gerir-opcao-ura.js';
export { criarTag, removerTag, atribuirTagAoTicket } from './tags/gerir-tag.js';
export {
  criarRespostaRapida,
  removerRespostaRapida,
} from './respostas-rapidas/gerir-resposta-rapida.js';
export { criarAgendamento, cancelarAgendamento } from './agendamentos/gerir-agendamento.js';
export { despacharAgendamentosDevidos } from './agendamentos/despachar-agendamentos.js';

// Fase 4 — campanhas de disparo em massa
export {
  criarListaDeContatos,
  importarContatosNaLista,
  removerListaDeContatos,
} from './campanhas/gerir-lista-de-contatos.js';
export { criarCampanha, cancelarCampanha } from './campanhas/gerir-campanha.js';
export { despacharCampanhas } from './campanhas/despachar-campanhas.js';

// Fase 5 — IA atendente + base de conhecimento
export { criarPrompt, atualizarChaveDoPrompt, removerPrompt } from './ia/gerir-prompt.js';
export {
  criarItemDeConhecimento,
  removerItemDeConhecimento,
} from './ia/gerir-item-conhecimento.js';

// Fase 6 — extras: anúncios, ajuda, arquivos (dashboard não tem Cloud
// Function própria — lê `tickets`/`usuarios` que já existem, ver
// modules/macbtools-dashboard/)
export { criarAnuncio, removerAnuncio } from './anuncios/gerir-anuncio.js';
export { criarItemDeAjuda, removerItemDeAjuda } from './ajuda/gerir-ajuda.js';
export {
  criarListaDeArquivos,
  adicionarItemNaListaDeArquivos,
  removerListaDeArquivos,
} from './arquivos/gerir-arquivo.js';

export {
  criarChat,
  enviarMensagemDeChat,
  marcarChatComoLido,
} from './chat-interno/gerir-chat.js';

// Fase 6 (financeiro) — sem gateway conectado ainda, ver
// functions/financeiro/gerir-fatura.js.
export { criarFaturaManual, marcarFaturaComoPaga } from './financeiro/gerir-fatura.js';

// Fase 6 (pagamento) — gateway de pagamento (qualquer um dos suportados,
// ver functions/pagamento/gateways/) + saldo dos gestores, descontado por
// disparo enviado (ver functions/campanhas/despachar-campanhas.js).
export { conectarGateway } from './pagamento/conectar-gateway.js';
export { statusGateway } from './pagamento/status-gateway.js';
export { iniciarRecarga } from './pagamento/iniciar-recarga.js';
export { webhookPagamento } from './pagamento/webhook-pagamento.js';
export { creditarSaldoManual } from './pagamento/creditar-saldo-manual.js';
