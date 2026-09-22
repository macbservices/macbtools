# Decisões da transformação MacbTools → módulo (padrão crm-base-premium)

Este arquivo registra decisões fora do padrão, exceções e o estado da migração do
MacbTools (hoje Node/Express/TypeScript + Sequelize/Postgres + Redis/Bull + Socket.IO +
React) para o formato de módulo compatível com a carcaça **crm-base-premium**
(100% Firebase: Firestore + Cloud Functions v2, frontend vanilla JS, papéis
`membro`/`gestor`/`admin`).

**Importante**: esta transformação prepara o código no formato de módulo, mas **não
integra** a uma instância real do crm-base-premium. Isso é trabalho futuro, fora deste
escopo — ver `README.md`/plano de fases.

---

## 1. Um projeto Firebase por cliente (não multi-tenant compartilhado)

O crm-base-premium é feito para ser clonado por produto/cliente (cor de acento
configurável, "a carcaça é vendida a vários negócios") — o mesmo modelo que o MacbTools
já usa hoje (uma instalação/VPS/licença por cliente, via `macbtools-installer` +
Painel de Licenças). O módulo é desenhado **sem suposições de multi-tenant compartilhado
entre clientes diferentes**: um projeto Firebase = um cliente MacbTools. Dentro de um
projeto, o modelo `Company`/`Plan` atual (multiempresa interna) é preservado, porque nada
impede um cliente revender para sub-clientes dele mesmo, como já acontece hoje.

Mapeamento de papéis:
- `admin` = dono da instalação (hoje `User.profile === "admin"`)
- `gestor` = nível intermediário novo, sem equivalente direto hoje — reservado para
  quando houver trabalho de rotina a delegar (ex.: supervisor de fila sem acesso a
  faturamento/configuração)
- `membro` = atendente (hoje `User.profile === "user"`)

O papel `super` (dono da SaaS, cross-empresa, hoje `User.super === true`) deixa de
existir: a isolação que antes vinha do `LICENSE_KEY` por instalação passa a vir do
próprio projeto Firebase (sem as credenciais do projeto de um cliente, ninguém roda as
Functions dele).

## 2. Descontinuação do `LICENSE_KEY`/`LICENSE_SECRET`

O mecanismo atual (`backend/src/config/license.ts`, JWT assinado checado na subida do
processo Express, documentado em `COMO_CONECTAR_PAINEL_DE_LICENCAS.md`) **não tem
equivalente em Cloud Functions** — não existe "subida de processo" em serverless, então
não há onde plugar uma checagem que bloqueia o boot.

Substituído por dois controles que já cobrem o mesmo objetivo:
- **Proteção contra cópia não autorizada**: passa a ser a própria isolação por projeto
  Firebase (cada cliente tem seu projeto; sem as credenciais daquele projeto específico,
  ninguém roda as Functions nem lê os dados).
