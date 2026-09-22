# Worker Baileys — Cloud Run precisa de um processo Node persistente (socket
# TCP mantido vivo com os servidores do WhatsApp), o que não cabe no modelo
# serverless do Cloud Functions. Ver docs/decisoes.md, item 3.

# ⚠️ Build precisa rodar com o contexto na RAIZ do repositório (não em
# cloud-run/baileys-worker/), e a imagem PRESERVA os mesmos caminhos
# relativos do repositório (functions/_lib/, cloud-run/baileys-worker/) — é o
# que faz `worker.js` conseguir importar
# `../../../functions/_lib/mensageria.js` sem alterar o código entre "rodar
# local" e "rodar na imagem". Ver docs/decisoes.md, item 9.
#   docker build -f cloud-run/baileys-worker/Dockerfile -t macbtools-baileys-worker .

FROM node:22-slim

WORKDIR /app

COPY cloud-run/baileys-worker/package.json cloud-run/baileys-worker/package-lock.json* cloud-run/baileys-worker/
RUN cd cloud-run/baileys-worker && npm install --omit=dev

COPY functions/_lib/mensageria.js functions/_lib/mensageria.js
COPY cloud-run/baileys-worker/src cloud-run/baileys-worker/src

ENV NODE_ENV=production
WORKDIR /app/cloud-run/baileys-worker
CMD ["node", "src/index.js"]
