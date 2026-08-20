# Como conectar o Painel de Licenças ao MacbTools

Este guia explica a ligação entre os dois sistemas que construímos: o **Painel de
Licenças** (hospedado na Hostinger, só você acessa) e cada **instalação do
MacbTools** que você vender.

## O conceito-chave: não existe conexão "ao vivo" entre os dois

Diferente do que o nome pode sugerir, o painel **não se comunica pela internet**
com as instalações do MacbTools em tempo real. A ligação entre eles é uma
**palavra-secreta compartilhada**: o `LICENSE_SECRET`.

```
┌─────────────────────┐                          ┌──────────────────────┐
│  Painel de Licenças  │                          │   MacbTools do        │
│  (Hostinger, só você)│                          │   cliente (VPS dele)  │
│                       │                          │                        │
│  LICENSE_SECRET  ─────┼──── mesmo valor ─────────┼──▶ LICENSE_SECRET      │
│        │              │                          │         ▲              │
│        ▼              │                          │         │              │
│  gera LICENSE_KEY  ────┼──── você copia e envia ──┼──▶ LICENSE_KEY         │
│  (assinada com o      │      manualmente          │   (confere a          │
│   secret acima)       │                          │    assinatura)         │
└─────────────────────┘                          └──────────────────────┘
```

O painel **assina** a chave usando o `LICENSE_SECRET`. O MacbTools **confere**
essa assinatura usando o mesmo `LICENSE_SECRET`. Se os dois segredos baterem, a
chave é aceita — sem precisar de nenhuma internet, API, ou servidor de
validação no meio. É por isso que funciona mesmo se o cliente instalar numa
VPS isolada, sem acesso de saída liberado.

## Passo a passo completo, do zero até o cliente usando

### 1. Gere o `LICENSE_SECRET` (uma vez só, na vida)

**Forma mais simples (recomendada): direto no painel.**
Depois de logado, vá em **Configurações** → clique em **"Gerar automaticamente"**.
O painel gera o valor, salva com segurança, e já deixa disponível pra você
copiar sempre que precisar (não é mostrado só uma vez — você pode voltar
nessa tela quantas vezes quiser).

**Alternativa manual**, se preferir gerar você mesmo e colar no painel (tela
Configurações → "Ou colar um valor que eu já tenho"):

```bash
# SSH numa das VMs, ou Git Bash do Windows (já vem com openssl)
openssl rand -base64 32
```

```powershell
# PowerShell do Windows, sem precisar instalar nada
[Convert]::ToBase64String([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
```

**De qualquer uma das formas**, esse valor vai ser usado em **dois lugares**:
salvo no painel (automático, se você usou "Gerar automaticamente"), e colado
manualmente no `.env` de cada instalação do MacbTools que você vender. Gere
**uma vez só** — regenerar depois invalida licenças já entregues (o próprio
painel avisa isso na tela de Configurações, com confirmação, antes de deixar
você regenerar).

⚠️ **Erros comuns que travam a licença:**
- Colar o valor **com aspas** no `.env` — não usa aspas: `LICENSE_SECRET=abc123`, não `LICENSE_SECRET="abc123"`
- Colar com espaço ou quebra de linha sobrando no início/fim
- Usar um valor no painel e outro (diferente) na instalação do cliente
- Editar o `.env` e esquecer de rodar `pm2 restart <instancia>-backend` depois

### 2. Configure o `LICENSE_SECRET` no Painel de Licenças

Se você usou "Gerar automaticamente" no passo anterior, **esse passo já está
feito** — o painel salva o valor sozinho. Se você colou um valor manual, já
ficou salvo também. Não precisa mais editar nenhum arquivo no servidor pra
isso.

### 3. Gere uma licença para o cliente, dentro do painel

1. Acesse o painel → login
2. Preencha nome do cliente e validade
3. Clique em "Gerar licença"
4. Copie a chave (`LICENSE_KEY`) que aparece na tela — e, se você já
   configurou o token do GitHub (veja abaixo), copie também a **URL de
   clone pronta**, que aparece junto

### 3b. (Opcional, recomendado) Configure o token do GitHub no painel

Também na tela de Configurações: salve um token fine-grained do GitHub,
restrito só ao repositório `macbtools`. A partir daí, toda licença gerada já
vem acompanhada da URL de clone pronta pra colar no instalador — o cliente
não precisa lidar com token nenhum separadamente. Veja o passo a passo de
como gerar esse token no `README.md` do repositório `macbtools-installer`.

### 4. Configure a instalação do MacbTools do cliente

No `.env` do **backend** daquela instalação específica (`/home/deploy/<instancia>/backend/.env`):
```env
LICENSE_SECRET=o_mesmo_valor_do_passo_1
LICENSE_KEY=a_chave_que_o_painel_gerou_no_passo_3
```

