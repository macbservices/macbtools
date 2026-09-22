// RESPOSTAS RÁPIDAS: atalhos de texto pessoais do atendente. Equivalente
// React: `frontend/src/pages/QuickMessages`.

import { empresaIdAtiva } from '../_comum/empresa-ativa.js';

export default {
  id: 'macbtools-respostas-rapidas',
  nome: 'Respostas rápidas',
  icone: 'texto',
  menu: { grupo: '_topo', ordem: 5 },
  acesso: 'membro', // qualquer atendente cria as próprias — ver gerir-resposta-rapida.js

  async montarTela(caixa, servicos) {
    const titulo = document.createElement('h1');
    titulo.className = 'pagina-titulo';
    titulo.textContent = 'Respostas rápidas';
    caixa.appendChild(titulo);

    caixa.appendChild(servicos.ui.botao('Nova resposta rápida', abrirModalNova));

    const lista = document.createElement('div');
    lista.className = 'respostas-lista';
    caixa.appendChild(lista);

    const pararDeObservar = servicos.db.observar('respostas-rapidas', respostas => {
      desenharLista(respostas.sort((a, b) => a.atalho.localeCompare(b.atalho)));
    });

    function desenharLista(respostas) {
      servicos.ui.limpar(lista);
      if (!respostas.length) {
        const vazio = document.createElement('p');
        vazio.className = 'gami-explica';
        vazio.textContent = 'Nenhuma resposta rápida cadastrada ainda.';
        lista.appendChild(vazio);
        return;
      }
      for (const resposta of respostas) lista.appendChild(cartaoDaResposta(resposta));
    }

    function cartaoDaResposta(resposta) {
      const cartao = document.createElement('div');
      cartao.className = 'card resposta-cartao';

      const atalho = document.createElement('code');
      atalho.textContent = resposta.atalho;
      const texto = document.createElement('p');
      texto.textContent = resposta.mensagem;

      const podeRemover = resposta.usuarioId === servicos.usuario.uid || ['admin', 'gestor'].includes(servicos.usuario.papel);
      cartao.append(atalho, texto);
      if (podeRemover) {
        cartao.appendChild(servicos.ui.botao('Remover', () => removerResposta(resposta), 'secundario'));
      }
      return cartao;
    }

    async function removerResposta(resposta) {
      const confirma = await servicos.ui.confirmar('Remover resposta rápida', `Remover "${resposta.atalho}"?`, 'Remover');
      if (!confirma) return;
      try {
        await servicos.servidor('removerRespostaRapida', { respostaId: resposta.id });
      } catch (err) {
        servicos.avisar('erro', err?.message || 'Não consegui remover.');
      }
    }

    async function abrirModalNova() {
      const form = servicos.ui.form(
        [
          { nome: 'atalho', rotulo: 'Atalho (ex.: /bomdia)' },
          { nome: 'mensagem', rotulo: 'Mensagem' },
        ],
        async dados => {
          try {
            await servicos.servidor('criarRespostaRapida', {
              empresaId: await empresaIdAtiva(servicos),
              ...dados,
            });
            modal.fechar();
          } catch (err) {
            servicos.avisar('erro', err?.message || 'Não consegui criar.');
          }
        },
        'Criar',
      );
      const modal = servicos.ui.modal('Nova resposta rápida', form);
    }

    return () => pararDeObservar();
  },
};
