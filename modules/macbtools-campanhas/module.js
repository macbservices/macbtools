// CAMPANHAS: disparo em massa pra uma lista de contatos. Equivalente React:
// `frontend/src/pages/Campaigns` + `ContactLists` + `CampaignReport`, juntas
// numa tela só (duas abas) — o disparo de verdade roda sozinho no servidor
// (functions/campanhas/despachar-campanhas.js, a cada minuto).
//
// Dois tipos de disparo (achado comparando com o painel de produção legado,
// ver docs/decisoes.md): "texto livre" só alcança quem já falou com a gente
// nas últimas 24h; "modelo aprovado" usa um template já aprovado pela Meta e
// alcança qualquer contato da lista, mesmo quem nunca escreveu antes — é o
// que toda campanha de verdade precisa. Quando o modelo escolhido tem
// cabeçalho de imagem, a Meta REJEITA o envio inteiro sem o parâmetro de
// imagem — por isso o campo de anexo só aparece (e só é obrigatório) quando
// o modelo escolhido exige.
//
// Limitação atual (ver docs/decisoes.md): só dispara em conexões "API
// Oficial". Importação de contatos é colar linha a linha (sem parser de CSV
// nem upload de arquivo — zero dependência de runtime na Camada 1; um
// parser de CSV de verdade, com aspas/escapes, é biblioteca ou muita linha
// de código pra uma tela que ainda não tem usuário real testando).

import { empresaIdAtiva } from '../_comum/empresa-ativa.js';

function parsearLinhas(texto) {
  return texto
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean)
    .map(linha => {
      const [nome, numero] = linha.split(',').map(s => s.trim());
      return numero ? { nome: nome || '', numero } : { nome: '', numero: nome };
    });
}

