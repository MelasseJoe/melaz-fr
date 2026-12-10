import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../hub-projet/', import.meta.url));
const port = Number(process.argv[2] || 8806);
const proxyPath = '/projets/echiquier/api.php';
const mime = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};

function reply(response, code, body, type = 'application/json; charset=utf-8') {
  response.writeHead(code, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
  response.end(body);
}
async function proxyChess(response, query) {
  const name = query.get('player') || '';
  const archive = query.get('archive') || '';
  if (!/^[a-z0-9_-]{2,30}$/i.test(name)
      || (archive !== '' && archive !== 'archives' && !/^\d{4}\/(0[1-9]|1[0-2])$/.test(archive))) {
    reply(response, 400, '{"error":"invalid_request"}');
    return;
  }
  const route = 'https://api.chess.com/pub/player/' + name.toLowerCase() + (archive ? '/games/' + archive : '');
  try {
    const upstream = await fetch(route, {
      signal: AbortSignal.timeout(11000), redirect: 'manual',
      headers: { Accept: 'application/json', 'User-Agent': 'Melaz-Echiquier/1.0' },
    });
    if (upstream.ok) reply(response, 200, await upstream.text());
    else reply(response, [404, 410, 429].includes(upstream.status) ? upstream.status : 502, '{"error":"chess_com_unavailable"}');
  } catch {
    reply(response, 502, '{"error":"chess_com_unavailable"}');
  }
}

http.createServer(async (request, response) => {
  if (request.method !== 'GET') return reply(response, 405, '{"error":"method_not_allowed"}');
  try {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname === proxyPath) return await proxyChess(response, url.searchParams);
    const decoded = decodeURIComponent(url.pathname);
    if (decoded.split('/').some(part => part.startsWith('.')) || decoded.includes('\\')) {
      return reply(response, 404, '{"error":"not_found"}');
    }
    const filename = path.resolve(root, '.' + decoded + (decoded.endsWith('/') ? 'index.html' : ''));
    const type = mime[path.extname(filename)];
    if (!type || !filename.startsWith(root)) return reply(response, 404, '{"error":"not_found"}');
    reply(response, 200, await readFile(filename), type);
  } catch {
    reply(response, 404, '{"error":"not_found"}');
  }
}).listen(port, '127.0.0.1', () => {
  console.log('Échiquier · http://127.0.0.1:' + port + '/projets/echiquier/');
});
