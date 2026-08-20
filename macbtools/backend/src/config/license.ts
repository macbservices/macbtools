/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import jwt from "jsonwebtoken";
import axios from "axios";

interface LicensePayload {
  licenseId?: string; // id da licença no Painel de Licenças (para revogação remota)
  licensedTo: string; // nome do cliente/empresa autorizada
  issuedAt: string; // data de emissão (YYYY-MM-DD), só informativo
}

const LICENSE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000; // checa a cada 6 horas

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

// ==========================================================================
// Revogação remota (opcional).
//
// Se LICENSE_PANEL_URL estiver configurado no .env, o backend consulta
// periodicamente o Painel de Licenças pra confirmar que a licença continua
// ativa. Se o painel responder que foi revogada, o processo é encerrado.
//
// Comportamento em caso de falha de rede/painel fora do ar: NÃO bloqueia
// (fail-open) — só uma resposta explícita de "revogada" derruba o sistema,
// pra instabilidade de internet não prejudicar um cliente em dia.
// ==========================================================================

const checkLicenseOnline = async (
  licenseId: string,
  panelUrl: string
): Promise<boolean> => {
  try {
    const url = `${panelUrl.replace(/\/$/, "")}/status.php?id=${encodeURIComponent(licenseId)}`;
    const { data } = await axios.get(url, { timeout: 10000 });

    // Só uma revogação EXPLÍCITA derruba o sistema. "not_found" pode
    // acontecer por um motivo inofensivo (ex: o painel perdeu os dados,
    // foi reinstalado, ou está sendo migrado) — nesses casos, tratamos
    // como se o painel estivesse indisponível: avisa, mas não bloqueia.
    if (data && data.valid === false && data.reason === "revoked") {
      return false;
    }

    if (data && data.valid === false) {
      console.warn(
        `Aviso: o Painel de Licenças não encontrou registro desta licença (motivo: ${data.reason || "desconhecido"
        }). Prosseguindo normalmente — só uma revogação explícita bloqueia o sistema.`
      );
    }

    return true;
  } catch (err) {
    console.warn(
      `Aviso: não foi possível checar a licença online agora (${(err as Error).message
      }). Prosseguindo normalmente.`
    );
    return true; // fail-open: não derruba por instabilidade de rede
  }
};

export const enforceOnlineLicense = (payload: LicensePayload | null): void => {
  const panelUrl = process.env.LICENSE_PANEL_URL;

  if (!panelUrl || !panelUrl.trim() || !payload?.licenseId) {
    return; // revogação remota não configurada — só a checagem offline vale
  }

  const runCheck = async (): Promise<void> => {
    const valid = await checkLicenseOnline(payload.licenseId as string, panelUrl);
    if (!valid) {
      console.error("\n❌ Licença revogada remotamente pelo Painel de Licenças.");
      console.error("   Encerrando o sistema.\n");
      process.exit(1);
    }
  };

  runCheck(); // checagem imediata ao iniciar
  setInterval(runCheck, LICENSE_CHECK_INTERVAL_MS); // e periodicamente depois
};
