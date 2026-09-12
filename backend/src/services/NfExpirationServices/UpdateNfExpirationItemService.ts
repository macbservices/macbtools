/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import AppError from "../../errors/AppError";
import NfExpirationItem from "../../models/NfExpirationItem";
import Contact from "../../models/Contact";

interface Request {
  id: string | number;
  companyId: number;
  contactId?: number;
  description?: string;
  invoiceNumber?: string;
  purchaseDate?: string;
  expirationDate?: string;
}

const UpdateNfExpirationItemService = async ({
  id,
  companyId,
  ...data
}: Request): Promise<NfExpirationItem> => {
  const record = await NfExpirationItem.findOne({ where: { id, companyId } });

  if (!record) {
    throw new AppError("ERR_NO_NF_EXPIRATION_ITEM_FOUND", 404);
  }

  // Se a data de vencimento mudou, o lembrete antigo (se já foi enviado)
  // deixa de valer para o novo prazo - permite que o job avise de novo.
  const changingExpiration =
    data.expirationDate &&
    data.expirationDate !== record.expirationDate &&
    record.notifiedAt;

  await record.update({
    ...data,
    ...(changingExpiration ? { notifiedAt: null } : {})
  });

  await record.reload({ include: [{ model: Contact }] });

  return record;
};

export default UpdateNfExpirationItemService;
