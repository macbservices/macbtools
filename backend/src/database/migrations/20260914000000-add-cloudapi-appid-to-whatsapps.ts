/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import { QueryInterface, DataTypes } from "sequelize";

module.exports = {
  up: (queryInterface: QueryInterface) => {
    return queryInterface.addColumn("Whatsapps", "cloudApiAppId", {
      type: DataTypes.TEXT,
      allowNull: true
      // ID do App da Meta (developers.facebook.com) conectado a essa WABA -
      // necessário só pra criar modelos com imagem no cabeçalho pelo painel
      // (a API de upload de mídia de exemplo exige o App ID). Não confundir
      // com cloudApiWabaId (a conta do WhatsApp Business em si).
    });
  },

  down: (queryInterface: QueryInterface) => {
    return queryInterface.removeColumn("Whatsapps", "cloudApiAppId");
  }
};
