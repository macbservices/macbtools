import { test } from 'node:test';
import assert from 'node:assert';
import { serializarSessao, desserializarSessao } from '../src/sessao-firestore.js';

test('desserializarSessao devolve creds novas quando não há nada salvo (conexão nova)', () => {
  const { creds, keys } = desserializarSessao(null);
  assert.ok(creds); // initAuthCreds() do Baileys sempre devolve um objeto
  assert.deepEqual(keys, {});
});

test('serializar + desserializar é o inverso um do outro (round-trip)', () => {
  const credsOriginais = { noiseKey: { public: Buffer.from([1, 2, 3]) }, registered: false };
  const keysOriginais = { sessions: { abc: { chave: Buffer.from([4, 5, 6]) } } };

  const texto = serializarSessao(credsOriginais, keysOriginais);
  const { creds, keys } = desserializarSessao(texto);

  assert.equal(creds.registered, false);
  assert.ok(Buffer.isBuffer(creds.noiseKey.public), 'Buffer precisa sobreviver ao round-trip (é isso que o BufferJSON do Baileys resolve)');
  assert.deepEqual([...creds.noiseKey.public], [1, 2, 3]);
  assert.deepEqual([...keys.sessions.abc.chave], [4, 5, 6]);
});
