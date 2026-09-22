// Resolve QUAL empresa um `criarX` deve usar como `empresaId`.
//
// gestor/membro pertencem a UMA empresa fixa (`servicos.usuario.empresaId`)
// — nada a decidir, é sempre essa. admin nasce com `empresaId: null`
// ("alcança todas, não pertence a nenhuma" — ver functions/equipe/
// bootstrap-admin.js), então PRECISA escolher em qual empresa está agindo
// antes de criar algo que pertence a uma empresa (fila, tag, lista de
// contatos, campanha...). Sem isto, toda tela de criação travava pro admin
// com "empresaId é obrigatório" — achado testando o preview local (Fase 8,
// ver docs/decisoes.md e functions/equipe/gerir-empresa.js).
//
// A escolha do admin fica em `localStorage` (por navegador, não por conta —
// é só uma conveniência de sessão, não dado de negócio) pra não perguntar de
// novo a cada "criar X" na mesma sessão.

const CHAVE_LOCALSTORAGE = 'macbtools:empresaAtivaId';

function lerEscolhaSalva() {
  try {
    return localStorage.getItem(CHAVE_LOCALSTORAGE) || null;
  } catch {
    return null; // localStorage pode falhar (aba anônima, storage bloqueado) — sem cache não é erro fatal
  }
}

function salvarEscolha(empresaId) {
  try {
    localStorage.setItem(CHAVE_LOCALSTORAGE, empresaId);
  } catch {
    /* melhor esforço — ver lerEscolhaSalva */
  }
}

async function escolherEmpresa(servicos, empresas) {
  return new Promise(resolve => {
    const lista = document.createElement('div');
    lista.className = 'gami-lista-empresas';
    for (const empresa of empresas) {
      const linha = servicos.ui.botao(empresa.nome, () => {
        modal.fechar();
        resolve(empresa);
      }, 'secundario');
      linha.style.display = 'block';
      linha.style.width = '100%';
      linha.style.marginBottom = '8px';
      lista.appendChild(linha);
    }
    const modal = servicos.ui.modal('Em qual empresa?', lista);
  });
}

async function pedirNomeDeNovaEmpresa(servicos) {
  return new Promise(resolve => {
    const form = servicos.ui.form(
      [{ nome: 'nome', rotulo: 'Nome da empresa' }],
      async dados => {
        try {
          const r = await servicos.servidor('criarEmpresa', { nome: dados.nome });
          modal.fechar();
          resolve({ id: r.id, nome: r.nome });
        } catch (err) {
          servicos.avisar('erro', err?.message || 'Não consegui criar a empresa.');
        }
      },
      'Criar empresa',
    );
    const modal = servicos.ui.modal('Nova empresa', form);
  });
}

// Retorna o `empresaId` a usar, ou `null` se o admin cancelou o fluxo (quem
// chama deve simplesmente não prosseguir com o "criar X" nesse caso).
export async function empresaIdAtiva(servicos) {
  if (servicos.usuario.empresaId) return servicos.usuario.empresaId; // gestor/membro: sempre a própria

  const cache = lerEscolhaSalva();
  if (cache) return cache;

  const { empresas } = await servicos.servidor('listarEmpresas', {});

  if (empresas.length === 0) {
    const nova = await pedirNomeDeNovaEmpresa(servicos);
    salvarEscolha(nova.id);
    return nova.id;
  }

  const escolhida = empresas.length === 1 ? empresas[0] : await escolherEmpresa(servicos, empresas);
  salvarEscolha(escolhida.id);
  return escolhida.id;
}
