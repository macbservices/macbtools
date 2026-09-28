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

// Status de um MODELO de mensagem (diferente do status da conexão acima) —
// quem decide é a Meta, não este código (ver functions/whatsapp-cloud/
// gerir-modelo.js).
export function rotuloDoStatusDeModelo(status) {
  const rotulos = { APPROVED: 'Aprovado', PENDING: 'Em análise pela Meta', REJECTED: 'Rejeitado' };
  return rotulos[status] || status || 'Desconhecido';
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

      if (conexao.tipo === 'cloudapi') {
        cartao.appendChild(
          servicos.ui.botao('Modelos de mensagem', () => abrirModalModelos(conexao), 'secundario'),
        );
      }

      cartao.appendChild(
        servicos.ui.botao('Remover', () => removerConexao(conexao), 'secundario'),
      );

      return cartao;
    }

    async function removerConexao(conexao) {
      const confirma = await servicos.ui.confirmar(
        'Remover conexão',
        `Remover "${conexao.nome}"? Isso desconecta o WhatsApp e apaga o token guardado — não dá pra desfazer.`,
        'Remover',
      );
      if (!confirma) return;
      try {
        await servicos.servidor('removerConexao', { conexaoId: conexao.id });
        servicos.avisar('ok', 'Conexão removida.');
      } catch (err) {
        servicos.avisar('erro', err?.message || 'Não consegui remover a conexão.');
      }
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
            servicos.avisar('ok', 'Conexão criada. O QR Code aparece em instantes.');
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
            servicos.avisar('ok', 'Conexão criada com sucesso.');
          } catch (err) {
            servicos.avisar('erro', err?.message || 'Não consegui criar a conexão.');
          }
        },
        'Criar conexão',
      );
      const modal = servicos.ui.modal('Nova conexão — API Oficial (Meta Cloud API)', form);
    }

    async function abrirModalModelos(conexao) {
      const conteudo = document.createElement('div');

      const explica = document.createElement('p');
      explica.className = 'gami-explica';
      explica.textContent =
        'Modelos são obrigatórios pra iniciar conversa fora da janela de 24h (ex.: campanha). ' +
        'Ao criar, o modelo é enviado de verdade pra aprovação da Meta — a revisão pode levar minutos ou horas.';
      conteudo.appendChild(explica);

      const listaModelos = document.createElement('div');
      conteudo.appendChild(listaModelos);

      const separador = document.createElement('hr');
      conteudo.appendChild(separador);

      const tituloNovo = document.createElement('h4');
      tituloNovo.textContent = 'Novo modelo';
      conteudo.appendChild(tituloNovo);

      const form = servicos.ui.form(
        [
          { nome: 'nome', rotulo: 'Nome (ex.: confirmacao_pedido)' },
          { nome: 'idioma', rotulo: 'Idioma (ex.: pt_BR)' },
          { nome: 'corpo', rotulo: 'Corpo (use {{1}}, {{2}}... pra variáveis)' },
          {
            nome: 'exemplo',
            rotulo: 'Exemplo de preenchimento das variáveis, separado por vírgula (ex.: Maria, 12345) — a Meta exige se o corpo usa {{1}}, {{2}}...',
          },
        ],
        async dados => {
          try {
            const exemplo = dados.exemplo
              ? dados.exemplo.split(',').map(v => v.trim()).filter(Boolean)
              : [];
            await servicos.servidor('criarModeloDeMensagem', {
              conexaoId: conexao.id,
              nome: dados.nome,
              idioma: dados.idioma,
              categoria: selCategoria.value,
              corpo: dados.corpo,
              exemplo,
            });
            servicos.avisar('ok', 'Modelo enviado pra aprovação da Meta.');
            form.reset();
            await carregarModelos();
          } catch (err) {
            servicos.avisar('erro', err?.message || 'Não consegui enviar o modelo pra Meta.');
          }
        },
        'Enviar pra aprovação da Meta',
      );

      // A categoria decide como a Meta cobra e modera o modelo — escolha,
      // não texto livre, pra ninguém digitar errado e a Meta rejeitar sem
      // dizer por quê. As três são as únicas que a Meta aceita (ver
      // CATEGORIAS_VALIDAS em functions/whatsapp-cloud/gerir-modelo.js).
      const CATEGORIAS = [
        {
          valor: 'MARKETING',
          rotulo: 'Marketing',
          explica: 'Promoção, novidade, campanha — qualquer coisa que não seja puramente informativa. É a mais cara e a única que a Meta deixa a pessoa se descadastrar.',
        },
        {
          valor: 'UTILITY',
          rotulo: 'Utilitário',
          explica: 'Atualização de algo que a pessoa já pediu ou já tem com você: confirmação de pedido, aviso de entrega, lembrete de cobrança.',
        },
        {
          valor: 'AUTHENTICATION',
          rotulo: 'Autenticação',
          explica: 'Só código de verificação (OTP) — formato fixo, a Meta não aceita texto livre nessa categoria.',
        },
      ];
      const wCategoria = document.createElement('div');
      wCategoria.className = 'campo';
      const lblCategoria = document.createElement('label');
      lblCategoria.textContent = 'Categoria';
      const selCategoria = document.createElement('select');
      selCategoria.className = 'input';
      for (const c of CATEGORIAS) {
        const o = document.createElement('option');
        o.value = c.valor;
        o.textContent = `${c.rotulo} — ${c.explica}`;
        selCategoria.appendChild(o);
      }
      wCategoria.append(lblCategoria, selCategoria);
      // Logo depois de "Idioma" (2º campo do form), antes do corpo — mesma
      // ordem que a Meta pede na tela dela.
      form.insertBefore(wCategoria, form.children[2]);

      conteudo.appendChild(form);

      servicos.ui.modal(`Modelos de mensagem — ${conexao.nome}`, conteudo);

      async function carregarModelos() {
        servicos.ui.limpar(listaModelos);
        const carregando = document.createElement('p');
        carregando.className = 'gami-explica';
        carregando.textContent = 'Consultando modelos na Meta…';
        listaModelos.appendChild(carregando);

        try {
          const { modelos } = await servicos.servidor('listarModelosDeMensagem', { conexaoId: conexao.id });
          servicos.ui.limpar(listaModelos);
          if (!modelos.length) {
            const vazio = document.createElement('p');
            vazio.className = 'gami-explica';
            vazio.textContent = 'Nenhum modelo cadastrado ainda nesta conexão.';
            listaModelos.appendChild(vazio);
            return;
          }
          for (const modelo of modelos) {
            const linha = document.createElement('div');
            linha.className = 'card';
            const nome = document.createElement('strong');
            nome.textContent = modelo.name;
            const status = document.createElement('span');
            status.className = 'badge badge--secundario';
            status.textContent = rotuloDoStatusDeModelo(modelo.status);
            linha.append(nome, ' — ', status);
            if (modelo.status === 'REJECTED' && modelo.rejected_reason) {
              const motivo = document.createElement('p');
              motivo.className = 'gami-explica';
              motivo.textContent = `Motivo: ${modelo.rejected_reason}`;
              linha.appendChild(motivo);
            }
            listaModelos.appendChild(linha);
          }
        } catch (err) {
          servicos.ui.limpar(listaModelos);
          servicos.avisar('erro', err?.message || 'Não consegui consultar os modelos na Meta.');
        }
      }

      await carregarModelos();
    }

    return () => pararDeObservar();
  },
};
