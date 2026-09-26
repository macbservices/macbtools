// Envio de MODELO de mensagem (template) pela API Oficial da Meta — é o que
// permite iniciar conversa com quem nunca falou antes (campanha em massa),
// diferente de `enviar-texto.js` (mensagem livre, só funciona dentro da
// janela de 24h de quem já escreveu pra gente). Mesmo padrão de sempre:
// função pura que monta a requisição, função que chama a Graph API de
// verdade (com `fetch` injetável), nada de `onCall` aqui — quem publica é
// `campanhas/gerir-campanha.js` (cria a campanha, sobe a imagem uma vez) e
// `campanhas/despachar-campanhas.js` (manda pra cada contato da lista).

const VERSAO_GRAPH_API = 'v20.0';

// Pura, testável sem rede: monta a URL e o corpo exatos que vão para a Graph
// API. `headerImageId` só entra no corpo quando o modelo tem cabeçalho de
// imagem (achado em produção: a Meta REJEITA o envio de um modelo com
// cabeçalho de imagem se o parâmetro não vier — ver
// `modeloExigeImagemNoCabecalho` em gerir-campanha.js, que decide isso a
// partir do que a própria Meta diz sobre o modelo).
//
// ⚠️ `bodyParams` tem o mesmo motivo de existir: um modelo com {{1}}, {{2}}
// no corpo (ex.: `macbtools_confirmacao_pedido_v2`, "Olá {{1}}, seu pedido
// {{2}}...") é rejeitado INTEIRO pela Meta — `(#132000) Number of
// parameters does not match the expected number of params` — se o envio não
// mandar um componente `body` com um parâmetro de texto pra cada variável,
// na mesma ordem. Achado em produção testando a primeira campanha real.
export function montarRequisicaoDeModelo({
  phoneNumberId,
  para,
  templateName,
  templateLanguage,
  headerImageId,
  bodyParams,
}) {
  const template = {
    name: templateName,
    language: { code: templateLanguage },
  };
  const components = [];
  if (headerImageId) {
    components.push({ type: 'header', parameters: [{ type: 'image', image: { id: headerImageId } }] });
  }
  if (Array.isArray(bodyParams) && bodyParams.length) {
    components.push({
      type: 'body',
      parameters: bodyParams.map(texto => ({ type: 'text', text: texto })),
    });
  }
  if (components.length) template.components = components;

  return {
    url: `https://graph.facebook.com/${VERSAO_GRAPH_API}/${phoneNumberId}/messages`,
    corpo: {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: para,
      type: 'template',
      template,
    },
  };
}

export async function chamarGraphApiEnviarModelo(
  { phoneNumberId, token, para, templateName, templateLanguage, headerImageId, bodyParams },
  fetchImpl = fetch,
) {
  const { url, corpo } = montarRequisicaoDeModelo({
    phoneNumberId,
    para,
    templateName,
    templateLanguage,
    headerImageId,
    bodyParams,
  });

  const resposta = await fetchImpl(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(corpo),
  });

  const dados = await resposta.json().catch(() => ({}));

  if (!resposta.ok) {
    const mensagemMeta = dados?.error?.message || `HTTP ${resposta.status}`;
    // Nunca incluir o token no erro — ele pode ir parar em log/Sentry.
    throw new Error(`ERR_CLOUDAPI_TEMPLATE_SEND_FAILED: ${mensagemMeta}`);
  }

  return dados;
}

// Sobe a imagem do cabeçalho UMA VEZ (não uma vez por contato da campanha —
// o id devolvido pela Meta é reutilizável em quantas mensagens forem
// necessárias, ver `criarCampanha`). Corpo é `multipart/form-data`, não JSON
// — por isso não segue o padrão `montarRequisicaoDeX` (nada pra testar sem
// rede além do id devolvido).
export async function chamarGraphApiUploadDeMidia({ phoneNumberId, token, bufferBase64, mimeType }, fetchImpl = fetch) {
  const url = `https://graph.facebook.com/${VERSAO_GRAPH_API}/${phoneNumberId}/media`;

  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('type', mimeType);
  form.append('file', new Blob([Buffer.from(bufferBase64, 'base64')], { type: mimeType }), 'imagem-campanha');

  const resposta = await fetchImpl(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });

  const dados = await resposta.json().catch(() => ({}));

  if (!resposta.ok || !dados.id) {
    const mensagemMeta = dados?.error?.message || `HTTP ${resposta.status}`;
    throw new Error(`ERR_CLOUDAPI_MEDIA_UPLOAD_FAILED: ${mensagemMeta}`);
  }

  return dados.id;
}
