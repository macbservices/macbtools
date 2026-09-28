// Campanha de disparo em massa — reescrita de `Campaign.ts`. O CRUD mora
// aqui; o pipeline de disparo em si (achar campanhas programadas, preparar
// os envios, mandar de verdade) mora em `despachar-campanhas.js`.

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, Timestamp, FieldValue } from 'firebase-admin/firestore';
import { assertGestorDaEmpresa } from '../_lib/auth.js';
import { lerSegredo, segredoTokenConexao } from '../_lib/cofre.js';
import { chamarGraphApiListarModelos, contarVariaveisDoModeloAprovado } from '../whatsapp-cloud/gerir-modelo.js';
import { chamarGraphApiUploadDeMidia } from '../whatsapp-cloud/enviar-modelo.js';

const TIPOS_DE_DISPARO_VALIDOS = ['texto', 'modelo'];

// Pura, testável sem Firebase. "texto" é o disparo livre de sempre (só
// funciona com quem já falou com a gente nas últimas 24h); "modelo" é um
// modelo aprovado da Meta (inicia conversa com qualquer contato da lista,
// exige `templateName`/`templateLanguage` em vez de `mensagem`).
export function validarCampanha(
  { nome, tipoDisparo, mensagem, templateName, templateLanguage, programadaParaMs },
  agoraMs = Date.now(),
) {
  const erros = [];
  if (!nome || !nome.trim()) erros.push('nome é obrigatório');

  const tipo = tipoDisparo || 'texto';
  if (!TIPOS_DE_DISPARO_VALIDOS.includes(tipo)) {
    erros.push(`tipo de disparo precisa ser um de: ${TIPOS_DE_DISPARO_VALIDOS.join(', ')}`);
  } else if (tipo === 'texto') {
    if (!mensagem || !mensagem.trim()) erros.push('mensagem é obrigatória');
  } else {
    if (!templateName) erros.push('modelo aprovado é obrigatório');
    if (!templateLanguage) erros.push('idioma do modelo é obrigatório');
  }

  if (!programadaParaMs || Number.isNaN(programadaParaMs)) erros.push('data de disparo é obrigatória');
  else if (programadaParaMs <= agoraMs) erros.push('data de disparo precisa ser no futuro');
  return erros;
}

// Pura: quais conexões (números da API Oficial) este gestor pode usar pra
// disparar campanha. `null`/ausente em `conexoesPermitidas` = "todas as da
// empresa dele" (mesmo padrão opt-in do saldo/cota — ver
// quantosEnviosPermitidos em pipeline.js): sem o admin restringir nada, o
// gestor enxerga o que a empresa tem. Um array (mesmo vazio) é escolha
// deliberada do admin em Equipe → "Conexões permitidas". Admin nunca é
// restringido — ele administra a instalação inteira.
export function conexaoPermitida(usuario, conexaoId) {
  if (!usuario || usuario.papel === 'admin') return true;
  if (usuario.conexoesPermitidas == null) return true;
  return usuario.conexoesPermitidas.includes(conexaoId);
}

// Pura: acha, entre os modelos aprovados que a Meta devolveu pra essa
// conexão, se o escolhido tem cabeçalho de imagem. `null` quando o modelo
// nem foi achado (a lista pode ter mudado entre o navegador carregar e o
// clique em "Criar campanha") — quem chama decide o que fazer com isso.
//
// ⚠️ Achado testando contra a Meta real: um modelo com cabeçalho de imagem
// TEM que vir com o parâmetro de imagem no envio, senão a Meta rejeita a
// mensagem inteira — por isso essa checagem roda no servidor (autoritativa),
// não só no navegador (que é só UX, pra avisar cedo).
export function modeloExigeImagemNoCabecalho(modelos, nome, idioma) {
  const modelo = (modelos || []).find(m => m.name === nome && m.language === idioma);
  if (!modelo) return null;
  const cabecalho = (modelo.components || []).find(c => c.type === 'HEADER');
  return cabecalho?.format === 'IMAGE';
}

// Pura: confere se os valores de variável mandados pelo navegador batem
// exatamente com o que o CORPO do modelo aprovado exige — nem a mais, nem a
// menos, e nenhum vazio (mesmo achado de `modeloExigeImagemNoCabecalho`: a
// Meta rejeita o envio inteiro se a contagem não bater, então a checagem
// autoritativa é aqui, contra o que a Meta devolveu, não só contra o que o
// navegador acha que precisa).
export function validarParametrosDoCorpo(quantidadeExigida, templateBodyParams) {
  if (!quantidadeExigida) return [];
  const erros = [];
  if (!Array.isArray(templateBodyParams) || templateBodyParams.length !== quantidadeExigida) {
    erros.push(
      `esse modelo exige exatamente ${quantidadeExigida} valor(es) de variável — ${
        Array.isArray(templateBodyParams) ? templateBodyParams.length : 0
      } foi(ram) enviado(s)`,
    );
    return erros;
  }
  if (templateBodyParams.some(v => !v || !String(v).trim())) {
    erros.push('nenhum valor de variável pode ficar vazio');
  }
  return erros;
}

