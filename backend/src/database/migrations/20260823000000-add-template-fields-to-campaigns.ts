/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import { QueryInterface, DataTypes } from "sequelize";

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.addColumn("Campaigns", "templateName", {
      type: DataTypes.TEXT,
      allowNull: true
      // Nome do modelo (template) aprovado pela Meta. Quando preenchido,
      // a campanha usa esse template em vez do texto livre de message1 -
      // única forma de iniciar conversa com quem nunca falou com a empresa
      // antes, via API oficial (Cloud API).
    });

    await queryInterface.addColumn("Campaigns", "templateLanguage", {
      type: DataTypes.TEXT,
      allowNull: true,
      defaultValue: "pt_BR"
    });
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeColumn("Campaigns", "templateName");
    await queryInterface.removeColumn("Campaigns", "templateLanguage");
  }
};
