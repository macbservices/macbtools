import ShowKnowledgeBaseItemService from "./ShowKnowledgeBaseItemService";

const DeleteKnowledgeBaseItemService = async (
  itemId: number | string,
  companyId: number | string
): Promise<void> => {
  const item = await ShowKnowledgeBaseItemService({ itemId, companyId });

  await item.destroy();
};

export default DeleteKnowledgeBaseItemService;
