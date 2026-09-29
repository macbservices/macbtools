# MacbTools

Plataforma de atendimento multicanal (WhatsApp e outros canais) com filas, chatbot
nativo (URA), campanhas, e uma **IA atendente** configurável — capaz de responder
clientes em tempo real usando uma base de conhecimento própria do seu negócio.

> Este repositório contém apenas o **código-fonte** (backend + frontend). Para instalar
> em um servidor do zero, use o repositório
> [`macbtools-installer`](https://github.com/macbservices/macbtools-installer), que
> automatiza toda a instalação em uma VPS Ubuntu 22.04.

> **Chegando agora?** Leia [`docs/RETOMAR-AQUI.md`](docs/RETOMAR-AQUI.md) primeiro —
> tem a arquitetura real de produção, o que foi corrigido/pendente de segurança, e por
> que o histórico deste repositório mudou em 29/09/2026.

## Principais recursos

- Atendimento multicanal com filas e distribuição entre atendentes
- Chatbot nativo por URA (menus e submenus)
- Kanban de atendimentos, tarefas, agendamentos e respostas rápidas
- Campanhas de disparo em massa
- Multiempresa (SaaS) com planos e limites configuráveis
- **IA atendente**: responde clientes automaticamente, com suporte a OpenAI ou
  qualquer provedor compatível (ex: [Groq](https://console.groq.com), gratuito)
- **Base de conhecimento**: cadastre informações do seu nicho (preços, horários,
  políticas, produtos) para a IA responder com precisão, como uma funcionária que
  conhece o negócio de verdade
- Integração com Typebot para fluxos conversacionais mais avançados

## Stack técnica

- **Backend**: Node.js, TypeScript, Express, Sequelize, PostgreSQL, Redis, Socket.IO,
  Baileys (WhatsApp)
- **Frontend**: React, Material-UI

## Estrutura do repositório

```
backend/    API, banco de dados, integração com WhatsApp e IA
frontend/   Painel de atendimento (React)
INSTALL.md  Notas de correções aplicadas e configuração da IA
```

## Instalação

A forma recomendada de instalar é usando o
[`macbtools-installer`](https://github.com/macbservices/macbtools-installer) em uma VPS
Ubuntu Server 22.04 — ele cuida de todas as dependências (Node, PostgreSQL, Redis,
Nginx, SSL) automaticamente. Veja o `README.md` daquele repositório para o passo a
passo completo.

Para configurar a IA e a base de conhecimento após a instalação, veja o `INSTALL.md`
deste repositório.

## Integração com WhatsApp

Cada conexão de WhatsApp é criada e configurada pela própria interface (tela de
Conexões), sem necessidade de arquivos de configuração — os dados ficam salvos por
conexão no banco de dados. Há dois modos disponíveis:

- **Baileys (QR Code)** — conexão não-oficial e gratuita, feita escaneando o QR Code
  com o WhatsApp do celular. É o modo padrão ao criar uma nova conexão.
- **API Oficial (Meta Cloud API)** — conexão oficial via
  [WhatsApp Business Platform](https://developers.facebook.com/docs/whatsapp), com
  custo por mensagem cobrado pela Meta. Necessário para enviar mensagens de template
  fora da janela de 24h de atendimento.

### Configurando a API Oficial (Cloud API)

1. Crie um app no [Meta for Developers](https://developers.facebook.com/) com o
   produto **WhatsApp Business Platform** habilitado e obtenha o **Phone Number ID**,
   o **WABA ID** (WhatsApp Business Account ID) e um **Access Token** permanente.
2. Na tela de Conexões do painel, crie ou edite uma conexão e selecione o tipo
   **"API Oficial (Meta Cloud API)"**.
3. Preencha os campos **Token**, **Phone Number ID**, **WABA ID** e **Verify Token**
   (este último é usado para validar o webhook configurado no app da Meta).
4. Os modelos de mensagem (templates) são criados e submetidos para aprovação
   diretamente no Meta Business Manager — este projeto não cria templates, apenas
   consulta os que já existem na conta via Graph API
   (`GET /whatsapp/:whatsappId/cloudapi-templates`).
5. Ao criar uma campanha, escolha o tipo de envio **"Template"**: a lista mostrará
   somente os templates já aprovados pela Meta para a conexão selecionada. Selecione
   um, configure o público e envie.

## Licença / propriedade

Projeto baseado em código de terceiros adquirido com autorização para personalização,
rebranding e uso comercial próprio, sem uso da marca ou nome do projeto original.
