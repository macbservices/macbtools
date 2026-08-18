# MacbTools — Guia de instalação (versão corrigida e com IA atendente)

Este pacote contém o código-fonte da sua plataforma **MacbTools** (baseada no
Atendechat, com autorização para personalização e uso próprio), já revisado, com as
seguintes mudanças em relação ao original:

## O que foi corrigido
1. **IA com provedor configurável** — antes só funcionava com a API paga da OpenAI.
   Agora cada "Prompt" (IA por fila) pode usar OpenAI **ou qualquer API compatível**,
   como o **Groq (gratuito)**. Isso é escolhido direto na tela de Prompts do sistema.
2. **Resiliência**: se a API de IA falhar (fora do ar, sem créditos, chave errada), o
   sistema agora avisa o cliente e transfere para um atendente humano, em vez de travar
   o atendimento sem resposta nenhuma (comportamento antigo).
3. **Cache do cliente OpenAI corrigido** — antes, se você trocasse a chave/URL da IA,
   o sistema podia continuar usando a configuração antiga até reiniciar. Agora atualiza
   corretamente.

## O que foi adicionado
**Base de Conhecimento** (menu lateral, junto de "Prompts"): você cadastra informações
reais do seu negócio (preços, horários, políticas, produtos, perguntas frequentes...) e
a IA passa a consultar essas informações antes de responder o cliente — respondendo como
se fosse uma funcionária que realmente conhece a empresa, em vez de inventar respostas
genéricas. Cada item é vinculado a um Prompt (uma fila/IA específica).

---

## 1. Por que a instalação anterior quebrou (provável causa)

O PDF de instalação original trazia um usuário/senha de GitHub que **não funciona** —
isso está documentado no próprio arquivo `LEIA_ANTES_DE_INSTALAR.txt` do curso. Se em
algum momento o instalador ou uma atualização tentou usar essa credencial para baixar o
código, a operação falhou e pode ter deixado o servidor em estado inconsistente.

**A partir de agora, use sempre o código deste pacote (já corrigido), nunca as
credenciais do PDF.**

---

## 2. Caminho recomendado: subir este código para o SEU GitHub

Isso é exatamente o que o Módulo 3 do curso (Aulas 1 a 4) ensina — e existe por esse
motivo: o instalador clona o código de um repositório Git que você informa. Use o seu
próprio repositório, com este código corrigido.

1. Crie um repositório **privado** no GitHub (ex: `macbtools`).
2. Suba o conteúdo da pasta `macbtools` (deste pacote) para esse repositório.
3. Crie um Personal Access Token no GitHub (Settings → Developer settings → Tokens).
4. Ao rodar o instalador (`macbtools-installer`) na aaPanel, quando ele pedir
   a URL do repositório Git, use a URL do SEU repositório, no formato:
   `https://macbservices:SEU_TOKEN@github.com/macbservices/macbtools.git`
5. Quando o instalador perguntar **"Informe um nome para a Instância/Empresa"**,
   digite `macbtools` (minúsculo, sem espaços). Isso faz o próprio instalador criar
   tudo em `/home/deploy/macbtools/` — sem sobrar nenhum rastro do nome antigo no seu
   servidor.
6. Siga o restante do instalador normalmente (ele cuida de Node, PM2, Nginx, Certbot,
   banco de dados, etc.)

## 2b. Caminho alternativo: upload manual (sem Git)

Se preferir não mexer com GitHub agora:

1. No aaPanel, rode o instalador normalmente **até a etapa de clonar o código**
   (dependências do sistema, Node, PM2, Nginx, criação do usuário `deploy` etc.)
2. Ao invés de deixar o instalador clonar do Git, envie a pasta `macbtools`
   deste pacote diretamente para `/home/deploy/macbtools/` via o Gerenciador de
   Arquivos da aaPanel (ou SFTP/FileZilla).
3. Continue manualmente a partir daí:

```bash
su deploy
cd /home/deploy/macbtools/backend
cp .env.example .env
# edite o .env com os dados do seu banco/redis/domínio (veja Aula 05.1 e 07.1)
npm install
npm run build
npx sequelize db:migrate
npx sequelize db:seed:all
pm2 start dist/server.js --name macbtools-backend

cd /home/deploy/macbtools/frontend
cp .env.example .env
# edite REACT_APP_BACKEND_URL no .env
npm install
npm run build
pm2 serve build 3000 --name macbtools-frontend --spa
```

---

## 3. Rodando as migrations novas (base de conhecimento + provedor de IA)

As migrations deste pacote já estão na pasta `backend/src/database/migrations` e serão
aplicadas junto com o resto ao rodar:

```bash
npx sequelize db:migrate
```

Elas criam:
- 3 colunas novas na tabela `Prompts`: `provider`, `apiUrl`, `aiModel`
- a tabela nova `KnowledgeBaseItems`

Se você já tem um banco rodando (reinstalação sobre banco existente), **não rode
`db:migrate:undo`** nem recrie o banco — só rode `npx sequelize db:migrate`, que aplica
apenas o que ainda não foi aplicado.

---

## 4. Configurando a IA com um provedor gratuito (Groq)

1. Crie uma conta gratuita em https://console.groq.com e gere uma API key.
2. No MacbTools, vá em **Prompts** → crie ou edite um prompt.
3. Em **Provedor de IA**, selecione **Groq (gratuito, compatível OpenAI)**.
   A URL e o modelo já vêm preenchidos automaticamente.
