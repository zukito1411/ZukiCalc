import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
const { values: flags } = parseArgs({
  options: {
    host: { type: 'string' },
    port: { type: 'string' },
    strictPort: { type: 'boolean', default: false },
  },
  allowPositionals: false,
});
// The managed preview passes Vite-compatible host/port arguments after npm's --.
const host = flags.host ?? (process.env.HOST || '0.0.0.0');
const portValue = flags.port ?? (process.env.PORT || '5173');
const port = Number(portValue);
if (!host.trim()) throw new Error('HOST or --host must name a host to bind.');
if (!/^\d+$/.test(portValue) || !Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT or --port must be a TCP port from 1 through 65535.');
}
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8',
};
try { await stat(path.join(root, 'index.html')); }
catch { console.error('No app build found. Run npm run build before npm run dev.'); process.exit(1); }

const server = http.createServer(async (request, response) => {
  if (!['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(405, { Allow: 'GET, HEAD' }); response.end(); return;
  }
  try {
    const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
    const relative = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html';
    const file = path.resolve(root, relative.endsWith('/') ? `${relative}index.html` : relative);
    if (!file.startsWith(`${path.resolve(root)}${path.sep}`) || relative.includes('\0')) {
      response.writeHead(403); response.end('Forbidden'); return;
    }
    const contents = await readFile(file);
    response.writeHead(200, {
      'Content-Type': types[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Length': contents.length,
    });
    response.end(request.method === 'HEAD' ? undefined : contents);
  } catch (error) {
    response.writeHead(error.code === 'ENOENT' || error.code === 'EISDIR' ? 404 : 400, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Not found');
  }
});
// This server always uses a strict port: never silently move the managed preview.
server.on('error', error => {
  console.error(`Cannot start ZukiCalc on ${host}:${port}: ${error.message}`);
  process.exitCode = 1;
});
server.listen(port, host, () => console.log(`ZukiCalc preview listening on http://${host}:${port}`));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)));
