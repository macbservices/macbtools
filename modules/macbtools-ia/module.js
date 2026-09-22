// IA ATENDENTE: prompts (uma "personalidade" de IA por fila) + base de
// conhecimento (informações do negócio que a IA consulta antes de
// responder). Equivalente React: `frontend/src/pages/Prompts` +
// `KnowledgeBase`, juntas aqui em abas — mesmo padrão de
// `modules/macbtools-campanhas/`.

import { empresaIdAtiva } from '../_comum/empresa-ativa.js';

export default {
  id: 'macbtools-ia',
  nome: 'IA atendente',
  icone: 'estrela',
  menu: { grupo: '_topo', ordem: 9 },
  acesso: 'gestor',

  async montarTela(caixa, servicos) {
    const titulo = document.createElement('h1');
    titulo.className = 'pagina-titulo';
    titulo.textContent = 'IA atendente';
    caixa.appendChild(titulo);

    const abas = document.createElement('div');
    abas.className = 'abas';
    const botaoAbaPrompts = servicos.ui.botao('Prompts', () => mudarAba('prompts'));
    const botaoAbaBase = servicos.ui.botao('Base de conhecimento', () => mudarAba('base'), 'secundario');
    abas.append(botaoAbaPrompts, botaoAbaBase);
    caixa.appendChild(abas);

    const conteudo = document.createElement('div');
    caixa.appendChild(conteudo);

    let promptsCache = [];
    const pararDeObservarPrompts = servicos.db.observar('prompts', prompts => {
      promptsCache = prompts;
    });

    function mudarAba(aba) {
      botaoAbaPrompts.className = aba === 'prompts' ? 'btn' : 'btn btn--secundario';
      botaoAbaBase.className = aba === 'base' ? 'btn' : 'btn btn--secundario';
      if (aba === 'prompts') desenharAbaPrompts();
      else desenharAbaBase();
    }

    // ---- Aba: Prompts -----------------------------------------------------

    let pararDeObservarPromptsLista = null;

    function desenharAbaPrompts() {
      servicos.ui.limpar(conteudo);
      conteudo.appendChild(servicos.ui.botao('Novo prompt', abrirModalNovoPrompt));
      const lista = document.createElement('div');
      conteudo.appendChild(lista);

      if (pararDeObservarPromptsLista) pararDeObservarPromptsLista();
      pararDeObservarPromptsLista = servicos.db.observar('prompts', prompts => {
        desenharListaDePrompts(lista, prompts);
      });
    }

    function desenharListaDePrompts(container, prompts) {
      servicos.ui.limpar(container);
      if (!prompts.length) {
        const vazio = document.createElement('p');
        vazio.className = 'gami-explica';
        vazio.textContent = 'Nenhum prompt cadastrado ainda — sem prompt, o atendimento é 100% humano.';
        container.appendChild(vazio);
        return;
      }
      for (const p of prompts) {
        const cartao = document.createElement('div');
        cartao.className = 'card';
        const nome = document.createElement('strong');
        nome.textContent = `${p.nome} (${p.provider})`;
        const detalhe = document.createElement('p');
        detalhe.className = 'gami-explica';
        detalhe.textContent = `Modelo: ${p.aiModel} · Chave: ${p.chavePista || '—'}`;
        const botaoTrocarChave = servicos.ui.botao('Trocar chave', () => abrirModalTrocarChave(p), 'secundario');
        const botaoRemover = servicos.ui.botao('Remover', () => removerPrompt(p), 'secundario');
        cartao.append(nome, detalhe, botaoTrocarChave, botaoRemover);
        container.appendChild(cartao);
      }
    }

    async function removerPrompt(p) {
      const confirma = await servicos.ui.confirmar('Remover prompt', `Remover "${p.nome}"?`, 'Remover');
      if (!confirma) return;
      try {
        await servicos.servidor('removerPrompt', { promptId: p.id });
      } catch (err) {
        servicos.avisar('erro', err?.message || 'Não consegui remover.');
      }
    }

    async function abrirModalNovoPrompt() {
      const form = servicos.ui.form(
        [
          { nome: 'nome', rotulo: 'Nome (ex.: Atendente Vendas)' },
          { nome: 'filaId', rotulo: 'ID da fila' },
          { nome: 'provider', rotulo: 'Provedor (openai, groq ou custom)' },
          { nome: 'apiUrl', rotulo: 'URL da API (preenchida automaticamente pra openai/groq)' },
          { nome: 'aiModel', rotulo: 'Modelo' },
          { nome: 'apiKey', rotulo: 'Chave de API', tipo: 'password' },
          { nome: 'promptSistema', rotulo: 'Instruções pra IA (prompt do sistema)' },
        ],
        async dados => {
          try {
            const empresaId = await empresaIdAtiva(servicos);
            await servicos.servidor('criarPrompt', { empresaId, ...dados });
            modal.fechar();
            servicos.avisar('sucesso', 'Prompt criado.');
          } catch (err) {
            servicos.avisar('erro', err?.message || 'Não consegui criar o prompt.');
          }
        },
        'Criar prompt',
      );
      const modal = servicos.ui.modal('Novo prompt', form);
    }

    async function abrirModalTrocarChave(p) {
      const form = servicos.ui.form(
        [{ nome: 'apiKey', rotulo: 'Nova chave de API', tipo: 'password' }],
        async dados => {
          try {
            await servicos.servidor('atualizarChaveDoPrompt', { promptId: p.id, apiKey: dados.apiKey });
            modal.fechar();
            servicos.avisar('sucesso', 'Chave atualizada — já vale na próxima mensagem.');
          } catch (err) {
            servicos.avisar('erro', err?.message || 'Não consegui trocar a chave.');
          }
        },
        'Trocar chave',
      );
      const modal = servicos.ui.modal(`Trocar chave — ${p.nome}`, form);
    }

    // ---- Aba: Base de conhecimento -----------------------------------------

    let pararDeObservarBase = null;

    function desenharAbaBase() {
      servicos.ui.limpar(conteudo);

      if (!promptsCache.length) {
        const aviso = document.createElement('p');
        aviso.className = 'gami-explica';
        aviso.textContent = 'Cadastre um prompt antes de adicionar informações à base de conhecimento.';
        conteudo.appendChild(aviso);
        return;
      }

      conteudo.appendChild(servicos.ui.botao('Adicionar informação', abrirModalNovoItem));
      const lista = document.createElement('div');
      conteudo.appendChild(lista);

      if (pararDeObservarBase) pararDeObservarBase();
      pararDeObservarBase = servicos.db.observar('base-de-conhecimento', itens => {
        desenharListaDeItens(lista, itens);
      });
    }

    function desenharListaDeItens(container, itens) {
      servicos.ui.limpar(container);
      if (!itens.length) {
        const vazio = document.createElement('p');
        vazio.className = 'gami-explica';
        vazio.textContent = 'Nenhuma informação cadastrada ainda.';
        container.appendChild(vazio);
        return;
      }
      for (const item of itens) {
        const cartao = document.createElement('div');
        cartao.className = 'card';
        const tituloItem = document.createElement('strong');
        tituloItem.textContent = item.titulo;
        const conteudoItem = document.createElement('p');
        conteudoItem.textContent = item.conteudo;
        const botaoRemover = servicos.ui.botao('Remover', () => removerItem(item), 'secundario');
        cartao.append(tituloItem, conteudoItem, botaoRemover);
        container.appendChild(cartao);
      }
    }

    async function removerItem(item) {
      const confirma = await servicos.ui.confirmar('Remover informação', `Remover "${item.titulo}"?`, 'Remover');
      if (!confirma) return;
      try {
        await servicos.servidor('removerItemDeConhecimento', { itemId: item.id });
      } catch (err) {
        servicos.avisar('erro', err?.message || 'Não consegui remover.');
      }
    }

    async function abrirModalNovoItem() {
      const form = servicos.ui.form(
        [
          { nome: 'promptId', rotulo: `ID do prompt (${promptsCache.map(p => `${p.nome}: ${p.id}`).join(' | ')})` },
          { nome: 'titulo', rotulo: 'Título curto (ex.: Horário de funcionamento)' },
          { nome: 'conteudo', rotulo: 'Informação completa' },
        ],
        async dados => {
          try {
            const empresaId = await empresaIdAtiva(servicos);
            await servicos.servidor('criarItemDeConhecimento', { empresaId, ...dados });
            modal.fechar();
          } catch (err) {
            servicos.avisar('erro', err?.message || 'Não consegui adicionar.');
          }
        },
        'Adicionar',
      );
      const modal = servicos.ui.modal('Nova informação', form);
    }

    mudarAba('prompts');

    return () => {
      pararDeObservarPrompts();
      if (pararDeObservarPromptsLista) pararDeObservarPromptsLista();
      if (pararDeObservarBase) pararDeObservarBase();
    };
  },
};
