/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import { QueryInterface, DataTypes } from "sequelize";

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.addColumn("Prompts", "provider", {
      type: DataTypes.TEXT,
      allowNull: false,
      defaultValue: "openai"
    });

    await queryInterface.addColumn("Prompts", "apiUrl", {
      type: DataTypes.TEXT,
      allowNull: false,
      defaultValue: "https://api.openai.com/v1"
    });

    await queryInterface.addColumn("Prompts", "aiModel", {
      type: DataTypes.TEXT,
      allowNull: false,
      defaultValue: "gpt-3.5-turbo-1106"
    });
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeColumn("Prompts", "provider");
    await queryInterface.removeColumn("Prompts", "apiUrl");
    await queryInterface.removeColumn("Prompts", "aiModel");
  }
};