**Os dois valores são obrigatórios juntos.** Só `LICENSE_KEY` sem
`LICENSE_SECRET` (ou vice-versa) não ativa a proteção.

### 5. Reinicie o backend

```bash
su - deploy
pm2 restart <nome-da-instancia>-backend
pm2 logs <nome-da-instancia>-backend --lines 20
```

Você deve ver no log:
```
✅ Licença válida — instalação autorizada para: Nome do Cliente
```

Se aparecer isso, a instalação está liberada e funcionando normalmente.

## O que acontece em cada cenário

| Situação | Resultado |
|---|---|
| `LICENSE_SECRET` **não** configurado no `.env` | Checagem desligada — sistema roda livremente (é assim que suas VMs de teste continuam funcionando, sem precisar de licença) |
| `LICENSE_SECRET` configurado, mas `LICENSE_KEY` ausente | Backend recusa iniciar: `❌ LICENSE_KEY não configurada` |
| `LICENSE_KEY` presente, mas assinada com um `LICENSE_SECRET` diferente | Backend recusa iniciar: `❌ LICENSE_KEY inválida ou expirada` |
| `LICENSE_KEY` válida, mas passou da data de validade | Mesma mensagem de erro acima (JWT expirado) |
| Tudo certo | Backend inicia normalmente, log mostra o nome do cliente licenciado |

## Renovando uma licença vencida

1. No painel, gere uma **nova** licença pro mesmo cliente (com validade nova)
2. Envie a nova `LICENSE_KEY` pro cliente (ou troque você mesmo, se for você
   quem administra o servidor dele)
3. Atualize só a linha `LICENSE_KEY=` no `.env` do backend dele
4. `pm2 restart <instancia>-backend`

Não precisa gerar um `LICENSE_SECRET` novo — ele é fixo, o mesmo pra sempre,
em todas as instalações que você já vendeu ou for vender.

## Ligando isso com a tela de "Login vencido" que já construímos

Vale notar a diferença entre as duas proteções que já existem no MacbTools,
pra não confundir:

- **`LICENSE_KEY`** (este guia): controla se o **sistema inteiro liga ou não**.
  Sem uma chave válida, nem o servidor sobe — é a barreira mais forte que
  existe, técnica, no nível da infraestrutura.
- **`dueDate` da empresa** (tela de "Login vencido"): controla se um
  **usuário específico consegue logar** dentro de um sistema que já está no
  ar. É uma regra de negócio (ex: assinatura mensal em atraso), não uma
  proteção contra cópia do software.

Ou seja: o `LICENSE_KEY` protege *você* (o dono do código) contra cópia não
autorizada. O `dueDate` protege *o fluxo de cobrança* de cada empresa cliente
dentro de uma instalação já autorizada. Os dois trabalham juntos, mas resolvem
problemas diferentes.

## Troubleshooting

**"Gerei a licença mas o backend continua recusando"**
→ Confira se copiou a `LICENSE_KEY` inteira (ela é longa, três blocos
separados por pontos: `xxxxx.yyyyy.zzzzz`) — é comum cortar sem querer no
copiar/colar.

**"Funcionava e do nada parou"**
→ Provavelmente a licença tinha validade e venceu. Veja os logs do PM2 pra
confirmar a mensagem exata, e gere uma nova licença se for o caso.

**"Quero desligar a checagem temporariamente pra debugar algo"**
→ Comente ou apague a linha `LICENSE_SECRET=` no `.env` (deixe em branco) e
reinicie — a checagem é ignorada nesse caso.

## Revogação remota (cliente inadimplente, por exemplo)

O painel consegue **derrubar remotamente** a instalação de um cliente — não
precisa mais esperar ele reiniciar o servidor.

**Pra isso funcionar, três coisas precisam estar configuradas:**
1. `LICENSE_SECRET` no painel (Configurações) — já coberto acima
2. `LICENSE_KEY` no `.env` do cliente — já coberto acima
3. **`LICENSE_PANEL_URL`** no `.env` do cliente, apontando pra URL do seu
   painel (disponível pronta pra copiar na tela de Configurações do painel)

**Como revogar:** no painel, na lista de licenças, clica em **"Revogar"** na
linha do cliente. O backend dele consulta o painel automaticamente a cada
poucas horas (e também sempre que reinicia) — na próxima checagem, o sistema
dele para de funcionar sozinho.

**Comportamento de segurança importante:** se o painel ficar fora do ar ou o
cliente perder internet temporariamente, o sistema dele **continua
funcionando normalmente** — só bloqueia com uma confirmação explícita de
"revogada" vinda do painel, nunca por falha de conexão. Isso evita que uma
instabilidade qualquer prejudique um cliente que está em dia.

Se o cliente **não** tiver `LICENSE_PANEL_URL` configurado, a licença dele
continua protegida (não roda sem `LICENSE_KEY` válida), só que sem a opção
de revogação remota — nesse caso, "Revogar" no painel fica só como anotação
sua.