export const criarCampanha = onCall(async request => {
  const {
    empresaId,
    conexaoId,
    listaId,
    nome,
    tipoDisparo,
    mensagem,
    templateName,
    templateLanguage,
    templateBodyParams,
    imagemBase64,
    imagemMimeType,
    programadaPara,
  } = request.data || {};
  if (!empresaId || !conexaoId || !listaId) {
    throw new HttpsError('invalid-argument', 'empresaId, conexaoId e listaId são obrigatórios.');
  }
  const usuario = await assertGestorDaEmpresa(request.auth, empresaId);

  if (!conexaoPermitida(usuario, conexaoId)) {
    throw new HttpsError(
      'permission-denied',
      'Você não tem permissão pra disparar por esta conexão. Peça para um administrador liberar em Equipe.',
    );
  }

  const tipo = tipoDisparo || 'texto';
  const programadaParaMs = Number(programadaPara);
  const erros = validarCampanha({ nome, tipoDisparo: tipo, mensagem, templateName, templateLanguage, programadaParaMs });
  if (erros.length) throw new HttpsError('invalid-argument', erros.join('; '));

  const db = getFirestore();
  let headerMediaId = null;
  let quantidadeDeVariaveis = 0;

  if (tipo === 'modelo') {
    const conexaoSnap = await db.doc(`dados/app/conexoes/${conexaoId}`).get();
    if (!conexaoSnap.exists) throw new HttpsError('not-found', 'Conexão não encontrada.');
    const conexao = conexaoSnap.data();
    if (conexao.tipo !== 'cloudapi') {
      throw new HttpsError(
        'failed-precondition',
        'Disparo por modelo aprovado só funciona com conexão API Oficial.',
      );
    }

    const token = await lerSegredo(segredoTokenConexao(conexaoId));
    if (!token) throw new HttpsError('failed-precondition', 'Token da API Oficial não configurado nesta conexão.');

    let modelos;
    try {
      modelos = await chamarGraphApiListarModelos({ wabaId: conexao.cloudApiWabaId, token });
    } catch (e) {
      throw new HttpsError('internal', e.message || 'Falha ao consultar os modelos na Meta.');
    }

    quantidadeDeVariaveis = contarVariaveisDoModeloAprovado(modelos, templateName, templateLanguage) || 0;
    const errosDeParametro = validarParametrosDoCorpo(quantidadeDeVariaveis, templateBodyParams);
    if (errosDeParametro.length) throw new HttpsError('invalid-argument', errosDeParametro.join('; '));

    const exigeImagem = modeloExigeImagemNoCabecalho(modelos, templateName, templateLanguage);
    if (exigeImagem && !imagemBase64) {
      throw new HttpsError(
        'failed-precondition',
        'Esse modelo exige uma imagem no cabeçalho — anexe uma imagem, ou a Meta rejeita o envio.',
      );
    }
    if (exigeImagem) {
      try {
        headerMediaId = await chamarGraphApiUploadDeMidia({
          phoneNumberId: conexao.cloudApiPhoneNumberId,
          token,
          bufferBase64: imagemBase64,
          mimeType: imagemMimeType || 'image/jpeg',
        });
      } catch (e) {
        throw new HttpsError('internal', e.message || 'Falha ao enviar a imagem pra Meta.');
      }
    }
  }

  const ref = await db.collection('dados/app/campanhas').add({
    empresaId,
    conexaoId,
    listaId,
    nome: nome.trim(),
    tipoDisparo: tipo,
    ...(tipo === 'texto'
      ? { mensagem: mensagem.trim() }
      : {
          templateName,
          templateLanguage,
          headerMediaId,
          // Cada valor pode conter `{nome}`/`{numero}` — resolvido por
          // contato ao "explodir" a campanha na lista, não aqui (ver
          // `resolverVariaveisDoContato` em pipeline.js).
          templateBodyParams: quantidadeDeVariaveis ? templateBodyParams : [],
        }),
    programadaPara: Timestamp.fromMillis(programadaParaMs),
    status: 'programada',
    totalDeEnvios: 0,
    enviosResolvidos: 0, // enviados + falhados — ver campanhaEstaConcluida em pipeline.js
    criadoPor: usuario.uid,
    criadaEm: FieldValue.serverTimestamp(),
  });
  return { id: ref.id };
});

export const cancelarCampanha = onCall(async request => {
  const { campanhaId } = request.data || {};
  if (!campanhaId) throw new HttpsError('invalid-argument', 'campanhaId é obrigatório.');

  const db = getFirestore();
  const ref = db.doc(`dados/app/campanhas/${campanhaId}`);
  const snap = await ref.get();
  if (!snap.exists) return { ok: true };
  const campanha = snap.data();

  await assertGestorDaEmpresa(request.auth, campanha.empresaId);

  if (!['programada', 'em_andamento'].includes(campanha.status)) {
    throw new HttpsError(
      'failed-precondition',
      `Esta campanha já está "${campanha.status}" — só dá pra cancelar programada ou em andamento.`,
    );
  }

  await ref.update({ status: 'cancelada', atualizadaEm: FieldValue.serverTimestamp() });
  return { ok: true };
});
