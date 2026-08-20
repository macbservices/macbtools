/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import { QueryInterface, DataTypes } from "sequelize";

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.addColumn("Whatsapps", "connectionType", {
      type: DataTypes.TEXT,
      allowNull: false,
      defaultValue: "baileys" // "baileys" (QR Code, não-oficial) | "cloudapi" (API oficial da Meta)
    });

    await queryInterface.addColumn("Whatsapps", "cloudApiToken", {
      type: DataTypes.TEXT,
      allowNull: true
    });

    await queryInterface.addColumn("Whatsapps", "cloudApiPhoneNumberId", {
      type: DataTypes.TEXT,
      allowNull: true
    });

    await queryInterface.addColumn("Whatsapps", "cloudApiWabaId", {
      type: DataTypes.TEXT,
      allowNull: true
    });

    await queryInterface.addColumn("Whatsapps", "cloudApiVerifyToken", {
      type: DataTypes.TEXT,
      allowNull: true
    });
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeColumn("Whatsapps", "connectionType");
    await queryInterface.removeColumn("Whatsapps", "cloudApiToken");
    await queryInterface.removeColumn("Whatsapps", "cloudApiPhoneNumberId");
    await queryInterface.removeColumn("Whatsapps", "cloudApiWabaId");
    await queryInterface.removeColumn("Whatsapps", "cloudApiVerifyToken");
  }
};
