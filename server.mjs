// PayHop server — no dependencies, Node 20+.
//   MH_API_KEY=mh_test_... MH_ENV=devnet node server.mjs   -> http://localhost:3000
//   MH_MOCK=1 node server.mjs   -> mock MultiHopper API, no key needed
// Serves the static UI and proxies /api/* to MultiHopper so the API key
// NEVER reaches the browser. Env:
//   MH_API_KEY   MultiHopper key (mh_test_... devnet / mh_live_... mainnet)
//   MH_ENV       devnet (default) | mainnet
//   MH_MOCK      1 = use deterministic mock API
//   PORT         default 3000

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import {
  ENVIRONMENTS, checkApiKey, estimateFees, createTransfer, prepareTransfer,
  confirmBroadcast, getTransfer, getUsage,
} from './lib/multihopper.mjs';
import * as mock from './lib/mock.mjs';

const PORT = Number(process.env.PORT || 3000);
const MH_ENV = process.env.MH_ENV || 'devnet';
const MH_MOCK = process.env.MH_MOCK === '1';
const MH_API_KEY = process.env.MH_API_KEY || '';
const ROOT = new URL('.', import.meta.url).pathname;
const PUBLIC = join(ROOT, 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

function useMock(req) {
  return MH_MOCK || req.headers['x-mh-mock'] === '1';
}

function apiConfig() {
  const env = ENVIRONMENTS[MH_ENV];
  if (!env) throw new Error(`Unknown MH_ENV: ${MH_ENV}`);
  checkApiKey(MH_API_KEY, MH_ENV);
  return { baseUrl: env.baseUrl, apiKey: MH_API_KEY };
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 1e6) req.destroy(); });
    req.on('end', () => {
      try { resolve(body ? JSON.parse(body) : {}); } catch (e) { reject(e); }
    });
    req.on('error', reject);
  });
}

function send(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  res.setHeader('Access-Control-Allow-Origin', '*');

  if (url.pathname.startsWith('/api/')) {
    try {
      const mockMode = useMock(req);
      if (req.method === 'GET' && url.pathname === '/api/config') {
        return send(res, 200, {
          env: MH_ENV, mock: mockMode,
          keyConfigured: Boolean(MH_API_KEY),
          keyPrefix: mockMode ? 'mock' : MH_API_KEY.slice(0, 8) + '…',
        });
      }
      if (req.method === 'GET' && url.pathname === '/api/usage') {
        return send(res, 200, mockMode ? mock.mockUsage() : await getUsage(apiConfig()));
      }
      if (req.method === 'POST' && url.pathname === '/api/transfers/estimate') {
        const body = await readJson(req);
        return send(res, 200, mockMode ? mock.mockEstimate(body) : await estimateFees(apiConfig(), body));
      }
      const m = url.pathname.match(/^\/api\/transfers(?:\/(\d+))?(?:\/(prepare|confirm-broadcast))?$/);
      if (!m) return send(res, 404, { error: 'unknown api route' });
      const [, id, action] = m;
      if (req.method === 'POST' && url.pathname === '/api/transfers') {
        const body = await readJson(req);
        return send(res, 201, mockMode ? mock.mockCreate(body) : await createTransfer(apiConfig(), body));
      }
      if (req.method === 'POST' && action === 'prepare') {
        return send(res, 200, mockMode ? mock.mockPrepare(id) : await prepareTransfer(apiConfig(), id));
      }
      if (req.method === 'POST' && action === 'confirm-broadcast') {
        const body = await readJson(req);
        return send(res, 200, mockMode ? mock.mockConfirm(id, body) : await confirmBroadcast(apiConfig(), id, body));
      }
      if (req.method === 'GET' && id && !action) {
        return send(res, 200, mockMode ? mock.mockGet(id) : await getTransfer(apiConfig(), id));
      }
      return send(res, 405, { error: 'method not allowed' });
    } catch (e) {
      const status = e.status || (e.code === 'MH_404' ? 404 : 400);
      return send(res, status, { error: e.message, code: e.code || undefined, requestId: e.requestId || undefined });
    }
  }

  if (req.method !== 'GET') { res.writeHead(405); res.end(); return; }
  const path = url.pathname === '/' ? '/index.html' : url.pathname;
  const file = join(PUBLIC, decodeURIComponent(path));
  if (!file.startsWith(PUBLIC) || !existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
  try {
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404); res.end('not found');
  }
});

server.listen(PORT, () => {
  console.log(`PayHop running at http://localhost:${PORT}`);
  console.log(`MultiHopper env: ${MH_ENV} (${ENVIRONMENTS[MH_ENV]?.baseUrl})`);
  console.log(`Mode: ${MH_MOCK ? 'MOCK (no key, no real funds)' : MH_API_KEY ? 'LIVE (key configured)' : 'NO KEY — set MH_API_KEY or MH_MOCK=1'}`);
});
