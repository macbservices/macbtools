// KANBAN: tickets organizados em colunas por tag — arrastar um card muda a
// tag do ticket (`atribuirTagAoTicket`, functions/tags/gerir-tag.js).
// Equivalente React: `frontend/src/pages/Kanban` (que usa `react-trello`,
// uma dependência externa — aqui é Drag and Drop nativo do HTML5, zero
// biblioteca, seguindo a doutrina do chassis de "zero dependência de
// runtime na Camada 1").
//
// Colunas: as tags que têm `kanban` (a ordem) preenchido, na ordem desse
// campo — tag sem `kanban` não vira coluna (mesma regra do campo
// `Tag.kanban` no modelo atual). Tickets sem tag caem numa coluna
// "Sem tag" fixa, sempre primeira.

export default {
  id: 'macbtools-kanban',
  nome: 'Kanban',
  icone: 'expandir',
  menu: { grupo: '_topo', ordem: 7 },
  acesso: 'membro',

  async montarTela(caixa, servicos) {
    const titulo = document.createElement('h1');
    titulo.className = 'pagina-titulo';
    titulo.textContent = 'Kanban';
    caixa.appendChild(titulo);

    const board = document.createElement('div');
    board.className = 'kanban-board';
    caixa.appendChild(board);

    const estado = { tags: [], tickets: [], contatosPorId: new Map() };

    const pararDeObservarTags = servicos.db.observar('tags', tags => {
      estado.tags = tags.filter(t => t.kanban != null).sort((a, b) => a.kanban - b.kanban);
      desenharBoard();
    });

    const pararDeObservarTickets = servicos.db.observar('tickets', async tickets => {
      estado.tickets = tickets;
      await carregarContatosFaltantes(tickets);
      desenharBoard();
    });

    async function carregarContatosFaltantes(tickets) {
      const faltando = tickets.map(t => t.contatoId).filter(id => id && !estado.contatosPorId.has(id));
      await Promise.all(
        faltando.map(async id => {
          const contato = await servicos.db.ler('contatos', id);
          if (contato) estado.contatosPorId.set(id, contato);
        }),
      );
    }

    function desenharBoard() {
      servicos.ui.limpar(board);

      const colunas = [{ id: null, nome: 'Sem tag', cor: 'var(--cor-superficie-2)' }, ...estado.tags];
      for (const coluna of colunas) board.appendChild(desenharColuna(coluna));
    }

    function desenharColuna(coluna) {
      const el = document.createElement('div');
      el.className = 'kanban-coluna';

      const cabecalho = document.createElement('div');
      cabecalho.className = 'kanban-coluna-cabecalho';
      cabecalho.style.borderTop = `3px solid ${coluna.cor}`;
      cabecalho.textContent = coluna.nome;
      el.appendChild(cabecalho);

      const corpo = document.createElement('div');
      corpo.className = 'kanban-coluna-corpo';
      // Drag and Drop nativo: sem isto o navegador recusa soltar (o padrão
      // é "não é uma área de soltar nada").
      corpo.addEventListener('dragover', e => e.preventDefault());
      corpo.addEventListener('drop', async e => {
        e.preventDefault();
        const ticketId = e.dataTransfer.getData('text/plain');
        if (!ticketId) return;
        try {
          await servicos.servidor('atribuirTagAoTicket', { ticketId, tagId: coluna.id });
        } catch (err) {
          servicos.avisar('erro', err?.message || 'Não consegui mover o card.');
        }
      });

      const ticketsDaColuna = estado.tickets.filter(t => (t.tagId || null) === coluna.id);
      for (const ticket of ticketsDaColuna) corpo.appendChild(cardDoTicket(ticket));

      el.appendChild(corpo);
      return el;
    }

    function cardDoTicket(ticket) {
      const contato = estado.contatosPorId.get(ticket.contatoId);
      const card = document.createElement('div');
      card.className = 'kanban-card';
      card.draggable = true;
      card.addEventListener('dragstart', e => {
        e.dataTransfer.setData('text/plain', ticket.id);
      });

      const nome = document.createElement('strong');
      nome.textContent = contato?.nome || contato?.numero || 'Contato';
      const preview = document.createElement('p');
      preview.textContent = ticket.ultimaMensagem || '';

      card.append(nome, preview);
      return card;
    }

    return () => {
      pararDeObservarTags();
      pararDeObservarTickets();
    };
  },
};
