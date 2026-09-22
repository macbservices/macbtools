// Sanity check da geração de QR Code no servidor (não é o worker inteiro —
// só confirma que a biblioteca gera um data URL de imagem de verdade, já que
// isso é o que o módulo `macbtools-conexoes` recebe e desenha como `<img>`).
import { test } from 'node:test';
import assert from 'node:assert';
import QRCode from 'qrcode';

test('QRCode.toDataURL gera um data URL de PNG a partir de um texto qualquer', async () => {
  const dataUrl = await QRCode.toDataURL('1@ABCDEF,texto-de-exemplo-do-baileys', {
    margin: 1,
    width: 280,
  });
  assert.match(dataUrl, /^data:image\/png;base64,/);
  assert.ok(dataUrl.length > 100, 'um QR Code de verdade não cabe numa string curta');
});
