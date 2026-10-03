# Retomar sessão — 26/set/2026 (parou por falta de energia/bateria)

## Estado: disparo real do WhatsApp Oficial está FUNCIONANDO

Confirmado de ponta a ponta com cliente real (Gerson, +55 62 99393-9247):
mensagem entregue de verdade (`ack: 2`), campanha finalizada sem erro.

Relatório completo publicado como artefato pro dono repassar ao sócio:
**https://claude.ai/artifact/KfTiXWkMwgib6AaXQHYfv3**
(cópia local do HTML: `C:\Users\User\AppData\Local\Temp\claude\...\scratchpad\relatorio-implantacao-whatsapp.html`
— esse caminho é de uma pasta temporária de sessão anterior, pode não existir mais;
o artefato publicado é a fonte que vale.)

## O que foi corrigido nesta sessão (tudo já commitado e deployado)

1. Conexão duplicada + verify token com espaço → `removerConexao` criado, trim em tudo.
2. IAM do Secret Manager faltando pro serviço de functions → corrigido (`roles/secretmanager.secretAccessor`).
3. Campanha por modelo aprovado (antes só existia texto livre) → implementado, com seleção de
   conexão/lista/modelo em vez de digitar ID, e upload de imagem quando o modelo exige cabeçalho.
4. Campanha com variável no corpo do modelo (erro 132000) → corrigido, tela pede um valor por
   variável, com `{nome}`/`{numero}` resolvidos por contato.
5. Validação de número de contato na importação (antes aceitava qualquer coisa com 1 dígito) →
   agora exige 8–15 dígitos.
6. **Bug real do webhook**: `webhookVerificar` (GET) e `webhookReceber` (POST) eram duas Cloud
   Functions separadas — cada uma com URL própria — mas a Meta exige UM endereço só pras duas
   coisas. Unificado numa function só (`webhookReceber` decide pelo método). Documentado em
   `docs/PRODUCAO-META.md`.
7. `subscribed_apps` da WABA estava vazio → corrigido via API.
8. Erro 131042 (Business eligibility payment issue) → dono cadastrou forma de pagamento
   corretamente vinculada à WABA `1657683092378811`; confirmado resolvido com teste real.
9. Webhook agora captura o MOTIVO de um "failed" (antes só gravava `ack: -1` sem explicação).

## Custo real medido (pedido pelo dono, pra tabela de repasse ao cliente)

Categoria Utility: **R$ 0,035 por mensagem**, medido direto via `pricing_analytics` da própria
conta (já em BRL). Marketing e Authentication ainda não têm volume real pra medir — só valores
de referência da doc pública da Meta (ver o artefato publicado).

## Pendências / possíveis próximos pedidos do dono

- Confirmar valor real de Marketing/Authentication quando houver volume.
- Verificação da empresa na Meta (não bloqueia, só aumenta limite de conversas/dia) — pendente,
  exige documento legal do dono.
- Modo "Ao vivo" do app Meta (hoje em desenvolvimento) — considerar migrar formalmente.
- Nome de conexão duplicado / decisão pendente sobre `bootstrapAdmin` etc. do macbtools vs
  chassis — ver `docs/PRODUCAO-META.md`, não mexer sem replanejar.
- Reference doc completo e atualizado: `docs/PRODUCAO-META.md` (macbtools) — está com todo o
  histórico técnico detalhado desta investigação toda.