- **Regra de negócio de assinatura vencida** (hoje `Company.dueDate`, tela de "login
  vencido"): preservada como estava, só migrando de coluna Postgres para campo Firestore
  (`empresas/{id}.dueDate`). Isso é uma proteção de negócio, não anti-cópia — continua
  igual.

Se no futuro for necessária uma trava central de licenciamento (ex.: revogação remota via
painel, como o `LICENSE_PANEL_URL` faz hoje), é um item adicional a projetar — não existe
hoje nenhuma referência pronta para copiar dentro do crm-base-premium.

## 3. Tempo real: `onSnapshot` no lugar do Socket.IO

O padrão do crm-base-premium para tempo real é o SDK Web do Firebase
(`onSnapshot`), sob uma exceção registrada no próprio chassis (real-time é a única
exceção documentada à regra geral de "zero SDK no browser"). É o mesmo requisito que o
MacbTools já tem hoje: mensagem nova badge, sino de notificação, status de conexão
WhatsApp. O módulo assume `onSnapshot` desde o desenho — elimina por completo
`backend/src/libs/socket.ts` e `frontend/src/context/Socket/SocketContext.js`, sem
substituto próprio (não se reconstrói um servidor de socket).

## 4. Baileys em processo separado (Cloud Run)

Baileys precisa de um processo Node persistente com socket TCP mantido vivo — não cabe em
Cloud Functions (serverless, sem estado entre invocações). Decisão: um serviço **Cloud
Run** dedicado hospeda o worker Baileys; `functions/conexoes/` só lê/escreve Firestore, o
worker Cloud Run é quem fala com o WhatsApp de fato.

Ponto favorável encontrado na exploração do código atual: `backend/src/helpers/
authState.ts` já persiste as credenciais/chaves Baileys como um blob JSON numa coluna do
banco (`Whatsapp.session`), não no disco — então o equivalente em Firestore
(`conexoes/{id}.sessao`) é migração direta de formato de armazenamento, não um redesenho
do mecanismo de sessão.

## 5. Dados de produção não migram nesta etapa

Como a integração com uma instância real do crm-base-premium fica para depois, não há
corte de produção nem script de migração Postgres→Firestore neste trabalho. Quando a
integração acontecer, será necessário: `Company`→documento raiz, `User`, `Contact`,
`Queue`, `Whatsapp` (credenciais Cloud API migram triviais; sessão Baileys não migra com
segurança — cliente re-escaneia o QR Code uma vez), `Ticket`+`Message` (histórico, com
corte de janela a definir), `Tag`, `QuickMessage`, `Schedule`, `Campaign`+`ContactList`.

## 6. Estrutura de pastas do módulo dentro do repositório `macbtools`

Em vez de criar um repositório novo, a transformação acontece dentro do próprio
`macbtools/` (já é um git próprio), seguindo as convenções do crm-base-premium:

```
macbtools/
  modules/<id>/module.js     # um módulo por grupo de telas (contrato:
                              # id/nome/icone/menu/acesso/montarTela)
  functions/<feature>/*.js   # Cloud Functions v2 (onCall), lógica pura separada
                              # do wrapper onCall (testável sem emulador)
  functions/_lib/            # helpers de padrão replicados localmente (auth.js,
                              # opcoes.js, cofre.js) — versão própria até existir
                              # uma carcaça real para importar
  firestore.rules.fragment   # blocos de regra prontos para colar nos marcadores
                              # /* MODULOS:REGRAS */ e /* MODULOS:COLECOES */ de
                              # um firestore.rules real, no dia da integração
  docs/decisoes.md           # este arquivo
```

`backend/` (Express/Sequelize) e `frontend/` (React) atuais permanecem em uso até cada
fase provar a funcionalidade equivalente nova — nunca apagados antes disso.

**Dependência do chassis para desenvolvimento/teste local**: os módulos usam `servicos`
(`db`, `servidor`, `ui`, `storage`) injetado em tempo de execução por um app-shell.
Para testar de verdade localmente (emulador, `test:medida`), mantém-se uma cópia de
trabalho do crm-base-premium **fora** deste repositório — nunca commitada dentro de
`macbtools/`. Isso não é integração: é o jeito de provar que o módulo encaixa no
contrato antes de existir uma integração real.

## Estado da migração (atualizar a cada fase concluída)

- [x] Fase 0 — Fundação do módulo (estrutura de pastas, helpers `_lib`, regras base,
      este arquivo)
- [ ] Fase 1 — Núcleo de atendimento + disparo real via Meta Cloud API
- [ ] Fase 2 — Baileys no Cloud Run
- [ ] Fase 3 — Automação (URA, respostas rápidas, tags, kanban, agendamentos)
- [ ] Fase 4 — Campanhas
- [ ] Fase 5 — IA atendente
- [ ] Fase 6 — Extras (dashboard, chat interno, anúncios, ajuda, arquivos, financeiro)
- [ ] Fase 7 — Endurecimento de segurança (isolado, sem integrar)
