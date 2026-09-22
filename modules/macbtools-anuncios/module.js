// ANÚNCIOS: mural interno, criado por admin, visto por toda a equipe.
// Equivalente React: `frontend/src/pages/Annoucements`.

import { empresaIdAtiva } from '../_comum/empresa-ativa.js';

// Exportada (não default) para ser testável sem DOM/jsdom.
export function ordemDePrioridade(p) {
  return { alta: 3, media: 2, baixa: 1 }[p] || 0;
}

export default {
  id: 'macbtools-anuncios',
  nome: 'Anúncios',
  icone: 'sino',
  menu: { grupo: '_rodape', ordem: 1 },
  acesso: 'membro', // qualquer um vê; só admin escreve (gerir-anuncio.js)

  async montarTela(caixa, servicos) {
    const titulo = document.createElement('h1');
    titulo.className = 'pagina-titulo';
    titulo.textContent = 'Anúncios';
    caixa.appendChild(titulo);

    if (servicos.usuario.papel === 'admin') {
      caixa.appendChild(servicos.ui.botao('Novo anúncio', abrirModalNovo));
    }

    const lista = document.createElement('div');
    caixa.appendChild(lista);

    const pararDeObservar = servicos.db.observar('anuncios', anuncios => {
      desenharLista(anuncios.sort((a, b) => ordemDePrioridade(b.prioridade) - ordemDePrioridade(a.prioridade)));
    });

    function desenharLista(anuncios) {
      servicos.ui.limpar(lista);
      if (!anuncios.length) {
        const vazio = document.createElement('p');
        vazio.className = 'gami-explica';
        vazio.textContent = 'Nenhum anúncio no momento.';
        lista.appendChild(vazio);
        return;
      }
      for (const a of anuncios) {
        const cartao = document.createElement('div');
        cartao.className = `card anuncio anuncio--${a.prioridade}`;
        const tituloAnuncio = document.createElement('strong');
        tituloAnuncio.textContent = a.titulo;
        const texto = document.createElement('p');
        texto.textContent = a.texto;
        cartao.append(tituloAnuncio, texto);

        if (servicos.usuario.papel === 'admin') {
          cartao.appendChild(servicos.ui.botao('Remover', () => removerAnuncio(a), 'secundario'));
        }
        lista.appendChild(cartao);
      }
    }

    async function removerAnuncio(a) {
      const confirma = await servicos.ui.confirmar('Remover anúncio', `Remover "${a.titulo}"?`, 'Remover');
      if (!confirma) return;
      try {
        await servicos.servidor('removerAnuncio', { anuncioId: a.id });
      } catch (err) {
        servicos.avisar('erro', err?.message || 'Não consegui remover.');
      }
    }

    async function abrirModalNovo() {
      const form = servicos.ui.form(
        [
          { nome: 'titulo', rotulo: 'Título' },
          { nome: 'texto', rotulo: 'Texto' },
          { nome: 'prioridade', rotulo: 'Prioridade (baixa, media ou alta)' },
        ],
        async dados => {
          try {
            const empresaId = await empresaIdAtiva(servicos);
            await servicos.servidor('criarAnuncio', { empresaId, ...dados });
            modal.fechar();
          } catch (err) {
            servicos.avisar('erro', err?.message || 'Não consegui criar o anúncio.');
          }
        },
        'Publicar',
      );
      const modal = servicos.ui.modal('Novo anúncio', form);
    }

    return () => pararDeObservar();
  },
};
