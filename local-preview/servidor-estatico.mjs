// Servidor estático mínimo, sem CSP nem cabeçalho nenhum — só pra servir a
// cópia de preview descartável do macbtools em cima do crm-base-premium.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname } from 'node:path';

const RAIZ = process.argv[2] || '.';
const PORTA = Number(process.argv[3] || 5056);

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

http
  .createServer(async (req, res) => {
    try {
      let caminho = decodeURIComponent(req.url.split('?')[0]);
      if (caminho === '/') caminho = '/login.html';
      const caminhoCompleto = join(RAIZ, caminho);
      const info = await stat(caminhoCompleto).catch(() => null);
      if (!info || !info.isFile()) {
        res.writeHead(404);
        res.end('Não encontrado');
        return;
      }
      const conteudo = await readFile(caminhoCompleto);
      res.writeHead(200, {
        'Content-Type': TIPOS[extname(caminhoCompleto)] || 'application/octet-stream',
        // Sem isto o navegador cacheia os módulos ES por heurística (sem
        // Last-Modified/Cache-Control nenhum, ele inventa uma janela de
        // "fresco") e edições no código não aparecem nem com reload
        // completo — só storage vazio/aba anônima escondia isso antes.
        'Cache-Control': 'no-store',
      });
      res.end(conteudo);
    } catch (e) {
      res.writeHead(500);
      res.end('Erro: ' + e.message);
    }
  })
  .listen(PORTA, () => console.log(`Servindo ${RAIZ} em http://127.0.0.1:${PORTA}/`));
