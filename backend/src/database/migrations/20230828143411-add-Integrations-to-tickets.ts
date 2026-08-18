/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import { QueryInterface, DataTypes } from "sequelize";

module.exports = {
  up: (queryInterface: QueryInterface) => {
    return queryInterface.addColumn("Tickets", "useIntegration", {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
      allowNull: true,

    }),
     queryInterface.addColumn("Tickets", "integrationId", {
      references: { model: "QueueIntegrations", key: "id" },
        type: DataTypes.INTEGER,
        defaultValue: null,
        allowNull: true,
  
      });
  },

  down: (queryInterface: QueryInterface) => {
    return Promise.all([
        queryInterface.removeColumn("Tickets", "useIntegration"),
        queryInterface.removeColumn("Tickets", "integrationId"),
    ])
  }
};
