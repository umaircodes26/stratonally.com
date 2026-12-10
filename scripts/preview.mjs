import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';

const root = resolve('dist');
const port = Number(process.env.STRATON_PREVIEW_PORT || 4173);
const mime = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4', '.glb': 'model/gltf-binary',
};

createServer(async (request, response) => {
  try {
    if (!['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const filename = resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!filename.startsWith(root + sep)) {
      response.writeHead(404).end('Not found');
      return;
    }
    const file = await stat(filename);
    if (!file.isFile()) {
      response.writeHead(404).end('Not found');
      return;
    }
    const headers = {
      'Content-Type': mime[extname(filename)] ?? 'application/octet-stream',
      'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache',
    };
    let start = 0;
    let end = file.size - 1;
    const range = request.headers.range?.match(/^bytes=(\d*)-(\d*)$/);
    if (range && (range[1] || range[2])) {
      if (range[1]) {
        start = Number(range[1]);
        if (range[2]) end = Math.min(end, Number(range[2]));
      } else {
        start = Math.max(0, file.size - Number(range[2]));
      }
      if (start > end) {
        response.writeHead(416, { 'Content-Range': `bytes */${file.size}` }).end();
        return;
      }
      headers['Content-Range'] = `bytes ${start}-${end}/${file.size}`;
    }
    response.writeHead(headers['Content-Range'] ? 206 : 200, {
      ...headers, 'Content-Length': Math.max(0, end - start + 1),
    });
    if (request.method === 'HEAD' || file.size === 0) response.end();
    else {
      const stream = createReadStream(filename, { start, end });
      response.on('close', () => stream.destroy());
      stream.on('error', () => response.destroy()).pipe(response);
    }
  } catch {
    if (!response.headersSent) response.writeHead(404).end('Not found');
    else response.destroy();
  }
}).listen(port, '127.0.0.1', () => console.log(`Local preview http://127.0.0.1:${port}/`));
