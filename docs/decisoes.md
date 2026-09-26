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

## 7. Campo novo: `cloudApiAppSecret` por conexão

O modelo `Whatsapp` atual (Postgres) não tem um campo de App Secret — só
`cloudApiVerifyToken` (usado no handshake `GET` de verificação do webhook).
Isso significa que o webhook atual (`CloudApiWebhookController.ts`) **aceita
qualquer POST com o `phone_number_id` certo**, sem conferir se veio mesmo da
Meta (o `phone_number_id` não é segredo — aparece em toda mensagem enviada).

Na reescrita (Fase 1), toda conexão Cloud API passa a exigir também o **App
Secret** do app cadastrado no Meta for Developers, guardado no Secret Manager
(`functions/_lib/cofre.js`, `segredoAppSecretConexao`) e usado para conferir
a assinatura `X-Hub-Signature-256` de cada webhook recebido
(`functions/whatsapp-cloud/assinatura.js`). É um campo a mais na tela de
Conexões em relação ao que existe hoje — registrado aqui porque muda o
formulário que o usuário preenche, não é só reorganização interna.

## 8. Modelo de dados Firestore da Fase 1

Coleções sob `dados/app/` (caminho que `servicos.db` do chassis usa por
padrão): `conexoes`, `contatos`, `tickets`, `mensagens`. Campos em português,
diferente dos nomes das colunas Postgres atuais (`fromMe` → `deNos`, etc.) —
consistente com o resto do código do chassis, que é todo em português.
`mensagens` e `conexoes` têm bloco de regra próprio com `write: if false`:
essas duas só são escritas por Cloud Function (nunca direto do client) — ver
`firestore.rules.fragment` para o porquê de cada uma.

`usuarios` e `empresas` ficam na RAIZ do banco (fora de `dados/app`), igual
ao `usuarios` do chassis — `empresas` ainda não tem nenhuma função
escrevendo nela (entra na Fase 6/financeiro).

## 9. Fase 2 — worker Baileys no Cloud Run

`cloud-run/baileys-worker/`: serviço separado das Cloud Functions (ver
decisão 3 no topo deste arquivo). Pontos que valem registro:

- **Versão do Baileys, pinada**: `@whiskeysockets/baileys@^6.7.9` (resolveu
  `6.7.24` na instalação), pela primeira vez uma versão de verdade do npm —
  o `backend/package.json` atual usa `github:WhiskeySockets/Baileys` **sem
  nenhuma versão fixada**, que é a causa direta dos erros de tipo que
  aparecem hoje ao rodar `npm run build` no backend antigo (a lib mudou o
  formato de `AuthenticationCreds` numa atualização, o código não acompanhou
  — comentado na sessão anterior). Não mexi no `backend/` atual pra
  consertar isso (fora do escopo desta transformação, o app antigo continua
  rodando como está), mas o worker novo nasce sem esse problema.
- **Sessão Baileys em subcoleção, não em campo do documento**: `dados/app/
  conexoes/{id}/segredo/sessao`, sem bloco de regra nenhum — o
  padrão-negado do Firestore já veta qualquer leitura/escrita do client
  (ver firestore.rules.fragment). Diferente do token da Cloud API (que vai
  pro Secret Manager): a sessão Baileys é um blob que cresce com o uso
  (chaves de sessão acumulam por contato conversado) e pode passar dos
  64KiB por versão que o Secret Manager aceita — Firestore (limite de 1MB
  por documento) é o lugar certo pra isso, é literalmente o mesmo formato
  que já está numa coluna TEXT do Postgres hoje.
