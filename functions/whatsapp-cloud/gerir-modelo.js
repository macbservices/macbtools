// Modelos de mensagem (HSM/"templates") da API Oficial da Meta — obrigatórios
// pra iniciar conversa com um contato fora da janela de 24h (ex.: primeiro
// contato de uma campanha). Mesmo padrão de `whatsapp-cloud/enviar-texto.js`:
// função pura que monta a requisição (testável sem rede), função que chama a
// Graph API de verdade (com `fetch` injetável), e o `onCall` publicado que
// junta os dois com autenticação/autorização.
//
// ⚠️ Aprovação é decisão da Meta, não deste código: `criarModeloDeMensagem`
// SUBMETE o modelo pra revisão (a Meta responde `status: "PENDING"` na hora)
// — o `status` vira `APPROVED`/`REJECTED` depois, de fora, sem esta function
// ser chamada de novo. `listarModelosDeMensagem` é como a tela sabe o
// resultado: relê a Graph API a cada abertura, não guarda status em cache
// no Firestore (evitaria mostrar "pendente" pra sempre se o dono nunca mais
// abrir a tela depois da aprovação).

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore } from 'firebase-admin/firestore';
import { assertGestorDaEmpresa } from '../_lib/auth.js';
import { lerSegredo, segredoTokenConexao } from '../_lib/cofre.js';

const VERSAO_GRAPH_API = 'v20.0';
const CATEGORIAS_VALIDAS = ['MARKETING', 'UTILITY', 'AUTHENTICATION'];

