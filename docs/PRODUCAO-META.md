# Colocar o macbtools em produção real com a Meta — guia e estado atual

Documento de referência permanente (ao contrário de `docs/retomar-sessao.md`,
que é descartável e gitignorado). Criado em 25/set/2026, sessão em que o
dono pediu para "já colocar esse CRM em produção e efetuar disparos reais".

**Número escolhido para produção**: `+55 28 99912-2533` (o mesmo já
registrado no app MacbTools da Meta, com o modelo `macbtools_confirmacao_pedido_v2`
já aprovado). Não é o número de teste gratuito da Meta, nem um número novo —
é o WABA que já existia, reaproveitado.

| Identificador | Valor |
| --- | --- |
| App Meta for Developers | `MacbTools`, id `2547630372372964` |
| Business Manager | `MacbTools`, id `836439382875350` |
| WABA (conta WhatsApp Business) | `1657683092378811` |
| Phone Number ID | `1371249659397584` (`+55 28 99912-2533`) |
| Modelo aprovado | `macbtools_confirmacao_pedido_v2`, `pt_BR`, categoria `UTILITY` |
| Projeto Firebase real | `macbtools-crm` (Blaze, `southamerica-east1`) |
| Webhook (deploy real) | `https://webhookreceber-2bsmncxrga-rj.a.run.app` |

## O que já está pronto (feito nesta sessão)

1. **Projeto Firebase real criado**: `macbtools-crm`, Blaze, Firestore Native
   em São Paulo. Alias `producao` no `.firebaserc` deste repositório.
2. **Cloud Functions da Cloud API publicadas** (só essas 4, de propósito —
   ver `docs/retomar-sessao.md` sobre não deployar o resto ainda):
   `webhookVerificar`, `webhookReceber`, `enviarTextoCloudApi`,
   `criarConexaoCloudApi`, `atualizarCredenciaisCloudApi`.
3. **Bug de deploy corrigido**: `functions/filas/fluxo-atendimento.js`
   importava um arquivo de fora de `functions/` (ver commit "Corrige import
   que escapava de functions/"), quebrava TODO o codebase no deploy real.
4. **Bug do cofre corrigido**: `gravarSegredo` (Secret Manager) tentava
   adicionar uma versão a um segredo que nunca foi criado — `criarConexaoCloudApi`
   quebraria na primeira conexão nova de um projeto real. `gravarSegredo`
   agora cria o segredo primeiro, se não existir (idempotente).
5. **Webhook de status corrigido**: antes só processava mensagens recebidas,
   nunca `delivered`/`read`/`failed` — ver commit "Webhook: processa status
   de entrega/leitura".
6. **Usuário do Sistema criado no Business Manager**: `MacbTools API`
   (id `61594465304325`), papel `Employee`. Acesso concedido:
   - Ativo `MacbTools` (WABA `1657683092378811`): permissões "Mensagens" e
     "Modelos de mensagem (ver e gerenciar)".
   - App `MacbTools`: papel "Desenvolver app".
7. **Token de acesso PERMANENTE gerado** (nunca expira, ao contrário do
   token de teste de 24h usado antes) via esse Usuário do Sistema, com os
   escopos `whatsapp_business_messaging` + `whatsapp_business_management`.
   **Verificado contra a API real**: `GET /1371249659397584` devolveu
   `verified_name: "MacbTools"`, confirmando que funciona. Salvo em
   `local-preview/.meta-token-producao` nesta máquina (gitignorado, nunca
   exibido em conversa) — **tratar como senha**: não copiar para chat, e-mail
   ou qualquer lugar que não seja o Secret Manager do projeto real.
8. **Token de verificação do webhook definido**: `aea35b132255ba8c194770ebca23b838df295b8f3a85b950`
   (string aleatória, não é segredo da Meta — só precisa bater com o campo
   `cloudApiVerifyToken` da conexão no Firestore). Já digitado na tela
   "Etapa 2. Configuração da produção" do app, campo "Verificar token",
   junto da URL de callback acima — **ainda não cliquei em "Verificar e
   salvar"**, porque isso só funciona depois do passo 2 abaixo (o Firestore
   precisa ter uma conexão com esse token pra `webhookVerificar` aceitar o
   handshake).

