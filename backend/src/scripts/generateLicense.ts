/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

/* eslint-disable no-console */
import jwt from "jsonwebtoken";
import * as readline from "readline";

// ==========================================================================
// Gerador de chaves de licença do MacbTools.
//
// Use este script SOMENTE no seu ambiente (nunca no servidor do cliente).
// Ele gera uma LICENSE_KEY assinada com o seu LICENSE_SECRET — essa chave
// é o que você entrega pro cliente colar no .env dele.
//
// NOTA: chaves geradas por este script NÃO suportam revogação remota (isso
// exige o Painel de Licenças em PHP, que gera um ID de licença consultável).
// Use este script só como alternativa rápida offline; pra poder revogar
// clientes remotamente depois, gere as licenças pelo Painel de Licenças.
//
// Rodar com:  npx ts-node src/scripts/generateLicense.ts
// (dentro da pasta backend/, com LICENSE_SECRET definido no seu .env local)
// ==========================================================================

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

const ask = (question: string): Promise<string> =>
  new Promise(resolve => rl.question(question, resolve));

(async () => {
  const secret = process.env.LICENSE_SECRET;

  if (!secret) {
    console.error(
      "\n❌ Defina LICENSE_SECRET no seu .env antes de gerar uma licença.\n" +
        "   Gere um valor forte com: openssl rand -base64 32\n"
    );
    process.exit(1);
  }

  const licensedTo = await ask("Nome do cliente/empresa licenciada: ");
  const expiresInput = await ask(
    "Validade em dias (deixe em branco para licença sem expiração): "
  );

  const payload = {
    licensedTo,
    issuedAt: new Date().toISOString().slice(0, 10)
  };

  const options: jwt.SignOptions = {};
  if (expiresInput.trim()) {
    options.expiresIn = `${parseInt(expiresInput.trim(), 10)}d`;
  }

  const token = jwt.sign(payload, secret as string, options);

  console.log("\n✅ Chave de licença gerada:\n");
  console.log(token);
  console.log(
    "\nEntregue essa chave pro cliente colar como LICENSE_KEY no .env do backend dele.\n" +
      "Lembre-se: o LICENSE_SECRET tem que ser o MESMO em todas as instalações\n" +
      "(é ele que fica fixo no código/config que você distribui), só a\n" +
      "LICENSE_KEY muda por cliente.\n"
  );

  rl.close();
})();
