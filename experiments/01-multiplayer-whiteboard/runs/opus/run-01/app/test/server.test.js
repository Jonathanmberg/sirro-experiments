'use strict';
// End-to-end over real sockets: relay, late join, offline resync, restart persistence.
const assert = require('assert');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const WebSocket = require('ws');

const PORT = 3900 + Math.floor(Math.random() * 90);
const DATA_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wb-')), 'board.json');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function startServer() {
  const proc = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_FILE },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  return new Promise((resolve) => proc.stdout.on('data', (d) => d.toString().includes('running') && resolve(proc)));
}

function client(id) {
  return new Promise((resolve) => {
    const ws = new WebSocket(`ws://localhost:${PORT}`);
    const c = { ws, ops: new Map(), msgs: [] };
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw);
      c.msgs.push(msg);
      if (msg.type === 'init' || msg.type === 'ops') for (const op of msg.ops) c.ops.set(op.id, op);
      if (msg.type === 'init') resolve(c);
    });
    ws.on('open', () => ws.send(JSON.stringify({ type: 'hello', id, name: id, color: '#000' })));
  });
}

const op = (c, u, extra) => ({ id: `${c}.${u}`, ts: { c, u }, ...extra });

(async () => {
  let server = await startServer();
  try {
    const a = await client('a');
    const b = await client('b');
    a.ws.send(JSON.stringify({ type: 'ops', ops: [op(1, 'a', { type: 'stroke', color: '#111111', width: 3, points: [[1, 2]] })] }));
    await sleep(150);
    assert.ok(b.ops.has('1.a'), 'b receives a stroke live');

    // duplicates are ignored
    a.ws.send(JSON.stringify({ type: 'ops', ops: [op(1, 'a', { type: 'stroke', color: '#111111', width: 3, points: [[1, 2]] })] }));
    b.ws.send(JSON.stringify({ type: 'cursor', x: 5, y: 6 }));
    await sleep(150);
    assert.strictEqual(b.msgs.filter((m) => m.type === 'ops').length, 1);
    assert.ok(a.msgs.some((m) => m.type === 'cursor' && m.name === 'b' && m.x === 5));

    const late = await client('c');
    assert.ok(late.ops.has('1.a'), 'late joiner gets full board');

    a.ws.close();
    b.ws.close();
    late.ws.close();
    await sleep(300); // allow save
    server.kill('SIGTERM');
    await new Promise((r) => server.on('exit', r));

    server = await startServer();
    const again = await client('d');
    assert.ok(again.ops.has('1.a'), 'board survives restart');
    again.ws.close();
    console.log('ok - relay, dedupe, presence, late join, persistence');
  } finally {
    server.kill('SIGTERM');
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
