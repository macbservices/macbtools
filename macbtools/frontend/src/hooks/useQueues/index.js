/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import api from "../../services/api";

const useQueues = () => {
	const findAll = async () => {
        const { data } = await api.get("/queue");
        return data;
    }

	return { findAll };
};

export default useQueues;
