// O REGISTRO dos gateways suportados. Cada cliente MacbTools já trabalha com
// um gateway diferente — por isso não escolhemos um só: o admin conecta o
// que já usa, aqui.
//
// Adicionar um gateway novo no futuro é criar `<id>.js` com o mesmo formato
// (idGateway, nomeGateway, instrucoes, criarCobranca, consultarCobranca) e
// somar uma linha aqui — o resto da tela e do webhook nem sabe que mudou.

import * as mercadopago from './mercadopago.js';
import * as asaas from './asaas.js';
import * as pagbank from './pagbank.js';
import * as stripe from './stripe.js';
import * as efi from './efi.js';

export const GATEWAYS = {
  [mercadopago.idGateway]: mercadopago,
  [asaas.idGateway]: asaas,
  [pagbank.idGateway]: pagbank,
  [stripe.idGateway]: stripe,
  [efi.idGateway]: efi,
};

export function listarGateways() {
  return Object.values(GATEWAYS).map(g => ({
    id: g.idGateway,
    nome: g.nomeGateway,
    instrucoes: g.instrucoes,
    usaSegredoWebhook: typeof g.assinaturaValida === 'function' || typeof g.tokenWebhookValido === 'function',
    // Gateways com credencial só de texto (a maioria) não declaram isto —
    // a tela usa o campo genérico "Chave de API". A Efí declara porque
    // precisa de client id/secret/certificado/chave Pix/ambiente, não um
    // token só.
    camposExtras: g.camposExtras || null,
  }));
}

export function adaptadorDoGateway(id) {
  const adaptador = GATEWAYS[id];
  if (!adaptador) throw new Error(`Gateway desconhecido: ${id}`);
  return adaptador;
}
