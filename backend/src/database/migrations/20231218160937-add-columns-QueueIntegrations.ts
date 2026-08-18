/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import { QueryInterface, DataTypes } from "sequelize";

module.exports = {
  up: (queryInterface: QueryInterface) => {
    return queryInterface.addColumn("QueueIntegrations", "typebotKeywordRestart", {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: ""
    }),
    queryInterface.addColumn("QueueIntegrations", "typebotRestartMessage", {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: ""
    })
  },

  down: (queryInterface: QueryInterface) => {
    return queryInterface.removeColumn("QueueIntegrations", "typebotKeywordRestart"),
    queryInterface.removeColumn("QueueIntegrations", "typebotRestartMessage")
  }
};