## O que falta — nesta ordem

### 1. Pegar o App Secret (só o dono consegue)

`developers.facebook.com/apps/2547630372372964/settings/basic/` → campo
"Chave Secreta do Aplicativo" → botão "Mostrar" → a Meta pede a **senha da
conta** de novo. Claude não digita senha por política de segurança — precisa
ser o dono clicando e confirmando.

### 2. Criar a conexão no Firestore real + gravar token/App Secret no cofre

Duas formas, nenhuma testada ainda de ponta a ponta contra `macbtools-crm`
(falta um usuário admin de verdade nesse projeto — ver item 4):

- **Pela tela do sistema** (`Conexões` → "Nova conexão — API Oficial"),
  assim que existir um login admin em `macbtools-crm` — é a forma normal,
  chama `criarConexaoCloudApi` sozinha.
- **Por script direto** (o que as sessões anteriores fizeram pra testar sem
  precisar de login): rodar de dentro de `functions/`, com
  `firebase-admin` inicializado pro projeto `macbtools-crm` (precisa de
  `gcloud auth application-default login` rodado nesta máquina antes —
  **não fiz isso sozinho, é uma concessão de credencial de longo prazo,
  perguntar ao dono primeiro**), gravando direto:
  ```js
  await db.doc('dados/app/conexoes/PRODUCAO').set({
    empresaId: '<id de uma empresa real>',
    nome: 'WhatsApp produção',
    tipo: 'cloudapi',
    status: 'conectado',
    cloudApiPhoneNumberId: '1371249659397584',
    cloudApiWabaId: '1657683092378811',
    cloudApiVerifyToken: 'aea35b132255ba8c194770ebca23b838df295b8f3a85b950',
    criadaEm: FieldValue.serverTimestamp(),
    atualizadaEm: FieldValue.serverTimestamp(),
  });
  await gravarSegredo(segredoTokenConexao('PRODUCAO'), '<token do local-preview/.meta-token-producao>');
  await gravarSegredo(segredoAppSecretConexao('PRODUCAO'), '<App Secret do passo 1>');
  ```

### 3. Voltar em developers.facebook.com e clicar "Verificar e salvar"

Só depois do passo 2 — `webhookVerificar` consulta o Firestore procurando
uma conexão com `cloudApiVerifyToken` igual ao que está no campo da Meta.
Sem a conexão, a Meta recebe 403 e mostra erro.

### 4. Colocar o app em modo "Ao vivo"

Hoje o app está em **modo de desenvolvimento** (`Modo do aplicativo` no
topo do painel da Meta). Achado nesta sessão, na própria tela de
configuração: *"Os apps só poderão receber webhooks de teste enviados do
Painel de Apps enquanto estiverem no modo de desenvolvimento. Não serão
fornecidos dados de produção... a menos que o app esteja no modo
publicado."* — ou seja, **sem isso, o webhook nunca recebe uma mensagem de
cliente de verdade**, só testes manuais do próprio painel. Botão "Ao vivo"
fica ao lado de "Identificação do app", no topo de qualquer tela do app.

### 5. Forma de pagamento no WABA

Sem isso, mensagem é aceita pela Graph API mas não é entregue (achado e
confirmado nesta mesma sessão, comparando com o painel de produção legado —
ver `docs/decisoes.md` do macbtools, item 16). `Cobrança e pagamentos` →
`Contas do WhatsApp Business` → linha do WABA `1657683092378811` →
"Adicionar forma de pagamento". **Só o dono faz isso** (dado financeiro).

### 6. Verificação da empresa (recomendado, não bloqueante no início)

Sem verificar, o WABA fica no limite mais baixo de conversas
iniciadas-pela-empresa por 24h (a Meta escala isso automaticamente com o
tempo/qualidade, mas verificar acelera). Conferido nesta sessão:
`business.facebook.com/settings/security` → seção "Verificação da empresa"
→ já mostra **"Qualificada para verificação"** → botão "Iniciar
verificação". Pede documentos legais da empresa — só o dono tem.

### 7. Criar um admin de verdade em `macbtools-crm`

