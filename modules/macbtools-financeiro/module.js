// FINANCEIRO: faturas da(s) empresa-cliente(s) desta instalação. Sem
// gateway de pagamento conectado ainda — ver
// functions/financeiro/gerir-fatura.js. Só admin acessa.

export default {
  id: 'macbtools-financeiro',
  nome: 'Financeiro',
  icone: 'chave',
  menu: { grupo: '_rodape', ordem: 3 },
  acesso: 'admin',

  async montarTela(caixa, servicos) {
    const titulo = document.createElement('h1');
    titulo.className = 'pagina-titulo';
    titulo.textContent = 'Financeiro';
    caixa.appendChild(titulo);

    const aviso = document.createElement('p');
    aviso.className = 'gami-explica';
    aviso.textContent = 'Sem gateway de pagamento conectado ainda — faturas são registradas manualmente.';
    caixa.appendChild(aviso);

    caixa.appendChild(servicos.ui.botao('Nova fatura', abrirModalNovaFatura));

    const tabela = document.createElement('div');
    caixa.appendChild(tabela);

    const pararDeObservar = servicos.db.observar('faturas', faturas => {
      desenharTabela(faturas.sort((a, b) => compararTempo(b.criadaEm) - compararTempo(a.criadaEm)));
    });

    function desenharTabela(faturas) {
      servicos.ui.limpar(tabela);
      if (!faturas.length) {
        const vazio = document.createElement('p');
        vazio.className = 'gami-explica';
        vazio.textContent = 'Nenhuma fatura registrada ainda.';
        tabela.appendChild(vazio);
        return;
      }

      const t = servicos.ui.tabela(
        ['Descrição', 'Valor', 'Status', ''],
        faturas.map(f => ({
          Descrição: f.descricao,
          Valor: formatarReais(f.valorCentavos),
          Status: f.status === 'paga' ? 'Paga' : 'Pendente',
          '': '',
        })),
      );

      const linhas = t.querySelectorAll('tbody tr');
      faturas.forEach((f, i) => {
        if (f.status !== 'pendente') return;
        linhas[i].lastElementChild.appendChild(
          servicos.ui.botao('Marcar como paga', () => abrirModalMarcarComoPaga(f), 'secundario'),
        );
      });

      tabela.appendChild(t);
    }

    async function abrirModalNovaFatura() {
      const form = servicos.ui.form(
        [
          { nome: 'empresaId', rotulo: 'ID da empresa-cliente' },
          { nome: 'descricao', rotulo: 'Descrição' },
          { nome: 'valorReais', rotulo: 'Valor (em reais, ex.: 99.90)' },
          { nome: 'vencimento', rotulo: 'Vencimento', tipo: 'date' },
        ],
        async dados => {
          try {
            await servicos.servidor('criarFaturaManual', {
              empresaId: dados.empresaId,
              descricao: dados.descricao,
              valorCentavos: Math.round(Number(dados.valorReais) * 100),
              vencimento: new Date(dados.vencimento).getTime(),
            });
            modal.fechar();
          } catch (err) {
            servicos.avisar('erro', err?.message || 'Não consegui criar a fatura.');
          }
        },
        'Criar fatura',
      );
      const modal = servicos.ui.modal('Nova fatura', form);
    }

    async function abrirModalMarcarComoPaga(fatura) {
      const form = servicos.ui.form(
        [{ nome: 'proximoVencimento', rotulo: 'Próximo vencimento (libera o acesso até essa data)', tipo: 'date' }],
        async dados => {
          try {
            await servicos.servidor('marcarFaturaComoPaga', {
              faturaId: fatura.id,
              proximoVencimento: new Date(dados.proximoVencimento).getTime(),
            });
            modal.fechar();
            servicos.avisar('sucesso', 'Fatura marcada como paga, acesso liberado.');
          } catch (err) {
            servicos.avisar('erro', err?.message || 'Não consegui atualizar.');
          }
        },
        'Confirmar pagamento',
      );
      const modal = servicos.ui.modal(`Marcar como paga — ${fatura.descricao}`, form);
    }

    return () => pararDeObservar();
  },
};

function compararTempo(valor) {
  if (!valor) return 0;
  if (typeof valor.toMillis === 'function') return valor.toMillis();
  return 0;
}

// Exportada (não default) para ser testável sem DOM/jsdom.
export function formatarReais(centavos) {
  return (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
