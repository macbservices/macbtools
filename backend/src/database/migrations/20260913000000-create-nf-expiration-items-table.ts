/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import { QueryInterface, DataTypes } from "sequelize";

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.createTable("NfExpirationItems", {
      id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true
      },
      companyId: {
        type: DataTypes.INTEGER,
        references: { model: "Companies", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
        allowNull: false
      },
      contactId: {
        type: DataTypes.INTEGER,
        references: { model: "Contacts", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
        allowNull: false
      },
      userId: {
        type: DataTypes.INTEGER,
        references: { model: "Users", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
        allowNull: true
      },
      // Descrição livre do item (ex: "Nota fiscal 12345 - Bomba d'água XPTO")
      description: {
        type: DataTypes.STRING,
        allowNull: false
      },
      invoiceNumber: {
        type: DataTypes.STRING,
        allowNull: true
      },
      purchaseDate: {
        type: DataTypes.DATEONLY,
        allowNull: true
      },
      expirationDate: {
        type: DataTypes.DATEONLY,
        allowNull: false
      },
      // Preenchido quando o lembrete automático já foi enviado ao cliente,
      // pra não mandar a mesma mensagem de novo em execuções seguintes do job.
      notifiedAt: {
        type: DataTypes.DATE,
        allowNull: true
      },
      createdAt: {
        type: DataTypes.DATE,
        allowNull: false
      },
      updatedAt: {
        type: DataTypes.DATE,
        allowNull: false
      }
    });

    await queryInterface.addIndex(
      "NfExpirationItems",
      ["companyId", "expirationDate", "notifiedAt"],
      { name: "nf_expiration_items_company_expiration_notified" }
    );
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("NfExpirationItems");
  }
};
