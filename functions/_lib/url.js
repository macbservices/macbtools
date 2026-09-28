// URL pública de uma função HTTP (`onRequest`) deste projeto. Cloud
// Functions v2 mantém o formato de URL do 1ª geração para gatilhos HTTP
// (`https://<região>-<projeto>.cloudfunctions.net/<nome>`) mesmo rodando
// sobre Cloud Run por baixo — é esse formato estável que colamos nos
// painéis dos gateways de pagamento, não a URL do Cloud Run (que muda).

const REGIAO = 'southamerica-east1';

function projeto() {
  if (process.env.GCLOUD_PROJECT) return process.env.GCLOUD_PROJECT;
  try {
    return JSON.parse(process.env.FIREBASE_CONFIG || '{}').projectId || '';
  } catch {
    return '';
  }
}

export function urlDaFuncaoHttp(nome) {
  return `https://${REGIAO}-${projeto()}.cloudfunctions.net/${nome}`;
}
