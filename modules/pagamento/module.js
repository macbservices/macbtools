// PAGAMENTO: conectar o gateway que a instalação vai usar pra receber a
// recarga de saldo dos gestores. Cada cliente MacbTools já trabalha com um
// gateway diferente — por isso a tela deixa escolher, em vez de vir fixa
// num só (ver functions/pagamento/gateways/).
//
// A CHAVE COLADA AQUI NUNCA VOLTA PRA TELA depois de salva — o servidor
// guarda no Secret Manager (functions/_lib/cofre.js) e só devolve uma pista
// de 4 caracteres, o bastante pra confirmar "é a chave que colei ontem?".

export default {
  id: 'pagamento',
  nome: 'Pagamento',
  icone: 'estrela',
  menu: { grupo: '_rodape', ordem: 5 },
  acesso: 'admin',

  async montarTela(caixa, servicos) {
    const titulo = document.createElement('h1');
    titulo.className = 'pagina-titulo';
    titulo.textContent = 'Pagamento';
    caixa.appendChild(titulo);

    const explica = document.createElement('p');
    explica.className = 'gami-explica';
    explica.textContent =
      'Conecte o meio de pagamento que vocês já usam. É por aqui que os gestores ' +
      'recarregam o próprio saldo pra disparar campanha (ver Equipe → cota de disparo).';
    caixa.appendChild(explica);

    const cartaoStatus = document.createElement('div');
    cartaoStatus.className = 'card';
    caixa.appendChild(cartaoStatus);

    const cartaoConectar = document.createElement('div');
    cartaoConectar.className = 'card';
    cartaoConectar.style.marginTop = '18px';
    caixa.appendChild(cartaoConectar);

    let estado;
    try {
      estado = await servicos.servidor('statusGateway', {});
    } catch (err) {
      cartaoStatus.textContent = err?.message || 'Não consegui carregar o status do pagamento.';
      return;
    }

    desenharStatus(estado);
    desenharFormularioConectar(estado);

    function desenharStatus(e) {
      servicos.ui.limpar(cartaoStatus);
      const h = document.createElement('h3');
      h.textContent = 'Conexão atual';
      cartaoStatus.appendChild(h);

      if (!e.conectado) {
        const p = document.createElement('p');
        p.className = 'gami-explica';
        p.textContent = 'Nenhum gateway conectado ainda.';
        cartaoStatus.appendChild(p);
        return;
      }

      const nomeGateway = (e.gateways.find(g => g.id === e.conectado.gatewayId) || {}).nome || e.conectado.gatewayId;
      const p = document.createElement('p');
      p.innerHTML = ''; // sem HTML solto — monta por nó, mesmo padrão do resto da carcaça
      p.append(
        document.createTextNode(`Gateway: `),
        Object.assign(document.createElement('strong'), { textContent: nomeGateway }),
        document.createTextNode(` · Chave: ${e.conectado.chaveHint}`),
      );
      cartaoStatus.appendChild(p);
    }

    function desenharFormularioConectar(e) {
      servicos.ui.limpar(cartaoConectar);

      const h = document.createElement('h3');
      h.textContent = e.conectado ? 'Trocar de gateway' : 'Conectar um gateway';
      cartaoConectar.appendChild(h);

      const wSeletor = document.createElement('div');
      wSeletor.className = 'campo';
      const lblSeletor = document.createElement('label');
      lblSeletor.textContent = 'Gateway';
      const select = document.createElement('select');
      select.className = 'input';
      for (const g of e.gateways) {
        const o = document.createElement('option');
        o.value = g.id;
        o.textContent = g.nome;
        select.appendChild(o);
      }
      wSeletor.append(lblSeletor, select);
      cartaoConectar.appendChild(wSeletor);

      const listaInstrucoes = document.createElement('ol');
      listaInstrucoes.style.cssText = 'color:var(--cor-texto-fraco);font-size:13px;line-height:1.6;margin:10px 0 18px;padding-left:20px';
      cartaoConectar.appendChild(listaInstrucoes);

      const campoChave = servicos.ui.campo('Chave de API');
      cartaoConectar.appendChild(campoChave.wrapper);

      const campoSegredo = servicos.ui.campo('Segredo do webhook (se o gateway pedir)');
      cartaoConectar.appendChild(campoSegredo.wrapper);

      const urlWebhookP = document.createElement('p');
      urlWebhookP.style.cssText = 'font-size:12.5px;color:var(--cor-texto-fraco);margin:0 0 18px;word-break:break-all';
      cartaoConectar.appendChild(urlWebhookP);

      function atualizarParaGateway(id) {
        const g = e.gateways.find(x => x.id === id);
        servicos.ui.limpar(listaInstrucoes);
        for (const passo of g.instrucoes) {
          const li = document.createElement('li');
          li.textContent = passo;
          listaInstrucoes.appendChild(li);
        }
        campoSegredo.wrapper.style.display = g.usaSegredoWebhook ? '' : 'none';
        urlWebhookP.textContent = `URL do webhook pra colar no painel do gateway: ${e.urlWebhook}`;
      }

      select.addEventListener('change', () => atualizarParaGateway(select.value));
      atualizarParaGateway(select.value);

      const botaoSalvar = servicos.ui.botao(e.conectado ? 'Trocar' : 'Conectar', async () => {
        if (!campoChave.input.value.trim()) {
          servicos.avisar('erro', 'Cole a chave de API.');
          return;
        }
        botaoSalvar.disabled = true;
        try {
          const r = await servicos.servidor('conectarGateway', {
            gatewayId: select.value,
            chaveApi: campoChave.input.value.trim(),
            segredoWebhook: campoSegredo.input.value.trim() || undefined,
          });
          servicos.avisar('ok', `${r.nome} conectado.`);
          campoChave.input.value = '';
          campoSegredo.input.value = '';
          estado = await servicos.servidor('statusGateway', {});
          desenharStatus(estado);
          desenharFormularioConectar(estado);
        } catch (err) {
          servicos.avisar('erro', err?.message || 'Não consegui conectar agora.');
        } finally {
          botaoSalvar.disabled = false;
        }
      });
      cartaoConectar.appendChild(botaoSalvar);
    }
  },
};
