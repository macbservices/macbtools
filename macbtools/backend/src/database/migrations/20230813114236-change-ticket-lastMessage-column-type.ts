/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import { QueryInterface, DataTypes } from "sequelize";

module.exports = {
    up: (queryInterface: QueryInterface) => {
        return queryInterface.changeColumn("Tickets", "lastMessage", {
            defaultValue: "",
            type: DataTypes.TEXT
        });
    },

    down: (queryInterface: QueryInterface) => {
        return queryInterface.changeColumn("Tickets", "lastMessage", {
            defaultValue: "",
            type: DataTypes.TEXT
        });
    }
};