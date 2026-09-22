// Monta um `firestore.rules` de VERDADE a partir de `firestore.rules.fragment`
// — só pra rodar o emulador localmente e testar as regras (Fase 7). No dia
// da integração real com um clone do crm-base-premium, o fragmento é colado
// à mão dentro do firestore.rules da carcaça (ver docs/decisoes.md, item 6);
// este script existe só pra não precisar fazer essa colagem manual toda vez
// que for rodar `npm run test:regras` localmente.
//
// O arquivo gerado (`test/rules/firestore.rules.gerado`) não é commitado —
// ver .gitignore.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const fragmento = readFileSync(join(raiz, 'firestore.rules.fragment'), 'utf8');

// Remove o comentário de cabeçalho do arquivo (linhas antes do marcador de
// HELPERS) — é documentação pra quem lê o fragmento, não faz parte da regra.
const inicioHelpers = fragmento.indexOf('/* ====');
const corpo = fragmento.slice(inicioHelpers);

const montado = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

${corpo}
  }
}
`;

const destino = join(raiz, 'test', 'rules', 'firestore.rules.gerado');
mkdirSync(dirname(destino), { recursive: true });
writeFileSync(destino, montado);
console.log(`Regras montadas em ${destino}`);
