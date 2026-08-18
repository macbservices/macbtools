/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import Setting from "../../models/Setting";

interface Request {
    companyId: number;
    key?: string;
}

const ListSettingsServiceOne = async ({
    companyId,
    key
}: Request): Promise<Setting | undefined> => {
    const setting = await Setting.findOne({
        where: {
            companyId,
            ...(key && { key })
        }
    });

    return setting;
};

export default ListSettingsServiceOne;