- **Import entre pacotes por caminho relativo**: `worker.js` importa
  `../../../functions/_lib/mensageria.js` direto — mesma lógica de
  contato/ticket/mensagem usada pelo webhook da Cloud API (Fase 1), extraída
  pra não duplicar regra de negócio entre os dois canais. Isso funciona hoje
  porque os dois pacotes vivem no mesmo repositório Git, mas é uma
  **pendência de empacotamento pra resolver antes de um deploy de verdade**
  (Fase 7): quando `functions/` e `cloud-run/baileys-worker/` virarem dois
  deploys de fato separados (contêiner Docker vs. Cloud Functions), a forma
  mais limpa é um pacote npm privado publicado uma vez e instalado nos dois
  — evita o Dockerfile precisar copiar arquivo de fora da própria pasta do
  serviço (o `Dockerfile` atual já faz isso, funciona, mas é frágil: builda
  só com o contexto na raiz do repo, documentado no próprio arquivo).
  **A cadeia já tem 3 elos** (`mensageria.js` → `fluxo-atendimento.js` →
  `modules/_comum/arvore-ura.js`, Fase 3) e cada `import` novo que qualquer
  um desses arquivos ganhar no futuro é mais uma linha `COPY` que o
  Dockerfile precisa lembrar de acrescentar — esquecer não quebra o build,
  quebra em runtime, na primeira mensagem recebida, com "Cannot find
  module". É o argumento mais concreto que existe hoje a favor de resolver
  isso antes da Fase 7, não depois.
- **O worker observa o Firestore, não escuta requisição por conexão criada**:
  diferente do Express atual (que chama `StartWhatsAppSession` direto na
  rota que cria a conexão), este worker reage a mudanças em
  `dados/app/conexoes` (`tipo == 'baileys'`) via `onSnapshot` — nasce uma
  conexão, ele detecta e inicia; a conexão some, ele derruba o socket. Isso
  também resolve sozinho o caso do próprio worker reiniciar (deploy novo,
  crash, Cloud Run escalando a zero e voltando): ele resincroniza do zero a
  partir do que está gravado, sem precisar lembrar de nada em disco.
- **Concluído nesta sessão**: `functions/conexoes/gerir-conexao.js` ganhou
  `criarConexaoBaileys` (sem token/App Secret — só `empresaId` e `nome`) e
  `modules/macbtools-conexoes/module.js` traz a tela de Conexões completa
  (criar os dois tipos, listar com status em tempo real via `onSnapshot`,
  mostrar o QR Code quando `status == 'aguardando_qr'`).
- **QR Code como imagem de verdade, não texto**: renderizado no WORKER
  (Cloud Run, `qrcode` do npm) e entregue ao client já como `data:image/png`
  pronto pra virar `<img>` — a doutrina de "zero dependência de runtime" é só
  da Camada 1 (o que o navegador baixa); o servidor pode ter os npm packages
  que precisar. O client não roda nenhuma biblioteca de QR.

## 10. Fase 4 — campanhas

- **Achado ao revisar `firestore.rules.fragment` pra esta fase**: a coleção
  `agendamentos` (Fase 3) tinha ficado de fora das listas `temDono`/
  `temRegraPropria` — ou seja, a tela de Agendamentos já commitada estava
  pedindo leitura de uma coleção que a regra do banco negava por padrão.
  Corrigido nesta fase, com uma nota deixada na própria regra (ver
  `firestore.rules.fragment`) pra lembrar de conferir as duas listas sempre
  que uma coleção nova nascer — não existe teste automatizado que pegue esse
  tipo de esquecimento (é regra do Firestore, não lógica de JS).
- **Padrão "outbox"**: uma campanha "explode" numa lista de contatos em
  documentos `envios-de-campanha` individuais (um por número) antes de
  disparar qualquer coisa — é o que permite acompanhar progresso item a item
  e não perder o lugar se o despacho for interrompido no meio. Mesmo padrão
  que agendamento de mensagem (Fase 3) e disparo de menu da URA (Fase 3) já
  usam: separar "decidir o que fazer" (grava a intenção) de "fazer de
  verdade" (um passo seguinte, que pode falhar e ser tentado de novo sem
  duplicar).
- **Corrigido antes de rodar**: a primeira versão de
  `despachar-campanhas.js` buscava a mensagem da campanha errado
  (`conexao.mensagemDaCampanha`, um campo que não existe) — corrigido pra
  copiar `campanha.mensagem` pra cada `envios-de-campanha` no momento em que
  a campanha é "explodida" na lista, então o despacho não precisa mais
  reconsultar a campanha por número enviado.
