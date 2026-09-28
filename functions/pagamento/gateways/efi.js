// Adaptador Efí Bank (ex-Gerencianet) — cobrança via PIX imediato.
//
// Documentação: https://dev.efipay.com.br/docs/api-pix/credenciais
//
// ⚠️ DIFERENTE DOS OUTROS QUATRO: a Efí exige um CERTIFICADO DE CLIENTE
// (mTLS) em TODA chamada, inclusive no login — não é só um token no
// cabeçalho. Por isso este arquivo não usa `fetch` como os outros (o fetch
// do Node não expõe `pfx`/`passphrase` de forma direta): usa `https.request`
// puro, com o certificado .p12 que o admin sobe pela tela.
//
// Por não ter "link de checkout" (PIX não redireciona pra lugar nenhum,
// mostra um QR Code/código pra colar), `criarCobranca` devolve
// `pixCopiaECola`/`qrCodeImagem` em vez de `checkoutUrl` — ver
// iniciar-recarga.js e macbtools-equipe/module.js, que sabem tratar os
// dois formatos.

import https from 'node:https';

export const idGateway = 'efi';
export const nomeGateway = 'Efí Bank';

export const instrucoes = [
  'Crie uma conta em efipay.com.br (ou entre na que já tem) e conclua a aprovação.',
  'No painel, vá em "Minha Conta" → "API" → crie um Aplicativo, e ative a API Pix nele.',
  'Nesse aplicativo, copie o "Client Id" e o "Client Secret" — existe um par para Produção e outro para Homologação (teste); use o de Homologação pra testar primeiro.',
  'Ainda em "API" → "Meus certificados", gere e baixe o certificado (.p12) desse aplicativo — é obrigatório, sem ele a conexão não funciona.',
  'Em "Minha Conta" → "Pix" → "Minhas chaves", copie a Chave Pix já cadastrada (ou crie uma) — é ela que recebe o dinheiro das recargas.',
  'Preencha os campos abaixo e escolha Homologação (teste) ou Produção.',
  'Depois de conectar, vá em "API" → "Webhooks" no painel da Efí e cole a URL do webhook mostrada nesta tela, associada à sua Chave Pix.',
];

// Campos além do par chave/segredo genérico — a tela monta um formulário
// extra a partir desta lista (ver modules/pagamento/module.js).
export const camposExtras = [
  { nome: 'clientId', rotulo: 'Client Id', tipo: 'texto' },
  { nome: 'clientSecret', rotulo: 'Client Secret', tipo: 'senha' },
  { nome: 'certificado', rotulo: 'Certificado (.p12)', tipo: 'arquivo' },
  { nome: 'senhaCertificado', rotulo: 'Senha do certificado (deixe em branco se não tiver)', tipo: 'senha', opcional: true },
  { nome: 'chavePix', rotulo: 'Chave Pix cadastrada na conta Efí', tipo: 'texto' },
  {
    nome: 'ambiente',
    rotulo: 'Ambiente',
    tipo: 'selecao',
    opcoes: [
      { valor: 'homologacao', rotulo: 'Homologação (teste)' },
      { valor: 'producao', rotulo: 'Produção' },
    ],
  },
];

function baseUrl(ambiente) {
  return ambiente === 'producao' ? 'https://pix.api.efipay.com.br' : 'https://pix-h.api.efipay.com.br';
}

// A chamada HTTPS com certificado cliente. Devolve o mesmo formato que os
// outros adaptadores esperam de `fetch` (`ok`/`status`/`json()`), pra
// `criarCobranca`/`consultarCobranca` abaixo lerem igual aos outros
// arquivos deste diretório.
export function chamarComCertificado({ url, method = 'GET', headers = {}, corpo, pfx, passphrase }, httpsImpl = https) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = httpsImpl.request(
      {
        hostname: u.hostname,
        path: u.pathname + u.search,
        method,
        headers,
        pfx,
        passphrase: passphrase || undefined,
      },
      res => {
        let dados = '';
        res.on('data', chunk => { dados += chunk; });
        res.on('end', () => {
          resolve({
            ok: res.statusCode >= 200 && res.statusCode < 300,
            status: res.statusCode,
            json: async () => {
              try { return JSON.parse(dados); } catch { return {}; }
            },
          });
        });
      },
    );
    req.on('error', reject);
    if (corpo) req.write(corpo);
    req.end();
  });
}

