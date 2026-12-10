# Multiplayer whiteboard

A real-time collaborative whiteboard. You can draw freehand, add sticky notes, see other
people's cursors and undo your own actions. Anyone can go offline, keep working and
reconnect, and every window converges to the same board. The merge logic is written by
hand, with no CRDT or sync libraries.

```bash
npm install
npm start            # http://localhost:3000  (PORT=xxxx to change)
npm test             # merge-logic fuzz tests + socket/persistence tests
```

Open the URL in two or more windows. Use **Go offline** to drop the socket, edit, then
press it again to reconnect.

## Files

| File | Role |
| --- | --- |
| `server.js` | Static files, WebSocket relay, op log persisted to `data/board.json` |
| `public/crdt.js` | The merge logic (`Board`). Shared by the browser and the Node tests |
| `public/app.js` | UI: canvas, notes, presence, undo, offline toggle, socket |
| `test/` | Convergence fuzzing (random delivery orders) and an end-to-end server test |

## How the sync works

### Everything is an operation

Every change is an immutable operation (op). Each op carries a **Lamport timestamp**
`{c, u}`: `c` is a logical counter and `u` is the user's random id. A client's counter is
always `max(everything seen) + 1`, so `(c, u)` is unique and gives a total order. Ties on
`c` are broken by comparing `u`. Wall-clock time is never used.

| Op | Meaning |
| --- | --- |
| `stroke` | a finished freehand stroke (colour, width, points) |
| `note` | a new note at `x, y` |
| `move` | set a note's position |
| `vis` | hide an item (how undo removes a stroke or note) |
| `text` | insert and/or delete characters in a note |

The board is a pure function of the **set** of ops a client holds. Every op's effect
commutes and is idempotent, so any delivery order, including duplicates, gives the same
board:

- **Strokes** are add-only and keyed by their own unique id, so two users' strokes can
  never overwrite each other.
- **Note position** is a last-writer-wins register. The `move` (or `note`) op with the
  greatest `(c, u)` wins. So "last move" means last in logical time, and ties go to the
  higher user id.
- **Visibility** is also an LWW register. Undoing a stroke or note writes `visible=false`
  with a fresh, higher timestamp.
- **Note text** is a sequence CRDT in the RGA style:
  - Each character has its own id `(c, u)` and remembers the character it was typed after
    (its parent, or `root`).
  - The text is a pre-order walk of that tree, with siblings ordered newest-first.
  - When two people type at the same spot, each person's run stays contiguous. Runs are
    ordered by timestamp, so nobody's characters interleave, get lost or get duplicated.
  - Deleting a character leaves a tombstone, so a concurrent insert next to it still
    has a place to attach.
  - The order depends only on which characters exist, so it is the same everywhere.

Typing in a note is turned into ops by diffing the note's DOM text against what that
note last showed. This works for typing, pasting, cutting, IME input and selections. The
caret is pinned to a character id, so remote edits don't make it jump.

### Transport

1. On connect, a client sends `hello` and the server replies with the full op log. That
   is also how late joiners get the whole board.
2. The client applies the log, then sends back **every op it has that the server
   lacks**. That covers edits queued while offline, and also anything the server lost
   in a crash before it saved.
3. New ops are applied locally first, sent immediately if online, deduplicated by id on
   the server, appended to the log and broadcast to everyone else.
4. The server never interprets ops. Convergence depends only on `crdt.js`.
5. Cursors, in-progress strokes and in-progress note drags are sent as ephemeral
   messages. They are not stored.

### Undo

Each client keeps its own stack of its own actions:

| Action | Undo |
| --- | --- |
| Stroke or note | `vis=false` op |
| Move | `move` back to the previous position |
| Typing | delete the characters you inserted |
| Deleting | re-insert the text right where it was |

A burst of typing undoes as one step. Undo creates new ops instead of rewinding history,
so it never touches anyone else's work. It also works offline: undoing a stroke you drew
offline queues a `vis` op, which removes the stroke everywhere once you reconnect.

### Persistence

The server appends ops to an in-memory log and writes `data/board.json` shortly after
each change (atomically, via a rename). It also saves on SIGINT/SIGTERM. On restart, it
reloads the log.

### Test hook

`window.__board.snapshot()` returns `{ strokes, notes: [{id, x, y, text}] }`. It contains
visible items only and is sorted by id. Two windows are in sync when their snapshots are
deep-equal.

## Limitations

- The op log grows without compaction. Every keystroke is kept, which is fine for a
  whiteboard session but not for years of history.
- Undo history is kept in memory, so reloading the page clears it. Offline edits in a
  window that is closed before it reconnects are lost.
- There is no redo, no note deletion button, and no pan or zoom.
