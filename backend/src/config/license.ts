/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import jwt from "jsonwebtoken";

interface LicensePayload {
  licensedTo: string; // nome do cliente/empresa autorizada
  issuedAt: string; // data de emissão (YYYY-MM-DD), só informativo
}

// ==========================================================================
// Proteção de licenciamento do MacbTools.
//
// Como funciona:
// - LICENSE_SECRET: sua chave-mestra privada. NUNCA compartilhe com clientes.
//   Fica só no .env do SEU ambiente de geração de licenças (ou embutida no
//   código antes de compilar, se preferir). É ela que assina/verifica as
//   chaves de licença.
// - LICENSE_KEY: a chave de licença gerada para CADA cliente/instalação,
//   assinada com o LICENSE_SECRET. Vai no .env de cada instalação vendida.
//
// Comportamento:
// - Se LICENSE_SECRET não estiver definido no .env, a checagem é PULADA
//   (modo desenvolvimento — assim seus próprios testes continuam
//   funcionando sem precisar gerar chave).
// - Se LICENSE_SECRET estiver definido, uma LICENSE_KEY válida e não
//   expirada passa a ser OBRIGATÓRIA para o servidor iniciar.
//
// Gere chaves com: npx ts-node src/scripts/generateLicense.ts
// ==========================================================================

export const isLicenseEnforced = (): boolean => {
  return Boolean(process.env.LICENSE_SECRET && process.env.LICENSE_SECRET.trim());
};

export const validateLicense = (): LicensePayload | null => {
  if (!isLicenseEnforced()) {
    return null; // enforcement desligado (sem LICENSE_SECRET configurado)
  }

  const secret = process.env.LICENSE_SECRET as string;
  const key = process.env.LICENSE_KEY;

  if (!key) {
    console.error("\n❌ LICENSE_KEY não configurada. O sistema não pode iniciar.");
    console.error("   Configure a variável LICENSE_KEY no arquivo .env do backend.\n");
    process.exit(1);
  }

  try {
    const payload = jwt.verify(key, secret, { algorithms: ["HS256"] }) as LicensePayload & { exp?: number };
    console.log(`\n✅ Licença válida — instalação autorizada para: ${payload.licensedTo}\n`);
    return payload;
  } catch (err) {
    console.error("\n❌ LICENSE_KEY inválida ou expirada. O sistema não pode iniciar.");
    console.error(`   Detalhe: ${(err as Error).message}\n`);
    process.exit(1);
  }
};
