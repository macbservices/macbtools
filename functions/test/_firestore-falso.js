// Um Firestore FALSO, em memória, só com o pedaço da API que o código deste
// projeto realmente usa (collection/doc, where com '==' e 'in', get/add/
// set/update). Não é o emulador — é um dublê rápido pra testar a
// ORQUESTRAÇÃO (quem chama quem, em que ordem, com que dado) sem precisar
// do Firebase de verdade. A lógica de decisão em si (o que fazer com cada
// caso) já é testada à parte, pura, em arvore-ura.test.js e
// fluxo-atendimento.test.js — isto aqui testa a cola entre as duas coisas.

export function criarFirestoreFalso() {
  const colecoes = new Map(); // caminho -> Map(id -> dados)
  let proximoId = 1; // por instância — cada teste começa do zero, IDs previsíveis

  // Relógio falso e SEMPRE crescente pro `serverTimestamp()` — um `Date.now()`
  // de verdade dá o MESMO milissegundo pra várias escritas seguidas dentro
  // de um teste síncrono, e aí `orderBy('criadaEm')` vira sorte. Cada
  // instância tem o próprio relógio, então testes não interferem uns nos
  // outros.
  let proximoInstanteMs = 1;
  function proximoInstante() {
    return proximoInstanteMs++;
  }

  function colecaoDe(caminho) {
    if (!colecoes.has(caminho)) colecoes.set(caminho, new Map());
    return colecoes.get(caminho);
  }

  function combina(dados, filtros) {
    return filtros.every(([campo, op, valor]) => {
      if (op === '==') return dados[campo] === valor;
      if (op === 'in') return valor.includes(dados[campo]);
      throw new Error(`Firestore falso: operador não suportado "${op}"`);
    });
  }

  function valorParaOrdenar(dados, campo) {
    const v = dados[campo];
    return v && typeof v.toMillis === 'function' ? v.toMillis() : v;
  }

  function collection(caminho) {
    const filtros = [];
    let ordem = null; // { campo, direcao }
    let limiteN = null;
    const api = {
      where(campo, op, valor) {
        filtros.push([campo, op, valor]);
        return api;
      },
      orderBy(campo, direcao = 'asc') {
        ordem = { campo, direcao };
        return api;
      },
      limit(n) {
        limiteN = n;
        return api;
      },
      async get() {
        let todos = [...colecaoDe(caminho).entries()]
          .filter(([, dados]) => combina(dados, filtros))
          .map(([id, dados]) => ({ id, data: () => dados }));

        if (ordem) {
          const sinal = ordem.direcao === 'desc' ? -1 : 1;
          todos.sort((a, b) => {
            const va = valorParaOrdenar(a.data(), ordem.campo);
            const vb = valorParaOrdenar(b.data(), ordem.campo);
            return va < vb ? -1 * sinal : va > vb ? 1 * sinal : 0;
          });
        }
        if (limiteN != null) todos = todos.slice(0, limiteN);

        return { empty: todos.length === 0, docs: todos };
      },
      async add(dados) {
        const id = `falso-${proximoId++}`;
        colecaoDe(caminho).set(id, limpar(dados, proximoInstante));
        return { id };
      },
    };
    return api;
  }

  function doc(caminho) {
    const i = caminho.lastIndexOf('/');
    const colecaoCaminho = caminho.slice(0, i);
    const id = caminho.slice(i + 1);
    return {
      async get() {
        const dados = colecaoDe(colecaoCaminho).get(id);
        return { exists: dados !== undefined, id, data: () => dados };
      },
      async set(dados) {
        colecaoDe(colecaoCaminho).set(id, limpar(dados, proximoInstante));
      },
      async update(dados) {
        const atual = colecaoDe(colecaoCaminho).get(id) || {};
        colecaoDe(colecaoCaminho).set(id, { ...atual, ...limpar(dados, proximoInstante) });
      },
      async delete() {
        colecaoDe(colecaoCaminho).delete(id);
      },
    };
  }

  return {
    collection,
    doc,
    // Acesso direto pro teste inspecionar o que ficou gravado, sem precisar
    // de outro `get()` por caminho.
    _dump(caminho) {
      return [...colecaoDe(caminho).entries()].map(([id, dados]) => ({ id, ...dados }));
    },
  };
}

// `FieldValue.serverTimestamp()`/`.increment()` do firebase-admin são
// instâncias de classes internas tipo `ServerTimestampTransform`/
// `NumericIncrementTransform` — objetos-sentinela que o Firestore de
// verdade resolve no servidor. O falso não sabe resolvê-los; em vez de
// tentar simular, marca `serverTimestamp()` com o próximo instante do
// relógio falso (sempre crescente — ver `proximoInstante` acima) e ignora
// increment/delete (nenhum teste desta suíte depende do valor final desses
// dois campos).
function limpar(dados, proximoInstante) {
  const limpo = {};
  for (const [k, v] of Object.entries(dados)) {
    const nomeClasse = v && v.constructor && v.constructor.name;
    if (nomeClasse === 'ServerTimestampTransform') {
      const ms = proximoInstante();
      limpo[k] = { toMillis: () => ms }; // formato mínimo que compararTempo() do módulo de atendimento espera
      continue;
    }
    if (nomeClasse === 'NumericIncrementTransform' || nomeClasse === 'DeleteTransform') {
      continue;
    }
    limpo[k] = v;
  }
  return limpo;
}