export default {
  id: 'macbtools-campanhas',
  nome: 'Campanhas',
  icone: 'externo',
  menu: { grupo: '_topo', ordem: 8 },
  acesso: 'gestor',

  async montarTela(caixa, servicos) {
    const titulo = document.createElement('h1');
    titulo.className = 'pagina-titulo';
    titulo.textContent = 'Campanhas';
    caixa.appendChild(titulo);

    const abas = document.createElement('div');
    abas.className = 'abas';
    const botaoAbaCampanhas = servicos.ui.botao('Campanhas', () => mudarAba('campanhas'));
    const botaoAbaListas = servicos.ui.botao('Listas de contatos', () => mudarAba('listas'), 'secundario');
    abas.append(botaoAbaCampanhas, botaoAbaListas);
    caixa.appendChild(abas);

    const conteudo = document.createElement('div');
    caixa.appendChild(conteudo);

    let listasCache = [];
    const pararDeObservarListas = servicos.db.observar('listas-de-contatos', listas => {
      listasCache = listas;
    });

    let conexoesCache = [];
    const pararDeObservarConexoes = servicos.db.observar('conexoes', conexoes => {
      conexoesCache = conexoes;
    });

    function mudarAba(aba) {
      botaoAbaCampanhas.className = aba === 'campanhas' ? 'btn' : 'btn btn--secundario';
      botaoAbaListas.className = aba === 'listas' ? 'btn' : 'btn btn--secundario';
      if (aba === 'campanhas') desenharAbaCampanhas();
      else desenharAbaListas();
    }

    // ---- Aba: Campanhas -------------------------------------------------

    let pararDeObservarCampanhas = null;

    function desenharAbaCampanhas() {
      servicos.ui.limpar(conteudo);
      conteudo.appendChild(servicos.ui.botao('Nova campanha', abrirModalNovaCampanha));
      const lista = document.createElement('div');
      conteudo.appendChild(lista);

      if (pararDeObservarCampanhas) pararDeObservarCampanhas();
      pararDeObservarCampanhas = servicos.db.observar('campanhas', campanhas => {
        desenharListaDeCampanhas(lista, campanhas.sort((a, b) => (b.criadaEm ? 1 : 0)));
      });
    }

    function desenharListaDeCampanhas(container, campanhas) {
      servicos.ui.limpar(container);
      if (!campanhas.length) {
        const vazio = document.createElement('p');
        vazio.className = 'gami-explica';
        vazio.textContent = 'Nenhuma campanha criada ainda.';
        container.appendChild(vazio);
        return;
      }
      const t = servicos.ui.tabela(
        ['Nome', 'Status', 'Progresso'],
        campanhas.map(c => ({
          Nome: c.nome,
          Status: rotuloStatus(c.status),
          Progresso: `${c.enviosResolvidos || 0} / ${c.totalDeEnvios || 0}`,
        })),
      );
      container.appendChild(t);

      const linhas = t.querySelectorAll('tbody tr');
      campanhas.forEach((c, i) => {
        if (!['programada', 'em_andamento'].includes(c.status)) return;
        const ultimaCelula = linhas[i].lastElementChild;
        ultimaCelula.appendChild(servicos.ui.botao('Cancelar', () => cancelarCampanha(c), 'secundario'));
      });
    }

    async function cancelarCampanha(campanha) {
      const confirma = await servicos.ui.confirmar('Cancelar campanha', `Cancelar "${campanha.nome}"?`, 'Cancelar campanha');
      if (!confirma) return;
      try {
        await servicos.servidor('cancelarCampanha', { campanhaId: campanha.id });
      } catch (err) {
        servicos.avisar('erro', err?.message || 'Não consegui cancelar.');
      }
    }

    // Formulário genérico (`servicos.ui.form`) não dá conta daqui: precisa de
    // <select> (conexão/lista/modelo), campos que aparecem/somem conforme o
    // tipo de disparo escolhido, e upload de imagem — por isso o DOM é
    // montado à mão, igual o modal de Modelos de mensagem em
    // macbtools-conexoes/module.js.
    async function abrirModalNovaCampanha() {
      if (!listasCache.length) {
        servicos.avisar('erro', 'Cadastre uma lista de contatos antes de criar uma campanha.');
        return;
      }
      // `conexoesPermitidas` é do próprio usuário logado (servicos.usuario é
      // o doc de usuarios/{uid} carregado na sessão) — null/ausente significa
      // "todas as da empresa" (padrão), o mesmo opt-in do saldo/cota. Isto é
      // só a tela: o servidor confere de novo em criarCampanha
      // (conexaoPermitida, gerir-campanha.js) — esconder aqui evita a pessoa
      // escolher e só descobrir que não pode no aviso de erro do envio.
      const permitidas = servicos.usuario.conexoesPermitidas;
      const conexoesCloudApi = conexoesCache
        .filter(c => c.tipo === 'cloudapi')
        .filter(c => permitidas == null || permitidas.includes(c.id));
      if (!conexoesCloudApi.length) {
        servicos.avisar(
          'erro',
          permitidas == null
            ? 'Cadastre uma conexão API Oficial antes de criar uma campanha.'
            : 'Você não tem nenhuma conexão liberada pra disparar campanha. Peça para um administrador liberar em Equipe.',
        );
        return;
      }

      const form = document.createElement('form');

      const campoNome = servicos.ui.campo('Nome da campanha');
      form.appendChild(campoNome.wrapper);

      const campoConexao = criarSelect(
        'Conexão (API Oficial)',
        conexoesCloudApi.map(c => ({ valor: c.id, rotulo: c.nome })),
      );
      form.appendChild(campoConexao.wrapper);

      const campoLista = criarSelect(
        'Lista de contatos',
        listasCache.map(l => ({ valor: l.id, rotulo: l.nome })),
      );
      form.appendChild(campoLista.wrapper);

      const campoTipoDisparo = criarSelect('Tipo de disparo', [
        { valor: 'texto', rotulo: 'Texto livre (só quem já falou com você antes)' },
        { valor: 'modelo', rotulo: 'Modelo aprovado pela Meta (inicia conversa com quem nunca falou antes)' },
      ]);
      form.appendChild(campoTipoDisparo.wrapper);

      const blocoTexto = document.createElement('div');
      const campoMensagem = criarCampoTextarea('Mensagem');
      blocoTexto.appendChild(campoMensagem.wrapper);
      const dicaVariaveis = document.createElement('p');
      dicaVariaveis.className = 'gami-explica';
      dicaVariaveis.textContent = 'Pode usar {nome} e {numero} pra personalizar a mensagem por contato.';
      blocoTexto.appendChild(dicaVariaveis);
      form.appendChild(blocoTexto);

      const blocoModelo = document.createElement('div');
      blocoModelo.hidden = true;
      const campoModelo = criarSelect('Modelo aprovado', [
        { valor: '', rotulo: 'Escolha a conexão acima pra carregar os modelos' },
      ]);
      blocoModelo.appendChild(campoModelo.wrapper);
      const avisoImagem = document.createElement('p');
      avisoImagem.className = 'gami-explica';
      avisoImagem.hidden = true;
      avisoImagem.textContent =
        'Esse modelo exige uma imagem no cabeçalho — anexe abaixo, ou a Meta rejeita o envio.';
      blocoModelo.appendChild(avisoImagem);
      const campoImagem = document.createElement('input');
      campoImagem.className = 'input';
      campoImagem.type = 'file';
      campoImagem.accept = 'image/*';
      campoImagem.hidden = true;
      blocoModelo.appendChild(campoImagem);
      const blocoVariaveis = document.createElement('div');
      blocoModelo.appendChild(blocoVariaveis);
      form.appendChild(blocoModelo);

      const campoData = servicos.ui.campo('Disparar em', 'datetime-local');
      form.appendChild(campoData.wrapper);

      form.appendChild(servicos.ui.botao('Criar campanha', null));

      let modelosDaConexao = [];

      function atualizarVisibilidade() {
        const ehModelo = campoTipoDisparo.select.value === 'modelo';
        blocoTexto.hidden = ehModelo;
        blocoModelo.hidden = !ehModelo;
        if (ehModelo && !modelosDaConexao.length) carregarModelosDaConexaoSelecionada();
      }

      async function carregarModelosDaConexaoSelecionada() {
        modelosDaConexao = [];
        avisoImagem.hidden = true;
        campoImagem.hidden = true;
        campoImagem.required = false;
        servicos.ui.limpar(campoModelo.select);

        const conexaoId = campoConexao.select.value;
        if (!conexaoId) return;
        campoModelo.select.appendChild(new Option('Carregando modelos…', ''));
        try {
          const { modelos } = await servicos.servidor('listarModelosDeMensagem', { conexaoId });
          modelosDaConexao = modelos.filter(m => m.status === 'APPROVED');
          servicos.ui.limpar(campoModelo.select);
          if (!modelosDaConexao.length) {
            campoModelo.select.appendChild(new Option('Nenhum modelo aprovado encontrado', ''));
            return;
          }
          campoModelo.select.appendChild(new Option('Selecione…', ''));
          for (const m of modelosDaConexao) {
            campoModelo.select.appendChild(new Option(`${m.name} (${m.language})`, `${m.name}|${m.language}`));
          }
        } catch (err) {
          servicos.ui.limpar(campoModelo.select);
          campoModelo.select.appendChild(new Option('Não consegui carregar', ''));
          servicos.avisar('erro', err?.message || 'Não consegui consultar os modelos na Meta.');
        }
      }

      let camposDeVariavel = [];

      function atualizarModeloEscolhido() {
        const [nome, idioma] = (campoModelo.select.value || '').split('|');
        const modelo = modelosDaConexao.find(m => m.name === nome && m.language === idioma);

        const exigeImagem = !!modelo && (modelo.components || []).some(c => c.type === 'HEADER' && c.format === 'IMAGE');
        avisoImagem.hidden = !exigeImagem;
        campoImagem.hidden = !exigeImagem;
        campoImagem.required = exigeImagem;

        servicos.ui.limpar(blocoVariaveis);
        camposDeVariavel = [];
        const corpo = modelo && (modelo.components || []).find(c => c.type === 'BODY');
        const quantidade = corpo?.text ? new Set(corpo.text.match(/\{\{\d+\}\}/g) || []).size : 0;
        if (quantidade) {
          const explica = document.createElement('p');
          explica.className = 'gami-explica';
          explica.textContent = `Esse modelo tem ${quantidade} variável(is) no corpo — preencha um valor pra cada uma. Pode usar {nome} e {numero} pra personalizar por contato.`;
          blocoVariaveis.appendChild(explica);
          for (let i = 1; i <= quantidade; i += 1) {
            const campo = servicos.ui.campo(`Variável {{${i}}}`);
            blocoVariaveis.appendChild(campo.wrapper);
            camposDeVariavel.push(campo.input);
          }
        }
      }

      campoTipoDisparo.select.addEventListener('change', atualizarVisibilidade);
      campoConexao.select.addEventListener('change', () => {
        if (campoTipoDisparo.select.value === 'modelo') carregarModelosDaConexaoSelecionada();
      });
      campoModelo.select.addEventListener('change', atualizarModeloEscolhido);
      atualizarVisibilidade();

      form.addEventListener('submit', async e => {
        e.preventDefault();
        const tipoDisparo = campoTipoDisparo.select.value;
        const [templateName, templateLanguage] = (campoModelo.select.value || '').split('|');

        let imagemBase64;
        let imagemMimeType;
        if (tipoDisparo === 'modelo' && campoImagem.files[0]) {
          const arquivo = campoImagem.files[0];
          imagemMimeType = arquivo.type;
          imagemBase64 = await lerArquivoComoBase64(arquivo);
        }

        try {
          await servicos.servidor('criarCampanha', {
            empresaId: await empresaIdAtiva(servicos),
            conexaoId: campoConexao.select.value,
            listaId: campoLista.select.value,
            nome: campoNome.input.value,
            tipoDisparo,
            mensagem: tipoDisparo === 'texto' ? campoMensagem.textarea.value : undefined,
            templateName: tipoDisparo === 'modelo' ? templateName : undefined,
            templateLanguage: tipoDisparo === 'modelo' ? templateLanguage : undefined,
            templateBodyParams: tipoDisparo === 'modelo' ? camposDeVariavel.map(i => i.value) : undefined,
            imagemBase64,
            imagemMimeType,
            programadaPara: new Date(campoData.input.value).getTime(),
          });
          modal.fechar();
          servicos.avisar('ok', 'Campanha criada.');
        } catch (err) {
          servicos.avisar('erro', err?.message || 'Não consegui criar a campanha.');
        }
      });

      const modal = servicos.ui.modal('Nova campanha', form);
    }

    // ---- Aba: Listas de contatos -----------------------------------------

    function desenharAbaListas() {
      servicos.ui.limpar(conteudo);
      conteudo.appendChild(servicos.ui.botao('Nova lista', abrirModalNovaLista));
      const lista = document.createElement('div');
      conteudo.appendChild(lista);
      desenharListaDeListas(lista, listasCache);
    }

    function desenharListaDeListas(container, listas) {
      servicos.ui.limpar(container);
      if (!listas.length) {
        const vazio = document.createElement('p');
        vazio.className = 'gami-explica';
        vazio.textContent = 'Nenhuma lista de contatos ainda.';
        container.appendChild(vazio);
        return;
      }
      for (const l of listas) {
        const cartao = document.createElement('div');
        cartao.className = 'card';
        const nome = document.createElement('strong');
        nome.textContent = `${l.nome} (${l.totalDeItens || 0} contatos)`;
        const botaoImportar = servicos.ui.botao('Importar contatos', () => abrirModalImportar(l), 'secundario');
        const botaoRemover = servicos.ui.botao('Remover', () => removerLista(l), 'secundario');
        cartao.append(nome, botaoImportar, botaoRemover);
        container.appendChild(cartao);
      }
    }

    async function removerLista(l) {
      const confirma = await servicos.ui.confirmar('Remover lista', `Remover "${l.nome}" e todos os contatos dela?`, 'Remover');
      if (!confirma) return;
      try {
        await servicos.servidor('removerListaDeContatos', { listaId: l.id });
      } catch (err) {
        servicos.avisar('erro', err?.message || 'Não consegui remover.');
      }
    }

    async function abrirModalNovaLista() {
      const form = servicos.ui.form(
        [{ nome: 'nome', rotulo: 'Nome da lista' }],
        async dados => {
          try {
            const empresaId = await empresaIdAtiva(servicos);
            await servicos.servidor('criarListaDeContatos', { empresaId, ...dados });
            modal.fechar();
          } catch (err) {
            servicos.avisar('erro', err?.message || 'Não consegui criar a lista.');
          }
        },
        'Criar lista',
      );
      const modal = servicos.ui.modal('Nova lista de contatos', form);
    }

    async function abrirModalImportar(l) {
      const conteudoModal = document.createElement('div');
      const explica = document.createElement('p');
      explica.className = 'gami-explica';
      explica.textContent = 'Uma linha por contato: "Nome, número" ou só o número.';
      conteudoModal.appendChild(explica);

      const area = document.createElement('textarea');
      area.className = 'input';
      area.rows = 8;
      area.placeholder = 'Maria, 5511999999999\n5511988888888';
      conteudoModal.appendChild(area);

      const botao = servicos.ui.botao('Importar', async () => {
        const contatos = parsearLinhas(area.value);
        try {
          const resultado = await servicos.servidor('importarContatosNaLista', { listaId: l.id, contatos });
          servicos.avisar('ok', `${resultado.importados} importados, ${resultado.descartados} descartados.`);
          modal.fechar();
        } catch (err) {
          servicos.avisar('erro', err?.message || 'Não consegui importar.');
        }
      });
      conteudoModal.appendChild(botao);

      const modal = servicos.ui.modal(`Importar contatos — ${l.nome}`, conteudoModal);
    }

    mudarAba('campanhas');

    return () => {
      pararDeObservarListas();
      pararDeObservarConexoes();
      if (pararDeObservarCampanhas) pararDeObservarCampanhas();
    };
  },
};

