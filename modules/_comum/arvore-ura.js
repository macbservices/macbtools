// A URA (menu por digitação, tipo "digite 1 para Vendas, 2 para Suporte") é
// uma árvore: cada `opcoesDeMenu/{id}` tem um `parentId` (raiz = null) e um
// `opcao` (o texto que o contato digita para escolher aquele item — "1",
// "2", etc.). Reescrita de `QueueOption.ts` (auto-referencial no Postgres),
// só que aqui a árvore é montada em memória a partir da lista plana — é o
// mesmo dado, Firestore não tem JOIN recursivo.
//
// Tudo neste arquivo é PURO (sem Firestore/rede) de propósito: é a lógica
// que decide o que acontece quando um contato responde um menu, e é
// exatamente o tipo de regra que precisa de teste automatizado — um bug
// aqui trava a conversa de um cliente de verdade no meio do menu.
//
// ⚠️ MORA EM `modules/_comum/`, e não em `functions/filas/` (onde nasceu),
// porque é usado nos DOIS lados: pelas Cloud Functions
// (`functions/filas/fluxo-atendimento.js`, decide o que fazer com uma
// mensagem recebida) E pela tela (`modules/macbtools-filas/module.js`,
// desenha o editor da árvore) — e `functions/` não é servido como arquivo
// estático pela hospedagem (fica de fora do bundle do chassis), então um
// módulo de tela não pode importar de lá. `modules/_comum/` é exatamente o
// lugar do chassis pra "ajuda pura, não presa a um módulo só" (mesmo
// convênio do `campo-imagem.js`/`tempo.js` do crm-base-premium). O lado das
// Functions importa este arquivo por caminho relativo — mesma pendência de
// empacotamento já registrada em docs/decisoes.md, item 9.

// Recebe a lista plana de `opcoesDeMenu` de UMA fila e monta a árvore
// (cada nó ganha `filhos: []`). Raiz = itens com `parentId` null/ausente.
export function montarArvore(opcoesFlat) {
  const porId = new Map(opcoesFlat.map(o => [o.id, { ...o, filhos: [] }]));
  const raizes = [];

  for (const opcao of porId.values()) {
    if (opcao.parentId && porId.has(opcao.parentId)) {
      porId.get(opcao.parentId).filhos.push(opcao);
    } else {
      raizes.push(opcao);
    }
  }

  // Ordena cada nível pelo campo `opcao` (o dígito) — "1" antes de "2" antes
  // de "10" seria errado com sort padrão de string alfabética; comparação
  // numérica quando os dois lados são números evita essa pegadinha.
  const ordenar = lista => {
    lista.sort((a, b) => {
      const na = Number(a.opcao);
      const nb = Number(b.opcao);
      if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
      return String(a.opcao).localeCompare(String(b.opcao));
    });
    lista.forEach(o => ordenar(o.filhos));
  };
  ordenar(raizes);

  return raizes;
}

// Monta o texto do menu a partir dos nós de um nível (ex.: para enviar como
// mensagem: "1 - Vendas\n2 - Suporte"). `titulo`/`mensagem` seguem os nomes
// de campo do `QueueOption.ts` atual.
export function textoDoMenu(nos) {
  return nos.map(no => `${no.opcao} - ${no.titulo}`).join('\n');
}

// O CORAÇÃO da URA: dado o nível atual (lista de nós irmãos) e o que o
// contato digitou, decide o que fazer a seguir.
//
// Três resultados possíveis, cada um tratado de um jeito diferente por quem
// chama esta função:
//   { tipo: 'invalido' }               — digitou algo que não bate com
//                                         nenhuma opção deste nível; reenviar
//                                         o mesmo menu (não trava, não some)
//   { tipo: 'submenu', nos, mensagem } — a opção escolhida tem filhos; desce
//                                         um nível e manda o próximo menu
//   { tipo: 'fim', opcao }             — a opção escolhida é uma folha
//                                         (sem filhos); quem chama decide o
//                                         que "fim" significa pro produto —
//                                         hoje, atribuir a `filaId` dela ao
//                                         ticket (ver mensageria.js)
export function processarEscolha(nosDoNivel, textoDigitado) {
  const escolhido = nosDoNivel.find(no => String(no.opcao).trim() === String(textoDigitado).trim());

  if (!escolhido) {
    return { tipo: 'invalido' };
  }

  if (escolhido.filhos.length) {
    return { tipo: 'submenu', nos: escolhido.filhos, mensagem: textoDoMenu(escolhido.filhos) };
  }

  return { tipo: 'fim', opcao: escolhido };
}
