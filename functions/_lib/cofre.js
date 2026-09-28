// O COFRE: onde moram as credenciais que não podem vazar — token da API
// oficial da Meta, chave de IA (OpenAI/Groq), e mais tarde chave de gateway
// de pagamento (Fase 6). Mesmo mecanismo do crm-base-premium
// (functions/_lib/cofre.js), adaptado ao MacbTools.
//
// ===========================================================================
// POR QUE NÃO NO FIRESTORE
// ===========================================================================
// Com o token da Meta, dá para enviar mensagem em nome da conexão do
// cliente; com a chave de IA, dá para gastar o crédito dele. Tudo no
// Firestore entra em backup diário/semanal — guardar essas credenciais ali
// transformaria os arquivos de backup em objetos de valor para quem os
// achasse. Aqui elas ficam no Secret Manager do Google: fora do banco, fora
// do backup, com acesso concedido só à conta de serviço das Functions.
//
// ===========================================================================
// POR QUE LIDO EM TEMPO DE EXECUÇÃO, E NÃO PELO `defineSecret`
// ===========================================================================
// `defineSecret` amarra o valor no momento do deploy — trocar o token da
// Meta (ex.: reconectar uma conexão) exigiria um deploy toda vez. Lendo em
// execução, salvar o valor novo na tela de Conexões basta: a próxima
// invocação já pega a versão nova.

import { SecretManagerServiceClient } from '@google-cloud/secret-manager';

const cliente = new SecretManagerServiceClient();

// Cinco minutos: sem cache, todo envio de mensagem pagaria uma chamada extra
// ao Secret Manager; cache longo demais é o tempo em que um token REVOGADO
// (ex.: cliente trocou o token no Meta Business Manager) continua sendo
// usado por uma instância que já estava de pé.
const VALIDADE_CACHE_MS = 5 * 60 * 1000;

const cache = new Map();

function projeto() {
  if (process.env.GCLOUD_PROJECT) return process.env.GCLOUD_PROJECT;
  try {
    return JSON.parse(process.env.FIREBASE_CONFIG || '{}').projectId || '';
  } catch {
    return '';
  }
}

export function caminhoDoSegredo(nome) {
  return `projects/${projeto()}/secrets/${nome}`;
}

// `null` quando o segredo ainda não tem valor — estado normal de uma conexão
// recém-criada, antes do admin colar o token. NÃO lança nesse caso.
export async function lerSegredo(nome) {
  const guardado = cache.get(nome);
  if (guardado && guardado.ate > Date.now()) return guardado.valor;

  try {
    const [versao] = await cliente.accessSecretVersion({
      name: `${caminhoDoSegredo(nome)}/versions/latest`,
    });
    const valor = versao.payload.data.toString('utf8').trim();
    cache.set(nome, { valor, ate: Date.now() + VALIDADE_CACHE_MS });
    return valor || null;
  } catch (e) {
    if (e && (e.code === 5 || e.code === 3)) {
      cache.set(nome, { valor: null, ate: Date.now() + VALIDADE_CACHE_MS });
      return null;
    }
    // ⚠️ Nunca logar `e` inteiro: alguns erros do SDK devolvem o pedido
    // junto, e o pedido pode conter o nome do segredo com contexto sensível.
    console.error('COFRE: não consegui ler', nome, e && e.message);
    throw new Error('Não consegui ler uma credencial protegida.', { cause: e });
  }
}

// Cria o segredo (o "recipiente" vazio, sem versão nenhuma dentro) se ainda
// não existir. Achado num deploy real contra um projeto Firebase de verdade:
// `criarConexaoCloudApi` chama `gravarSegredo` numa conexão nova, cujo nome
// de segredo (baseado no id do documento recém-criado) nunca existiu no
// Secret Manager — `addSecretVersion` sozinho responde `NOT_FOUND` porque só
// adiciona versão a um segredo que já existe, nunca cria um. Idempotente:
// `ALREADY_EXISTS` (code 6) é o caminho normal ao trocar o token de uma
// conexão já existente, não um erro.
async function garantirSegredoExiste(nome) {
  try {
    await cliente.createSecret({
      parent: `projects/${projeto()}`,
      secretId: nome,
      secret: { replication: { automatic: {} } },
    });
  } catch (e) {
    if (e && e.code === 6) return; // ALREADY_EXISTS
    console.error('COFRE: não consegui criar', nome, e && e.message);
    throw new Error('Não consegui preparar uma credencial protegida.', { cause: e });
  }
}