- **Mesma limitação de sempre**: só dispara em conexões Cloud API. Baileys
  precisaria da mesma fila de saída que `agendamentos` também precisaria —
  ver item 9.
- **Importação de contatos**: colar texto (uma linha por contato,
  "Nome, número" ou só o número), sem parser de CSV nem upload de arquivo —
  um parser de CSV de verdade (aspas, vírgula dentro de campo, encoding)
  é biblioteca ou muita linha de código pra uma tela que ainda não tem
  usuário real testando; fica pra quando alguém precisar de fato importar
  um CSV exportado de outro sistema.
- **⚠️ Achado em produção (26/set/2026), corrigido antes do primeiro disparo
  real de campanha**: a primeira versão só sabia mandar TEXTO LIVRE — o que
  é inútil pra campanha de verdade, porque a Meta só entrega texto livre pra
  quem já escreveu pra gente nas últimas 24h (fora disso ela silenciosamente
  rejeita o envio). Toda campanha pra contato frio PRECISA ser um modelo
  aprovado. Comparado com o painel de produção legado
  (`https://macbtools.macbpanel.com.br/`, campanha "Nova Campanha") pra
  replicar o mesmo comportamento:
  - **"Tipo de disparo"**: texto livre (como já era) OU modelo aprovado da
    Meta — a tela busca os modelos aprovados de verdade
    (`listarModelosDeMensagem`, já existente da Fase 1) assim que a conexão é
    escolhida, em vez de pedir pra digitar o nome do modelo à mão.
  - **Cabeçalho de imagem é OBRIGATÓRIO quando o modelo exige** — achado
    testando contra a Meta real: um modelo cujo `components` tem
    `{type: "HEADER", format: "IMAGE"}` é REJEITADO pela Meta se a mensagem
    não incluir o parâmetro de imagem. A checagem roda no SERVIDOR
    (`modeloExigeImagemNoCabecalho` em `gerir-campanha.js`, contra a lista de
    modelos que a própria Meta devolveu na hora) — o aviso/campo de anexo no
    navegador é só UX, não é a autoridade.
  - **Upload de mídia**: a imagem sobe pra Meta UMA VEZ, na criação da
    campanha (`chamarGraphApiUploadDeMidia` em
    `whatsapp-cloud/enviar-modelo.js`, `POST /{phone-number-id}/media`,
    `multipart/form-data`) — o `id` devolvido é reutilizável em todos os
    envios da campanha, não precisa subir de novo por contato. O navegador
    manda o arquivo como base64 dentro do `criarCampanha` (`onCall` é JSON,
    não multipart) — simples o bastante pra uma imagem de campanha, sem
    precisar de um segundo endpoint HTTP só pra upload.
  - **Sem substituição de variável por contato** (`{{1}}`, `{{2}}`...) nesta
    fase — o painel legado comparado também não oferece isso na tela de
    campanha (só mostra os modelos existentes, sem preencher parâmetro de
    corpo). Fica pra quando um modelo com variável precisar ser usado numa
    campanha de verdade.
  - `envios-de-campanha` ganhou `tipoDisparo`/`templateName`/
    `templateLanguage`/`headerMediaId` ao lado do `mensagem` que já existia —
    uma campanha antiga (sem `tipoDisparo` gravado) cai em `'texto'` sozinha,
    sem precisar de migração.

## 11. Fase 5 — IA atendente

Reescreve a parte de chat completions de `wbotMessageListener.ts` (hoje só
funciona no canal Baileys — aqui funciona nos dois, Cloud API e Baileys,
porque `mensageria.js` é compartilhado pelos dois desde a Fase 1/2). Os 3
consertos do `INSTALL.md` ("O que foi corrigido"), preservados um a um:

