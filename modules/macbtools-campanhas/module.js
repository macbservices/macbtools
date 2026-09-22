// CAMPANHAS: disparo em massa pra uma lista de contatos. Equivalente React:
// `frontend/src/pages/Campaigns` + `ContactLists` + `CampaignReport`, juntas
// numa tela só (duas abas) — o disparo de verdade roda sozinho no servidor
// (functions/campanhas/despachar-campanhas.js, a cada minuto).
//
// Limitação atual (ver docs/decisoes.md): só dispara em conexões "API
// Oficial". Importação de contatos é colar linha a linha (sem parser de CSV
// nem upload de arquivo — zero dependência de runtime na Camada 1; um
// parser de CSV de verdade, com aspas/escapes, é biblioteca ou muita linha
// de código pra uma tela que ainda não tem usuário real testando).

import { empresaIdAtiva } from '../_comum/empresa-ativa.js';

function parsearLinhas(texto) {
  return texto
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean)
    .map(linha => {
      const [nome, numero] = linha.split(',').map(s => s.trim());
      return numero ? { nome: nome || '', numero } : { nome: '', numero: nome };
    });
}

export default {
  id: 'macbtools-campanhas',
  nome: 'Campanhas',
  icone: 'externo',
  menu: { grupo: '_topo', ordem: 8 },
  acesso: 'gestor',

  async montarTela(caixa, servicos) {
    const titulo = document.createElement('h1');
    titulo.className = 'pagina-titulo';
    titulo.textContent = 'Campanhas';
    caixa.appendChild(titulo);

    const abas = document.createElement('div');
    abas.className = 'abas';
    const botaoAbaCampanhas = servicos.ui.botao('Campanhas', () => mudarAba('campanhas'));
    const botaoAbaListas = servicos.ui.botao('Listas de contatos', () => mudarAba('listas'), 'secundario');
    abas.append(botaoAbaCampanhas, botaoAbaListas);
    caixa.appendChild(abas);

    const conteudo = document.createElement('div');
    caixa.appendChild(conteudo);

    let listasCache = [];
    const pararDeObservarListas = servicos.db.observar('listas-de-contatos', listas => {
      listasCache = listas;
    });

    function mudarAba(aba) {
      botaoAbaCampanhas.className = aba === 'campanhas' ? 'btn' : 'btn btn--secundario';
      botaoAbaListas.className = aba === 'listas' ? 'btn' : 'btn btn--secundario';
      if (aba === 'campanhas') desenharAbaCampanhas();
      else desenharAbaListas();
    }

    // ---- Aba: Campanhas -------------------------------------------------

    let pararDeObservarCampanhas = null;

    function desenharAbaCampanhas() {
      servicos.ui.limpar(conteudo);
      conteudo.appendChild(servicos.ui.botao('Nova campanha', abrirModalNovaCampanha));
      const lista = document.createElement('div');
      conteudo.appendChild(lista);

      if (pararDeObservarCampanhas) pararDeObservarCampanhas();
      pararDeObservarCampanhas = servicos.db.observar('campanhas', campanhas => {
        desenharListaDeCampanhas(lista, campanhas.sort((a, b) => (b.criadaEm ? 1 : 0)));
      });
    }

    function desenharListaDeCampanhas(container, campanhas) {
      servicos.ui.limpar(container);
      if (!campanhas.length) {
        const vazio = document.createElement('p');
        vazio.className = 'gami-explica';
        vazio.textContent = 'Nenhuma campanha criada ainda.';
        container.appendChild(vazio);
        return;
      }
      const t = servicos.ui.tabela(
        ['Nome', 'Status', 'Progresso'],
        campanhas.map(c => ({
          Nome: c.nome,
          Status: rotuloStatus(c.status),
          Progresso: `${c.enviosResolvidos || 0} / ${c.totalDeEnvios || 0}`,
        })),
      );
      container.appendChild(t);

      const linhas = t.querySelectorAll('tbody tr');
      campanhas.forEach((c, i) => {
        if (!['programada', 'em_andamento'].includes(c.status)) return;
        const ultimaCelula = linhas[i].lastElementChild;
        ultimaCelula.appendChild(servicos.ui.botao('Cancelar', () => cancelarCampanha(c), 'secundario'));
      });
    }

    async function cancelarCampanha(campanha) {
      const confirma = await servicos.ui.confirmar('Cancelar campanha', `Cancelar "${campanha.nome}"?`, 'Cancelar campanha');
      if (!confirma) return;
      try {
        await servicos.servidor('cancelarCampanha', { campanhaId: campanha.id });
      } catch (err) {
        servicos.avisar('erro', err?.message || 'Não consegui cancelar.');
      }
    }

    async function abrirModalNovaCampanha() {
      if (!listasCache.length) {
        servicos.avisar('erro', 'Cadastre uma lista de contatos antes de criar uma campanha.');
        return;
      }
      const form = servicos.ui.form(
        [
          { nome: 'nome', rotulo: 'Nome da campanha' },
          { nome: 'conexaoId', rotulo: 'ID da conexão (API Oficial)' },
          { nome: 'listaId', rotulo: `ID da lista (${listasCache.map(l => `${l.nome}: ${l.id}`).join(' | ')})` },
          { nome: 'mensagem', rotulo: 'Mensagem' },
          { nome: 'programadaPara', rotulo: 'Disparar em', tipo: 'datetime-local' },
        ],
        async dados => {
          try {
            await servicos.servidor('criarCampanha', {
              empresaId: await empresaIdAtiva(servicos),
              conexaoId: dados.conexaoId,
              listaId: dados.listaId,
              nome: dados.nome,
              mensagem: dados.mensagem,
              programadaPara: new Date(dados.programadaPara).getTime(),
            });
            modal.fechar();
            servicos.avisar('sucesso', 'Campanha criada.');
          } catch (err) {
            servicos.avisar('erro', err?.message || 'Não consegui criar a campanha.');
          }
        },
        'Criar campanha',
      );
      const modal = servicos.ui.modal('Nova campanha', form);
    }

    // ---- Aba: Listas de contatos -----------------------------------------

    function desenharAbaListas() {
      servicos.ui.limpar(conteudo);
      conteudo.appendChild(servicos.ui.botao('Nova lista', abrirModalNovaLista));
      const lista = document.createElement('div');
      conteudo.appendChild(lista);
      desenharListaDeListas(lista, listasCache);
    }

    function desenharListaDeListas(container, listas) {
      servicos.ui.limpar(container);
      if (!listas.length) {
        const vazio = document.createElement('p');
        vazio.className = 'gami-explica';
        vazio.textContent = 'Nenhuma lista de contatos ainda.';
        container.appendChild(vazio);
        return;
      }
      for (const l of listas) {
        const cartao = document.createElement('div');
        cartao.className = 'card';
        const nome = document.createElement('strong');
        nome.textContent = `${l.nome} (${l.totalDeItens || 0} contatos)`;
        const botaoImportar = servicos.ui.botao('Importar contatos', () => abrirModalImportar(l), 'secundario');
        const botaoRemover = servicos.ui.botao('Remover', () => removerLista(l), 'secundario');
        cartao.append(nome, botaoImportar, botaoRemover);
        container.appendChild(cartao);
      }
    }

    async function removerLista(l) {
      const confirma = await servicos.ui.confirmar('Remover lista', `Remover "${l.nome}" e todos os contatos dela?`, 'Remover');
      if (!confirma) return;
      try {
        await servicos.servidor('removerListaDeContatos', { listaId: l.id });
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
            await servicos.servidor('criarListaDeContatos', { empresaId, ...dados });
            modal.fechar();
          } catch (err) {
            servicos.avisar('erro', err?.message || 'Não consegui criar a lista.');
          }
        },
        'Criar lista',
      );
      const modal = servicos.ui.modal('Nova lista de contatos', form);
    }

    async function abrirModalImportar(l) {
      const conteudoModal = document.createElement('div');
      const explica = document.createElement('p');
      explica.className = 'gami-explica';
      explica.textContent = 'Uma linha por contato: "Nome, número" ou só o número.';
      conteudoModal.appendChild(explica);

      const area = document.createElement('textarea');
      area.className = 'input';
      area.rows = 8;
      area.placeholder = 'Maria, 5511999999999\n5511988888888';
      conteudoModal.appendChild(area);

      const botao = servicos.ui.botao('Importar', async () => {
        const contatos = parsearLinhas(area.value);
        try {
          const resultado = await servicos.servidor('importarContatosNaLista', { listaId: l.id, contatos });
          servicos.avisar('sucesso', `${resultado.importados} importados, ${resultado.descartados} descartados.`);
          modal.fechar();
        } catch (err) {
          servicos.avisar('erro', err?.message || 'Não consegui importar.');
        }
      });
      conteudoModal.appendChild(botao);

      const modal = servicos.ui.modal(`Importar contatos — ${l.nome}`, conteudoModal);
    }

    mudarAba('campanhas');

    return () => {
      pararDeObservarListas();
      if (pararDeObservarCampanhas) pararDeObservarCampanhas();
    };
  },
};

function rotuloStatus(status) {
  const rotulos = {
    programada: 'Programada',
    em_andamento: 'Em andamento',
    cancelada: 'Cancelada',
    finalizada: 'Finalizada',
  };
  return rotulos[status] || status;
}

export { parsearLinhas };
