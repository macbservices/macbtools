// ATENDIMENTO: a tela principal do MacbTools — lista de tickets (conversas
// de WhatsApp) à esquerda, a conversa aberta à direita. Fase 1 do plano de
// migração (docs/decisoes.md): cobre só o canal "API Oficial" (Cloud API) —
// Baileys entra na Fase 2, quando o worker Cloud Run existir.
//
// Equivalente React: `frontend/src/pages/TicketResponsiveContainer` +
// `components/Ticket*` (lista + chat), reescrito aqui em JS vanilla sobre o
// contrato de módulo do crm-base-premium (id/nome/icone/menu/acesso/
// montarTela) — ver docs/decisoes.md, item 6.
//
// Tempo real via `servicos.db.observar(...)` (que embrulha `onSnapshot` do
// Firebase) no lugar do Socket.IO atual — decisão 2 em docs/decisoes.md.

const STATUS_ABERTOS = ['pendente', 'aberto'];

export default {
  id: 'macbtools-atendimento',
  nome: 'Atendimento',
  icone: 'texto',
  menu: { grupo: '_topo', ordem: 1 },
  acesso: 'membro',

  async montarTela(caixa, servicos) {
    const titulo = document.createElement('h1');
    titulo.className = 'pagina-titulo';
    titulo.textContent = 'Atendimento';
    caixa.appendChild(titulo);

    const layout = document.createElement('div');
    layout.className = 'atendimento-layout';
    caixa.appendChild(layout);

    const painelLista = document.createElement('div');
    painelLista.className = 'atendimento-lista card';
    painelLista.setAttribute('aria-label', 'Lista de conversas');
    layout.appendChild(painelLista);

    const painelConversa = document.createElement('div');
    painelConversa.className = 'atendimento-conversa card';
    painelConversa.setAttribute('aria-label', 'Conversa selecionada');
    layout.appendChild(painelConversa);

    // Estado local da tela: qual ticket está aberto, e os últimos dados
    // recebidos das duas observações (para redesenhar sem esperar o próximo
    // evento do Firestore quando a pessoa clica noutro ticket).
    const estado = {
      ticketIdAberto: null,
      tickets: [],
      contatosPorId: new Map(),
      pararDeObservarMensagens: null,
    };

    desenharCarregandoLista();

    // ---- Observação em tempo real dos tickets --------------------------
    //
    // `servicos.db.observar` olha a coleção inteira (`dados/app/tickets`),
    // e a regra do Firestore já devolve só os documentos da empresa de quem
    // está logado — o filtro de "abertos" é feito aqui, no client, porque é
    // só ordenação de tela, não segurança (a trava real já aconteceu na
    // regra). Ver firestore.rules.fragment.
    const pararDeObservarTickets = servicos.db.observar('tickets', async lista => {
      estado.tickets = lista
        .filter(t => STATUS_ABERTOS.includes(t.status))
        .sort((a, b) => compararTempo(b.atualizadoEm) - compararTempo(a.atualizadoEm));

      await carregarContatosFaltantes(estado.tickets);
      desenharLista();

      // Se o ticket aberto sumiu da lista (foi fechado/transferido em outra
      // tela), fecha a conversa em vez de deixar a tela mostrando um ticket
      // que não existe mais nesta visão.
      if (estado.ticketIdAberto && !estado.tickets.some(t => t.id === estado.ticketIdAberto)) {
        abrirConversa(null);
      }
    });

    // ---------------------------------------------------------------------

    async function carregarContatosFaltantes(tickets) {
      const faltando = tickets
        .map(t => t.contatoId)
        .filter(id => id && !estado.contatosPorId.has(id));
      if (!faltando.length) return;

      await Promise.all(
        faltando.map(async id => {
          const contato = await servicos.db.ler('contatos', id);
          if (contato) estado.contatosPorId.set(id, contato);
        }),
      );
    }

    function desenharCarregandoLista() {
      servicos.ui.limpar(painelLista);
      const p = document.createElement('p');
      p.className = 'gami-explica';
      p.textContent = 'Carregando conversas…';
      painelLista.appendChild(p);
    }

    function desenharLista() {
      servicos.ui.limpar(painelLista);

      if (!estado.tickets.length) {
        const vazio = document.createElement('p');
        vazio.className = 'gami-explica';
        vazio.textContent = 'Nenhuma conversa em aberto no momento.';
        painelLista.appendChild(vazio);
        return;
      }

      const lista = document.createElement('ul');
      lista.className = 'atendimento-tickets';
      for (const ticket of estado.tickets) {
        const contato = estado.contatosPorId.get(ticket.contatoId);
        const item = document.createElement('li');

        const botao = document.createElement('button');
        botao.type = 'button';
        botao.className =
          'atendimento-ticket' +
          (ticket.id === estado.ticketIdAberto ? ' atendimento-ticket--ativo' : '');
        botao.setAttribute('aria-current', ticket.id === estado.ticketIdAberto ? 'true' : 'false');

        const nome = document.createElement('strong');
        nome.textContent = contato?.nome || contato?.numero || 'Contato';
        const preview = document.createElement('span');
        preview.className = 'atendimento-ticket-preview';
        preview.textContent = ticket.ultimaMensagem || '';

        botao.append(nome, preview);
        if (ticket.mensagensNaoLidas > 0) {
          const badge = document.createElement('span');
          badge.className = 'badge';
          badge.textContent = String(ticket.mensagensNaoLidas);
          botao.appendChild(badge);
        }

        botao.addEventListener('click', () => abrirConversa(ticket.id));
        item.appendChild(botao);
        lista.appendChild(item);
      }
      painelLista.appendChild(lista);
    }

    function abrirConversa(ticketId) {
      if (estado.pararDeObservarMensagens) {
        estado.pararDeObservarMensagens();
        estado.pararDeObservarMensagens = null;
      }
      estado.ticketIdAberto = ticketId;
      desenharLista(); // redesenha só para marcar o item ativo

      if (!ticketId) {
        desenharConversaVazia();
        return;
      }
      desenharConversaCarregando();

      // As mensagens também vêm da coleção inteira (`dados/app/mensagens`) —
      // mesma observação sobre o filtro ser de tela, não de segurança. Numa
      // instalação com muitas conversas simultâneas isto é candidato a
      // otimização (ex.: paginar por ticket) — registrar se virar gargalo
      // real, não antecipar agora.
      estado.pararDeObservarMensagens = servicos.db.observar('mensagens', mensagens => {
        if (estado.ticketIdAberto !== ticketId) return; // resposta de uma observação já trocada
        const doTicket = mensagens
          .filter(m => m.ticketId === ticketId)
          .sort((a, b) => compararTempo(a.criadaEm) - compararTempo(b.criadaEm));
        desenharConversa(ticketId, doTicket);
      });
    }

    function desenharConversaVazia() {
      servicos.ui.limpar(painelConversa);
      const p = document.createElement('p');
      p.className = 'gami-explica';
      p.textContent = 'Selecione uma conversa na lista ao lado.';
      painelConversa.appendChild(p);
    }

    function desenharConversaCarregando() {
      servicos.ui.limpar(painelConversa);
      const p = document.createElement('p');
      p.className = 'gami-explica';
      p.textContent = 'Carregando conversa…';
      painelConversa.appendChild(p);
    }

    function desenharConversa(ticketId, mensagens) {
      const ticket = estado.tickets.find(t => t.id === ticketId);
      const contato = ticket && estado.contatosPorId.get(ticket.contatoId);

      servicos.ui.limpar(painelConversa);

      const cabecalho = document.createElement('div');
      cabecalho.className = 'atendimento-conversa-cabecalho';
      const nomeContato = document.createElement('strong');
      nomeContato.textContent = contato?.nome || contato?.numero || 'Contato';
      cabecalho.appendChild(nomeContato);
      painelConversa.appendChild(cabecalho);

      const corpo = document.createElement('div');
      corpo.className = 'atendimento-conversa-corpo';
      corpo.setAttribute('role', 'log');
      corpo.setAttribute('aria-live', 'polite');

      if (!mensagens.length) {
        const vazio = document.createElement('p');
        vazio.className = 'gami-explica';
        vazio.textContent = 'Nenhuma mensagem ainda.';
        corpo.appendChild(vazio);
      } else {
        for (const msg of mensagens) {
          const bolha = document.createElement('p');
          bolha.className = 'atendimento-mensagem' + (msg.deNos ? ' atendimento-mensagem--nos' : '');
          bolha.textContent = msg.corpo;
          corpo.appendChild(bolha);
        }
      }
      painelConversa.appendChild(corpo);
      corpo.scrollTop = corpo.scrollHeight;

      painelConversa.appendChild(
        formularioDeEnvio(ticket, contato, () => {
          corpo.scrollTop = corpo.scrollHeight;
        }),
      );
    }

    function formularioDeEnvio(ticket, contato) {
      const form = document.createElement('form');
      form.className = 'atendimento-envio';

      const campo = document.createElement('textarea');
      campo.className = 'input';
      campo.placeholder = 'Escreva uma mensagem…';
      campo.setAttribute('aria-label', 'Mensagem para enviar');
      campo.rows = 2;

      const botaoEnviar = servicos.ui.botao('Enviar', null);
      botaoEnviar.type = 'submit';

      form.append(campo, botaoEnviar);

      form.addEventListener('submit', async e => {
        e.preventDefault();
        const corpo = campo.value.trim();
        if (!corpo) return;
        if (!contato?.numero) {
          servicos.avisar('erro', 'Este contato não tem número cadastrado.');
          return;
        }

        botaoEnviar.disabled = true;
        try {
          await servicos.servidor('enviarTextoCloudApi', {
            conexaoId: ticket.conexaoId,
            ticketId: ticket.id,
            para: contato.numero,
            corpo,
          });
          campo.value = '';
        } catch (err) {
          // A mensagem de erro do backend já diz o que a Meta recusou (ex.:
          // "token inválido", "número fora da janela de 24h") — mostrar ela
          // direto é mais útil que um "algo deu errado" genérico.
          servicos.avisar('erro', err?.message || 'Não consegui enviar a mensagem.');
        } finally {
          botaoEnviar.disabled = false;
        }
      });

      return form;
    }

    desenharConversaVazia();

    // Contrato do roteador do chassis: devolver uma função de limpeza que
    // encerra as observações ao sair da tela (ver base/router.js) — sem
    // isto, trocar de tela repetidas vezes acumula listeners do Firestore
    // ligados para sempre.
    return () => {
      pararDeObservarTickets();
      if (estado.pararDeObservarMensagens) estado.pararDeObservarMensagens();
    };
  },
};

// Aceita tanto um Timestamp do Firestore (tem `.toMillis()`) quanto `null`
// (documento que ainda não recebeu o `serverTimestamp()` de volta do
// servidor, comum logo após uma escrita otimista) — nesse caso trata como
// "agora", para não jogar o item pro fim da lista só porque ainda não voltou.
// Exportada (não default) para ser testável sem precisar de DOM/jsdom.
export function compararTempo(valor) {
  if (!valor) return Date.now();
  if (typeof valor.toMillis === 'function') return valor.toMillis();
  return Date.now();
}
