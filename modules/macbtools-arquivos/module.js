// ARQUIVOS: listas de mídia reutilizáveis (catálogo pra campanhas/respostas
// rápidas). Equivalente React: `frontend/src/pages/Files`. Upload vai direto
// pro Firebase Storage (`servicos.storage.enviar`); a Cloud Function só
// registra o resultado (ver docs/decisoes.md sobre `storage.rules`
// pendente).

import { empresaIdAtiva } from '../_comum/empresa-ativa.js';

export default {
  id: 'macbtools-arquivos',
  nome: 'Arquivos',
  icone: 'documento',
  menu: { grupo: '_topo', ordem: 10 },
  acesso: 'gestor',

  async montarTela(caixa, servicos) {
    const titulo = document.createElement('h1');
    titulo.className = 'pagina-titulo';
    titulo.textContent = 'Arquivos';
    caixa.appendChild(titulo);

    caixa.appendChild(servicos.ui.botao('Nova lista', abrirModalNovaLista));

    const lista = document.createElement('div');
    caixa.appendChild(lista);

    const pararDeObservar = servicos.db.observar('arquivos', listas => desenharLista(listas));

    function desenharLista(listas) {
      servicos.ui.limpar(lista);
      if (!listas.length) {
        const vazio = document.createElement('p');
        vazio.className = 'gami-explica';
        vazio.textContent = 'Nenhuma lista de arquivos ainda.';
        lista.appendChild(vazio);
        return;
      }
      for (const l of listas) {
        const cartao = document.createElement('div');
        cartao.className = 'card';
        const nome = document.createElement('strong');
        nome.textContent = l.nome;
        const botaoEnviar = servicos.ui.botao('Enviar arquivo', () => abrirSeletorDeArquivo(l));
        const botaoRemover = servicos.ui.botao('Remover lista', () => removerLista(l), 'secundario');
        cartao.append(nome, botaoEnviar, botaoRemover);
        lista.appendChild(cartao);
      }
    }

    async function removerLista(l) {
      const confirma = await servicos.ui.confirmar('Remover lista', `Remover "${l.nome}" e todos os arquivos dela?`, 'Remover');
      if (!confirma) return;
      try {
        await servicos.servidor('removerListaDeArquivos', { listaId: l.id });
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
            await servicos.servidor('criarListaDeArquivos', { empresaId, ...dados });
            modal.fechar();
          } catch (err) {
            servicos.avisar('erro', err?.message || 'Não consegui criar a lista.');
          }
        },
        'Criar lista',
      );
      const modal = servicos.ui.modal('Nova lista de arquivos', form);
    }

    function abrirSeletorDeArquivo(l) {
      const input = document.createElement('input');
      input.type = 'file';
      input.addEventListener('change', async () => {
        const arquivo = input.files?.[0];
        if (!arquivo) return;
        try {
          const caminho = `arquivos/${l.empresaId}/${l.id}/${Date.now()}-${arquivo.name}`;
          const urlArquivo = await servicos.storage.enviar(caminho, arquivo);
          await servicos.servidor('adicionarItemNaListaDeArquivos', {
            listaId: l.id,
            nome: arquivo.name,
            urlArquivo,
            tipoMidia: arquivo.type.startsWith('image/') ? 'imagem' : 'documento',
          });
          servicos.avisar('sucesso', 'Arquivo enviado.');
        } catch (err) {
          servicos.avisar('erro', err?.message || 'Não consegui enviar o arquivo.');
        }
      });
      input.click();
    }

    return () => pararDeObservar();
  },
};
