// AGENDAMENTOS: mensagem programada para um horário futuro. Equivalente
// React: `frontend/src/pages/Schedules`. O envio de verdade roda sozinho no
// servidor (functions/agendamentos/despachar-agendamentos.js, Cloud
// Scheduler a cada minuto) — esta tela só cria/cancela e mostra o status.

import { empresaIdAtiva } from '../_comum/empresa-ativa.js';
//
// Limitação atual, herdada da Function (ver docs/decisoes.md, item 9): só
// funciona pra conexões tipo "API Oficial". Agendamento numa conexão
// Baileys fica pendente até essa lacuna ser resolvida — a tela avisa isso.

const RUBRICA_STATUS = {
  pendente: 'Pendente',
  enviado: 'Enviado',
  cancelado: 'Cancelado',
  falhou: 'Falhou',
};

export default {
  id: 'macbtools-agendamentos',
  nome: 'Agendamentos',
  icone: 'relogio',
  menu: { grupo: '_topo', ordem: 6 },
  acesso: 'gestor',

  async montarTela(caixa, servicos) {
    const titulo = document.createElement('h1');
    titulo.className = 'pagina-titulo';
    titulo.textContent = 'Agendamentos';
    caixa.appendChild(titulo);

    const aviso = document.createElement('p');
    aviso.className = 'gami-explica';
    aviso.textContent =
      'Hoje só envia de verdade em conexões "API Oficial" — Baileys ainda não. Ver painel de Conexões.';
    caixa.appendChild(aviso);

    caixa.appendChild(servicos.ui.botao('Novo agendamento', abrirModalNovo));

    const tabela = document.createElement('div');
    caixa.appendChild(tabela);

    const pararDeObservar = servicos.db.observar('agendamentos', agendamentos => {
      desenharTabela(
        agendamentos.sort((a, b) => compararTempo(a.enviarEm) - compararTempo(b.enviarEm)),
      );
    });

    function desenharTabela(agendamentos) {
      servicos.ui.limpar(tabela);
      if (!agendamentos.length) {
        const vazio = document.createElement('p');
        vazio.className = 'gami-explica';
        vazio.textContent = 'Nenhum agendamento ainda.';
        tabela.appendChild(vazio);
        return;
      }

      const t = servicos.ui.tabela(
        ['Enviar em', 'Mensagem', 'Status', ''],
        agendamentos.map(a => ({
          'Enviar em': formatarData(a.enviarEm),
          Mensagem: a.corpo,
          Status: RUBRICA_STATUS[a.status] || a.status,
          '': '',
        })),
      );

      // O botão "Cancelar" não cabe no helper genérico `ui.tabela` (só
      // monta texto) — acrescenta na última coluna de cada linha pendente
      // depois da tabela pronta.
      const linhas = t.querySelectorAll('tbody tr');
      agendamentos.forEach((a, i) => {
        if (a.status !== 'pendente') return;
        const ultimaCelula = linhas[i].lastElementChild;
        ultimaCelula.appendChild(
          servicos.ui.botao('Cancelar', () => cancelar(a), 'secundario'),
        );
      });

      tabela.appendChild(t);
    }

    async function cancelar(agendamento) {
      const confirma = await servicos.ui.confirmar('Cancelar agendamento', 'Cancelar este envio programado?', 'Cancelar envio');
      if (!confirma) return;
      try {
        await servicos.servidor('cancelarAgendamento', { agendamentoId: agendamento.id });
      } catch (err) {
        servicos.avisar('erro', err?.message || 'Não consegui cancelar.');
      }
    }

    async function abrirModalNovo() {
      const form = servicos.ui.form(
        [
          { nome: 'conexaoId', rotulo: 'ID da conexão' },
          { nome: 'contatoId', rotulo: 'ID do contato' },
          { nome: 'corpo', rotulo: 'Mensagem' },
          { nome: 'enviarEm', rotulo: 'Enviar em', tipo: 'datetime-local' },
        ],
        async dados => {
          const enviarEmMs = new Date(dados.enviarEm).getTime();
          try {
            await servicos.servidor('criarAgendamento', {
              empresaId: await empresaIdAtiva(servicos),
              conexaoId: dados.conexaoId,
              contatoId: dados.contatoId,
              corpo: dados.corpo,
              enviarEm: enviarEmMs,
            });
            modal.fechar();
            servicos.avisar('sucesso', 'Agendamento criado.');
          } catch (err) {
            servicos.avisar('erro', err?.message || 'Não consegui agendar.');
          }
        },
        'Agendar',
      );
      const modal = servicos.ui.modal('Novo agendamento', form);
    }

    return () => pararDeObservar();
  },
};

// Exportadas (não default) para serem testáveis sem DOM/jsdom.
export function compararTempo(valor) {
  if (!valor) return 0;
  if (typeof valor.toMillis === 'function') return valor.toMillis();
  return 0;
}

export function formatarData(valor) {
  const ms = compararTempo(valor);
  if (!ms) return '—';
  return new Date(ms).toLocaleString('pt-BR');
}
