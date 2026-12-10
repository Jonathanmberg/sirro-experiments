'use strict';

// One process: static file server + WebSocket relay + durable operation log.
// The server never interprets the board; it stores every operation once (deduplicated
// by id) and forwards it. Convergence comes from the merge rules in public/crdt.js.

const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer, WebSocket } = require('ws');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data', 'board.json');
const OP_TYPES = new Set(['stroke', 'note', 'move', 'vis', 'text']);

// ---------- operation log ----------

const ops = [];
const opIds = new Set();

function loadOps() {
  try {
    const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    for (const op of data.ops || []) {
      if (validOp(op) && !opIds.has(op.id)) {
        ops.push(op);
        opIds.add(op.id);
      }
    }
    console.log(`Loaded ${ops.length} operations from ${DATA_FILE}`);
  } catch (err) {
    if (err.code !== 'ENOENT') console.error('Could not read board file:', err.message);
  }
}

let saveTimer = null;
function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(saveNow, 100);
}
function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify({ ops }));
  fs.renameSync(tmp, DATA_FILE);
}

function validOp(op) {
  return (
    op && typeof op === 'object' &&
    typeof op.id === 'string' && op.id.length <= 100 &&
    OP_TYPES.has(op.type) &&
    op.ts && Number.isFinite(op.ts.c) && typeof op.ts.u === 'string'
  );
}

// ---------- static files ----------

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  fs.readFile(file, (err, body) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(body);
  });
});

// ---------- sync ----------

const wss = new WebSocketServer({ server, maxPayload: 16 * 1024 * 1024 });
const peers = new Map(); // ws -> { id, name, color }

function send(ws, msg) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}
function broadcast(msg, except) {
  const data = JSON.stringify(msg);
  for (const ws of peers.keys()) {
    if (ws !== except && ws.readyState === WebSocket.OPEN) ws.send(data);
  }
}
function str(v, max) {
  return typeof v === 'string' ? v.slice(0, max) : '';
}

wss.on('connection', (ws) => {
  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    const me = peers.get(ws);

    if (msg.type === 'hello') {
      peers.set(ws, { id: str(msg.id, 64), name: str(msg.name, 40), color: str(msg.color, 20) });
      // Full log: late joiners and reconnecting clients rebuild the board from it.
      send(ws, { type: 'init', ops });
      return;
    }
    if (!me) return; // must say hello first

    switch (msg.type) {
      case 'ops': {
        const fresh = [];
        for (const op of Array.isArray(msg.ops) ? msg.ops : []) {
          if (validOp(op) && !opIds.has(op.id)) {
            opIds.add(op.id);
            ops.push(op);
            fresh.push(op);
          }
        }
        if (fresh.length) {
          scheduleSave();
          broadcast({ type: 'ops', ops: fresh }, ws);
        }
        break;
      }
      case 'cursor':
        broadcast({ type: 'cursor', id: me.id, name: me.name, color: me.color, x: +msg.x || 0, y: +msg.y || 0 }, ws);
        break;
      case 'preview': // in-progress stroke, not persisted
        broadcast({ type: 'preview', from: me.id, sid: str(msg.sid, 100), color: str(msg.color, 20), width: +msg.width || 3, pts: Array.isArray(msg.pts) ? msg.pts : [] }, ws);
        break;
      case 'notemove': // in-progress drag, not persisted
        broadcast({ type: 'notemove', from: me.id, note: str(msg.note, 100), x: +msg.x || 0, y: +msg.y || 0 }, ws);
        break;
    }
  });

  ws.on('close', () => {
    const me = peers.get(ws);
    peers.delete(ws);
    if (me) broadcast({ type: 'leave', id: me.id });
  });
});

function shutdown() {
  if (saveTimer) saveNow();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

loadOps();
server.listen(PORT, () => console.log(`Whiteboard running at http://localhost:${PORT}`));
