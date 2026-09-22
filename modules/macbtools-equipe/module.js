// EQUIPE: quem tem acesso ao MacbTools — convidar, promover/rebaixar,
// desativar, remover. Equivalente React: `frontend/src/pages/Users`. Só
// existe porque `functions/equipe/` existe (achado como lacuna fundamental
// na Fase 7 — sem isto não havia como gerenciar quem acessa o sistema).

const RUBRICA_PAPEL = { admin: 'Administrador', gestor: 'Gestor', membro: 'Membro' };

export default {
  id: 'macbtools-equipe',
  nome: 'Equipe',
  icone: 'usuario',
  menu: { grupo: '_rodape', ordem: 4 },
  acesso: 'gestor', // gestor vê a própria equipe; admin vê todas (listarUsuarios.js)

  async montarTela(caixa, servicos) {
    const titulo = document.createElement('h1');
    titulo.className = 'pagina-titulo';
    titulo.textContent = 'Equipe';
    caixa.appendChild(titulo);

    caixa.appendChild(servicos.ui.botao('Convidar pessoa', abrirModalConvidar));

    const lista = document.createElement('div');
    caixa.appendChild(lista);

    async function carregarEDesenhar() {
      servicos.ui.limpar(lista);
      const carregando = document.createElement('p');
      carregando.className = 'gami-explica';
      carregando.textContent = 'Carregando…';
      lista.appendChild(carregando);

      try {
        const { usuarios } = await servicos.servidor('listarUsuarios', {});
        desenharLista(usuarios);
      } catch (err) {
        servicos.ui.limpar(lista);
        const erro = document.createElement('p');
        erro.className = 'gami-explica';
        erro.textContent = err?.message || 'Não consegui carregar a equipe.';
        lista.appendChild(erro);
      }
    }

    function desenharLista(usuarios) {
      servicos.ui.limpar(lista);
      if (!usuarios.length) {
        const vazio = document.createElement('p');
        vazio.className = 'gami-explica';
        vazio.textContent = 'Ninguém cadastrado ainda.';
        lista.appendChild(vazio);
        return;
      }

      const t = servicos.ui.tabela(
        ['Nome', 'Email', 'Papel', 'Status', ''],
        usuarios.map(u => ({
          Nome: u.nome,
          Email: u.email,
          Papel: RUBRICA_PAPEL[u.papel] || u.papel,
          Status: u.ativo ? 'Ativo' : 'Desativado',
          '': '',
        })),
      );

      const linhas = t.querySelectorAll('tbody tr');
      usuarios.forEach((u, i) => {
        const ultimaCelula = linhas[i].lastElementChild;
        if (u.uid === servicos.usuario.uid) {
          const eu = document.createElement('span');
          eu.className = 'gami-explica';
          eu.textContent = '(você)';
          ultimaCelula.appendChild(eu);
          return; // ninguém altera a própria conta — mesma trava do servidor (motivoDoBloqueio)
        }
        ultimaCelula.append(
          servicos.ui.botao(u.ativo ? 'Desativar' : 'Reativar', () => alternarAtivo(u), 'secundario'),
          servicos.ui.botao('Trocar papel', () => abrirModalTrocarPapel(u), 'secundario'),
          servicos.ui.botao('Remover', () => removerUsuario(u), 'secundario'),
        );
      });

      lista.appendChild(t);
    }

    async function alternarAtivo(u) {
      try {
        await servicos.servidor('atualizarUsuario', { uid: u.uid, ativo: !u.ativo });
        await carregarEDesenhar();
      } catch (err) {
        servicos.avisar('erro', err?.message || 'Não consegui alterar.');
      }
    }

    async function removerUsuario(u) {
      const confirma = await servicos.ui.confirmar('Remover da equipe', `Remover "${u.nome}"? Isso apaga o login dela também.`, 'Remover');
      if (!confirma) return;
      try {
        await servicos.servidor('removerUsuario', { uid: u.uid });
        await carregarEDesenhar();
      } catch (err) {
        servicos.avisar('erro', err?.message || 'Não consegui remover.');
      }
    }

    async function abrirModalTrocarPapel(u) {
      const form = servicos.ui.form(
        [
          { nome: 'papel', rotulo: 'Novo papel (admin, gestor ou membro)' },
          { nome: 'empresaId', rotulo: 'ID da empresa (deixe vazio se for admin)' },
        ],
        async dados => {
          try {
            await servicos.servidor('atualizarUsuario', {
              uid: u.uid,
              papel: dados.papel,
              ...(dados.empresaId ? { empresaId: dados.empresaId } : {}),
            });
            modal.fechar();
            await carregarEDesenhar();
          } catch (err) {
            servicos.avisar('erro', err?.message || 'Não consegui trocar o papel.');
          }
        },
        'Salvar',
      );
      const modal = servicos.ui.modal(`Trocar papel — ${u.nome}`, form);
    }

    async function abrirModalConvidar() {
      const form = servicos.ui.form(
        [
          { nome: 'nome', rotulo: 'Nome' },
          { nome: 'email', rotulo: 'Email', tipo: 'email' },
          { nome: 'papel', rotulo: 'Papel (admin, gestor ou membro)' },
          { nome: 'empresaId', rotulo: 'ID da empresa (deixe vazio se for admin)' },
        ],
        async dados => {
          try {
            await servicos.servidor('criarUsuario', {
              nome: dados.nome,
              email: dados.email,
              papel: dados.papel,
              empresaId: dados.empresaId || undefined,
            });
            modal.fechar();
            servicos.avisar('sucesso', 'Pessoa cadastrada.');
            await carregarEDesenhar();
          } catch (err) {
            servicos.avisar('erro', err?.message || 'Não consegui cadastrar.');
          }
        },
        'Convidar',
      );
      const modal = servicos.ui.modal('Convidar pessoa', form);
    }

    await carregarEDesenhar();
  },
};
