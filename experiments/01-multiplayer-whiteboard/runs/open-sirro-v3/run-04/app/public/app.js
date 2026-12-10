(function () {
  'use strict';

  const { Board, ROOT, idOf, cmpTs } = window.BoardCRDT;
  const board = new Board();

  // ---------- identity ----------

  const ADJECTIVES = ['Brave', 'Calm', 'Clever', 'Eager', 'Gentle', 'Happy', 'Jolly', 'Lucky', 'Quick', 'Sunny', 'Witty', 'Bold'];
  const ANIMALS = ['Otter', 'Fox', 'Panda', 'Koala', 'Heron', 'Lynx', 'Badger', 'Falcon', 'Moose', 'Gecko', 'Walrus', 'Robin'];
  const PALETTE = ['#e76f51', '#f4a261', '#2a9d8f', '#8e44ad', '#d62828', '#0077b6', '#6a994e', '#c9184a'];
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  const me = {
    id: Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4),
    name: pick(ADJECTIVES) + ' ' + pick(ANIMALS),
    color: pick(PALETTE),
  };
  const meEl = document.getElementById('me');
  meEl.textContent = me.name;
  meEl.style.color = me.color;

  let clock = 0;
  function tick() {
    clock = Math.max(clock, board.maxClock) + 1;
    return { c: clock, u: me.id };
  }

  // Apply locally first, then ship. If we are offline the op simply waits in the
  // board; on reconnect we resend every op the server does not have.
  function commit(op) {
    board.apply(op);
    send({ type: 'ops', ops: [op] });
    scheduleRender();
  }

  // ---------- network ----------

  const statusEl = document.getElementById('status');
  const toggleBtn = document.querySelector('[data-testid=offline-toggle]');
  let ws = null;
  let manualOffline = false;
  let reconnectTimer = null;
  let backoff = 500;

  function setStatus(s) {
    statusEl.textContent = s;
    statusEl.dataset.state = s;
  }

  function send(msg) {
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  }

  function connect() {
    clearTimeout(reconnectTimer);
    const sock = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
    ws = sock;
    sock.onopen = () => {
      if (ws !== sock) return;
      backoff = 500;
      sock.send(JSON.stringify({ type: 'hello', id: me.id, name: me.name, color: me.color }));
    };
    sock.onmessage = (e) => {
      if (ws !== sock) return;
      handleMessage(JSON.parse(e.data));
    };
    sock.onclose = () => {
      if (ws !== sock) return;
      ws = null;
      setStatus('offline');
      clearPeers();
      if (!manualOffline) {
        reconnectTimer = setTimeout(connect, backoff);
        backoff = Math.min(backoff * 2, 5000);
      }
    };
  }

  function goOffline() {
    manualOffline = true;
    clearTimeout(reconnectTimer);
    const sock = ws;
    ws = null;
    if (sock) sock.close();
    setStatus('offline');
    toggleBtn.textContent = 'Go online';
    clearPeers();
  }

  function goOnline() {
    manualOffline = false;
    toggleBtn.textContent = 'Go offline';
    connect();
  }

  toggleBtn.addEventListener('click', () => (manualOffline ? goOnline() : goOffline()));

  function applyRemote(ops) {
    let changed = false;
    for (const op of ops) {
      if (!board.apply(op)) continue;
      changed = true;
      if (op.type === 'stroke') previews.delete(op.id);
      if (op.type === 'move') remoteDrags.delete(op.note);
    }
    if (changed) scheduleRender();
  }

  function handleMessage(msg) {
    switch (msg.type) {
      case 'init': {
        applyRemote(msg.ops);
        // Push everything the server is missing: our offline edits, plus anything
        // it lost (e.g. a restart before its last save).
        const have = new Set(msg.ops.map((o) => o.id));
        const missing = [...board.ops.values()].filter((o) => !have.has(o.id));
        if (missing.length) send({ type: 'ops', ops: missing });
        setStatus('online');
        break;
      }
      case 'ops':
        applyRemote(msg.ops);
        break;
      case 'cursor':
        showCursor(msg);
        break;
      case 'leave':
        removePeer(msg.id);
        break;
      case 'preview': {
        if (board.strokes.has(msg.sid)) break;
        let p = previews.get(msg.sid);
        if (!p) previews.set(msg.sid, (p = { from: msg.from, color: msg.color, width: msg.width, points: [] }));
        p.points.push(...msg.pts);
        p.t = Date.now();
        scheduleRender();
        break;
      }
      case 'notemove':
        remoteDrags.set(msg.note, { x: msg.x, y: msg.y, from: msg.from, t: Date.now() });
        scheduleRender();
        break;
    }
  }

  // ---------- presence ----------

  const cursorsLayer = document.getElementById('cursors');
  const cursors = new Map(); // peerId -> element

  function showCursor(msg) {
    let el = cursors.get(msg.id);
    if (!el) {
      el = document.createElement('div');
      el.className = 'cursor';
      el.innerHTML =
        '<svg width="18" height="22" viewBox="0 0 18 22"><path d="M1 1 L1 17 L5.5 13 L9 21 L12 19.5 L8.5 12 L15 12 Z" stroke="#fff" stroke-width="1.5"/></svg>' +
        '<span class="label"></span>';
      cursorsLayer.appendChild(el);
      cursors.set(msg.id, el);
    }
    el.querySelector('path').setAttribute('fill', msg.color);
    const label = el.querySelector('.label');
    label.textContent = msg.name;
    label.style.background = msg.color;
    el.style.transform = `translate(${msg.x}px, ${msg.y}px)`;
  }

  function removePeer(id) {
    const el = cursors.get(id);
    if (el) el.remove();
    cursors.delete(id);
    for (const [sid, p] of previews) if (p.from === id) previews.delete(sid);
    for (const [nid, d] of remoteDrags) if (d.from === id) remoteDrags.delete(nid);
    scheduleRender();
  }

  function clearPeers() {
    for (const id of [...cursors.keys()]) removePeer(id);
    previews.clear();
    remoteDrags.clear();
    scheduleRender();
  }

  let lastCursorSent = 0;
  window.addEventListener('pointermove', (e) => {
    const now = performance.now();
    if (now - lastCursorSent < 30) return;
    lastCursorSent = now;
    send({ type: 'cursor', x: Math.round(e.clientX), y: Math.round(e.clientY) });
  });

  // ---------- undo (own actions only) ----------

  const undoStack = [];

  function undo() {
    const action = undoStack.pop();
    if (!action) return;
    const ts = tick();
    switch (action.kind) {
      case 'stroke':
      case 'note':
        commit({ type: 'vis', id: idOf(ts), ts, target: action.id, v: false });
        break;
      case 'move':
        commit({ type: 'move', id: idOf(ts), ts, note: action.note, x: action.x, y: action.y });
        break;
      case 'text': {
        const ins = [];
        const del = [];
        for (const edit of action.edits.slice().reverse()) {
          for (const cid of edit.ins) if (!board.deleted.has(cid)) del.push(cid);
          // Re-type deleted runs right where they were: hang them off the first tombstone.
          let parent = edit.del.length ? edit.del[0].id : null;
          for (const d of edit.del) {
            const cts = tick();
            const nid = idOf(cts);
            ins.push({ id: nid, c: cts.c, u: cts.u, p: parent, ch: d.ch });
            parent = nid;
          }
        }
        if (ins.length || del.length) commit({ type: 'text', id: idOf(ts), ts, note: action.note, ins, del });
        break;
      }
    }
  }

  document.querySelector('[data-testid=undo]').addEventListener('click', undo);
  document.addEventListener(
    'keydown',
    (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undo();
      }
    },
    true
  );
  document.addEventListener('beforeinput', (e) => {
    if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') e.preventDefault();
  });

  // ---------- drawing ----------

  const canvas = document.getElementById('board');
  const ctx = canvas.getContext('2d');
  const base = document.createElement('canvas'); // committed strokes, redrawn only on change
  const baseCtx = base.getContext('2d');
  let baseDirty = true;
  let dpr = 1;

  function resize() {
    dpr = window.devicePixelRatio || 1;
    for (const c of [canvas, base]) {
      c.width = Math.round(window.innerWidth * dpr);
      c.height = Math.round(window.innerHeight * dpr);
    }
    baseDirty = true;
    scheduleRender();
  }
  window.addEventListener('resize', resize);

  let currentColor = '#111111';
  const colorButtons = document.querySelectorAll('[data-color]');
  colorButtons.forEach((btn) =>
    btn.addEventListener('click', () => {
      currentColor = btn.dataset.color;
      colorButtons.forEach((b) => b.classList.toggle('selected', b === btn));
    })
  );

  const previews = new Map(); // strokeId -> in-progress stroke from a peer
  let drawing = null;

  function drawStroke(c, points, color, width) {
    if (!points.length) return;
    c.strokeStyle = color;
    c.fillStyle = color;
    c.lineWidth = width;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    if (points.length === 1) {
      c.beginPath();
      c.arc(points[0][0], points[0][1], width / 2, 0, Math.PI * 2);
      c.fill();
      return;
    }
    // Quadratic curves through the midpoints give a smooth line.
    c.beginPath();
    c.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length - 1; i++) {
      const mx = (points[i][0] + points[i + 1][0]) / 2;
      const my = (points[i][1] + points[i + 1][1]) / 2;
      c.quadraticCurveTo(points[i][0], points[i][1], mx, my);
    }
    const last = points[points.length - 1];
    c.lineTo(last[0], last[1]);
    c.stroke();
  }

  function drawCanvas() {
    if (baseDirty) {
      baseDirty = false;
      baseCtx.setTransform(1, 0, 0, 1, 0, 0);
      baseCtx.clearRect(0, 0, base.width, base.height);
      baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const strokes = [...board.strokes.values()].filter((s) => board.visible(s.id));
      strokes.sort((a, b) => cmpTs(a.ts, b.ts)); // same z-order in every window
      for (const s of strokes) drawStroke(baseCtx, s.points, s.color, s.width);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(base, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const now = Date.now();
    for (const [sid, p] of previews) {
      if (now - p.t > 10000) previews.delete(sid);
      else drawStroke(ctx, p.points, p.color, p.width);
    }
    if (drawing) drawStroke(ctx, drawing.points, drawing.color, drawing.width);
  }

  const round1 = (v) => Math.round(v * 10) / 10;

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (document.activeElement && document.activeElement.isContentEditable) document.activeElement.blur();
    canvas.setPointerCapture(e.pointerId);
    const ts = tick();
    drawing = { id: idOf(ts), ts, color: currentColor, width: 3, points: [[round1(e.clientX), round1(e.clientY)]], sent: 0, lastSend: 0 };
    sendPreview(true);
    scheduleRender();
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of events.length ? events : [e]) {
      const last = drawing.points[drawing.points.length - 1];
      const x = round1(ev.clientX);
      const y = round1(ev.clientY);
      if (Math.hypot(x - last[0], y - last[1]) >= 1.5) drawing.points.push([x, y]);
    }
    sendPreview(false);
    scheduleRender();
  });

  function sendPreview(force) {
    const now = performance.now();
    if (!force && now - drawing.lastSend < 40) return;
    drawing.lastSend = now;
    const pts = drawing.points.slice(drawing.sent);
    drawing.sent = drawing.points.length;
    if (pts.length) send({ type: 'preview', sid: drawing.id, color: drawing.color, width: drawing.width, pts });
  }

  function endStroke() {
    if (!drawing) return;
    const d = drawing;
    drawing = null;
    commit({ type: 'stroke', id: d.id, ts: d.ts, color: d.color, width: d.width, points: d.points });
    undoStack.push({ kind: 'stroke', id: d.id });
  }
  canvas.addEventListener('pointerup', endStroke);
  canvas.addEventListener('pointercancel', endStroke);

  // ---------- notes ----------

  const notesLayer = document.getElementById('notes');
  const noteEls = new Map();
  const remoteDrags = new Map(); // noteId -> live position while a peer drags it
  let drag = null;

  document.querySelector('[data-testid=add-note]').addEventListener('click', () => {
    const ts = tick();
    const id = idOf(ts);
    const x = Math.round(window.innerWidth / 2 - 90);
    const y = Math.round(window.innerHeight / 2 - 60);
    commit({ type: 'note', id, ts, x, y });
    undoStack.push({ kind: 'note', id });
    renderNotes();
    const el = noteEls.get(id);
    if (el) el._text.focus();
  });

  function createNoteEl(id) {
    const el = document.createElement('div');
    el.className = 'note';
    el.dataset.id = id;
    const header = document.createElement('div');
    header.className = 'note-header';
    const text = document.createElement('div');
    text.className = 'note-text';
    text.contentEditable = 'true';
    text.spellcheck = false;
    el.append(header, text);
    el._text = text;
    el._ids = [];
    el._chars = [];

    text.addEventListener('input', () => onNoteInput(id, el));
    text.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        document.execCommand('insertText', false, '\n');
      }
    });
    text.addEventListener('paste', (e) => {
      e.preventDefault();
      document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
    });

    header.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const p = board.pos.get(id);
      drag = { id, dx: e.clientX - p.x, dy: e.clientY - p.y, from: { x: p.x, y: p.y }, x: p.x, y: p.y, moved: false, lastSend: 0 };
      header.setPointerCapture(e.pointerId);
    });
    header.addEventListener('pointermove', (e) => {
      if (!drag || drag.id !== id) return;
      drag.x = Math.round(e.clientX - drag.dx);
      drag.y = Math.round(e.clientY - drag.dy);
      drag.moved = true;
      el.style.left = drag.x + 'px';
      el.style.top = drag.y + 'px';
      const now = performance.now();
      if (now - drag.lastSend > 40) {
        drag.lastSend = now;
        send({ type: 'notemove', note: id, x: drag.x, y: drag.y });
      }
    });
    const endDrag = () => {
      if (!drag || drag.id !== id) return;
      const d = drag;
      drag = null;
      if (d.moved && (d.x !== d.from.x || d.y !== d.from.y)) {
        const ts = tick();
        commit({ type: 'move', id: idOf(ts), ts, note: id, x: d.x, y: d.y });
        undoStack.push({ kind: 'move', note: id, x: d.from.x, y: d.from.y });
      }
      scheduleRender();
    };
    header.addEventListener('pointerup', endDrag);
    header.addEventListener('pointercancel', endDrag);

    notesLayer.appendChild(el);
    return el;
  }

  // Plain text of a contenteditable, tolerant of <br>/<div> the browser may inject.
  function readText(node) {
    let out = '';
    (function walk(n) {
      for (const child of n.childNodes) {
        if (child.nodeType === 3) out += child.data;
        else if (child.nodeName === 'BR') out += child.dataset.tail ? '' : '\n';
        else if (child.nodeType === 1) {
          if ((child.nodeName === 'DIV' || child.nodeName === 'P') && out && !out.endsWith('\n')) out += '\n';
          walk(child);
        }
      }
    })(node);
    return out;
  }

  // Turn a DOM edit into char-level ops by diffing against what the DOM showed
  // before (el._chars / el._ids), not the latest model, so unrendered remote
  // changes are never mistaken for local deletions.
  function onNoteInput(noteId, el) {
    const next = Array.from(readText(el._text));
    const prev = el._chars;
    const ids = el._ids;
    let start = 0;
    while (start < prev.length && start < next.length && prev[start] === next[start]) start++;
    let endPrev = prev.length;
    let endNext = next.length;
    while (endPrev > start && endNext > start && prev[endPrev - 1] === next[endNext - 1]) {
      endPrev--;
      endNext--;
    }
    const delIds = ids.slice(start, endPrev);
    const insChars = next.slice(start, endNext);
    if (!delIds.length && !insChars.length) {
      syncText(noteId, el);
      return;
    }

    const ts = tick();
    const anchor = start > 0 ? ids[start - 1] : ROOT;
    let parent = anchor;
    const ins = insChars.map((ch) => {
      const cts = tick();
      const id = idOf(cts);
      const c = { id, c: cts.c, u: cts.u, p: parent, ch };
      parent = id;
      return c;
    });
    commit({ type: 'text', id: idOf(ts), ts, note: noteId, ins, del: delIds });
    recordTextUndo(noteId, ins.map((c) => c.id), delIds.map((id, i) => ({ id, ch: prev[start + i] })));
    syncText(noteId, el, parent);
  }

  function recordTextUndo(note, ins, del) {
    const sub = ins.length && !del.length ? 'ins' : del.length && !ins.length ? 'del' : 'mix';
    const now = Date.now();
    const top = undoStack[undoStack.length - 1];
    // Coalesce a burst of typing (or of deleting) into one undo step.
    if (top && top.kind === 'text' && top.note === note && top.sub === sub && sub !== 'mix' && now - top.t < 1000) {
      top.edits.push({ ins, del });
      top.t = now;
    } else {
      undoStack.push({ kind: 'text', note, sub, t: now, edits: [{ ins, del }] });
    }
  }

  function caretIndex(el) {
    const sel = window.getSelection();
    if (!sel.rangeCount || !el._text.contains(sel.focusNode)) return el._chars.length;
    const r = document.createRange();
    r.selectNodeContents(el._text);
    r.setEnd(sel.focusNode, sel.focusOffset);
    return Array.from(r.toString()).length;
  }

  // Bring the DOM text in line with the model, keeping the caret next to the same
  // character even if remote text was inserted before it.
  function syncText(noteId, el, anchor) {
    const t = board.text(noteId);
    const tx = el._text;
    // Canonical DOM: one text node, plus a marker <br> when the text ends in a
    // newline (otherwise the empty last line would not render).
    const wantTail = t.text.endsWith('\n');
    const nodes = tx.childNodes;
    const clean =
      nodes.length === (t.text ? 1 : 0) + (wantTail ? 1 : 0) &&
      (!t.text || (nodes[0].nodeType === 3 && nodes[0].data === t.text)) &&
      (!wantTail || (nodes[nodes.length - 1].nodeName === 'BR' && nodes[nodes.length - 1].dataset.tail));
    if (clean) {
      el._ids = t.ids;
      el._chars = t.chars;
      return;
    }
    const focused = document.activeElement === tx;
    if (focused && anchor === undefined) {
      const k = caretIndex(el);
      anchor = k > 0 ? el._ids[k - 1] : ROOT;
    }
    tx.textContent = t.text;
    if (wantTail) {
      const br = document.createElement('br');
      br.dataset.tail = '1';
      tx.appendChild(br);
    }
    el._ids = t.ids;
    el._chars = t.chars;
    if (!focused) return;
    let idx = t.chars.length;
    if (anchor === ROOT) idx = 0;
    else {
      let count = 0;
      for (const id of t.seq) {
        if (!board.deleted.has(id)) count++;
        if (id === anchor) {
          idx = count;
          break;
        }
      }
    }
    const offset = t.chars.slice(0, idx).join('').length;
    const range = document.createRange();
    if (tx.firstChild) range.setStart(tx.firstChild, offset);
    else range.setStart(tx, 0);
    range.collapse(true);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function renderNotes() {
    const now = Date.now();
    const seen = new Set();
    for (const n of board.notes.values()) {
      if (!board.visible(n.id)) continue;
      seen.add(n.id);
      const el = noteEls.get(n.id) || noteEls.set(n.id, createNoteEl(n.id)).get(n.id);
      let p = board.pos.get(n.id);
      if (drag && drag.id === n.id) p = drag;
      else {
        const rd = remoteDrags.get(n.id);
        if (rd && now - rd.t < 2000) p = rd;
      }
      el.style.left = p.x + 'px';
      el.style.top = p.y + 'px';
      syncText(n.id, el);
    }
    for (const [id, el] of noteEls) {
      if (!seen.has(id)) {
        el.remove();
        noteEls.delete(id);
      }
    }
  }

  // ---------- render loop ----------

  let renderQueued = false;
  let lastOpCount = -1;
  function scheduleRender() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => {
      renderQueued = false;
      if (board.ops.size !== lastOpCount) {
        lastOpCount = board.ops.size;
        baseDirty = true;
      }
      drawCanvas();
      renderNotes();
    });
  }

  // ---------- test hook ----------

  window.__board = {
    snapshot: () => board.snapshot(),
    me,
    board,
    online: () => !!ws && ws.readyState === WebSocket.OPEN && statusEl.textContent === 'online',
  };

  resize();
  connect();
})();
