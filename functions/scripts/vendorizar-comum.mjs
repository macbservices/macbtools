// O deploy do Firebase Functions só empacota a pasta `functions/` — qualquer
// `import` que escape dela (ex.: `../../modules/_comum/arvore-ura.js`) builda
// local e no emulador, mas quebra em produção com ERR_MODULE_NOT_FOUND
// (achado num deploy real contra um projeto Firebase de verdade, ver
// docs/decisoes.md item 9, que já previa exatamente isto). Mesmo problema que
// o Dockerfile de cloud-run/baileys-worker resolve com `COPY`; aqui a solução
// é copiar pra dentro de `functions/` antes de testar/rodar o emulador/fazer
// deploy, mantendo `modules/_comum/` como única fonte de verdade editável.
//
// Rodado por `npm run pretest` (local) e pelo hook `predeploy` do
// firebase.json (deploy real) — nunca precisa ser chamado manualmente.

import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ_FUNCTIONS = dirname(dirname(fileURLToPath(import.meta.url)));
const RAIZ_REPO = dirname(RAIZ_FUNCTIONS);

// Único arquivo de `modules/_comum/` que algum código em `functions/` importa
// hoje (ver functions/filas/fluxo-atendimento.js) — adicionar aqui se um novo
// import cruzar essa fronteira no futuro.
const ARQUIVOS = ['_comum/arvore-ura.js'];

for (const relativo of ARQUIVOS) {
  const origem = join(RAIZ_REPO, 'modules', relativo);
  const destino = join(RAIZ_FUNCTIONS, '_vendor', relativo);
  mkdirSync(dirname(destino), { recursive: true });
  copyFileSync(origem, destino);
  console.log(`vendorizar-comum: modules/${relativo} -> functions/_vendor/${relativo}`);
}
