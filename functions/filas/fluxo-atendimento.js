// Decide o que fazer com uma mensagem de texto recebida, ANTES dela virar
// só "mais uma mensagem no ticket": se a empresa tem mais de uma fila e o
// ticket ainda não foi encaminhado a nenhuma, a mensagem pode ser a escolha
// de um menu (nível 0 = lista de filas; níveis seguintes = árvore de
// `opcoes-ura` da fila escolhida, ver arvore-ura.js).
//
// PURO de propósito, mesmo motivo do arvore-ura.js: é a regra que decide se
// a conversa anda ou trava, e trava de verdade (cliente digitando e nada
// acontece) é o tipo de bug que só aparece em produção se não tiver teste.

// Cópia vendorizada de `modules/_comum/arvore-ura.js` (fonte de verdade,
// também usada pelo frontend) — o deploy do Firebase Functions só empacota
// `functions/`, então um `import` que escape dela quebra em produção com
// ERR_MODULE_NOT_FOUND (achado num deploy real; ver docs/decisoes.md item 9 e
// functions/scripts/vendorizar-comum.mjs, rodado antes de testar/deployar).
import { montarArvore, processarEscolha, textoDoMenu } from '../_vendor/_comum/arvore-ura.js';

// `ticket`: precisa de `filaId` (null = ainda não decidido) e `noAtualId`
// (null = nível 0/raiz da URA da fila já escolhida, ou nível 0 = escolha de
// fila, se `filaId` também for null).
// `filas`: lista de filas da empresa (para o menu de nível 0, quando há mais
// de uma).
// `opcoesDaFilaEscolhida`: lista plana de `opcoes-ura` só da fila já
// atribuída ao ticket (vazia se a fila não tem submenu configurado).
//
// Devolve sempre um destes formatos, e quem chama (mensageria.js) decide
// como agir:
//   { tipo: 'nada_a_fazer' }                         — segue fluxo normal (mensagem vira ticket comum)
//   { tipo: 'enviar_menu_filas', mensagem, filas }    — manda a lista de filas, ticket permanece indeciso
//   { tipo: 'atribuir_fila', filaId, ticket: {...} }  — grava a fila escolhida no ticket
//   { tipo: 'enviar_submenu', mensagem, noAtualId }   — desceu um nível da URA da fila
//   { tipo: 'fim_de_menu', mensagem }                 — chegou numa folha da URA; manda a mensagem final
//   { tipo: 'opcao_invalida', mensagem }              — reenviar o menu atual (contato digitou besteira)
export function decidirFluxo({ filas, opcoesDaFilaEscolhida, ticket, textoDigitado }) {
  const semEscolhaDeFila = !ticket.filaId;
  const maisDeUmaFila = filas.length > 1;

  // Ticket novo (sem fila) e só existe uma fila na empresa: não há o que
  // perguntar, atribui direto — pedir pra escolher entre 1 opção só é
  // fricção sem propósito.
  if (semEscolhaDeFila && !maisDeUmaFila) {
    if (filas.length === 1) {
      return { tipo: 'atribuir_fila', filaId: filas[0].id };
    }
    return { tipo: 'nada_a_fazer' }; // nenhuma fila cadastrada ainda — não há URA possível
  }

  // Ticket novo, várias filas: a mensagem atual É a escolha (ou é a
  // primeira mensagem, e quem chama decide se manda o menu antes de tratar
  // como escolha — ver nota em mensageria.js).
  if (semEscolhaDeFila && maisDeUmaFila) {
    const arvoreDeFilas = filas.map((f, i) => ({
      id: f.id,
      opcao: String(i + 1),
      titulo: f.nome,
      filhos: [],
    }));
    if (textoDigitado === null) {
      return { tipo: 'enviar_menu_filas', mensagem: textoDoMenu(arvoreDeFilas), filas };
    }
    const resultado = processarEscolha(arvoreDeFilas, textoDigitado);
    if (resultado.tipo === 'invalido') {
      return { tipo: 'opcao_invalida', mensagem: textoDoMenu(arvoreDeFilas) };
    }
    return { tipo: 'atribuir_fila', filaId: resultado.opcao.id };
  }

  // Fila já escolhida, mas ela tem uma URA de submenu configurada e o
  // ticket ainda está navegando nela (`noAtualId` != 'concluido').
  if (ticket.filaId && ticket.noAtualId !== 'concluido' && opcoesDaFilaEscolhida.length) {
    const arvore = montarArvore(opcoesDaFilaEscolhida);
    const nivelAtual = ticket.noAtualId
      ? encontrarNo(arvore, ticket.noAtualId)?.filhos || []
      : arvore;

    if (textoDigitado === null) {
      return { tipo: 'enviar_submenu', mensagem: textoDoMenu(nivelAtual), noAtualId: ticket.noAtualId };
    }

    const resultado = processarEscolha(nivelAtual, textoDigitado);
    if (resultado.tipo === 'invalido') {
      return { tipo: 'opcao_invalida', mensagem: textoDoMenu(nivelAtual) };
    }
    if (resultado.tipo === 'submenu') {
      return { tipo: 'enviar_submenu', mensagem: resultado.mensagem, noAtualId: resultado.nos[0].parentId };
    }
    // 'fim': folha da URA — manda a mensagem dela e encerra a navegação.
    return { tipo: 'fim_de_menu', mensagem: resultado.opcao.mensagem || resultado.opcao.titulo };
  }

  return { tipo: 'nada_a_fazer' };
}

function encontrarNo(nos, id) {
  for (const no of nos) {
    if (no.id === id) return no;
    const achado = encontrarNo(no.filhos, id);
    if (achado) return achado;
  }
  return null;
}
