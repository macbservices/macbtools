/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import * as Yup from "yup";
import AppError from "../../errors/AppError";
import ShowKnowledgeBaseItemService from "./ShowKnowledgeBaseItemService";

interface Data {
  title: string;
  content: string;
  active?: boolean;
  promptId?: number | string;
}

interface Request {
  itemId: string | number;
  companyId: string | number;
  itemData: Data;
}

const UpdateKnowledgeBaseItemService = async ({
  itemId,
  companyId,
  itemData
}: Request) => {
  const item = await ShowKnowledgeBaseItemService({ itemId, companyId });

  const schema = Yup.object().shape({
    title: Yup.string().required("ERR_KNOWLEDGE_TITLE_INVALID"),
    content: Yup.string().required("ERR_KNOWLEDGE_CONTENT_INVALID")
  });

  const { title, content, active, promptId } = itemData;

  try {
    await schema.validate({ title, content });
  } catch (err) {
    throw new AppError(`${JSON.stringify(err, undefined, 2)}`);
  }

  await item.update({ title, content, active, promptId });
  await item.reload();

  return item;
};

export default UpdateKnowledgeBaseItemService;
