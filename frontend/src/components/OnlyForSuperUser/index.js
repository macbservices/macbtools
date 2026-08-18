/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

const OnlyForSuperUser = ({ user, yes, no }) => user.super ? yes() : no();

OnlyForSuperUser.defaultProps = {
    user: {},
	yes: () => null,
	no: () => null,
};

export default OnlyForSuperUser;