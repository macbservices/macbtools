/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import * as Yup from "yup";
import AppError from "../../errors/AppError";
import KnowledgeBaseItem from "../../models/KnowledgeBaseItem";
import ShowKnowledgeBaseItemService from "./ShowKnowledgeBaseItemService";

interface Data {
  title: string;
  content: string;
  active?: boolean;
  promptId: number | string;
  companyId: number | string;
}

const CreateKnowledgeBaseItemService = async (
  data: Data
): Promise<KnowledgeBaseItem> => {
  const { title, content, promptId, companyId } = data;

  const schema = Yup.object().shape({
    title: Yup.string().required("ERR_KNOWLEDGE_TITLE_INVALID"),
    content: Yup.string().required("ERR_KNOWLEDGE_CONTENT_INVALID"),
    promptId: Yup.number().required("ERR_KNOWLEDGE_PROMPTID_INVALID"),
    companyId: Yup.number().required("ERR_KNOWLEDGE_COMPANYID_INVALID")
  });

  try {
    await schema.validate({ title, content, promptId, companyId });
  } catch (err) {
    throw new AppError(`${JSON.stringify(err, undefined, 2)}`);
  }

  const item = await KnowledgeBaseItem.create(data as any);

  return ShowKnowledgeBaseItemService({ itemId: item.id, companyId });
};

export default CreateKnowledgeBaseItemService;
