# Retomar aqui — estado real da instalação de produção

> Leia isto antes de mexer em qualquer coisa. Este arquivo existe porque a
> instalação de produção (a VM) e o histórico do GitHub tinham divergido por
> meses sem ninguém documentar — e ninguém devia ficar perdido de novo.

## Onde o MacbTools realmente roda

Existe **uma única instalação de produção real**, numa VM local (não é VPS
na nuvem), com clientes de verdade recebendo campanhas pelo WhatsApp através
dela. Não confundir com:

- `macbtools-crm-eaa89.web.app` — uma instância **diferente**, rodando a
  carcaça `crm-base-premium` (Firebase), aberta pelo app desktop
  (`macbtools-desktop/`). Projeto separado, propósito separado.
- A pasta local deste repositório, antes de 29/09/2026 — tinha um histórico
  de git **divergente** da VM (ver "Histórico do git" abaixo).

### Acesso à VM

- IP na rede local, usuário com SSH habilitado (senha por autenticação de
  senha, não por chave) e `sudo` liberado com a mesma senha. Peça a senha a
  quem já tem — não está escrita aqui de propósito.
- Usuário de deploy: `deploy`, dono de `/home/deploy/macbtools`.
- Site público: exposto via **Cloudflare Tunnel** rodando na própria VM —
  não precisa de porta aberta pra internet, nem de IP público. O domínio
  aponta pra Cloudflare, que fala com o `cloudflared` local.

### Arquitetura de deploy (isto nunca tinha sido escrito em lugar nenhum)

```
Internet
   │  Cloudflare Tunnel (cloudflared, só saída, sem porta aberta)
   ▼
nginx (portas 80/443, sites em /etc/nginx/sites-enabled/)
   │  proxy_pass → 127.0.0.1
   ├── macbtools.macbpanel.com.br      → 127.0.0.1:3000  (frontend, servidor
   │                                      Express estático em frontend/server.js)
   └── api-macbtools.macbpanel.com.br  → 127.0.0.1:4000  (backend, Express/TS)

PM2 (usuário deploy) mantém os dois processos Node vivos:
  macbtools-backend   → backend/dist/server.js  (porta 4000)
  macbtools-frontend  → frontend/server.js       (porta 3000)

PostgreSQL  → 127.0.0.1:5432 (nativo, não containerizado)
Redis       → container Docker "redis-macbtools", porta do host 5000 → 6379
```

**Os dois processos Node escutam só em `127.0.0.1`** (corrigido em
29/09/2026 — antes escutavam em todas as interfaces, alcançáveis por
qualquer dispositivo da rede local sem passar pelo nginx).

### Comandos do dia a dia

```bash
# rebuild depois de mudar código
cd backend && npm run build && pm2 restart macbtools-backend
cd frontend && npm run build && pm2 restart macbtools-frontend

# ver logs
pm2 logs macbtools-backend --lines 50 --nostream

# status
pm2 list
```

---

## Sessão de 28–29/09/2026 — o que foi feito

### 1. Estilo (visual)

O tema (`frontend/src/App.js`) estava com uma paleta índigo/violeta
(`#4f46e5`) inventada numa sessão anterior, que se dizia extraída do
`crm-base-premium` mas na verdade **divergia** dos tokens reais daquele
projeto (`styles/tokens.css`, `#682EE3` → `#8B5CF6`, a cor histórica do
MacbTools). Corrigido pra usar os valores reais. Fonte (Inter) e raio de
borda (14px) já estavam certos, não mudaram.

### 2. Bug: tela de Conexões (e modelos Meta) sumindo

`WhatsAppsProvider` fica **dentro** de `AuthProvider` em `routes/index.js`.
No React, efeitos de componente filho rodam antes dos efeitos do pai — a
busca inicial de conexões sempre disparava antes do sistema de login acabar
de anexar o token, tomava erro de sessão, e a lista ficava vazia. Sempre,
de forma garantida — não uma corrida rara. Os dados nunca saíram do banco;
só a tela não mostrava. Corrigido em três arquivos: `useWhatsApps` (anexa
o token manualmente + tenta de novo 1x), `useAuth.js` (interceptor tenta
renovar também nesse tipo de erro), `SocketContext.js` (trava contra loop
de reload).

### 3. Segurança — teste de intrusão real e correções

