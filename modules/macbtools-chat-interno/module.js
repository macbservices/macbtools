// CHAT INTERNO: conversa entre membros da equipe (não é WhatsApp).
// Equivalente React: `frontend/src/pages/Chat`.

import { empresaIdAtiva } from '../_comum/empresa-ativa.js';

export default {
  id: 'macbtools-chat-interno',
  nome: 'Chat interno',
  icone: 'texto',
  menu: { grupo: '_topo', ordem: 11 },
  acesso: 'membro',

  async montarTela(caixa, servicos) {
    const titulo = document.createElement('h1');
    titulo.className = 'pagina-titulo';
    titulo.textContent = 'Chat interno';
    caixa.appendChild(titulo);

    caixa.appendChild(servicos.ui.botao('Nova conversa', abrirModalNovaConversa));

    const layout = document.createElement('div');
    layout.className = 'chat-layout';
    caixa.appendChild(layout);

    const painelLista = document.createElement('div');
    painelLista.className = 'chat-lista card';
    layout.appendChild(painelLista);

    const painelConversa = document.createElement('div');
    painelConversa.className = 'chat-conversa card';
    layout.appendChild(painelConversa);

    const estado = { chatIdAberto: null, pararDeObservarMensagens: null };
    desenharConversaVazia();

    const pararDeObservarChats = servicos.db.observar('chats', chats => {
      const meus = chats.filter(c => (c.participantes || []).includes(servicos.usuario.uid));
      desenharListaDeChats(meus.sort((a, b) => compararTempo(b.atualizadoEm) - compararTempo(a.atualizadoEm)));
    });

    function desenharListaDeChats(chats) {
      servicos.ui.limpar(painelLista);
      if (!chats.length) {
        const vazio = document.createElement('p');
        vazio.className = 'gami-explica';
        vazio.textContent = 'Nenhuma conversa ainda.';
        painelLista.appendChild(vazio);
        return;
      }
      for (const chat of chats) {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'chat-item' + (chat.id === estado.chatIdAberto ? ' chat-item--ativo' : '');
        const nome = document.createElement('strong');
        nome.textContent = chat.titulo || 'Sem título';
        item.appendChild(nome);

        const naoLidas = chat.naoLidas?.[servicos.usuario.uid] || 0;
        if (naoLidas > 0) {
          const badge = document.createElement('span');
          badge.className = 'badge';
          badge.textContent = String(naoLidas);
          item.appendChild(badge);
        }

        item.addEventListener('click', () => abrirConversa(chat.id));
        painelLista.appendChild(item);
      }
    }

    function desenharConversaVazia() {
      servicos.ui.limpar(painelConversa);
      const p = document.createElement('p');
      p.className = 'gami-explica';
      p.textContent = 'Selecione uma conversa.';
      painelConversa.appendChild(p);
    }

    function abrirConversa(chatId) {
      if (estado.pararDeObservarMensagens) estado.pararDeObservarMensagens();
      estado.chatIdAberto = chatId;
      servicos.servidor('marcarChatComoLido', { chatId }).catch(() => {});

      estado.pararDeObservarMensagens = servicos.db.observar(`chats/${chatId}/mensagens`, mensagens => {
        desenharConversa(chatId, mensagens.sort((a, b) => compararTempo(a.criadaEm) - compararTempo(b.criadaEm)));
      });
    }

    function desenharConversa(chatId, mensagens) {
      servicos.ui.limpar(painelConversa);
      const corpo = document.createElement('div');
      corpo.className = 'chat-corpo';
      corpo.setAttribute('role', 'log');

      for (const msg of mensagens) {
        const bolha = document.createElement('p');
        bolha.className = 'chat-mensagem' + (msg.remetenteId === servicos.usuario.uid ? ' chat-mensagem--eu' : '');
        bolha.textContent = msg.texto;
        corpo.appendChild(bolha);
      }
      painelConversa.appendChild(corpo);
      corpo.scrollTop = corpo.scrollHeight;

      const form = document.createElement('form');
      const campo = document.createElement('input');
      campo.className = 'input';
      campo.placeholder = 'Escreva uma mensagem…';
      const botaoEnviar = servicos.ui.botao('Enviar', null);
      botaoEnviar.type = 'submit';
      form.append(campo, botaoEnviar);
      form.addEventListener('submit', async e => {
        e.preventDefault();
        const texto = campo.value.trim();
        if (!texto) return;
        campo.value = '';
        try {
          await servicos.servidor('enviarMensagemDeChat', { chatId, texto });
        } catch (err) {
          servicos.avisar('erro', err?.message || 'Não consegui enviar.');
        }
      });
      painelConversa.appendChild(form);
    }

    async function abrirModalNovaConversa() {
      const form = servicos.ui.form(
        [
          { nome: 'titulo', rotulo: 'Título da conversa' },
          { nome: 'participantes', rotulo: 'IDs dos participantes (separados por vírgula)' },
        ],
        async dados => {
          try {
            const participantes = dados.participantes.split(',').map(s => s.trim()).filter(Boolean);
            await servicos.servidor('criarChat', {
              empresaId: await empresaIdAtiva(servicos),
              titulo: dados.titulo,
              participantes,
            });
            modal.fechar();
          } catch (err) {
            servicos.avisar('erro', err?.message || 'Não consegui criar a conversa.');
          }
        },
        'Criar conversa',
      );
      const modal = servicos.ui.modal('Nova conversa', form);
    }

    return () => {
      pararDeObservarChats();
      if (estado.pararDeObservarMensagens) estado.pararDeObservarMensagens();
    };
  },
};

function compararTempo(valor) {
  if (!valor) return 0;
  if (typeof valor.toMillis === 'function') return valor.toMillis();
  return 0;
}