Hoje esse projeto não tem NENHUM usuário — a tela de login não tem quem
entrar. `functions/equipe/bootstrap-admin.js` (herdado do crm-base-premium,
ver `docs/decisoes.md` item 1) faz o primeiro login virar admin
automaticamente — falta publicar o front-end (Hosting) em algum lugar
apontando pro projeto real e fazer esse primeiro login. Isso é a integração
completa com o `crm-base-premium` mencionada como pendência em
`docs/decisoes.md` (ainda não feita — hoje só as Cloud Functions estão
publicadas, sem tela nenhuma servida a partir do projeto real).

## Achado depois do primeiro login real (25/set/2026)

Login funcionou (Google + `bootstrapAdmin`, publicado num codebase `chassis`
separado do `default` — ver commit "Publica as functions do chassis" no
crm-base-premium). Mas criar a conexão em Conexões voltava erro genérico
"internal".

**Causa**: `criarConexaoCloudApi`, `enviarTextoCloudApi`, `webhookReceber` e
`webhookVerificar` foram publicadas sem a permissão pública de invocação do
Cloud Run (`allUsers` / `roles/run.invoker`) — o Firebase normalmente
configura isso sozinho ao publicar uma function `onCall`/`onRequest`, mas
falhou silenciosamente pra essas 4 (outras publicadas nos mesmos deploys,
como `bootstrapAdmin` e `atualizarCredenciaisCloudApi`, ficaram certas — não
foi um problema sistemático, só flakiness do deploy). Sem essa permissão a
chamada nem chega a rodar o código (zero logs), e o SDK do Firebase devolve
só "internal".

**Corrigido** com `gcloud run services add-iam-policy-binding <servico>
--region=southamerica-east1 --member=allUsers --role=roles/run.invoker` nas
4. Se uma function nova publicada no futuro der "internal" sem log nenhum,
confira isso primeiro: `gcloud run services get-iam-policy <servico> --project=macbtools-crm --region=southamerica-east1`
— se vier `{}` vazio, é essa a causa.

## Todas as functions do macbtools publicadas (25/set/2026)

Só tinham ido as 5 da Cloud API. Faltavam `criarEmpresa`/`listarEmpresas`
(sem elas, "Nova conexão" travava com "internal" — a causa real era a
chamada a `listarEmpresas`, que nem existia, não a conexão em si) e todas as
outras 30 (filas, tags, respostas rápidas, agendamentos, campanhas, IA,
anúncios, ajuda, arquivos, chat interno, financeiro). Publicadas todas
agora, todas com a permissão pública certa (conferido em massa — só
`despacharAgendamentosDevidos`, `despacharCampanhas` (agendadas, rodam pelo
Cloud Scheduler, não pelo navegador) e `exportarContasDeLogin` (backup)
ficam sem `allUsers`, de propósito).

⚠️ **NÃO publicadas, de propósito**: `bootstrapAdmin`, `criarUsuario`,
`atualizarUsuario`, `removerUsuario`, `listarUsuarios` do macbtools — essas
5 têm o MESMO NOME das que já foram publicadas a partir do codebase
`chassis` do crm-base-premium (são a versão genérica, sem `empresaId`, que
já fez o primeiro login/admin funcionar). Publicar as do macbtools por cima
substituiria as que já estão no ar, no mesmo nome de serviço Cloud Run —
sem separação de codebase possível aqui porque são o MESMO nome de função.
**Pendência registrada**: decidir qual versão fica de vez (a do macbtools
tem `empresaId`, mais alinhada ao resto do sistema) e migrar sem quebrar o
admin que já existe — não é hoje, mid-produção, sem replanejar antes.

## Achado no primeiro uso real de Conexões (26/set/2026)

Duas coisas quebradas ao criar a primeira conexão de verdade pela tela:

1. **Conexão duplicada**: o clique em "Criar conexão" criou DOIS documentos
   idênticos no Firestore (`dados/app/conexoes`), a poucos segundos de
   diferença — provável duplo clique/duplo submit, sem trava nenhuma no lado
   do servidor. Sintoma agravado por um gap real de produto: **não existia
   `removerConexao`** (toda outra coleção do sistema tem `remover*`, só
   Conexões não tinha) — uma conexão duplicada ficava presa pra sempre.
   **Corrigido**: `removerConexao` (functions/conexoes/gerir-conexao.js) +
   botão "Remover" na tela, com o mesmo aviso de confirmação das outras
   remoções. Uma das duas duplicatas foi removida por essa via.