Relatório completo publicado como artifact nesta conversa (peça o link se
precisar). Resumo do que foi **corrigido**:

| Achado | Correção |
|---|---|
| XSS armazenado (`LocationPreview`, texto de mensagem de localização do WhatsApp ia sem sanitizar pra `dangerouslySetInnerHTML`) | Renderização de texto puro, sem interpretar HTML |
| Backend/frontend escutando em `0.0.0.0` | Agora só `127.0.0.1` (nginx é o único ponto de entrada) |
| Login sem limite de tentativas | `express-rate-limit`, 10 tentativas / 10 min por IP, em `POST /auth/login` |
| `backend/.env` legível por qualquer usuário da VM | `chmod 600` |
| SSH aceitava login direto como root | `PermitRootLogin no` em `sshd_config` |
| Sem cabeçalhos de segurança | `helmet()` ativo (CSP e Cross-Origin-Resource-Policy ficaram desligados de propósito — front e API são subdomínios diferentes, e mídia de `/public` é servida entre eles) |
| 1 atualização de segurança do SO pendente | Aplicada (`python3-jwt`) |

**Pendente — precisa de alguém com acesso direto à VM:**

- **Firewall (`ufw`)**: as regras já estão prontas (`ufw show added` mostra
  22/80/443 liberadas, resto bloqueado por padrão) mas **não foi ativado**
  (`sudo ufw enable`) — a ativação remota foi bloqueada pelo próprio
  Claude Code por segurança (risco de travar acesso SSH se algo desse
  errado). Rodar manualmente.
- **Senha reusada**: a senha do PostgreSQL e do Redis (container
  `redis-macbtools`, flag `--requirepass`) é a mesma sequência numérica
  usada no login da VM, só com um prefixo. Trocar as duas por valores
  fortes e diferentes (`openssl rand -base64 32`), atualizar
  `backend/.env` e recriar o container do Redis com a senha nova.
- **`npm audit`**: rodar `npm audit` no backend mostrou 19 vulnerabilidades
  (2 baixas, 7 moderadas, 6 altas, 4 críticas) nas dependências. Não foram
  corrigidas nesta sessão (`npm audit fix --force` pode quebrar coisa em
  produção sem revisão caso a caso) — revisar com calma.

**Encontrado mas não é regressão de hoje** (bug pré-existente, não mexido):
erro `TypeError: (0, baileys_1.makeInMemoryStore) is not a function` nos
logs do backend, relacionado a uma conexão Baileys (QR Code) quebrada por
uma mudança de API da própria lib — não afeta a conexão Cloud API
(`api-macbtools`) que está em uso real.

### 4. Histórico do git — por que o `main` mudou de repente

A VM **nunca teve remoto git configurado** (rodava um `main` local próprio
há 22+ commits) e o GitHub (`github.com/macbservices/macbtools`) tinha um
histórico **completamente divergente**, de uma tentativa de migração pra
Firestore/Cloud Functions que nunca foi pra produção.

Em 29/09/2026, decidiu-se que **a VM é a fonte da verdade** (é o código
que roda de verdade, com clientes reais). O histórico antigo do GitHub
**não foi perdido** — está preservado na branch
[`arquivo/migracao-firestore-2026-09`](../../tree/arquivo/migracao-firestore-2026-09).
O `main` atual é o histórico da VM. Se você clonar este repositório do zero
agora, o que você recebe é exatamente o código rodando em produção.

A VM agora tem o remote `origin` apontando pro GitHub (antes não tinha),
mas **sem credenciais configuradas pra push** — só fetch/pull vão pedir
autenticação. Se quiser que a VM consiga sincronizar sozinha no futuro,
configure um Personal Access Token ou deploy key lá.

---

## Se você está chegando agora nesta instalação

1. Leia a arquitetura de deploy acima antes de mexer em qualquer coisa.
2. Confira o pendente da seção de segurança — se ainda não foi feito
   (firewall, senhas), faça antes de considerar a instalação "pronta".
3. Qualquer mudança de código: edite, `npm run build` na pasta certa,
   `pm2 restart`, **teste de verdade** (recarga forçada no navegador,
   olhar console) antes de considerar concluído — essa instalação atende
   clientes reais.
4. Commitar direto na VM é normal aqui (é como este projeto vem sendo
   mantido) — só lembre de puxar/sincronizar com o GitHub depois, senão a
   divergência de hoje se repete.
