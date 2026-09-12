/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import * as Yup from "yup";
import AppError from "../../errors/AppError";
import NfExpirationItem from "../../models/NfExpirationItem";
import Contact from "../../models/Contact";

interface Request {
  companyId: number;
  userId: number;
  contactId: number;
  description: string;
  invoiceNumber?: string;
  purchaseDate?: string;
  expirationDate: string;
}

const CreateNfExpirationItemService = async ({
  companyId,
  userId,
  contactId,
  description,
  invoiceNumber,
  purchaseDate,
  expirationDate
}: Request): Promise<NfExpirationItem> => {
  const schema = Yup.object().shape({
    description: Yup.string().min(3).required("ERR_NF_DESCRIPTION_REQUIRED"),
    contactId: Yup.number().required("ERR_NF_CONTACT_REQUIRED"),
    expirationDate: Yup.date().required("ERR_NF_EXPIRATION_DATE_REQUIRED")
  });

  try {
    await schema.validate({ description, contactId, expirationDate });
  } catch (err: any) {
    throw new AppError(err.message);
  }

  const contact = await Contact.findOne({ where: { id: contactId, companyId } });
  if (!contact) {
    throw new AppError("ERR_NO_CONTACT_FOUND", 404);
  }

  const record = await NfExpirationItem.create({
    companyId,
    userId,
    contactId,
    description,
    invoiceNumber,
    purchaseDate,
    expirationDate
  });

  await record.reload({ include: [{ model: Contact }] });

  return record;
};

export default CreateNfExpirationItemService;
