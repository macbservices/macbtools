/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import CampaignSetting from "../../models/CampaignSetting";
import { isArray, isObject } from "lodash";

interface Data {
  settings: any;
}

const CreateService = async (
  data: Data,
  companyId: number
): Promise<CampaignSetting[]> => {
  const settings = [];
  for (let settingKey of Object.keys(data.settings)) {
    const value =
      isArray(data.settings[settingKey]) || isObject(data.settings[settingKey])
        ? JSON.stringify(data.settings[settingKey])
        : data.settings[settingKey];
    const [record, created] = await CampaignSetting.findOrCreate({
      where: {
        key: settingKey,
        companyId
      },
      defaults: { key: settingKey, value, companyId }
    });

    if (!created) {
      await record.update({ value });
    }

    settings.push(record);
  }

  return settings;
};

export default CreateService;
