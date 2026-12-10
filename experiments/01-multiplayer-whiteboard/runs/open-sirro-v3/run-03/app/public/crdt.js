// Board state as a set of operations whose effects commute.
// Applying the same set of ops in any order (with duplicates) yields the same board.
// Loaded by the browser (window.BoardCRDT) and by Node tests (module.exports).
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BoardCRDT = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ROOT = 'root';

  // Lamport timestamp {c: counter, u: userId}; total order, ties broken by user id.
  function cmpTs(a, b) {
    if (a.c !== b.c) return a.c - b.c;
    return a.u < b.u ? -1 : a.u > b.u ? 1 : 0;
  }
  function idOf(ts) {
    return ts.c + '.' + ts.u;
  }
  function byId(a, b) {
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  }

  class Board {
    constructor() {
      this.ops = new Map();      // opId -> op (dedupe + resync)
      this.strokes = new Map();  // strokeId -> stroke
      this.notes = new Map();    // noteId -> { id, author }
      this.pos = new Map();      // noteId -> { x, y, ts }   LWW register
      this.vis = new Map();      // itemId -> { v, ts }      LWW register (undo)
      this.chars = new Map();    // noteId -> Map(charId -> { id, c, u, p, ch })
      this.deleted = new Set();  // tombstoned char ids
      this.textCache = new Map();
      this.maxClock = 0;
    }

    _seen(c) {
      if (c > this.maxClock) this.maxClock = c;
    }

    _lww(map, key, val) {
      const cur = map.get(key);
      if (!cur || cmpTs(val.ts, cur.ts) > 0) map.set(key, val);
    }

    // Returns true if the op was new.
    apply(op) {
      if (!op || typeof op.id !== 'string' || this.ops.has(op.id)) return false;
      this.ops.set(op.id, op);
      this._seen(op.ts.c);
      switch (op.type) {
        case 'stroke':
          // Strokes are add-only and keyed by their own unique id: nothing can overwrite them.
          this.strokes.set(op.id, { id: op.id, color: op.color, width: op.width, points: op.points, ts: op.ts });
          break;
        case 'note':
          this.notes.set(op.id, { id: op.id, author: op.ts.u });
          this._lww(this.pos, op.id, { x: op.x, y: op.y, ts: op.ts });
          break;
        case 'move':
          this._lww(this.pos, op.note, { x: op.x, y: op.y, ts: op.ts });
          break;
        case 'vis':
          this._lww(this.vis, op.target, { v: !!op.v, ts: op.ts });
          break;
        case 'text': {
          let chars = this.chars.get(op.note);
          if (!chars) this.chars.set(op.note, (chars = new Map()));
          for (const ch of op.ins || []) {
            chars.set(ch.id, ch);
            this._seen(ch.c);
          }
          for (const id of op.del || []) this.deleted.add(id);
          this.textCache.delete(op.note);
          break;
        }
      }
      return true;
    }

    visible(id) {
      const v = this.vis.get(id);
      return !v || v.v;
    }

    // Text is a tree (RGA): each char hangs off the char it was typed after.
    // Siblings are ordered newest-first by Lamport timestamp; the document is a
    // pre-order walk. The order depends only on the set of chars, never on arrival order.
    text(noteId) {
      const cached = this.textCache.get(noteId);
      if (cached) return cached;
      const kids = new Map();
      const chars = this.chars.get(noteId);
      if (chars) {
        for (const ch of chars.values()) {
          let list = kids.get(ch.p);
          if (!list) kids.set(ch.p, (list = []));
          list.push(ch);
        }
        for (const list of kids.values()) list.sort((a, b) => cmpTs(b, a));
      }
      const seq = [];   // every reachable char id, including tombstones
      const ids = [];   // visible char ids
      const out = [];   // visible chars
      const stack = (kids.get(ROOT) || []).slice().reverse();
      while (stack.length) {
        const n = stack.pop();
        seq.push(n.id);
        if (!this.deleted.has(n.id)) {
          ids.push(n.id);
          out.push(n.ch);
        }
        const k = kids.get(n.id);
        if (k) for (let i = k.length - 1; i >= 0; i--) stack.push(k[i]);
      }
      const result = { seq, ids, chars: out, text: out.join('') };
      this.textCache.set(noteId, result);
      return result;
    }

    snapshot() {
      const strokes = [...this.strokes.values()]
        .filter((s) => this.visible(s.id))
        .sort(byId)
        .map((s) => ({ id: s.id, color: s.color, width: s.width, points: s.points }));
      const notes = [...this.notes.values()]
        .filter((n) => this.visible(n.id))
        .sort(byId)
        .map((n) => {
          const p = this.pos.get(n.id);
          return { id: n.id, x: p.x, y: p.y, text: this.text(n.id).text };
        });
      return { strokes, notes };
    }
  }

  return { Board, ROOT, cmpTs, idOf };
});