2. **Verify Token gravado com espaço a mais**: mesma causa-raiz do `nome`
   antes dele — o formulário não confiava em `.trim()` nos campos que vão
   direto pro Firestore. `criarConexaoCloudApi` já ganhou `.trim()` em todos
   eles. Para a conexão que sobrou (já criada com o bug, antes do fix),
   `atualizarCredenciaisCloudApi` ganhou um terceiro campo opcional
   (`cloudApiVerifyToken`, também com `.trim()`) só pra poder corrigir esse
   tipo de dado sem precisar apagar e recriar a conexão perdendo o
   token/App Secret já gravados no cofre.

**⚠️ Achado mais sério, mesma sessão — raiz de tudo que parecia "a Meta não
responde"**: `listarModelosDeMensagem` (e por extensão qualquer function que
lê o cofre — `enviarTextoCloudApi` também) devolvia "internal" mesmo com
IAM do Cloud Run (`run.invoker`) correto e o token gravado certo no Secret
Manager. Causa real, achada no log da function
(`gcloud functions logs read <nome> --project=macbtools-crm --region=southamerica-east1 --gen2`):

```
Permission 'secretmanager.versions.access' denied on resource (or it may not exist)
```

A conta de serviço de runtime das Cloud Functions
(`<numero-do-projeto>-compute@developer.gserviceaccount.com`) tem
`roles/editor` no projeto — e **`roles/editor` NÃO inclui acesso ao Secret
Manager** (a Google exclui isso de propósito do papel básico, por ser um
vetor de escalonamento de privilégio). Como `cofre.js` lê segredos em tempo
de execução via `SecretManagerServiceClient` direto (não via `defineSecret`
do Firebase, que resolveria isso sozinho — ver o comentário no topo de
`cofre.js` sobre o motivo dessa escolha), NENHUMA function conseguia ler
NENHUM segredo desde o primeiro deploy — isso inclui o token da Meta usado
pra disparar mensagem de verdade, não só listar modelos.

**Corrigido** com uma bindação de IAM no projeto inteiro (não por segredo —
cada conexão cria um segredo novo dinamicamente, então não dá pra conceder
antecipadamente):

```
gcloud projects add-iam-policy-binding macbtools-crm \
  --member="serviceAccount:<numero-do-projeto>-compute@developer.gserviceaccount.com" \
  --role="roles/secretmanager.secretAccessor"
```

Verificado depois: `listarModelosDeMensagem` passou a devolver os dois
modelos reais da Meta (`macbtools_confirmacao_pedido_v2`, aprovado, e o
`hello_world` de exemplo que vem com todo número novo). **Se qualquer
function nova dessas que usa `cofre.js` dor "internal" e o IAM do Cloud Run
já estiver certo, é aqui que se olha primeiro** — não só `run.invoker`.

## Mensagem de campanha aceita pela Meta, mas nunca chega no celular (26/set/2026)

Achado depois do disparo real de campanha (com modelo aprovado + variáveis
de corpo, já corrigido — ver `docs/decisoes.md`, Fase 4): a Graph API
aceitava o envio (`status: "enviado"`, sem erro nenhum, `wamid` de verdade
devolvido), mas a mensagem nunca chegava no WhatsApp do destinatário.
Investigado a fundo, comparando com o código-fonte original
(`github.com/macbservices/macbtools` e `macbtools-installer`, o dono
forneceu os links) — o código de envio bate exatamente com o original
(o nosso é até mais completo, já que o original nunca suportou variável de
corpo). **Não é bug de código.**

### Achado 1, corrigido: `subscribed_apps` da WABA estava vazio

`GET /{waba-id}/subscribed_apps` devolvia `{"data": []}` — nenhum app
inscrito pra receber eventos dessa WABA. Corrigido com
`POST /{waba-id}/subscribed_apps` (usando o token permanente já salvo).
Sozinho isso não bastava: mesmo depois de corrigido, dois envios de teste
seguidos continuaram sem gerar NENHUM evento no webhook — nem um "sent".