// A `chave` salva no cofre pra este gateway é um JSON (não um token só) —
// junta tudo que `camposExtras` pediu. `conectar-gateway.js`/`cofre.js`
// não sabem disso: pra eles é só uma string, como qualquer outro gateway.
export function parseCredenciais(chave) {
  try {
    const cred = JSON.parse(chave);
    if (!cred.clientId || !cred.clientSecret || !cred.certificado || !cred.chavePix || !cred.ambiente) {
      throw new Error('faltam campos');
    }
    return cred;
  } catch {
    throw new Error('Credenciais da Efí incompletas ou corrompidas — reconecte pelo painel.');
  }
}

export async function autenticar(cred, transporte = chamarComCertificado) {
  const pfx = Buffer.from(cred.certificado, 'base64');
  const basic = Buffer.from(`${cred.clientId}:${cred.clientSecret}`).toString('base64');
  const resposta = await transporte({
    url: `${baseUrl(cred.ambiente)}/oauth/token`,
    method: 'POST',
    headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/json' },
    corpo: JSON.stringify({ grant_type: 'client_credentials' }),
    pfx,
    passphrase: cred.senhaCertificado,
  });
  const dados = await resposta.json();
  if (!resposta.ok) {
    throw new Error(`ERR_EFI_AUTH: ${dados?.error_description || dados?.mensagem || `HTTP ${resposta.status}`}`);
  }
  return { accessToken: dados.access_token, pfx };
}

export async function criarCobranca({ chave, valorCentavos, descricao, referenciaExterna }, transporte = chamarComCertificado) {
  const cred = parseCredenciais(chave);
  const { accessToken, pfx } = await autenticar(cred, transporte);
  const url = baseUrl(cred.ambiente);
  const cabecalhos = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' };

  const respCob = await transporte({
    url: `${url}/v2/cob`,
    method: 'POST',
    headers: cabecalhos,
    corpo: JSON.stringify({
      calendario: { expiracao: 3600 },
      valor: { original: (Math.round(valorCentavos) / 100).toFixed(2) },
      chave: cred.chavePix,
      solicitacaoPagador: String(descricao || '').slice(0, 140),
      infoAdicionais: [{ nome: 'referencia', valor: referenciaExterna }],
    }),
    pfx,
    passphrase: cred.senhaCertificado,
  });
  const dadosCob = await respCob.json();
  if (!respCob.ok) {
    throw new Error(`ERR_EFI_COBRANCA: ${dadosCob?.mensagem || dadosCob?.detail || `HTTP ${respCob.status}`}`);
  }

  const respQr = await transporte({
    url: `${url}/v2/loc/${dadosCob.loc.id}/qrcode`,
    headers: { Authorization: `Bearer ${accessToken}` },
    pfx,
    passphrase: cred.senhaCertificado,
  });
  const dadosQr = await respQr.json();
  if (!respQr.ok) throw new Error(`ERR_EFI_QRCODE: HTTP ${respQr.status}`);

  return {
    cobrancaIdExterna: dadosCob.txid,
    pixCopiaECola: dadosQr.qrcode,
    qrCodeImagem: dadosQr.imagemQrcode, // já vem "data:image/png;base64,..."
  };
}

// A Efí pode mandar mais de um pagamento no mesmo webhook (`pix: []` com
// vários itens) — simplificação registrada aqui: só o primeiro é tratado
// nesta versão. Recarga é um valor livre por gestor, então na prática um
// webhook por txid é o caminho comum; lotar vários pagamentos na mesma
// notificação é raro o bastante pra não valer complicar o formato que os
// outros quatro adaptadores compartilham agora.
export function extrairIdCobranca(payload) {
  return payload?.pix?.[0]?.txid || null;
}

export async function consultarCobranca({ chave, id }, transporte = chamarComCertificado) {
  const cred = parseCredenciais(chave);
  const { accessToken, pfx } = await autenticar(cred, transporte);
  const resposta = await transporte({
    url: `${baseUrl(cred.ambiente)}/v2/cob/${id}`,
    headers: { Authorization: `Bearer ${accessToken}` },
    pfx,
    passphrase: cred.senhaCertificado,
  });
  const dados = await resposta.json();
  if (!resposta.ok) throw new Error(`ERR_EFI_CONSULTA: HTTP ${resposta.status}`);

  const referenciaExterna = (dados.infoAdicionais || []).find(i => i.nome === 'referencia')?.valor || null;
  return {
    referenciaExterna,
    pago: dados.status === 'CONCLUIDA',
    valorCentavos: Math.round(Number(dados.valor?.original || 0) * 100),
  };
}
