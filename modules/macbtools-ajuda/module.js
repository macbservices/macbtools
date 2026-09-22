// CENTRAL DE AJUDA: vídeos/links tutoriais, criados por admin. Equivalente
// React: `frontend/src/pages/Helps`.

import { empresaIdAtiva } from '../_comum/empresa-ativa.js';

export default {
  id: 'macbtools-ajuda',
  nome: 'Ajuda',
  icone: 'ajuda',
  menu: { grupo: '_rodape', ordem: 2 },
  acesso: 'membro',

  async montarTela(caixa, servicos) {
    const titulo = document.createElement('h1');
    titulo.className = 'pagina-titulo';
    titulo.textContent = 'Central de ajuda';
    caixa.appendChild(titulo);

    if (servicos.usuario.papel === 'admin') {
      caixa.appendChild(servicos.ui.botao('Novo item', abrirModalNovo));
    }

    const lista = document.createElement('div');
    caixa.appendChild(lista);

    const pararDeObservar = servicos.db.observar('ajuda', itens => desenharLista(itens));

    function desenharLista(itens) {
      servicos.ui.limpar(lista);
      if (!itens.length) {
        const vazio = document.createElement('p');
        vazio.className = 'gami-explica';
        vazio.textContent = 'Nenhum tutorial cadastrado ainda.';
        lista.appendChild(vazio);
        return;
      }
      for (const item of itens) {
        const cartao = document.createElement('div');
        cartao.className = 'card';
        const tituloItem = document.createElement('strong');
        tituloItem.textContent = item.titulo;
        const descricao = document.createElement('p');
        descricao.textContent = item.descricao;
        const link = document.createElement('a');
        link.href = item.link;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = 'Assistir / abrir';
        cartao.append(tituloItem, descricao, link);

        if (servicos.usuario.papel === 'admin') {
          cartao.appendChild(servicos.ui.botao('Remover', () => removerItem(item), 'secundario'));
        }
        lista.appendChild(cartao);
      }
    }

    async function removerItem(item) {
      const confirma = await servicos.ui.confirmar('Remover item', `Remover "${item.titulo}"?`, 'Remover');
      if (!confirma) return;
      try {
        await servicos.servidor('removerItemDeAjuda', { itemId: item.id });
      } catch (err) {
        servicos.avisar('erro', err?.message || 'Não consegui remover.');
      }
    }

    async function abrirModalNovo() {
      const form = servicos.ui.form(
        [
          { nome: 'titulo', rotulo: 'Título' },
          { nome: 'descricao', rotulo: 'Descrição' },
          { nome: 'link', rotulo: 'Link (vídeo, artigo, etc.)' },
        ],
        async dados => {
          try {
            const empresaId = await empresaIdAtiva(servicos);
            await servicos.servidor('criarItemDeAjuda', { empresaId, ...dados });
            modal.fechar();
          } catch (err) {
            servicos.avisar('erro', err?.message || 'Não consegui criar.');
          }
        },
        'Adicionar',
      );
      const modal = servicos.ui.modal('Novo item de ajuda', form);
    }

    return () => pararDeObservar();
  },
};
