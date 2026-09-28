// Decisões puras do pipeline de disparo de campanha — separadas de
// `despachar-campanhas.js` (que faz a parte suja: Firestore, Graph API,
// laço de envio) pelo mesmo motivo de sempre: é a lógica que decide "manda
// ou não manda", e um bug aqui é uma campanha inteira disparada duas vezes
// ou nunca disparada.

// Quais campanhas programadas já venceram e ainda não começaram a rodar.
export function campanhasParaIniciar(campanhas, agoraMs) {
  return campanhas.filter(c => c.status === 'programada' && c.programadaPara.toMillis() <= agoraMs);
}

// Limite de mensagens por "tick" do despachante (a cada minuto, ver
// `despachar-campanhas.js`) — existe pra não estourar o limite de taxa da
// Meta numa campanha de milhares de contatos de uma vez só. Bem mais simples
// que o rate-limiter Redis (`REDIS_OPT_LIMITER_MAX/DURATION`) do backend
// atual, mas resolve o mesmo problema sem precisar de Redis.
export const ENVIOS_POR_TICK = 30;

export function selecionarLoteDeEnvios(enviosPendentes) {
  return enviosPendentes.slice(0, ENVIOS_POR_TICK);
}

// Uma campanha termina quando todo envio que foi criado pra ela já foi
// resolvido (enviado OU falhou — "falhou" ainda conta como "resolvido",
// não fica pendente pra sempre travando a campanha em "em_andamento").
export function campanhaEstaConcluida(campanha) {
  return campanha.totalDeEnvios > 0 && campanha.enviosResolvidos >= campanha.totalDeEnvios;
}

// Substitui `{nome}`/`{numero}` pelo dado do contato — mesma convenção do
// painel de produção legado (comparado ao replicar a tela de campanhas):
// "Utilize variáveis como {nome}, {numero}...". Usada tanto no texto livre
// quanto nos valores de variável de um modelo aprovado ({{1}}, {{2}}...),
// resolvida aqui (uma vez por contato, ao "explodir" a campanha na lista —
// ver `prepararEnviosDaCampanha`) e não no momento do envio, pelo mesmo
// motivo de sempre: cada `envio` já sabe o próprio conteúdo, sem precisar
// reconsultar contato/campanha por número.
export function resolverVariaveisDoContato(texto, contato) {
  return String(texto || '')
    .replaceAll('{nome}', contato?.nome || '')
    .replaceAll('{numero}', contato?.numero || '');
}

// ===========================================================================
// COTA DE DISPARO DO GESTOR (Fase 6 — saldo)
// ===========================================================================
//
// OPT-IN por gestor: enquanto o admin não define `precoPorDisparoCentavos`
// pra alguém, essa pessoa dispara sem restrição — o mesmo comportamento de
// antes desta feature existir. Só quando o admin liga um preço é que saldo e
// limite diário passam a valer. Admin nunca é restringido por esta cota,
// mesmo que tenha esses campos preenchidos por engano.
//
// "Hoje" é comparado por STRING de data (não por um job de meia-noite): se
// a data gravada no contador não bate com a de hoje, hoje começou com zero
// — mesmo raciocínio de "a regra do banco compara a data a cada leitura" já
// usado pra expiração de acesso no resto do sistema.
export function disparosJaFeitosHoje(gestor, hojeISO) {
  if (gestor?.disparosHojeData !== hojeISO) return 0;
  return gestor?.disparosHojeContagem || 0;
}

// Quantos envios do lote esta campanha pode efetivamente mandar AGORA, dado
// o saldo e o limite diário restantes do gestor dono dela. `Infinity` em
// qualquer dos dois significa "sem teto desse lado" — `Math.min` resolve
// sozinho quando os dois (ou nenhum) tetos existem.
export function quantosEnviosPermitidos({ gestor, tamanhoDoLote, hojeISO }) {
  const precoPorDisparo = gestor?.precoPorDisparoCentavos;
  if (!gestor || gestor.papel !== 'gestor' || !precoPorDisparo) {
    return { permitidos: tamanhoDoLote, motivoBloqueio: null };
  }

  const jaFeitosHoje = disparosJaFeitosHoje(gestor, hojeISO);
  const restanteLimiteDiario =
    gestor.limiteDisparosDia == null ? Infinity : Math.max(0, gestor.limiteDisparosDia - jaFeitosHoje);
  const restanteSaldo = Math.floor((gestor.saldoCentavos || 0) / precoPorDisparo);

  const permitidos = Math.min(tamanhoDoLote, restanteLimiteDiario, restanteSaldo);
  if (permitidos > 0) return { permitidos, motivoBloqueio: null };

  const motivoBloqueio = restanteSaldo <= 0 ? 'saldo insuficiente' : 'limite diário de disparos atingido';
  return { permitidos: 0, motivoBloqueio };
}
