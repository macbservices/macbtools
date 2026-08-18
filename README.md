# MacbTools

Plataforma de atendimento multicanal (WhatsApp e outros canais) com filas, chatbot
nativo (URA), campanhas, e uma **IA atendente** configurável — capaz de responder
clientes em tempo real usando uma base de conhecimento própria do seu negócio.

> Este repositório contém apenas o **código-fonte** (backend + frontend). Para instalar
> em um servidor do zero, use o repositório
> [`macbtools-installer`](https://github.com/macbservices/macbtools-installer), que
> automatiza toda a instalação em uma VPS Ubuntu 22.04.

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

## Licença / propriedade

Projeto baseado em código de terceiros adquirido com autorização para personalização,
rebranding e uso comercial próprio, sem uso da marca ou nome do projeto original.
