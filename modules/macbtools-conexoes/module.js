// CONEXÕES: onde uma conexão WhatsApp é criada e configurada — mesma tela do
// app atual (`frontend/src/pages/Connections`), reescrita sobre o contrato
// de módulo do crm-base-premium. Cobre os dois tipos, igual hoje:
// "Baileys" (QR Code, grátis, não-oficial) e "API Oficial" (Cloud API, Fase
// 1 já entrega o disparo real).
//
// Tempo real: o campo `qrcode`/`status` de uma conexão Baileys muda por
// fora (o worker Cloud Run escreve — ver cloud-run/baileys-worker/), então
// esta tela observa `conexoes` com `servicos.db.observar` em vez de só ler
// uma vez.

import { empresaIdAtiva } from '../_comum/empresa-ativa.js';

// Exportada (não default) para ser testável sem DOM/jsdom.
export function rotuloDoStatus(status) {
  const rotulos = {
    conectado: 'Conectado',
    aguardando_qr: 'Aguardando leitura do QR Code',
    desconectado: 'Desconectado',
  };
  return rotulos[status] || 'Status desconhecido';
}

export default {
  id: 'macbtools-conexoes',
  nome: 'Conexões',
  icone: 'chave',
  menu: { grupo: '_topo', ordem: 2 },
  acesso: 'gestor', // criar/editar conexão é ação de gestor+, igual ao restante da Fase 1

  async montarTela(caixa, servicos) {
    const titulo = document.createElement('h1');
    titulo.className = 'pagina-titulo';
    titulo.textContent = 'Conexões';
    caixa.appendChild(titulo);

    const barraAcoes = document.createElement('div');
    barraAcoes.className = 'conexoes-acoes';
    const botaoNovaCloudApi = servicos.ui.botao('Nova conexão — API Oficial', abrirModalCloudApi);
    const botaoNovaBaileys = servicos.ui.botao('Nova conexão — QR Code', abrirModalBaileys, 'secundario');
    barraAcoes.append(botaoNovaBaileys, botaoNovaCloudApi);
    caixa.appendChild(barraAcoes);

    const lista = document.createElement('div');
    lista.className = 'conexoes-lista';
    caixa.appendChild(lista);

    desenharCarregando();

    const pararDeObservar = servicos.db.observar('conexoes', conexoes => {
      desenharLista(conexoes.sort((a, b) => (a.nome || '').localeCompare(b.nome || '')));
    });

    function desenharCarregando() {
      servicos.ui.limpar(lista);
      const p = document.createElement('p');
      p.className = 'gami-explica';
      p.textContent = 'Carregando conexões…';
      lista.appendChild(p);
    }

    function desenharLista(conexoes) {
      servicos.ui.limpar(lista);

      if (!conexoes.length) {
        const vazio = document.createElement('p');
        vazio.className = 'gami-explica';
        vazio.textContent = 'Nenhuma conexão cadastrada ainda.';
        lista.appendChild(vazio);
        return;
      }

      for (const conexao of conexoes) {
        lista.appendChild(cartaoDaConexao(conexao));
      }
    }

    function cartaoDaConexao(conexao) {
      const cartao = document.createElement('div');
      cartao.className = 'card conexao-cartao';

      const cabecalho = document.createElement('div');
      cabecalho.className = 'conexao-cabecalho';
      const nome = document.createElement('strong');
      nome.textContent = conexao.nome;
      const tipo = document.createElement('span');
      tipo.className = 'badge badge--secundario';
      tipo.textContent = conexao.tipo === 'cloudapi' ? 'API Oficial' : 'QR Code (Baileys)';
      cabecalho.append(nome, tipo);
      cartao.appendChild(cabecalho);

      const status = document.createElement('p');
      status.className = 'conexao-status';
      status.textContent = rotuloDoStatus(conexao.status);
      status.dataset.status = conexao.status || 'desconhecido';
      cartao.appendChild(status);

      if (conexao.tipo === 'baileys' && conexao.status === 'aguardando_qr' && conexao.qrcode) {
        cartao.appendChild(blocoQrCode(conexao.qrcode));
      }

      if (conexao.tipo === 'cloudapi' && conexao.tokenPista) {
        const pista = document.createElement('p');
        pista.className = 'gami-explica';
        pista.textContent = `Token: ${conexao.tokenPista}`;
        cartao.appendChild(pista);
      }

      return cartao;
    }

    function blocoQrCode(qrcodeDataUrl) {
      const bloco = document.createElement('div');
      bloco.className = 'conexao-qrcode';

      const aviso = document.createElement('p');
      aviso.className = 'gami-explica';
      aviso.textContent = 'Escaneie o QR Code no WhatsApp do celular (Aparelhos conectados).';
      bloco.appendChild(aviso);

      // O worker (Cloud Run) já entrega a imagem pronta — ver
      // cloud-run/baileys-worker/src/worker.js. Nenhuma biblioteca de QR
      // roda no browser (doutrina do chassis: zero dependência de runtime na
      // Camada 1); o client só desenha o `data:` URL recebido.
      const imagem = document.createElement('img');
      imagem.className = 'conexao-qrcode-imagem';
      imagem.src = qrcodeDataUrl;
      imagem.width = 280;
      imagem.height = 280;
      imagem.alt = 'QR Code para conectar o WhatsApp';
      bloco.appendChild(imagem);

      return bloco;
    }

    async function abrirModalBaileys() {
      const form = servicos.ui.form(
        [{ nome: 'nome', rotulo: 'Nome da conexão' }],
        async dados => {
          try {
            await servicos.servidor('criarConexaoBaileys', {
              empresaId: await empresaIdAtiva(servicos),
              nome: dados.nome,
            });
            modal.fechar();
            servicos.avisar('sucesso', 'Conexão criada. O QR Code aparece em instantes.');
          } catch (err) {
            servicos.avisar('erro', err?.message || 'Não consegui criar a conexão.');
          }
        },
        'Criar conexão',
      );
      const modal = servicos.ui.modal('Nova conexão — QR Code (Baileys)', form);
    }

    async function abrirModalCloudApi() {
      const form = servicos.ui.form(
        [
          { nome: 'nome', rotulo: 'Nome da conexão' },
          { nome: 'cloudApiPhoneNumberId', rotulo: 'Phone Number ID' },
          { nome: 'cloudApiWabaId', rotulo: 'WABA ID' },
          { nome: 'cloudApiVerifyToken', rotulo: 'Verify Token (você escolhe)' },
          { nome: 'cloudApiToken', rotulo: 'Token de acesso', tipo: 'password' },
          { nome: 'cloudApiAppSecret', rotulo: 'App Secret', tipo: 'password' },
        ],
        async dados => {
          try {
            await servicos.servidor('criarConexaoCloudApi', {
              empresaId: await empresaIdAtiva(servicos),
              ...dados,
            });
            modal.fechar();
            servicos.avisar('sucesso', 'Conexão criada com sucesso.');
          } catch (err) {
            servicos.avisar('erro', err?.message || 'Não consegui criar a conexão.');
          }
        },
        'Criar conexão',
      );
      const modal = servicos.ui.modal('Nova conexão — API Oficial (Meta Cloud API)', form);
    }

    return () => pararDeObservar();
  },
};
