# Task: a live multiplayer whiteboard that survives going offline

Build a real-time collaborative whiteboard in this empty folder. Several people open the
same board in their browsers and draw together. Anyone can drop offline, keep working, and
come back: every window must end up showing exactly the same board.

## Stack

- Node.js 20+, one server process started with `npm start` (after `npm install`).
- The server listens on the port in the `PORT` environment variable (default 3000) and
  serves the client at `/`.
- Use WebSockets for sync (the `ws` package is fine). Plain browser JavaScript, HTML and
  CSS for the client; no build step.
- **No CRDT or sync libraries** (no Yjs, Automerge, ShareDB, Liveblocks or similar). The
  merge logic is the point of the task: write it yourself.

## What the board does

1. **Freehand drawing** on a full-window `<canvas id="board">` with the mouse. Strokes are
   smooth lines.
2. **Colours**: four buttons with `data-color="#111111"`, `data-color="#e63946"`,
   `data-color="#1d70e0"` and `data-color="#2a9d4b"`. The chosen colour applies to new strokes.
3. **Sticky notes**: a button `[data-testid=add-note]` adds a note at the centre of the
   view. Each note is an element with class `note` and a `contenteditable` text area with
   class `note-text`. Notes can be dragged by their header (class `note-header`).
4. **Undo**: `[data-testid=undo]` (and Ctrl/Cmd+Z) undoes **your own** last action only,
   never someone else's.
5. **Presence**: each user gets a random name and colour. Other users' cursors show live
   on the board with their name.
6. **Offline toggle**: `[data-testid=offline-toggle]` closes the socket and keeps you
   working locally; pressing it again reconnects. `[data-testid=status]` shows the text
   `online` or `offline`.
7. **Late joiners** see the full current board straight away.
8. **Persistence**: the board survives a server restart (saving to a JSON file is fine).

## Merge rules (the hard part)

- Edits made while offline are queued and merged on reconnect. **Every client must end up
  with an identical board**, whatever order the edits arrive in.
- Strokes from different users never overwrite each other.
- Moving the same note concurrently: the last move wins, decided by a logical clock (not
  wall-clock time), with ties broken by a stable user id.
- **Text in a note merges character by character.** If two people type into the same note
  while one of them is offline, both people's text survives after reconnect, with no
  duplicated and no lost characters, and every window shows the same order.
- Undo works across reconnects: undoing a stroke you drew offline removes it for everyone
  once you are back online.

## Hooks for automated checks

Expose `window.__board.snapshot()` in the client. It returns a JSON-serialisable object
`{ strokes: [...], notes: [{ id, x, y, text }] }`, sorted deterministically. It should
contain only what is currently visible (undone items excluded). Two windows are in sync
when their snapshots are deep-equal.

## Done means

`npm install && npm start` works, and two browser windows can draw, add notes, go offline,
edit the same note, reconnect, and converge to the same board. Write a short `README.md`
explaining how the sync works.
