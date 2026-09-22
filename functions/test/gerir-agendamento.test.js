import { test } from 'node:test';
import assert from 'node:assert';
import { validarAgendamento } from '../agendamentos/gerir-agendamento.js';

const AGORA = new Date('2026-01-01T12:00:00Z').getTime();
const DAQUI_UMA_HORA = AGORA + 60 * 60 * 1000;
const UMA_HORA_ATRAS = AGORA - 60 * 60 * 1000;

test('validarAgendamento aceita corpo e data futura', () => {
  assert.deepEqual(validarAgendamento({ corpo: 'Lembrete', enviarEmMs: DAQUI_UMA_HORA }, AGORA), []);
});

test('validarAgendamento acusa corpo vazio', () => {
  assert.deepEqual(validarAgendamento({ corpo: '', enviarEmMs: DAQUI_UMA_HORA }, AGORA), [
    'corpo da mensagem é obrigatório',
  ]);
});

test('validarAgendamento acusa data no passado', () => {
  assert.deepEqual(validarAgendamento({ corpo: 'oi', enviarEmMs: UMA_HORA_ATRAS }, AGORA), [
    'data de envio precisa ser no futuro',
  ]);
});

test('validarAgendamento acusa data ausente/inválida', () => {
  assert.deepEqual(validarAgendamento({ corpo: 'oi', enviarEmMs: NaN }, AGORA), [
    'data de envio é obrigatória',
  ]);
  assert.deepEqual(validarAgendamento({ corpo: 'oi', enviarEmMs: undefined }, AGORA), [
    'data de envio é obrigatória',
  ]);
});