function criarSelect(rotulo, opcoes) {
  const wrapper = document.createElement('div');
  wrapper.className = 'campo';
  const label = document.createElement('label');
  label.textContent = rotulo;
  const select = document.createElement('select');
  select.className = 'input';
  for (const o of opcoes) select.appendChild(new Option(o.rotulo, o.valor));
  wrapper.append(label, select);
  return { wrapper, select };
}

function criarCampoTextarea(rotulo) {
  const wrapper = document.createElement('div');
  wrapper.className = 'campo';
  const label = document.createElement('label');
  label.textContent = rotulo;
  const textarea = document.createElement('textarea');
  textarea.className = 'input';
  textarea.rows = 4;
  wrapper.append(label, textarea);
  return { wrapper, textarea };
}

// Base64 é o formato que dá pra mandar dentro de um `onCall` normal (JSON) —
// sem isso precisaria de um endpoint HTTP à parte só pra multipart/form-data.
function lerArquivoComoBase64(arquivo) {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(String(leitor.result).split(',')[1]);
    leitor.onerror = () => reject(leitor.error);
    leitor.readAsDataURL(arquivo);
  });
}

function rotuloStatus(status) {
  const rotulos = {
    programada: 'Programada',
    em_andamento: 'Em andamento',
    cancelada: 'Cancelada',
    finalizada: 'Finalizada',
  };
  return rotulos[status] || status;
}

export { parsearLinhas };
