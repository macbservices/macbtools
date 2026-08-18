/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import AppError from "../../errors/AppError";
import Company from "../../models/Company";

type ScheduleData = {
  id: number | string;
  schedules: [];
};

const UpdateSchedulesService = async ({
  id,
  schedules
}: ScheduleData): Promise<Company> => {
  const company = await Company.findByPk(id);

  if (!company) {
    throw new AppError("ERR_NO_COMPANY_FOUND", 404);
  }

  await company.update({
    schedules
  });

  return company;
};

export default UpdateSchedulesService;