1. **Provedor configurável** — `functions/ia/gerir-prompt.js` tem
   `presetDoProvedor('groq')` preenchendo URL/modelo automaticamente, exatamente
   o texto do INSTALL.md ("A URL e o modelo já vêm preenchidos
   automaticamente"). `custom` fica em branco de propósito, pra apontar pra
   qualquer endpoint compatível com o formato de chat completions da OpenAI.
2. **Resiliência** — `responderComIA` (`functions/ia/responder.js`) NUNCA
   lança: falha de rede, chave errada, resposta vazia — tudo vira
   `{ tipo: 'transferir_humano' }`, e `mensageria.js` simplesmente não manda
   nada automático quando recebe isso, deixando o atendimento seguir com um
   humano. Testado explicitamente (`responder-ia.test.js`,
   `mensageria-ia.test.js`) pros três jeitos de falhar.
3. **Sem cache de cliente com config velha** — este código nunca instancia
   nem guarda um "cliente OpenAI" em memória entre chamadas (`fetch` puro,
   sem SDK com estado); toda resposta lê a chave do Secret Manager na hora.
   O bug do INSTALL.md é estruturalmente impossível de acontecer de novo
   aqui — não sobrou onde ficar desatualizado. `atualizarChaveDoPrompt`
   também desliga a versão anterior do segredo (`gravarSegredo` em
   `cofre.js`), então nem a chave velha continua válida depois da troca.

**Limitação herdada, não nova**: transcrição de áudio por Whisper (mencionada
no INSTALL.md como "só funciona com OpenAI, Groq cai pro atendente humano")
não entra nesta fase porque mensagem de mídia (áudio, imagem, documento)
já é TODO desde a Fase 1 — a Cloud API e o worker Baileys só processam texto
por enquanto. Quando mídia entrar, a mesma regra de resiliência já escrita
aqui cobre o caso.

**Teste de integração mais valioso desta fase**: tentei mockar
`cofre.lerSegredo`/`fetch` diretamente com `node:test`'s `mock.method` e
esbarrei em `TypeError: Cannot redefine property` — exports de módulo ES não
são regraváveis assim. A solução (injeção de dependência via parâmetro
opcional, documentada nos próprios arquivos) é o mesmo padrão que
`chamarGraphApi`/`responderComIA` já usavam pro `fetch`; só ficou mais
visível aqui porque `mensageria.js` precisou repassar a injeção por mais uma
camada (`processarMensagemDeTextoRecebida` → `conduzirRespostaDeIA`).

## 12. Fase 6 — extras

- **Dashboard**: agregações puras no client (`modules/macbtools-dashboard/
  estatisticas.js`), não uma Cloud Function — Firestore não tem `GROUP BY`,
  e o volume de tickets de uma empresa cabe na tela sem paginação. Gráfico
  de barras em SVG desenhado à mão (zero biblioteca de gráfico).
- **Chat interno, anúncios, ajuda, arquivos**: sem surpresa — mesmo padrão
  de CRUD + Cloud Function + regra dedicada das fases anteriores. Achei e
  corrigi duas lacunas reais de regra enquanto escrevia isto (subcoleções
  `chats/mensagens` e `arquivos/itens` não cobertas pela regra genérica de
  2 níveis, e `chats` precisando de acesso por participante — ver
  `firestore.rules.fragment` e o commit desta fase).
- **"Login vencido" implementado de verdade**: `acessoDaEmpresaNoPrazo()`
  em `firestore.rules.fragment` — mesmo raciocínio de `acessoNoPrazo()`
  (checa contra o relógio do servidor a cada acesso, não por tarefa
  noturna), só que pro `dueDate` da EMPRESA (`empresas/{id}.dueDate`), não
  da pessoa. `admin` nunca é barrado por isso — administra todas as
  empresas da instalação, não "pertence" a uma que possa vencer. Isso é o
  que faz `marcarFaturaComoPaga` (functions/financeiro/gerir-fatura.js)
  realmente liberar o acesso, não só marcar um registro contábil.
- **Financeiro sem gateway conectado**, registrado e não escondido: o app
  atual usa Gerencianet/PIX; esta reescrita não tem credenciais de gateway
  pra testar contra API real (mesma situação do token da Meta — é decisão
  do dono, não omissão). O que foi construído: registrar fatura manualmente
  e marcar como paga (atualiza `dueDate` da empresa, libera o acesso na
  hora — sem depender de webhook nenhum). Quando um gateway for escolhido,
  as 6 regras já documentadas no crm-base-premium (preço decidido no
  servidor, acesso só por webhook, webhook com segredo próprio, chave via
  `cofre.js`, cancelar fácil, vencimento por relógio do servidor) valem
  direto — a última já está pronta, é o mesmo `acessoDaEmpresaNoPrazo()`.
- **Bug pego antes de rodar**: um `#` de comentário estilo Python escapou
  pro meio de `gerir-fatura.js` (devia ser `//`) — pego pelo
  `node --check` antes de qualquer teste rodar, não em produção.

## 13. Fase 7 (em andamento) — suíte de regras contra o emulador real, achou um bug de segurança de verdade

`npm run test:regras` (`scripts/montar-firestore-rules.mjs` monta um
`firestore.rules` de verdade a partir do fragmento; `test/rules/
firestore.rules.test.js` roda contra o **emulador real** do Firestore via
`firebase emulators:exec`, não um dublê) — é a validação mais rigorosa
possível sem uma instância real do crm-base-premium.

**Achado na primeira rodada, não hipotético**: `ehDaMesmaEmpresa(empresaId)`
— usada em ~15 blocos de regra diferentes, é a função de isolamento entre
empresas mais usada do arquivo inteiro — só comparava `papel`/`empresaId`,
sem nunca checar `ehDaEquipe()`. Consequência real: um usuário com
`ativo: false` (afastado da equipe) ou de uma empresa com `dueDate`
**vencido** continuava lendo tickets/contatos/mensagens normalmente, porque
nenhuma das regras que usam essa função verificava isso — cada uma só
perguntava "é da mesma empresa?", nunca "essa pessoa pode estar aqui,
hoje?". Dois testes pegaram isso de cara: `usuário com ativo:false é
barrado de tudo` e `gestor de empresa com dueDate VENCIDO fica bloqueado de
tudo` — os dois esperavam falha e a operação tinha sucesso.

**Corrigido** trocando a função por `ehDaEquipe() && (papel == 'admin' ||
minhaEmpresa() == empresaId)` — reaproveitando a checagem que já existia em
vez de duplicá-la. Depois da correção, os mesmos dois testes passam, e
nenhum dos outros 26 quebrou.

**Por que isto não apareceria testando só a tela**: a barra lateral e a
tela de login já escondem as opções de quem foi desativado — o bug só é
visível testando a regra do banco DIRETO, do jeito que alguém abrindo o
console do navegador testaria. É exatamente o motivo de `CLAUDE.md` do
chassis chamar a regra do banco de "a única trava real".

**Dois falsos-positivos do próprio teste, corrigidos (não eram bug de
regra)**: o teste original tentava confirmar que ninguém escreve em
`tickets`/`tags` pelo client — mas `tickets`/`contatos` passam pela regra
GENÉRICA de propósito (gestor+ escreve direto, não tem Cloud Function de
criar/editar ainda) enquanto `tags` tem bloco DEDICADO com `write: false`
(só Cloud Function). Corrigido o teste pra separar as duas categorias
certas, com um comentário explicando a diferença — é fácil confundir uma
com a outra lendo `firestore.rules.fragment` rápido demais, e por isso vale
o registro aqui também, não só no próprio arquivo de teste.

**28 testes de regra passando**, cobrindo: isolamento entre empresas (o
mais crítico), hierarquia de papéis nas duas categorias de escrita
(genérica vs. dedicada), "login vencido" da empresa (vencido bloqueia,
futuro libera, ausente não bloqueia ninguém, admin nunca é bloqueado),
usuário inativo/nunca-convidado, chat por participante (não por empresa), e
a sessão Baileys inacessível a qualquer client.

## 14. Fase 7 (continuação) — gestão de equipe (lacuna fundamental achada e fechada) + auditoria

Escrevendo os testes de regra acima, ficou óbvio um buraco maior: NADA neste
projeto criava um `usuarios/{uid}`. As regras sempre exigiram (com razão)
que só Cloud Function escrevesse ali — mas nenhuma Cloud Function de
gestão de equipe tinha sido construída em nenhuma fase anterior. Sem isso,
não existe caminho legítimo pra ligar o sistema: nem o primeiro admin, nem
promover/rebaixar ninguém depois. Fechado nesta fase, não em uma futura,
porque sem isso as 28 regras testadas não têm como ser exercitadas por um
usuário de verdade — só pelos testes que escrevem o cadastro direto,
ignorando as regras.

Reescrita fiel do padrão `functions/equipe/` do próprio crm-base-premium
(`bootstrap-admin.js`, `criar-usuario.js`, `gerir-usuario.js`), adaptado de
"lista de projetos" pra `empresaId` único:

- **`bootstrapAdmin`**: primeiro login vira admin, com a mesma janela de
  exposição conhecida e aceita do chassis (entre o deploy e o primeiro
  login, qualquer conta Google que chamar a function vira admin) —
  mitigação é operacional (logar assim que o deploy terminar), não técnica.
  Sentinela `config/_bootstrap` numa transação atômica garante um único
  primeiro admin, sem corrida entre logins simultâneos.
- **`criarUsuario`**: admin convida; adota conta de login que já existia
  (alguém que tentou entrar antes de ser cadastrado) em vez de duplicar;
  desfaz a conta de auth recém-criada se gravar o cadastro falhar no meio
  — mas NUNCA desfaz uma conta adotada (ela já existia antes, apagá-la
  tiraria acesso que a pessoa já tinha ao Google).
- **`atualizarUsuario`/`removerUsuario`**: a trava mais importante do
  arquivo inteiro — `adminsAtivosApos`/`motivoDoBloqueio` garantem que
  NUNCA sobra zero admin ativo (rebaixar, desativar ou remover o único
  admin é recusado; gestor não conta como substituto, porque gestor não
  alcança Financeiro/Equipe). Ninguém altera a própria conta — nem admin.
  `sincronizarClaimSemDerrubar` mantém o carimbo do token em dia; ficar
  desatualizado quebra silenciosamente o Storage/regras que dependem dele
  (o chassis já documentou esse incidente exato no próprio histórico).
- **11 testes cobrindo os dois arquivos**, incluindo os casos que o chassis
  descobriu do jeito caro (rollback só de conta NÃO adotada, `u.uid` vs
  `u.id` na sincronização de claim).

**Auditoria** (`functions/_lib/auditoria.js`, mesmo padrão do chassis):
trilha write-only-por-Admin-SDK em quatro ações sensíveis já existentes —
trocar credenciais Cloud API, trocar chave de IA, marcar fatura como paga,
mudar papel/ativar/desativar/remover alguém da equipe. Regra: `detalhes`
nunca carrega segredo (token, chave), só metadado — é registro de
auditoria, não mais um lugar pra vazar credencial se um dia vazar.
`dados/app/auditoria` e `config/_bootstrap` sem bloco de regra nenhum
(padrão-negado do Firestore, mesmo raciocínio da sessão Baileys).

`modules/macbtools-equipe/module.js`: tela que faltava pra usar tudo isto
— convidar, trocar papel, ativar/desativar, remover.

## 15. Fase 7 (fechamento) — revisão de logging + o que só dá pra fazer com um projeto Firebase real

**Revisão de logging, feita**: `grep` em todo `functions/`/`cloud-run/baileys-worker/src/`
(fora `node_modules`) por qualquer `console.*` que mencione `request.data`,
`apiKey`, `token`, `senha`, `password`, `segredo` ou `secret` — zero
resultados. Todo log de erro nesta transformação segue o padrão registrado
em `cofre.js` desde a Fase 1: nunca `console.error(e)` cru perto de um
segredo (o SDK às vezes devolve o pedido original dentro do erro), sempre
só `e.message` e o NOME do segredo/recurso, nunca o valor.

**Pendente, e só dá pra fazer com um projeto Firebase/GCP real** (fora do
alcance desta preparação isolada — ver docs/decisoes.md, "Onde o código do
módulo vai morar"), registrado aqui pra não ser esquecido na integração:

- **App Check** em todas as Cloud Functions e no Storage — exige registrar
  o app num provedor (reCAPTCHA Enterprise ou App Attest/Play Integrity)
  dentro do Console do Firebase; não existe equivalente local/emulador
  completo pra isto.
- **Cloud Armor** no serviço Cloud Run do worker Baileys e no endpoint
  público do webhook Meta — é configuração de Load Balancer/rede do GCP,
  precisa do projeto e do serviço já publicados.
- **Backup automatizado do Firestore** — `gcloud firestore backups
  schedules create`, também no nível do projeto GCP real.
- **Trava central de licença** (decisão 1, item substituído pelo `LICENSE_KEY`
  descontinuado) — se o dono pedir uma de volta, é o momento de desenhá-la,
  não existe hoje nenhuma referência pronta pra copiar.

O que ESTE trabalho garante, sem depender de nada disso: toda a lógica de
autorização (papel, empresa, prazo, participante) já está nas regras do
Firestore — a camada que o `CLAUDE.md` do chassis chama de "a única trava
real" — testada contra o emulador de verdade, não just declarada. App
Check/Cloud Armor são camadas A MAIS (defesa contra abuso de tráfego/bot),
não a fundação; a fundação (quem pode ler/escrever o quê) já está pronta e
comprovada.

## 16. Teste de ponta a ponta com a Meta real — modelo de mensagem submetido e aprovação pendente

O critério de aceite da Fase 1 ("disparos de verdade") foi cumprido: com um
número de teste descartável registrado de verdade na Meta (App MacbTools,
`business_id` já existente), token de acesso e App Secret reais, o fluxo de
`functions/whatsapp-cloud/gerir-modelo.js` foi executado contra a Graph API
de produção da Meta (não o emulador) — `criarModeloDeMensagem` submeteu um
modelo real, que a Meta aceitou com `status: "PENDING"` (fila de revisão
real, fora do controle deste código).

**Achado real nesse teste, corrigido**: a primeira tentativa (corpo com
`{{1}}` sem exemplo) voltou `REJECTED`/`INVALID_FORMAT` — a Meta exige um
`example.body_text` pra qualquer variável usada no corpo, senão rejeita
automaticamente antes até de entrar em revisão humana. `validarModelo`
agora acusa isso ANTES de submeter (variável sem exemplo correspondente é
erro de validação, não só uma rejeição silenciosa depois), e
`montarRequisicaoDeModelo` inclui `example.body_text` quando um exemplo é
passado — coberto em `functions/test/gerir-modelo.test.js`.

**Limitação encontrada, da mesma família do item 15**: `criarConexaoCloudApi`
(e qualquer function que grave em `functions/_lib/cofre.js`) chama o Secret
Manager de verdade — não existe emulador local pra ele. Isso significa que
"criar uma conexão API Oficial" **pela tela do preview local** falha com
`PERMISSION_DENIED` contra um projeto demo (`demo-comunidade-ninja`), porque
não é um projeto GCP real. O teste de ponta a ponta acima contornou isso
chamando a mesma função pura (`chamarGraphApiCriarModelo`,
`chamarGraphApiListarModelos`) fora do emulador, com o token lido de um
arquivo local temporário (apagado depois do teste) em vez do cofre — prova
que a LÓGICA de integração com a Meta está certa; só "salvar o token no
cofre pela tela" depende de um projeto Firebase real pra ser testado
(mesma pendência do App Check/Cloud Armor/backup do item 15).

**Atualização (25/set/2026) — modelo aprovado e disparo real concluído com
sucesso.** O modelo `macbtools_confirmacao_pedido_v2` foi aprovado pela Meta
(status "Ativo" no Gerenciador do WhatsApp) e um disparo real com valores
escolhidos pelo dono foi aceito com `message_status: "accepted"` e `wamid`
retornado — fluxo ponta a ponta do modelo customizado (não só o
`hello_world` gratuito) comprovado funcionando.

**Achado adicional, por comparação entre WABAs**: a mensagem foi aceita pela
Graph API mas não chegou de fato no aparelho de teste. Comparando com o
painel legado de produção (WABA diferente, que entregou 3/3 num teste real),
a causa identificada foi que o WABA de teste deste projeto não tem forma de
pagamento cadastrada na Meta — item "Adicione informações de pagamento para
enviar mensagens iniciadas pela empresa" do checklist oficial de produção da
Meta, pendente. Ou seja: a lógica de disparo do macbtools está correta;
"aceito pela Meta" e "entregue no aparelho" são coisas diferentes, e a
segunda depende de configuração de cobrança na conta Meta do WABA usado —
**não é algo que se resolve no código, e não se pode assumir que todo WABA
de teste tem o mesmo status de pagamento** (WABAs diferentes da mesma conta
podem estar em estágios diferentes).

## Estado da migração (atualizar a cada fase concluída)

- [x] Fase 0 — Fundação do módulo (estrutura de pastas, helpers `_lib`, regras base,
      este arquivo)
- [x] Fase 1 — Núcleo de atendimento + disparo real via Meta Cloud API (código
      escrito e testado; critério de aceite "disparos de verdade" cumprido
      com teste real de ponta a ponta — ver seção logo abaixo)
- [x] Fase 2 — Baileys no Cloud Run (worker, sessão em Firestore, tela de
      conexões e QR Code como imagem — ver item 9 acima)
- [x] Fase 3 — Automação (URA, respostas rápidas, tags, kanban, agendamentos —
      limitação registrada: agendamento só dispara em conexões Cloud API por
      enquanto, ver item 9)
- [x] Fase 4 — Campanhas (mesma limitação: só dispara em conexões Cloud API;
      importação de contatos é colar texto, sem parser de CSV nem upload)
- [x] Fase 5 — IA atendente (os 3 consertos do INSTALL.md preservados — ver
      item 11; transcrição de áudio por Whisper não entra, mensagens de
      mídia ainda são TODO desde a Fase 1)
- [x] Fase 6 — Extras (dashboard, chat interno, anúncios, ajuda, arquivos,
      financeiro — sem gateway de pagamento conectado, ver item 12)
- [x] Fase 7 — Endurecimento de segurança (isolado, sem integrar) — suíte de
      regras contra o emulador real (achou e corrigiu um bug de isolamento
      real), gestão de equipe (lacuna fundamental fechada), auditoria em
      ações sensíveis, revisão de logging. App Check/Cloud Armor/backup
      automatizado ficam pendentes por dependerem de um projeto Firebase
      real — ver item 15.
- [x] Fase 8 — Gestão de empresa (função `criarEmpresa`/`listarEmpresas` e
      resolução de `empresaId` para o admin, que antes travava em 11
      módulos por não pertencer a nenhuma empresa)

### Critério de aceite completo da Fase 1 — cumprido (atualizado 25/set/2026)

`firebase-tools` e o emulador já estão configurados e testados (Fase 7 —
`npm run test:regras` roda contra o emulador de verdade). O código de envio
via Meta Cloud API está escrito e testado na parte pura (171 testes
automatizados no total: unitários + regras).

O **teste de ponta a ponta com credenciais reais da Meta** (token, Phone
Number ID, App Secret reais, número de teste descartável) foi concluído: um
modelo customizado foi submetido, corrigido após rejeição real
(`INVALID_FORMAT`), aprovado pela Meta, e disparado de verdade com
`message_status: "accepted"` — o critério de aceite explícito do dono
("disparos de verdade") está cumprido pela LÓGICA de disparo. A única
pendência restante (mensagem aceita pela API mas não entregue no aparelho
por falta de forma de pagamento cadastrada no WABA de teste) é uma
configuração de conta na Meta, não uma pendência de código — ver nota
"Atualização (25/set/2026)" no item 16 acima.
