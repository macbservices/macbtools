// EQUIPE: quem tem acesso ao MacbTools — convidar, promover/rebaixar,
// desativar, remover. Equivalente React: `frontend/src/pages/Users`. Só
// existe porque `functions/equipe/` existe (achado como lacuna fundamental
// na Fase 7 — sem isto não havia como gerenciar quem acessa o sistema).

const RUBRICA_PAPEL = { admin: 'Administrador', gestor: 'Gestor', membro: 'Membro' };

function formatarReais(centavos) {
  return ((centavos || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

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

    // criarUsuario também exige admin no servidor — mesmo motivo da linha
    // de ações da tabela, mais abaixo.
    if (servicos.usuario.papel === 'admin') {
      caixa.appendChild(servicos.ui.botao('Convidar pessoa', abrirModalConvidar));
    }

    const painelMeuSaldo = document.createElement('div');
    caixa.appendChild(painelMeuSaldo);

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
        desenharMeuSaldo(usuarios.find(u => u.uid === servicos.usuario.uid));
        desenharLista(usuarios);
      } catch (err) {
        servicos.ui.limpar(lista);
        const erro = document.createElement('p');
        erro.className = 'gami-explica';
        erro.textContent = err?.message || 'Não consegui carregar a equipe.';
        lista.appendChild(erro);
      }
    }

    // Só o gestor logado vê isto — é a resposta direta pra "quanto devo
    // pagar": mostra o preço por disparo e o limite que o ADMIN configurou
    // pra ele, o saldo atual, e um jeito de recarregar. Some inteiro se a
    // conta não tem cota configurada (admin, ou gestor sem preço definido
    // ainda) — não faz sentido mostrar "saldo: R$0,00" pra quem nem é
    // cobrado.
    function desenharMeuSaldo(eu) {
      servicos.ui.limpar(painelMeuSaldo);
      if (!eu || eu.papel !== 'gestor' || !eu.precoPorDisparoCentavos) return;

      const cartao = document.createElement('div');
      cartao.className = 'card';
      cartao.style.marginBottom = '18px';

      const h = document.createElement('h3');
      h.textContent = 'Meu saldo de disparo';
      cartao.appendChild(h);

      const p = document.createElement('p');
      p.style.cssText = 'line-height:1.7';
      const restanteHoje =
        eu.limiteDisparosDia == null ? 'sem limite diário' : `${Math.max(0, eu.limiteDisparosDia - (eu.disparosHojeContagem || 0))} de ${eu.limiteDisparosDia} restantes hoje`;
      p.append(
        document.createTextNode(`Saldo atual: `),
        Object.assign(document.createElement('strong'), { textContent: formatarReais(eu.saldoCentavos) }),
        document.createElement('br'),
        document.createTextNode(`Preço por disparo: ${formatarReais(eu.precoPorDisparoCentavos)} · ${restanteHoje}`),
      );
      cartao.appendChild(p);
      cartao.appendChild(servicos.ui.botao('Recarregar saldo', abrirModalRecarregar));
      painelMeuSaldo.appendChild(cartao);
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
        ['Nome', 'Email', 'Papel', 'Status', 'Cota de disparo', ''],
        usuarios.map(u => ({
          Nome: u.nome,
          Email: u.email,
          Papel: RUBRICA_PAPEL[u.papel] || u.papel,
          Status: u.ativo ? 'Ativo' : 'Desativado',
          'Cota de disparo':
            u.papel === 'gestor' && u.precoPorDisparoCentavos
              ? `${formatarReais(u.precoPorDisparoCentavos)}/disparo · ${u.limiteDisparosDia == null ? 'sem limite' : `${u.limiteDisparosDia}/dia`} · saldo ${formatarReais(u.saldoCentavos)}`
              : (u.papel === 'gestor' ? 'sem cota definida' : '—'),
          '': '',
        })),
      );

      // Todo botão desta linha chama uma função que exige admin no servidor
      // (atualizarUsuario/removerUsuario/creditarSaldoManual — ver
      // assertAdmin em cada uma). Um gestor pode abrir esta tela (vê a
      // própria equipe), mas mostrar botões que o servidor vai recusar é
      // convidar pra um erro de permissão sem explicação — por isso a
      // linha inteira de ações só é desenhada pra quem é admin de verdade.
      const souAdmin = servicos.usuario.papel === 'admin';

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
        if (!souAdmin) return; // gestor vê a equipe, não administra ela

        if (u.papel === 'gestor') {
          ultimaCelula.append(
            servicos.ui.botao('Definir cota', () => abrirModalDefinirCota(u), 'secundario'),
            servicos.ui.botao('Recarga manual', () => abrirModalRecargaManual(u), 'secundario'),
            servicos.ui.botao('Conexões permitidas', () => abrirModalConexoesPermitidas(u), 'secundario'),
          );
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

    // Preço em REAIS na tela (é como o admin pensa em dinheiro), convertido
    // pra CENTAVOS só na hora de mandar pro servidor — o servidor só aceita
    // inteiro, de propósito (dinheiro em ponto flutuante é fonte clássica de
    // bug de centavo perdido).
    async function abrirModalDefinirCota(u) {
      const form = servicos.ui.form(
        [
          { nome: 'limiteDisparosDia', rotulo: 'Limite de disparos por dia (deixe vazio para sem limite)' },
          { nome: 'precoPorDisparoReais', rotulo: 'Preço por disparo, em reais (ex.: 0.10)' },
        ],
        async dados => {
          try {
            const mudanca = { uid: u.uid };
            mudanca.limiteDisparosDia = dados.limiteDisparosDia === '' ? null : parseInt(dados.limiteDisparosDia, 10);
            if (dados.precoPorDisparoReais !== '') {
              mudanca.precoPorDisparoCentavos = Math.round(Number(dados.precoPorDisparoReais) * 100);
            }
            await servicos.servidor('atualizarUsuario', mudanca);
            modal.fechar();
            servicos.avisar('ok', `Cota de ${u.nome} atualizada.`);
            await carregarEDesenhar();
          } catch (err) {
            servicos.avisar('erro', err?.message || 'Não consegui salvar a cota.');
          }
        },
        'Salvar',
      );
      const modal = servicos.ui.modal(`Definir cota — ${u.nome}`, form);
    }

    // O admin credita saldo direto, sem passar pelo gateway — pra quando o
    // gestor pagou por fora (transferência) ou pra testar o fluxo de cota
    // sem depender de simular pagamento num gateway em homologação.
    async function abrirModalRecargaManual(u) {
      const form = servicos.ui.form(
        [
          { nome: 'valorReais', rotulo: 'Valor a creditar, em reais' },
          { nome: 'motivo', rotulo: 'Motivo (opcional — fica registrado na auditoria)' },
        ],
        async dados => {
          try {
            await servicos.servidor('creditarSaldoManual', {
              uid: u.uid,
              valorReais: Number(dados.valorReais),
              motivo: dados.motivo || undefined,
            });
            modal.fechar();
            servicos.avisar('ok', `Saldo de ${u.nome} atualizado.`);
            await carregarEDesenhar();
          } catch (err) {
            servicos.avisar('erro', err?.message || 'Não consegui creditar o saldo.');
          }
        },
        'Creditar',
      );
      const modal = servicos.ui.modal(`Recarga manual — ${u.nome}`, form);
    }

    // Quais números (conexões da API Oficial) este gestor pode escolher ao
    // criar campanha. "Todas" é o padrão (null) — o gestor enxerga o que a
    // empresa tem, sem o admin precisar mexer em nada. Marcar conexões
    // específicas troca pra uma lista fechada; desmarcar tudo bloqueia o
    // gestor de disparar por qualquer uma (estado deliberado, não um bug).
    async function abrirModalConexoesPermitidas(u) {
      let conexoes;
      try {
        conexoes = await servicos.db.listarOnde('conexoes', 'empresaId', [u.empresaId]);
      } catch (err) {
        servicos.avisar('erro', err?.message || 'Não consegui carregar as conexões desta empresa.');
        return;
      }

      const caixa = document.createElement('div');

      if (!conexoes.length) {
        const p = document.createElement('p');
        p.className = 'gami-explica';
        p.textContent = 'Esta empresa ainda não tem nenhuma conexão cadastrada.';
        caixa.appendChild(p);
        servicos.ui.modal(`Conexões permitidas — ${u.nome}`, caixa);
        return;
      }

      const linha = texto => {
        const l = document.createElement('label');
        l.style.cssText = 'display:flex;align-items:center;gap:9px;margin:7px 0;font-weight:400;cursor:pointer';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.style.cssText = 'width:16px;height:16px;flex:none';
        l.append(cb, document.createTextNode(texto));
        caixa.appendChild(l);
        return cb;
      };

      const todas = linha('Todas as conexões (padrão — inclui as que forem criadas depois)');
      todas.checked = u.conexoesPermitidas == null;

      const caixasConexao = conexoes.map(c => {
        const cb = linha(`${c.nome || c.id}${c.tipo === 'cloudapi' ? '' : ' (não é API Oficial — não vale pra campanha)'}`);
        cb.checked = Array.isArray(u.conexoesPermitidas) && u.conexoesPermitidas.includes(c.id);
        cb.dataset.conexaoId = c.id;
        return cb;
      });

      todas.addEventListener('change', () => {
        if (todas.checked) for (const cb of caixasConexao) cb.checked = false;
      });
      for (const cb of caixasConexao) {
        cb.addEventListener('change', () => {
          if (cb.checked) todas.checked = false;
        });
      }

      const acoes = document.createElement('div');
      acoes.style.cssText = 'display:flex;gap:10px;margin-top:14px';
      const salvar = servicos.ui.botao('Salvar', async () => {
        const conexoesPermitidas = todas.checked
          ? null
          : caixasConexao.filter(cb => cb.checked).map(cb => cb.dataset.conexaoId);
        salvar.disabled = true;
        try {
          await servicos.servidor('atualizarUsuario', { uid: u.uid, conexoesPermitidas });
          modal.fechar();
          servicos.avisar('ok', `Conexões de ${u.nome} atualizadas.`);
        } catch (err) {
          servicos.avisar('erro', err?.message || 'Não consegui salvar.');
        } finally {
          salvar.disabled = false;
        }
      });
      acoes.append(salvar, servicos.ui.botao('Cancelar', () => modal.fechar(), 'secundario'));
      caixa.appendChild(acoes);

      const modal = servicos.ui.modal(`Conexões permitidas — ${u.nome}`, caixa);
    }

    async function abrirModalRecarregar() {
      const form = servicos.ui.form(
        [{ nome: 'valorReais', rotulo: 'Valor da recarga, em reais (mínimo R$10)' }],
        async dados => {
          try {
            const r = await servicos.servidor('iniciarRecarga', {
              valorReais: Number(dados.valorReais),
              urlRetorno: location.href,
            });
            modal.fechar();
            if (r.checkoutUrl) {
              // Mercado Pago/Asaas/PagBank/Stripe: link de checkout normal.
              window.open(r.checkoutUrl, '_blank', 'noopener');
            } else if (r.pixCopiaECola) {
              // Efí (PIX puro): não tem link — mostra o QR Code e o código
              // pra colar no app do banco. O saldo só entra depois que o
              // webhook confirmar o pagamento (não tem "clicar e já era").
              abrirModalPix(r);
            }
          } catch (err) {
            servicos.avisar('erro', err?.message || 'Não consegui iniciar a recarga.');
          }
        },
        'Iniciar recarga',
      );
      const modal = servicos.ui.modal('Recarregar saldo', form);
    }

    function abrirModalPix({ qrCodeImagem, pixCopiaECola }) {
      const caixa = document.createElement('div');
      caixa.style.cssText = 'text-align:center';

      if (qrCodeImagem) {
        const img = document.createElement('img');
        img.src = qrCodeImagem;
        img.alt = 'QR Code do Pix';
        img.style.cssText = 'width:220px;height:220px;margin:0 auto 14px';
        caixa.appendChild(img);
      }

      const explica = document.createElement('p');
      explica.className = 'gami-explica';
      explica.textContent = 'Escaneie o QR Code ou copie o código abaixo no app do seu banco. O saldo entra automaticamente assim que o pagamento for confirmado.';
      caixa.appendChild(explica);

      const codigo = document.createElement('textarea');
      codigo.readOnly = true;
      codigo.value = pixCopiaECola;
      codigo.className = 'input';
      codigo.style.cssText = 'width:100%;height:80px;margin:10px 0;font-size:11px;resize:none';
      caixa.appendChild(codigo);

      const botaoCopiar = servicos.ui.botao('Copiar código Pix', async () => {
        try {
          await navigator.clipboard.writeText(pixCopiaECola);
          servicos.avisar('ok', 'Código copiado.');
        } catch {
          codigo.select();
          servicos.avisar('erro', 'Não consegui copiar sozinho — selecionei o código, use Ctrl+C.');
        }
      });
      caixa.appendChild(botaoCopiar);

      servicos.ui.modal('Pagar com Pix', caixa);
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
            servicos.avisar('ok', 'Pessoa cadastrada.');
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
