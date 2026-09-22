// O "escopo" do MacbTools: DIFERENTE do escopo/projeto do crm-base-premium
// (ver docs/decisoes.md, item 1 e config/marca.js — `ESCOPO.usa = false`).
//
// No chassis, uma pessoa pode alcançar uma LISTA de projetos. No MacbTools,
// cada usuário `gestor`/`membro` pertence a EXATAMENTE UMA empresa-cliente
// (o mesmo `companyId` de hoje, `backend/src/models/User.ts`) — é o modelo
// "multiempresa dentro de uma instalação" que o produto já tem e que este
// arquivo preserva. `admin` (dono da instalação) alcança todas as empresas
// do projeto Firebase.
//
// Gêmeo do lado das regras: `firestore.rules.fragment` precisa repetir esta
// mesma lógica (`ehDaMesmaEmpresa`) — como no chassis, a regra do banco é a
// única trava real; esta função só evita reescrever a checagem em toda
// função nova.

export function alcancaEmpresa(usuario, empresaId) {
  if (!empresaId) return false;
  if (usuario.papel === 'admin') return true;
  return usuario.empresaId === empresaId;
}
