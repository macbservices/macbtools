// TAGS: rótulos coloridos aplicados a tickets/contatos. Equivalente React:
// `frontend/src/pages/Tags`. Também são as colunas do Kanban
// (`modules/macbtools-kanban/`).

import { empresaIdAtiva } from '../_comum/empresa-ativa.js';

export default {
  id: 'macbtools-tags',
  nome: 'Tags',
  icone: 'tag',
  menu: { grupo: '_topo', ordem: 4 },
  acesso: 'gestor',

  async montarTela(caixa, servicos) {
    const titulo = document.createElement('h1');
    titulo.className = 'pagina-titulo';
    titulo.textContent = 'Tags';
    caixa.appendChild(titulo);

    caixa.appendChild(servicos.ui.botao('Nova tag', abrirModalNovaTag));

    const lista = document.createElement('div');
    lista.className = 'tags-lista';
    caixa.appendChild(lista);

    const pararDeObservar = servicos.db.observar('tags', tags => {
      desenharLista(tags.sort((a, b) => (a.nome || '').localeCompare(b.nome || '')));
    });

    function desenharLista(tags) {
      servicos.ui.limpar(lista);
      if (!tags.length) {
        const vazio = document.createElement('p');
        vazio.className = 'gami-explica';
        vazio.textContent = 'Nenhuma tag cadastrada ainda.';
        lista.appendChild(vazio);
        return;
      }
      for (const tag of tags) lista.appendChild(pilulaDaTag(tag));
    }

    function pilulaDaTag(tag) {
      const pilula = document.createElement('span');
      pilula.className = 'tag-pilula';
      pilula.style.backgroundColor = tag.cor;
      pilula.textContent = tag.nome;

      const botaoRemover = document.createElement('button');
      botaoRemover.type = 'button';
      botaoRemover.className = 'tag-pilula-remover';
      botaoRemover.setAttribute('aria-label', `Remover tag ${tag.nome}`);
      botaoRemover.textContent = '×';
      botaoRemover.addEventListener('click', () => removerTag(tag));
      pilula.appendChild(botaoRemover);

      return pilula;
    }

    async function removerTag(tag) {
      const confirma = await servicos.ui.confirmar('Remover tag', `Remover "${tag.nome}"?`, 'Remover');
      if (!confirma) return;
      try {
        await servicos.servidor('removerTag', { tagId: tag.id });
      } catch (err) {
        servicos.avisar('erro', err?.message || 'Não consegui remover a tag.');
      }
    }

    async function abrirModalNovaTag() {
      const form = servicos.ui.form(
        [
          { nome: 'nome', rotulo: 'Nome da tag' },
          { nome: 'cor', rotulo: 'Cor (ex.: #16a34a)' },
        ],
        async dados => {
          try {
            const empresaId = await empresaIdAtiva(servicos);
            await servicos.servidor('criarTag', { empresaId, ...dados });
            modal.fechar();
          } catch (err) {
            servicos.avisar('erro', err?.message || 'Não consegui criar a tag.');
          }
        },
        'Criar tag',
      );
      const modal = servicos.ui.modal('Nova tag', form);
    }

    return () => pararDeObservar();
  },
};