// Grava uma versão nova E DESLIGA AS ANTERIORES — é o que faz "trocar o
// token" significar alguma coisa de verdade.
export async function gravarSegredo(nome, valor) {
  const texto = String(valor || '').trim();
  if (!texto) throw new Error('Valor vazio.');

  await garantirSegredoExiste(nome);

  const pai = caminhoDoSegredo(nome);
  const [nova] = await cliente.addSecretVersion({
    parent: pai,
    payload: { data: Buffer.from(texto, 'utf8') },
  });

  try {
    const [versoes] = await cliente.listSecretVersions({ parent: pai });
    for (const v of versoes) {
      if (v.name === nova.name) continue;
      if (v.state !== 'ENABLED') continue;
      await cliente.destroySecretVersion({ name: v.name });
    }
  } catch (e) {
    console.error(
      'COFRE: versão nova gravada, mas não consegui destruir as antigas de',
      nome,
      e && e.message,
    );
  }

  cache.set(nome, { valor: texto, ate: Date.now() + VALIDADE_CACHE_MS });
  return nova.name;
}

export function esquecerCache(nome) {
  if (nome) cache.delete(nome);
  else cache.clear();
}

// Apaga o segredo INTEIRO (todas as versões) — usado quando a conexão dona
// dele é removida. Tolerante a "já não existe" (code 5, NOT_FOUND): apagar
// de novo algo que já sumiu não é erro, é o estado que se queria alcançar.
export async function apagarSegredo(nome) {
  try {
    await cliente.deleteSecret({ name: caminhoDoSegredo(nome) });
  } catch (e) {
    if (e && e.code === 5) return;
    console.error('COFRE: não consegui apagar', nome, e && e.message);
    throw new Error('Não consegui apagar uma credencial protegida.', { cause: e });
  } finally {
    esquecerCache(nome);
  }
}

// O que pode aparecer na tela de uma conexão/prompt configurado: os quatro
// últimos caracteres — confirma "é o token que colei ontem?" sem que o valor
// saia do cofre.
export function pistaDaChave(chave) {
  const t = String(chave || '');
  if (t.length < 8) return '••••';
  return `•••• ${t.slice(-4)}`;
}

// Nome padronizado do segredo de uma conexão WhatsApp Cloud API — um segredo
// por conexão (não um só para todas), porque cada cliente MacbTools pode ter
// várias conexões/números com tokens diferentes.
export function segredoTokenConexao(conexaoId) {
  return `macbtools-conexao-${conexaoId}-token`;
}

export function segredoChaveIA(promptId) {
  return `macbtools-prompt-${promptId}-chave-ia`;
}

// App Secret do app Meta for Developers usado por esta conexão — necessário
// para conferir a assinatura do webhook (ver functions/whatsapp-cloud/
// assinatura.js). Campo novo: o modelo `Whatsapp` atual não tinha isso (só
// `cloudApiVerifyToken`, que serve só para o handshake, não para assinatura).
export function segredoAppSecretConexao(conexaoId) {
  return `macbtools-conexao-${conexaoId}-app-secret`;
}

// A chave de API do gateway de pagamento conectado (Fase 6) — um segredo por
// gateway, não um só, porque trocar de gateway não pode apagar a chave do
// anterior sem querer, e porque cada um tem formato de chave diferente.
export function segredoChaveGateway(gatewayId) {
  return `macbtools-gateway-${gatewayId}-chave`;
}

// Segredo usado para CONFERIR a assinatura do webhook daquele gateway
// (quando o gateway suporta assinatura — Mercado Pago e Stripe suportam;
// Asaas usa um token de cabeçalho fixo, que também mora aqui). Nome
// separado da chave de API de propósito: são credenciais diferentes, uma
// cobra, a outra só confirma que quem chamou o webhook foi o gateway.
export function segredoWebhookGateway(gatewayId) {
  return `macbtools-gateway-${gatewayId}-webhook`;
}
