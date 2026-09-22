import { test } from 'node:test';
import assert from 'node:assert';
import {
  campanhasParaIniciar,
  selecionarLoteDeEnvios,
  campanhaEstaConcluida,
  ENVIOS_POR_TICK,
} from '../campanhas/pipeline.js';

function timestampFalso(ms) {
  return { toMillis: () => ms };
}

const AGORA = new Date('2026-01-01T12:00:00Z').getTime();

test('campanhasParaIniciar pega só "programada" com data já vencida', () => {
  const campanhas = [
    { id: 'a', status: 'programada', programadaPara: timestampFalso(AGORA - 1000) },
    { id: 'b', status: 'programada', programadaPara: timestampFalso(AGORA + 1000) },
    { id: 'c', status: 'em_andamento', programadaPara: timestampFalso(AGORA - 1000) },
    { id: 'd', status: 'cancelada', programadaPara: timestampFalso(AGORA - 1000) },
  ];
  assert.deepEqual(campanhasParaIniciar(campanhas, AGORA).map(c => c.id), ['a']);
});

test('selecionarLoteDeEnvios respeita o limite por tick, não manda tudo de uma vez', () => {
  const pendentes = Array.from({ length: 100 }, (_, i) => ({ id: `env-${i}` }));
  const lote = selecionarLoteDeEnvios(pendentes);
  assert.equal(lote.length, ENVIOS_POR_TICK);
  assert.equal(lote[0].id, 'env-0');
});

test('selecionarLoteDeEnvios não quebra com menos itens que o limite', () => {
  const pendentes = [{ id: 'a' }, { id: 'b' }];
  assert.equal(selecionarLoteDeEnvios(pendentes).length, 2);
});

test('campanhaEstaConcluida é falso enquanto sobra envio pendente', () => {
  assert.equal(campanhaEstaConcluida({ totalDeEnvios: 10, enviosResolvidos: 9 }), false);
});

test('campanhaEstaConcluida é verdadeiro quando todo envio foi resolvido (enviado ou falhou)', () => {
  assert.equal(campanhaEstaConcluida({ totalDeEnvios: 10, enviosResolvidos: 10 }), true);
});

test('campanhaEstaConcluida é falso pra campanha que ainda não teve nenhum envio preparado (totalDeEnvios 0)', () => {
  assert.equal(campanhaEstaConcluida({ totalDeEnvios: 0, enviosResolvidos: 0 }), false);
});
