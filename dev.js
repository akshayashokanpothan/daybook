// Local server: static files from public/ plus the API function. `npm run dev`
import * as chat from './api/chat.js';
import * as buddy from './api/buddy.js';
import * as auth from './api/auth.js';
import * as work from './api/work.js';
import * as push from './api/push.js';
import * as upload from './api/upload.js';
import * as sessions from './api/session.js';
import * as remind from './api/remind.js';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { GET } from './api/course.js';
import { POST as submit } from './api/submit.js';
import { GET as manifest } from './api/manifest.js';

if (existsSync('.env')) process.loadEnvFile('.env');
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' };
const port = process.env.PORT ?? 3000;

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (pathname === '/api/course') {
    const reply = await GET({ url: req.url });
    res.writeHead(reply.status, Object.fromEntries(reply.headers));
    return res.end(await reply.text());
  }
  const account = { '/api/auth': auth, '/api/work': work, '/api/chat': chat, '/api/buddy': buddy, '/api/push': push, '/api/upload': upload, '/api/session': sessions, '/api/remind': remind }[pathname];
  if (account?.[req.method]) {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const reply = await account[req.method](new Request(`http://${req.headers.host}${req.url}`, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }));
    res.writeHead(reply.status, Object.fromEntries(reply.headers));
    return res.end(await reply.text());
  }
  if (pathname === '/api/submit' && req.method === 'POST') {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const reply = await submit(new Request(`http://${req.headers.host}${req.url}`, { method: 'POST', headers: req.headers, body: Buffer.concat(chunks) }));
    res.writeHead(reply.status, Object.fromEntries(reply.headers));
    return res.end(await reply.text());
  }
  if (pathname === '/api/manifest') {
    const reply = manifest({ url: req.url });
    res.writeHead(reply.status, Object.fromEntries(reply.headers));
    return res.end(await reply.text());
  }
  try {
    const path = pathname.endsWith('/') ? join(normalize(decodeURIComponent(pathname)), 'index.html') : normalize(decodeURIComponent(pathname));
    const body = await readFile(join(import.meta.dirname, 'public', path));
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    // As on Vercel, an address that is not there gets public/404.html.
    res.writeHead(404, { 'content-type': 'text/html' }).end(await readFile(join(import.meta.dirname, 'public', '404.html')));
  }
}).listen(port, () => console.log(`http://localhost:${port}`));
