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

  function collection(caminho) {
    const filtros = [];
    const api = {
      where(campo, op, valor) {
        filtros.push([campo, op, valor]);
        return api;
      },
      orderBy() {
        return api; // ordenação não importa pros testes que usam isto (listas pequenas)
      },
      limit() {
        return api;
      },
      async get() {
        const todos = [...colecaoDe(caminho).entries()]
          .filter(([, dados]) => combina(dados, filtros))
          .map(([id, dados]) => ({ id, data: () => dados }));
        return { empty: todos.length === 0, docs: todos };
      },
      async add(dados) {
        const id = `falso-${proximoId++}`;
        colecaoDe(caminho).set(id, limpar(dados));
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
        colecaoDe(colecaoCaminho).set(id, limpar(dados));
      },
      async update(dados) {
        const atual = colecaoDe(colecaoCaminho).get(id) || {};
        colecaoDe(colecaoCaminho).set(id, { ...atual, ...limpar(dados) });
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
// tentar simular, marca com um valor reconhecível (`__FALSO_TIMESTAMP__`/
// soma manual pro increment), o suficiente pros testes de ordenação/
// contagem que usam isto.
function limpar(dados) {
  const limpo = {};
  for (const [k, v] of Object.entries(dados)) {
    const nomeClasse = v && v.constructor && v.constructor.name;
    if (nomeClasse === 'ServerTimestampTransform') {
      limpo[k] = { toMillis: () => Date.now() }; // formato mínimo que compararTempo() do módulo de atendimento espera
      continue;
    }
    if (nomeClasse === 'NumericIncrementTransform' || nomeClasse === 'DeleteTransform') {
      continue; // increment/delete: nenhum teste desta suíte depende do valor final desses campos
    }
    limpo[k] = v;
  }
  return limpo;
}
