// Agregações do dashboard — reescrita das consultas SQL de
// `dashboardRoutes.ts` (GET /dashboard, /dashboard/ticketsUsers,
// /dashboard/ticketsDay) como funções puras sobre a lista de tickets já
// carregada no client, em vez de uma Cloud Function/consulta agregada no
// servidor.
//
// Por que no client e não numa Cloud Function: o Firestore não tem `GROUP
// BY` nem `COUNT` de verdade (cada agregação custaria ler os mesmos
// documentos de um jeito ou de outro), e o volume de tickets de UMA empresa
// cabe tranquilo na tela sem paginação chata — ler tudo com
// `servicos.db.observar('tickets', ...)` (já usado pelo módulo de
// atendimento) e agregar aqui é mais simples que manter uma Function extra
// só pra isso. Se um dia o volume justificar, é candidato a Cloud Function
// com contadores incrementais — não antecipar agora.

export function contarPorStatus(tickets) {
  const contagem = { aberto: 0, pendente: 0, fechado: 0 };
  for (const t of tickets) {
    if (t.status in contagem) contagem[t.status] += 1;
  }
  return contagem;
}

export function contarPorUsuario(tickets, usuariosPorId) {
  const contagem = new Map();
  for (const t of tickets) {
    if (!t.userId) continue;
    contagem.set(t.userId, (contagem.get(t.userId) || 0) + 1);
  }
  return [...contagem.entries()]
    .map(([userId, total]) => ({ userId, nome: usuariosPorId.get(userId)?.nome || userId, total }))
    .sort((a, b) => b.total - a.total);
}

// Últimos `dias` dias, incluindo hoje, com zero pros dias sem ticket — um
// gráfico com buraco nos dias sem dado é pior que um com barra zerada.
export function contarPorDia(tickets, dias = 7, hoje = new Date()) {
  const porDia = new Map();
  for (let i = dias - 1; i >= 0; i -= 1) {
    const data = new Date(hoje);
    data.setDate(data.getDate() - i);
    porDia.set(chaveDoDia(data), 0);
  }

  for (const t of tickets) {
    const ms = compararTempo(t.criadoEm);
    if (!ms) continue;
    const chave = chaveDoDia(new Date(ms));
    if (porDia.has(chave)) porDia.set(chave, porDia.get(chave) + 1);
  }

  return [...porDia.entries()].map(([dia, total]) => ({ dia, total }));
}

function chaveDoDia(data) {
  return data.toISOString().slice(0, 10); // "AAAA-MM-DD" — comparável e ordenável como string
}

function compararTempo(valor) {
  if (!valor) return 0;
  if (typeof valor.toMillis === 'function') return valor.toMillis();
  return 0;
}