// Nome de modelo pra Meta: só minúsculas, números e "_" — normaliza o que a
// pessoa digitar ("Confirmação Pedido" → "confirmacao_pedido") em vez de
// rejeitar, porque é um detalhe de formato que a tela pode resolver sozinha.
export function normalizarNomeDeModelo(bruto) {
  return String(bruto || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // acentos
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

// Quantas variáveis {{1}}, {{2}}... o corpo usa — a Meta REJEITA
// automaticamente (INVALID_FORMAT) um modelo com variável sem um exemplo de
// preenchimento, achado testando contra a API real (ver docs/decisoes.md).
export function contarVariaveis(corpo) {
  const encontradas = new Set((corpo || '').match(/\{\{\d+\}\}/g) || []);
  return encontradas.size;
}

// Pura, testável sem Firebase.
export function validarModelo({ nome, idioma, categoria, corpo, exemplo }) {
  const erros = [];
  if (!normalizarNomeDeModelo(nome)) erros.push('nome é obrigatório');
  if (!idioma?.trim()) erros.push('idioma é obrigatório (ex.: pt_BR)');
  if (!CATEGORIAS_VALIDAS.includes(categoria)) {
    erros.push(`categoria precisa ser uma de: ${CATEGORIAS_VALIDAS.join(', ')}`);
  }
  if (!corpo?.trim()) erros.push('corpo é obrigatório');

  const totalDeVariaveis = contarVariaveis(corpo);
  if (totalDeVariaveis > 0) {
    const totalDeExemplos = Array.isArray(exemplo) ? exemplo.filter(v => v?.trim()).length : 0;
    if (totalDeExemplos < totalDeVariaveis) {
      erros.push(
        `corpo usa ${totalDeVariaveis} variável(is) ({{1}}, {{2}}...) — preencha um exemplo pra cada uma (a Meta rejeita sem isso)`,
      );
    }
  }
  return erros;
}

// Monta a URL e o corpo exatos que vão para a Graph API — separada pra
// poder testar o formato do payload sem token real nem emulador.
export function montarRequisicaoDeModelo({ wabaId, nome, idioma, categoria, corpo, exemplo }) {
  const componenteBody = { type: 'BODY', text: corpo };
  if (contarVariaveis(corpo) > 0 && Array.isArray(exemplo) && exemplo.length) {
    componenteBody.example = { body_text: [exemplo] };
  }
  return {
    url: `https://graph.facebook.com/${VERSAO_GRAPH_API}/${wabaId}/message_templates`,
    corpo: {
      name: normalizarNomeDeModelo(nome),
      language: idioma,
      category: categoria,
      components: [componenteBody],
    },
  };
}

export async function chamarGraphApiCriarModelo(
  { wabaId, token, nome, idioma, categoria, corpo, exemplo },
  fetchImpl = fetch,
) {
  const { url, corpo: corpoRequisicao } = montarRequisicaoDeModelo({ wabaId, nome, idioma, categoria, corpo, exemplo });

  const resposta = await fetchImpl(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(corpoRequisicao),
  });

  const dados = await resposta.json().catch(() => ({}));

  if (!resposta.ok) {
    const mensagemMeta = dados?.error?.message || `HTTP ${resposta.status}`;
    throw new Error(`ERR_CLOUDAPI_TEMPLATE_FAILED: ${mensagemMeta}`);
  }

  return dados; // { id, status: 'PENDING', category }
}

// Pura: quantas variáveis {{1}}, {{2}}... o CORPO de um modelo JÁ APROVADO
// usa — diferente de `contarVariaveis` acima (que olha o texto digitado na
// hora de CRIAR um modelo), esta olha `components` do jeito que a própria
// Meta devolve em `listarModelosDeMensagem`. `null` quando o modelo nem foi
// achado na lista (mesma convenção de `modeloExigeImagemNoCabecalho` em
// campanhas/gerir-campanha.js).
//
// ⚠️ Achado em produção: campanha por modelo aprovado com variável no corpo
// (`macbtools_confirmacao_pedido_v2`, "Olá {{1}}, seu pedido {{2}}...")
// falhava toda — a Meta rejeita o envio inteiro com `(#132000) Number of
// parameters does not match the expected number of params` quando o corpo
// tem variável e o envio não manda o componente `body` com um parâmetro pra
// cada uma. Esta contagem é o que permite exigir do navegador exatamente o
// número certo de valores antes de aceitar a campanha.
export function contarVariaveisDoModeloAprovado(modelos, nome, idioma) {
  const modelo = (modelos || []).find(m => m.name === nome && m.language === idioma);
  if (!modelo) return null;
  const corpo = (modelo.components || []).find(c => c.type === 'BODY');
  return contarVariaveis(corpo?.text);
}

export async function chamarGraphApiListarModelos({ wabaId, token }, fetchImpl = fetch) {
  const url = `https://graph.facebook.com/${VERSAO_GRAPH_API}/${wabaId}/message_templates?fields=name,status,category,language,components,rejected_reason&limit=100`;

  const resposta = await fetchImpl(url, { headers: { Authorization: `Bearer ${token}` } });
  const dados = await resposta.json().catch(() => ({}));

  if (!resposta.ok) {
    const mensagemMeta = dados?.error?.message || `HTTP ${resposta.status}`;
    throw new Error(`ERR_CLOUDAPI_TEMPLATE_LIST_FAILED: ${mensagemMeta}`);
  }

  return dados?.data || [];
}

async function carregarConexaoCloudApi(db, conexaoId) {
  const snap = await db.doc(`dados/app/conexoes/${conexaoId}`).get();
  if (!snap.exists) throw new HttpsError('not-found', 'Conexão não encontrada.');
  const conexao = snap.data();
  if (conexao.tipo !== 'cloudapi') {
    throw new HttpsError('failed-precondition', 'Esta conexão não é do tipo API Oficial (Cloud API).');
  }
  if (!conexao.cloudApiWabaId) {
    throw new HttpsError('failed-precondition', 'WABA ID não configurado nesta conexão.');
  }
  return conexao;
}

export const criarModeloDeMensagem = onCall(async request => {
  const { conexaoId, nome, idioma, categoria, corpo, exemplo } = request.data || {};
  if (!conexaoId) throw new HttpsError('invalid-argument', 'conexaoId é obrigatório.');

  const erros = validarModelo({ nome, idioma, categoria, corpo, exemplo });
  if (erros.length) throw new HttpsError('invalid-argument', erros.join('; '));

  const db = getFirestore();
  const conexao = await carregarConexaoCloudApi(db, conexaoId);
  await assertGestorDaEmpresa(request.auth, conexao.empresaId);

  const token = await lerSegredo(segredoTokenConexao(conexaoId));
  if (!token) throw new HttpsError('failed-precondition', 'Token da API Oficial não configurado nesta conexão.');

  try {
    const respostaMeta = await chamarGraphApiCriarModelo({
      wabaId: conexao.cloudApiWabaId,
      token,
      nome,
      idioma,
      categoria,
      corpo,
      exemplo,
    });
    return { id: respostaMeta.id, status: respostaMeta.status || 'PENDING', nome: normalizarNomeDeModelo(nome) };
  } catch (e) {
    console.error('CRIAR-MODELO: falha ao submeter pra Meta', e && e.message);
    throw new HttpsError('internal', e.message || 'Falha ao submeter o modelo pra aprovação da Meta.');
  }
});

export const listarModelosDeMensagem = onCall(async request => {
  const { conexaoId } = request.data || {};
  if (!conexaoId) throw new HttpsError('invalid-argument', 'conexaoId é obrigatório.');

  const db = getFirestore();
  const conexao = await carregarConexaoCloudApi(db, conexaoId);
  await assertGestorDaEmpresa(request.auth, conexao.empresaId);

  const token = await lerSegredo(segredoTokenConexao(conexaoId));
  if (!token) throw new HttpsError('failed-precondition', 'Token da API Oficial não configurado nesta conexão.');

  try {
    const modelos = await chamarGraphApiListarModelos({ wabaId: conexao.cloudApiWabaId, token });
    return { modelos };
  } catch (e) {
    console.error('LISTAR-MODELOS: falha ao consultar a Meta', e && e.message);
    throw new HttpsError('internal', e.message || 'Falha ao consultar os modelos na Meta.');
  }
});
