// DASHBOARD: visão geral de tickets — status, por atendente, por dia.
// Equivalente React: `frontend/src/pages/Dashboard` (que usa chart.js/
// recharts — aqui é SVG desenhado à mão, zero biblioteca de gráfico,
// seguindo a doutrina do chassis).

import { contarPorStatus, contarPorUsuario, contarPorDia } from './estatisticas.js';

export default {
  id: 'macbtools-dashboard',
  nome: 'Dashboard',
  icone: 'casa',
  menu: { grupo: '_topo', ordem: 0 }, // primeira tela — visão geral antes de entrar no operacional
  acesso: 'membro',

  async montarTela(caixa, servicos) {
    const titulo = document.createElement('h1');
    titulo.className = 'pagina-titulo';
    titulo.textContent = 'Dashboard';
    caixa.appendChild(titulo);

    const cartoes = document.createElement('div');
    cartoes.className = 'dashboard-cartoes';
    caixa.appendChild(cartoes);

    const grafico = document.createElement('div');
    grafico.className = 'card';
    caixa.appendChild(grafico);

    const rankingAtendentes = document.createElement('div');
    rankingAtendentes.className = 'card';
    caixa.appendChild(rankingAtendentes);

    let usuariosPorId = new Map();
    const usuarios = await servicos.db.listar('usuarios').catch(() => []);
    usuariosPorId = new Map(usuarios.map(u => [u.id, u]));

    const pararDeObservar = servicos.db.observar('tickets', tickets => {
      desenharCartoes(tickets);
      desenharGrafico(tickets);
      desenharRanking(tickets);
    });

    function desenharCartoes(tickets) {
      servicos.ui.limpar(cartoes);
      const contagem = contarPorStatus(tickets);
      for (const [chave, rotulo] of [['aberto', 'Em atendimento'], ['pendente', 'Aguardando'], ['fechado', 'Fechados']]) {
        const cartao = document.createElement('div');
        cartao.className = 'card dashboard-stat';
        // `data-fx-tilt`: efeito 3D (inclina pro cursor, brilho de vidro no
        // hover) do chassis — ver styles/components.css e ui/fx-3d.js no
        // crm-base-premium. Só o atributo; o resto é genérico da carcaça.
        cartao.dataset.fxTilt = '';
        const numero = document.createElement('strong');
        numero.textContent = String(contagem[chave]);
        const legenda = document.createElement('span');
        legenda.textContent = rotulo;
        cartao.append(numero, legenda);
        cartoes.appendChild(cartao);
      }
    }

    function desenharGrafico(tickets) {
      servicos.ui.limpar(grafico);
      const h3 = document.createElement('h3');
      h3.textContent = 'Tickets criados nos últimos 7 dias';
      grafico.appendChild(h3);
      grafico.appendChild(graficoDeBarras(contarPorDia(tickets, 7)));
    }

    function desenharRanking(tickets) {
      servicos.ui.limpar(rankingAtendentes);
      const h3 = document.createElement('h3');
      h3.textContent = 'Tickets por atendente';
      rankingAtendentes.appendChild(h3);

      const ranking = contarPorUsuario(tickets, usuariosPorId);
      if (!ranking.length) {
        const vazio = document.createElement('p');
        vazio.className = 'gami-explica';
        vazio.textContent = 'Nenhum ticket atribuído a um atendente ainda.';
        rankingAtendentes.appendChild(vazio);
        return;
      }
      rankingAtendentes.appendChild(
        servicos.ui.tabela(
          ['Atendente', 'Tickets'],
          ranking.map(r => ({ Atendente: r.nome, Tickets: String(r.total) })),
        ),
      );
    }

    return () => pararDeObservar();
  },
};

// SVG desenhado à mão — sem canvas nem biblioteca de gráfico. Barras simples
// o bastante pra não precisar de eixo/legenda/tooltip (é um dashboard
// operacional, não um relatório executivo).
function graficoDeBarras(pontos) {
  const largura = 560;
  const altura = 160;
  const alturaBarra = 120;
  const larguraBarra = largura / pontos.length - 8;
  const maximo = Math.max(1, ...pontos.map(p => p.total));

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${largura} ${altura}`);
  svg.setAttribute('class', 'dashboard-grafico');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', pontos.map(p => `${p.dia}: ${p.total}`).join(', '));

  pontos.forEach((p, i) => {
    const alturaDaBarra = (p.total / maximo) * alturaBarra;
    const x = i * (larguraBarra + 8);
    const y = alturaBarra - alturaDaBarra;

    const retangulo = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    retangulo.setAttribute('x', String(x));
    retangulo.setAttribute('y', String(y));
    retangulo.setAttribute('width', String(larguraBarra));
    retangulo.setAttribute('height', String(Math.max(alturaDaBarra, 1)));
    retangulo.setAttribute('fill', 'var(--cor-principal)');
    retangulo.setAttribute('rx', '3');
    svg.appendChild(retangulo);

    const legenda = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    legenda.setAttribute('x', String(x + larguraBarra / 2));
    legenda.setAttribute('y', String(alturaBarra + 16));
    legenda.setAttribute('text-anchor', 'middle');
    legenda.setAttribute('font-size', '9');
    legenda.setAttribute('fill', 'var(--cor-texto-fraco)');
    legenda.textContent = p.dia.slice(5); // "MM-DD", ano não cabe/não ajuda numa janela de 7 dias
    svg.appendChild(legenda);
  });

  return svg;
}
