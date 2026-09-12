/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

// Lista central de todas as funcionalidades que podem ser liberadas
// individualmente por empresa. Pra adicionar uma funcionalidade nova no
// futuro, basta acrescentar um item aqui - não precisa de migração no
// banco, o registro já cadastra ela como "desabilitada" por padrão pra
// todo mundo até o admin liberar manualmente.
export interface FeatureDefinition {
  key: string;
  label: string;
  description: string;
}

export const FEATURES_REGISTRY: FeatureDefinition[] = [
  {
    key: "metaTemplateCreator",
    label: "Criador de modelos de mensagem (Meta)",
    description:
      "Permite criar e enviar modelos de mensagem para análise da Meta diretamente pelo painel, sem precisar acessar o site da Meta."
  },
  {
    key: "nfExpirationTracker",
    label: "Controle de validade por nota fiscal",
    description:
      "Permite cadastrar notas fiscais de produtos e receber alertas automáticos 15 dias antes do vencimento."
  }
];

export const isKnownFeature = (key: string): boolean =>
  FEATURES_REGISTRY.some(f => f.key === key);
