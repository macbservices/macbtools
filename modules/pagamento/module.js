// PAGAMENTO: conectar o gateway que a instalação vai usar pra receber a
// recarga de saldo dos gestores. Cada cliente MacbTools já trabalha com um
// gateway diferente — por isso a tela deixa escolher, em vez de vir fixa
// num só (ver functions/pagamento/gateways/).
//
// A CHAVE COLADA AQUI NUNCA VOLTA PRA TELA depois de salva — o servidor
// guarda no Secret Manager (functions/_lib/cofre.js) e só devolve uma pista
// de 4 caracteres, o bastante pra confirmar "é a chave que colei ontem?".
//
// A MAIORIA DOS GATEWAYS usa só "Chave de API" + "Segredo do webhook". A
// Efí é diferente (client id/secret/certificado/chave Pix/ambiente) — o
// servidor declara isso em `camposExtras` (ver gateways/index.js) e esta
// tela monta o formulário certo a partir dessa lista, sem precisar saber o
// nome do gateway.

// Lê um arquivo do computador como base64 puro (sem o prefixo
// "data:...;base64,") — é assim que o certificado .p12 vai pro servidor:
// texto dentro do JSON que vira a "chave" salva no cofre (ver
// functions/pagamento/gateways/efi.js).
function lerArquivoComoBase64(arquivo) {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => {
      const resultado = String(leitor.result || '');
      resolve(resultado.split(',')[1] || '');
    };
    leitor.onerror = () => reject(new Error('Não consegui ler o arquivo.'));
    leitor.readAsDataURL(arquivo);
  });
}

export default {
  id: 'pagamento',
  nome: 'Pagamento',
  icone: 'estrela',
  // oculto: fora da barra lateral, mesmo padrão de identidade/avisos/equipe
  // — o endereço existe (Administração → Pagamento aponta pra cá), só não
  // vira link próprio no menu principal.
  menu: { grupo: '_rodape', ordem: 5, oculto: true },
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

      // Campos genéricos — servem pra maioria dos gateways (só chave +
      // segredo de webhook). Escondidos quando o gateway escolhido declara
      // `camposExtras` (hoje, só a Efí).
      const campoChave = servicos.ui.campo('Chave de API');
      cartaoConectar.appendChild(campoChave.wrapper);

      const campoSegredo = servicos.ui.campo('Segredo do webhook (se o gateway pedir)');
      cartaoConectar.appendChild(campoSegredo.wrapper);

      // Onde os campos extras (Efí) entram — montado de novo a cada troca
      // de gateway.
      const wExtras = document.createElement('div');
      cartaoConectar.appendChild(wExtras);

      const urlWebhookP = document.createElement('p');
      urlWebhookP.style.cssText = 'font-size:12.5px;color:var(--cor-texto-fraco);margin:0 0 18px;word-break:break-all';
      cartaoConectar.appendChild(urlWebhookP);

      let refsExtras = {}; // nome do campo -> { input } ou { input, arquivo: true }

      function montarCampoExtra(campo) {
        if (campo.tipo === 'arquivo') {
          const wrapper = document.createElement('div');
          wrapper.className = 'campo';
          const label = document.createElement('label');
          label.textContent = campo.rotulo;
          const input = document.createElement('input');
          input.type = 'file';
          wrapper.append(label, input);
          refsExtras[campo.nome] = { input, arquivo: true };
          return wrapper;
        }
        if (campo.tipo === 'selecao') {
          const wrapper = document.createElement('div');
          wrapper.className = 'campo';
          const label = document.createElement('label');
          label.textContent = campo.rotulo;
          const input = document.createElement('select');
          input.className = 'input';
          for (const opcao of campo.opcoes || []) {
            const o = document.createElement('option');
            o.value = opcao.valor;
            o.textContent = opcao.rotulo;
            input.appendChild(o);
          }
          wrapper.append(label, input);
          refsExtras[campo.nome] = { input };
          return wrapper;
        }
        // texto / senha
        const { wrapper, input } = servicos.ui.campo(campo.rotulo, campo.tipo === 'senha' ? 'password' : 'text');
        refsExtras[campo.nome] = { input };
        return wrapper;
      }

      function atualizarParaGateway(id) {
        const g = e.gateways.find(x => x.id === id);
        servicos.ui.limpar(listaInstrucoes);
        for (const passo of g.instrucoes) {
          const li = document.createElement('li');
          li.textContent = passo;
          listaInstrucoes.appendChild(li);
        }

        const temExtras = Array.isArray(g.camposExtras) && g.camposExtras.length > 0;
        campoChave.wrapper.style.display = temExtras ? 'none' : '';
        campoSegredo.wrapper.style.display = !temExtras && g.usaSegredoWebhook ? '' : 'none';

        servicos.ui.limpar(wExtras);
        refsExtras = {};
        if (temExtras) {
          for (const campo of g.camposExtras) wExtras.appendChild(montarCampoExtra(campo));
        }

        urlWebhookP.textContent = `URL do webhook pra colar no painel do gateway: ${e.urlWebhook}`;
      }

      select.addEventListener('change', () => atualizarParaGateway(select.value));
      atualizarParaGateway(select.value);

      const botaoSalvar = servicos.ui.botao(e.conectado ? 'Trocar' : 'Conectar', async () => {
        const g = e.gateways.find(x => x.id === select.value);
        const temExtras = Array.isArray(g.camposExtras) && g.camposExtras.length > 0;

        botaoSalvar.disabled = true;
        try {
          let chaveApi;
          let segredoWebhook;

          if (temExtras) {
            const dados = {};
            for (const campo of g.camposExtras) {
              const ref = refsExtras[campo.nome];
              if (campo.tipo === 'arquivo') {
                const arquivo = ref.input.files[0];
                if (!arquivo && !campo.opcional) {
                  throw new Error(`Envie o arquivo: ${campo.rotulo}`);
                }
                dados[campo.nome] = arquivo ? await lerArquivoComoBase64(arquivo) : '';
              } else {
                const valor = ref.input.value.trim();
                if (!valor && !campo.opcional) {
                  throw new Error(`Preencha: ${campo.rotulo}`);
                }
                dados[campo.nome] = valor;
              }
            }
            chaveApi = JSON.stringify(dados);
          } else {
            if (!campoChave.input.value.trim()) throw new Error('Cole a chave de API.');
            chaveApi = campoChave.input.value.trim();
            segredoWebhook = campoSegredo.input.value.trim() || undefined;
          }

          const r = await servicos.servidor('conectarGateway', {
            gatewayId: select.value,
            chaveApi,
            segredoWebhook,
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
