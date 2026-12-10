'use strict';
// Merge-logic tests: the same set of ops in any order must give the same board.
const assert = require('assert');
const { Board, ROOT, idOf } = require('../public/crdt.js');

class Client {
  constructor(u) {
    this.u = u;
    this.board = new Board();
    this.clock = 0;
    this.log = []; // ops this client created
  }
  tick() {
    this.clock = Math.max(this.clock, this.board.maxClock) + 1;
    return { c: this.clock, u: this.u };
  }
  commit(op) {
    this.board.apply(op);
    this.log.push(op);
    return op;
  }
  receive(ops) {
    for (const op of ops) this.board.apply(op);
  }
  stroke(points) {
    const ts = this.tick();
    return this.commit({ type: 'stroke', id: idOf(ts), ts, color: '#111111', width: 3, points });
  }
  note(x, y) {
    const ts = this.tick();
    return this.commit({ type: 'note', id: idOf(ts), ts, x, y });
  }
  move(note, x, y) {
    const ts = this.tick();
    return this.commit({ type: 'move', id: idOf(ts), ts, note, x, y });
  }
  hide(target) {
    const ts = this.tick();
    return this.commit({ type: 'vis', id: idOf(ts), ts, target, v: false });
  }
  // Mirrors the client: insert `str` at visible index `at`, deleting `delCount` chars there.
  edit(note, at, str, delCount = 0) {
    const t = this.board.text(note);
    const ts = this.tick();
    let parent = at > 0 ? t.ids[at - 1] : ROOT;
    const ins = Array.from(str).map((ch) => {
      const cts = this.tick();
      const id = idOf(cts);
      const c = { id, c: cts.c, u: cts.u, p: parent, ch };
      parent = id;
      return c;
    });
    return this.commit({ type: 'text', id: idOf(ts), ts, note, ins, del: t.ids.slice(at, at + delCount) });
  }
}

function shuffle(arr, rnd) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function rng(seed) {
  return () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
}

function checkAllOrders(ops, expected, tries = 200) {
  const rnd = rng(42);
  for (let i = 0; i < tries; i++) {
    const b = new Board();
    const order = shuffle(ops, rnd);
    // also inject duplicates
    for (const op of order.concat(order.slice(0, 5))) b.apply(op);
    assert.deepStrictEqual(b.snapshot(), expected);
  }
}

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('ok -', name);
}

test('concurrent offline typing in the same note merges char by char', () => {
  const a = new Client('alice');
  const b = new Client('bob');
  const n = a.note(100, 100);
  a.edit(n.id, 0, 'Hello');
  b.receive(a.log);
  // b goes offline and types at the end; a types at the start and end meanwhile
  b.edit(n.id, 5, ' from Bob');
  a.edit(n.id, 0, '>> ');
  a.edit(n.id, 8, ' Alice');
  b.receive(a.log);
  a.receive(b.log);
  const ta = a.board.text(n.id).text;
  const tb = b.board.text(n.id).text;
  assert.strictEqual(ta, tb);
  assert.ok(ta.includes(' from Bob') && ta.includes(' Alice') && ta.startsWith('>> Hello'), ta);
  assert.strictEqual(ta.length, '>> Hello'.length + ' from Bob'.length + ' Alice'.length);
  checkAllOrders([...a.log, ...b.log], a.board.snapshot());
});

test('both offline users type at the same spot: no interleaving loss or duplication', () => {
  const a = new Client('alice');
  const b = new Client('bob');
  const n = a.note(0, 0);
  b.receive(a.log);
  a.edit(n.id, 0, 'aaaa');
  b.edit(n.id, 0, 'bbbb');
  a.receive(b.log);
  b.receive(a.log);
  const t = a.board.text(n.id).text;
  assert.strictEqual(t, b.board.text(n.id).text);
  assert.ok(t === 'aaaabbbb' || t === 'bbbbaaaa', t);
});

test('concurrent delete and insert', () => {
  const a = new Client('alice');
  const b = new Client('bob');
  const n = a.note(0, 0);
  a.edit(n.id, 0, 'abcdef');
  b.receive(a.log);
  a.edit(n.id, 1, '', 4); // "af"
  b.edit(n.id, 3, 'XY'); // "abcXYdef"
  a.receive(b.log);
  b.receive(a.log);
  assert.strictEqual(a.board.text(n.id).text, 'aXYf');
  assert.strictEqual(b.board.text(n.id).text, 'aXYf');
});

test('concurrent moves: higher logical clock wins, ties by user id', () => {
  const a = new Client('alice');
  const b = new Client('bob');
  const n = a.note(0, 0);
  b.receive(a.log);
  const ma = a.move(n.id, 10, 10);
  const mb = b.move(n.id, 20, 20);
  assert.strictEqual(ma.ts.c, mb.ts.c); // a true tie
  a.receive(b.log);
  b.receive(a.log);
  assert.deepStrictEqual(a.board.snapshot(), b.board.snapshot());
  assert.strictEqual(a.board.snapshot().notes[0].x, 20); // 'bob' > 'alice'
  a.move(n.id, 30, 30); // a has now seen b's move, so its clock is higher
  b.receive(a.log);
  assert.strictEqual(b.board.snapshot().notes[0].x, 30);
});

test('strokes never overwrite each other and undo hides only the target', () => {
  const a = new Client('alice');
  const b = new Client('bob');
  const sa = a.stroke([[0, 0], [1, 1]]);
  const sb = b.stroke([[5, 5], [6, 6]]);
  a.hide(sa.id); // offline undo
  a.receive(b.log);
  b.receive(a.log);
  const snap = a.board.snapshot();
  assert.deepStrictEqual(snap, b.board.snapshot());
  assert.deepStrictEqual(snap.strokes.map((s) => s.id), [sb.id]);
  checkAllOrders([...a.log, ...b.log], snap);
});

test('random multi-client fuzz converges', () => {
  const rnd = rng(7);
  for (let round = 0; round < 30; round++) {
    const clients = ['u1', 'u2', 'u3'].map((u) => new Client(u));
    const n = clients[0].note(0, 0);
    for (const c of clients.slice(1)) c.receive(clients[0].log);
    for (let step = 0; step < 60; step++) {
      const c = clients[Math.floor(rnd() * clients.length)];
      const len = c.board.text(n.id).ids.length;
      const r = rnd();
      if (r < 0.6) c.edit(n.id, Math.floor(rnd() * (len + 1)), String.fromCharCode(97 + Math.floor(rnd() * 26)).repeat(1 + Math.floor(rnd() * 3)));
      else if (r < 0.8 && len) c.edit(n.id, Math.floor(rnd() * len), '', 1);
      else if (r < 0.9) c.move(n.id, Math.floor(rnd() * 500), Math.floor(rnd() * 500));
      else c.stroke([[rnd(), rnd()]]);
      // occasional partial sync between two clients
      if (rnd() < 0.3) {
        const other = clients[Math.floor(rnd() * clients.length)];
        other.receive(c.log);
      }
    }
    const all = clients.flatMap((c) => c.log);
    for (const c of clients) c.receive(all);
    const snap = clients[0].board.snapshot();
    for (const c of clients) assert.deepStrictEqual(c.board.snapshot(), snap);
    checkAllOrders(all, snap, 20);
  }
});

console.log(`\n${passed} merge tests passed`);
