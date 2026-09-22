// Limites globais de TODA função deste módulo.
//
// Precisa ser importado ANTES de qualquer arquivo que defina função: os
// corpos dos módulos importados rodam na ordem de declaração, e as funções se
// registram na hora em que o módulo é executado (mesmo padrão do
// crm-base-premium, functions/_lib/opcoes.js).
//
// Por que existe: o padrão do Firebase é até 100 instâncias simultâneas por
// função. Numa central de atendimento com envio/recebimento de WhatsApp em
// tempo real, uma função "solta" (sem limite) pode consumir a cota da região
// inteira sozinha se um cliente disparar uma campanha grande — e junto dela,
// a conta.

import { setGlobalOptions } from 'firebase-functions/v2/options';

setGlobalOptions({
  region: 'southamerica-east1',
  // Mais generoso que o chassis (5): atendimento é multiusuário simultâneo
  // por natureza (vários atendentes, várias conversas ao mesmo tempo) — mas
  // ainda um teto, não "sem limite". Revisar por função crítica (webhook da
  // Meta, disparo de campanha) na Fase 1/4 se precisar de valor próprio.
  maxInstances: 20,
  concurrency: 1,
});
