// FILAS: departamentos de atendimento + a URA (árvore de menus) de cada
// fila. Equivalente React: `frontend/src/pages/Queues`. A lógica de decisão
// da URA em si (o que fazer com cada dígito digitado) mora em
// `functions/filas/arvore-ura.js` — esta tela só edita a árvore, não decide
// nada sozinha.

import { montarArvore } from '../_comum/arvore-ura.js';
import { empresaIdAtiva } from '../_comum/empresa-ativa.js';

export default {
  id: 'macbtools-filas',
  nome: 'Filas',
  icone: 'equipe',
  menu: { grupo: '_topo', ordem: 3 },
  acesso: 'gestor',

  async montarTela(caixa, servicos) {
    const titulo = document.createElement('h1');
    titulo.className = 'pagina-titulo';
    titulo.textContent = 'Filas';
    caixa.appendChild(titulo);

    const botaoNova = servicos.ui.botao('Nova fila', abrirModalNovaFila);
    caixa.appendChild(botaoNova);

    const lista = document.createElement('div');
    lista.className = 'filas-lista';
    caixa.appendChild(lista);

    const pararDeObservar = servicos.db.observar('filas', filas => {
      desenharLista(filas.sort((a, b) => (a.nome || '').localeCompare(b.nome || '')));
    });

    function desenharLista(filas) {
      servicos.ui.limpar(lista);
      if (!filas.length) {
        const vazio = document.createElement('p');
        vazio.className = 'gami-explica';
        vazio.textContent =
          'Nenhuma fila cadastrada ainda. Sem nenhuma fila, todo atendimento cai direto, sem menu.';
        lista.appendChild(vazio);
        return;
      }
      for (const fila of filas) lista.appendChild(cartaoDaFila(fila));
    }

    function cartaoDaFila(fila) {
      const cartao = document.createElement('div');
      cartao.className = 'card fila-cartao';
      cartao.style.borderLeft = `4px solid ${fila.cor}`;

      const cabecalho = document.createElement('div');
      cabecalho.className = 'fila-cabecalho';
      const nome = document.createElement('strong');
      nome.textContent = fila.nome;
      const botaoRemover = servicos.ui.botao('Remover', () => removerFila(fila), 'secundario');
      cabecalho.append(nome, botaoRemover);
      cartao.appendChild(cabecalho);

      const botaoUra = servicos.ui.botao('Editar menu (URA)', () => abrirModalUra(fila), 'secundario');
      cartao.appendChild(botaoUra);

      return cartao;
    }

    async function removerFila(fila) {
      const confirma = await servicos.ui.confirmar(
        'Remover fila',
        `Remover "${fila.nome}"? Isso também apaga todo o menu (URA) configurado nela.`,
        'Remover',
      );
      if (!confirma) return;
      try {
        await servicos.servidor('removerFila', { filaId: fila.id });
        servicos.avisar('sucesso', 'Fila removida.');
      } catch (err) {
        servicos.avisar('erro', err?.message || 'Não consegui remover a fila.');
      }
    }

    async function abrirModalNovaFila() {
      const form = servicos.ui.form(
        [
          { nome: 'nome', rotulo: 'Nome da fila' },
          { nome: 'cor', rotulo: 'Cor (ex.: #7c3aed)' },
        ],
        async dados => {
          try {
            const empresaId = await empresaIdAtiva(servicos);
            await servicos.servidor('criarFila', { empresaId, ...dados });
            modal.fechar();
            servicos.avisar('sucesso', 'Fila criada.');
          } catch (err) {
            servicos.avisar('erro', err?.message || 'Não consegui criar a fila.');
          }
        },
        'Criar fila',
      );
      const modal = servicos.ui.modal('Nova fila', form);
    }

    // ---- Editor de URA (árvore de menus de UMA fila) --------------------

    async function abrirModalUra(fila) {
      const conteudo = document.createElement('div');
      conteudo.className = 'ura-editor';

      const arvoreEl = document.createElement('div');
      conteudo.appendChild(arvoreEl);

      const botaoAdicionar = servicos.ui.botao('Adicionar opção na raiz', () =>
        abrirModalNovaOpcao(fila, null),
      );
      conteudo.appendChild(botaoAdicionar);

      const modal = servicos.ui.modal(`Menu (URA) — ${fila.nome}`, conteudo);

      const opcoes = await servicos.db.listarOnde('opcoes-ura', 'filaId', [fila.id]);
      desenharArvore(opcoes);

      function desenharArvore(opcoesFlat) {
        servicos.ui.limpar(arvoreEl);
        const arvore = montarArvore(opcoesFlat);
        if (!arvore.length) {
          const vazio = document.createElement('p');
          vazio.className = 'gami-explica';
          vazio.textContent = 'Sem menu configurado — mensagens caem direto nesta fila.';
          arvoreEl.appendChild(vazio);
          return;
        }
        arvoreEl.appendChild(desenharNivel(arvore, opcoesFlat, fila));
      }

      function desenharNivel(nos, opcoesFlat, filaRef) {
        const ul = document.createElement('ul');
        ul.className = 'ura-nivel';
        for (const no of nos) {
          const li = document.createElement('li');
          const linha = document.createElement('div');
          linha.className = 'ura-linha';
          linha.textContent = `${no.opcao} — ${no.titulo}`;

          const botaoFilho = servicos.ui.botao('+ submenu', () => abrirModalNovaOpcao(filaRef, no.id), 'secundario');
          const botaoRemover = servicos.ui.botao('Remover', () => removerOpcao(no), 'secundario');
          linha.append(botaoFilho, botaoRemover);
          li.appendChild(linha);

          if (no.filhos.length) li.appendChild(desenharNivel(no.filhos, opcoesFlat, filaRef));
          ul.appendChild(li);
        }
        return ul;
      }

      async function removerOpcao(no) {
        const confirma = await servicos.ui.confirmar(
          'Remover opção do menu',
          `Remover "${no.titulo}"? Isso também remove os submenus dela, se houver.`,
          'Remover',
        );
        if (!confirma) return;
        try {
          await servicos.servidor('removerOpcaoDeMenu', { opcaoId: no.id });
          const opcoesAtualizadas = await servicos.db.listarOnde('opcoes-ura', 'filaId', [fila.id]);
          desenharArvore(opcoesAtualizadas);
        } catch (err) {
          servicos.avisar('erro', err?.message || 'Não consegui remover a opção.');
        }
      }

      async function abrirModalNovaOpcao(filaRef, parentId) {
        const form = servicos.ui.form(
          [
            { nome: 'opcao', rotulo: 'O que o contato digita (ex.: 1)' },
            { nome: 'titulo', rotulo: 'Título (aparece no menu)' },
            { nome: 'mensagem', rotulo: 'Mensagem final (se não tiver submenu)' },
          ],
          async dados => {
            try {
              await servicos.servidor('criarOpcaoDeMenu', {
                empresaId: filaRef.empresaId,
                filaId: filaRef.id,
                parentId,
                ...dados,
              });
              modalOpcao.fechar();
              const opcoesAtualizadas = await servicos.db.listarOnde('opcoes-ura', 'filaId', [filaRef.id]);
              desenharArvore(opcoesAtualizadas);
            } catch (err) {
              servicos.avisar('erro', err?.message || 'Não consegui criar a opção.');
            }
          },
          'Adicionar',
        );
        const modalOpcao = servicos.ui.modal('Nova opção de menu', form);
      }
    }

    return () => pararDeObservar();
  },
};