### Achado 2, corrigido — o bug real: GET e POST em Cloud Functions separadas

A Meta exige **uma única URL de callback**, chamada com `GET` na hora de
verificar (handshake `hub.challenge`) e com `POST` em todo evento depois.
O código deste projeto tinha `webhookVerificar` (GET) e `webhookReceber`
(POST) como **duas Cloud Functions `onRequest` exportadas separadamente**
— cada `onRequest` vira um serviço Cloud Run PRÓPRIO, com sua PRÓPRIA URL.
O comentário no topo do arquivo já dizia "duas rotas no MESMO endpoint",
mas a implementação nunca bateu com isso — não existe, e nunca existiu,
uma URL que sirva as duas metades do handshake. Por isso o "Verificar e
salvar" no painel da Meta **sempre falhou**, silenciosamente, em toda
tentativa anterior (documentada mais abaixo como "ainda não cliquei" —
na real, quando finalmente foi clicado, falhou).

**Corrigido**: unificado num `onRequest` só (mantém o nome/URL de
`webhookReceber`), que decide pelo método — GET faz o handshake, POST
processa mensagem/status. `webhookVerificar` foi apagado
(`firebase functions:delete`). Com isso, o "Verificar e salvar" funcionou
de primeira, e o campo `messages` foi inscrito na tela de Webhooks.

### ⚠️ Achado à parte, importante pra não confundir de novo: existem DOIS apps Meta distintos

Ao tentar fazer esse clique, o navegador estava logado numa conta Facebook
que só tem acesso a um app chamado **`MacbTools_OFC`** (id
`1394478018682254`, Business Manager `28147698514885163`) — um app
**completamente diferente** do nosso (`MacbTools`, id `2547630372372964`,
Business Manager `836439382875350`). `MacbTools_OFC` é o app do **painel
de produção legado** (`macbtools.macbpanel.com.br`) — seu webhook já
aponta pra `https://api-macbtools.macbpanel.com.br/whatsapp-cloud/webhook`,
configurado e funcionando, **não mexemos nele**. São dois Business
Manager diferentes, dois apps diferentes, presumivelmente dois
WABAs/números diferentes — o painel legado NÃO compartilha infraestrutura
Meta nenhuma com este projeto nunca, além de ambos se chamarem
"MacbTools". Confirmar sempre pelo `business_id` na URL antes de mexer em
qualquer configuração no painel da Meta.

### ✅ RESOLVIDO — causa raiz confirmada pela própria Meta (26/set/2026)

Com o webhook funcionando de verdade, um novo teste de campanha voltou o
motivo exato da falha (capturado pela correção acima, em
`extrairStatusDeMensagens`/`webhookReceber`):

```
código 131042: Business eligibility payment issue
```

**Confirmado**: não é bug de código (o nosso bate com o original e é mais
completo), não é o webhook (já corrigido), não é o modelo/variável (já
corrigido) — é exatamente a forma de pagamento da WABA, já suspeitada e
registrada abaixo desde a sessão anterior, agora confirmada pela própria
Meta com um código de erro específico. **Ação: só o dono resolve** (dado
financeiro) — `business.facebook.com` → `Cobrança e pagamentos` → `Contas
do WhatsApp Business` → WABA `1657683092378811` → adicionar forma de
pagamento. Depois disso, repetir um envio de teste e conferir
`dados/app/mensagens/{waMessageId}` no Firestore (ou os logs de
`webhookReceber`) — `ack: -1` com esse código específico deve sumir.

## Resumo do que só o dono pode fazer

Nada disto é Claude "não querer" — é política de segurança (nunca inserir
senha nem dado financeiro) ou exigência da própria Meta (documento de
identidade da empresa):

- Ver o App Secret (senha da conta).
- Adicionar forma de pagamento (dado financeiro).
- Verificação da empresa (documentos legais).
- Autorizar `gcloud auth application-default login` nesta máquina, se quiser
  que eu grave a conexão direto por script em vez de esperar o Hosting.