4. Cole sua chave da Groq no campo **API Key**.
5. Vincule o prompt a uma fila (Queue) e salve.
6. Vincule esse prompt/fila a uma conexão do WhatsApp (como já era feito antes).

Se preferir continuar com a OpenAI paga, é só deixar o provedor como "OpenAI" e usar a
chave da OpenAI normalmente — nada muda no comportamento anterior.

## 5. Cadastrando a base de conhecimento do seu nicho

1. No menu lateral, entre em **Base de conhecimento**.
2. Clique em **Adicionar informação**.
3. Escolha a IA/fila relacionada, dê um título curto (ex: "Horário de funcionamento")
   e escreva a informação completa no campo de conteúdo (ex: "Atendemos de segunda a
   sábado, das 8h às 18h. Aos domingos ficamos fechados.").
4. Repita para preços, políticas de troca, formas de pagamento, produtos/serviços etc.

Quando um cliente perguntar algo relacionado, a IA vai puxar automaticamente as
informações mais relevantes que você cadastrou antes de responder — e foi instruída a
dizer que vai verificar (em vez de inventar) quando não encontrar a informação na base.

---

## 6. Limitações conhecidas (para você não ser pego de surpresa)

- A transcrição de áudio (mensagens de voz do cliente) continua usando o modelo
  `whisper-1`, que é específico da OpenAI. Se você configurar o provedor como Groq,
  **respostas em texto funcionam normalmente**, mas transcrição de áudio recebido pode
  falhar — nesse caso o sistema transfere automaticamentte para um atendente humano em
  vez de travar. Se precisar de transcrição de áudio com Groq, me avise depois que eu
  ajusto esse ponto também (a Groq tem um modelo de transcrição próprio, só precisa de
  um pequeno ajuste).
- A busca da base de conhecimento é por palavras-chave (sem custo, sem depender de
  serviço externo) — funciona muito bem para bases de dezenas/centenas de itens. Se no
  futuro sua base crescer muito (milhares de itens) ou você quiser buscas mais
  "inteligentes" (por significado, não só palavra), aí sim vale migrar para uma solução
  com embeddings (posso te ajudar quando chegar a hora — não é necessário agora).

---

## 7. Finalizando a identidade visual (MacbTools)

Já troquei todo o texto e configuração que dizia "Atendechat" no código (título da
aba do navegador, nome do app, tela de login, `package.json`). Falta só trocar os
**arquivos de imagem**, que eu não gero automaticamente aqui:

- Logo: `frontend/src/assets/logo.png` → sua logo MacbTools
- Ícone do navegador: `frontend/public/favicon.ico` (e os outros ícones da mesma pasta:
  `android-chrome-*.png`, `apple-touch-icon.png`, `logo192.png`, `logo512.png`)
- Cores do sistema: `frontend/src/App.js` (isso já era ensinado na Aula de
  Personalização do curso — continua valendo)

Depois de trocar as imagens, rode `npm run build` no frontend para publicar.

---

## 8. Proteção de licença (opcional, recomendado antes de vender)

> Se você já tem o Painel de Licenças (hospedado separadamente na Hostinger),
> veja o guia [`COMO_CONECTAR_PAINEL_DE_LICENCAS.md`](./COMO_CONECTAR_PAINEL_DE_LICENCAS.md)
> pro passo a passo completo de como uma licença gerada lá libera esta
> instalação. O texto abaixo é o resumo técnico do mecanismo em si.

O sistema tem um mecanismo de licenciamento embutido: se a variável
`LICENSE_SECRET` estiver definida no `.env` do backend, o servidor **exige**
uma `LICENSE_KEY` válida pra sequer iniciar. Sem `LICENSE_SECRET` definida,
essa checagem fica desligada (é assim que continua funcionando nas suas VMs
de teste atuais, sem precisar mexer em nada).

### Gerando sua chave-mestra (uma vez só, guarde com segurança)
```bash
openssl rand -base64 32
```
Coloque o resultado em `LICENSE_SECRET` no `.env` do backend — **use o mesmo
valor em todas as instalações que você for vender** (ele é o que assina e
confere as chaves de cada cliente).

### Gerando uma licença por cliente
Dentro da pasta `backend`, com `LICENSE_SECRET` já definido no `.env`:
```bash
npx ts-node src/scripts/generateLicense.ts
```
Vai perguntar o nome do cliente e a validade (em dias, ou em branco pra sem
expiração). No final, ele imprime a `LICENSE_KEY` — copie e cole no `.env` do
servidor **daquele cliente específico**, junto com o mesmo `LICENSE_SECRET`.

### O que acontece se a licença for inválida/expirada/ausente
O backend imprime um erro claro no log e encerra o processo imediatamente —
o sistema não sobe, o PM2 mostra o processo como `errored`.

### Limite importante, pra você ter clareza
Isso impede a instalação de **rodar** sem autorização — é uma trava real,
técnica. Mas se alguém tiver acesso total ao código-fonte E souber o valor do
seu `LICENSE_SECRET`, consegue gerar chaves próprias. Por isso:
- Nunca coloque o `LICENSE_SECRET` em repositórios públicos ou mensagens
- Só distribua o `.env` já preenchido pro cliente final, nunca o `LICENSE_SECRET` "em branco" pra ele descobrir
- Os cabeçalhos de copyright em cada arquivo (já aplicados neste pacote) dão
  respaldo caso precise agir legalmente contra uma cópia não autorizada
